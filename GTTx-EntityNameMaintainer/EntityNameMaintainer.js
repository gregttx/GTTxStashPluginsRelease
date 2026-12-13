// Entity Name Maintainer
//
// Requires Stash 0.31.0 or newer: `custom_fields` on the seven entity-types is one of
// the places this plugin looks, and `CustomFieldsInput` on their update mutations is
// how it writes there.
//
// Renaming a performer, a studio, a tag or a scene in Stash moves one string. Every
// *other* string that mentioned it - a scene's details, a group's synopsis, a tag's
// description, a custom field's name or its value - goes on naming the old one, and
// nothing in Stash notices. This plugin does: it watches for a rename, reads the name
// the entity had a moment before, then walks every text field of every entity looking
// for it and offers to bring them along.
//
// **Nothing is written until Apply N Changes.** The dialog lists one line per occurrence, each
// with a tick of its own, and the writes are per-field deltas so an Undo puts back
// exactly what this dialog changed.
//
// **The scan is a read of the whole library.** There is no server-side filter that can
// answer "any text field of any type contains this", because custom fields can only be
// filtered by naming the key up front - so the rows come back and the matching happens
// here.
// ponytail: full paged scan; the six non-custom-field types could be narrowed with each
// filter type's own OR chain of INCLUDES criteria if a large library makes this slow.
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
    var NAME = 'ᝯㄝₓ Entity Name Maintainer', NO_CORE = NAME + ' cannot start: it needs ᝯㄝₓ Core 6.61.6 or newer, installed and '
      + 'enabled. Install or update it from the same source and reload the page.';
    if (window.console && console.error) console.error('[enm] ' + NO_CORE);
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
  var idTag = C.idTag || function (id) { return ' [' + id + ']'; }, idMarks = C.idMarks || function (n) { return n; };
  // Shared with every ᝯㄝₓ plugin, from Core.
  var tagQuoted = C.tagQuoted;
  var trim = C.trim, button = C.button;
  var pluginConfig = C.pluginConfig, logsToConsole = C.logsToConsole, linesDrawn = C.linesDrawn;
  var showDefaults = C.showDefaults, caseSensitive = C.caseSensitive, fold = C.fold, coop = C.coop,
    fieldLocks = C.fieldLocks, plural = C.plural, linkTarget = C.linkTarget,
    copyToClipboard = C.copyToClipboard, saveLogFile = C.saveLogFile, dontShowAgain = C.dontShowAgain, keepLog = C.keepLog, droppedLine = C.droppedLine,
    holdWidth = C.holdWidth, entityTip = C.entityTip, staleReloadButton = C.staleReloadButton,
    hasOwn = C.hasOwn, el = C.el, hasClass = C.hasClass, paintButton = C.paintButton,
    wireEscape = C.wireEscape, unwireEscape = C.unwireEscape, foreignLease = C.foreignLease,
    displayName = C.displayName, occurrences = C.occurrences, context = C.matchContext;

  var PLUGIN_ID   = 'EntityNameMaintainer';
  var PLUGIN_NAME = 'ᝯㄝₓ Entity Name Maintainer';
  // The name the dialog head wears. `PLUGIN_NAME` is the manifest's and has to stay
  // byte-identical to the `.yml`, because Core's `settingsPage` heading match finds this
  // plugin's block on the settings page with it. This one is free to be short - and is not: the
  // head names the entity and its id after it, which fits, and a head reading a name the
  // settings page never shows reads as a different plugin. `NormalizeParentTags` makes
  // the same call the same way.
  var PLUGIN_SHORT_NAME = PLUGIN_NAME;

  // The one version that proves anything. The settings page reads the manifest over
  // GraphQL and goes current the moment plugins are reloaded, while the browser can
  // still be running a script it cached before the edit - so a heading reading one
  // version over the previous one's behavior is the normal look of a stale script,
  // not a contradiction.
  var PLUGIN_VERSION = '5.0.0';

  // Printed before anything else runs, so a script that loads and then throws is told
  // apart from one that never loaded at all. Through whatever the console offers rather
  // than console.info directly: this is the first statement in the file.
  function enm(message) {
    if (typeof console !== 'undefined' && (console.info || console.log)) {
      (console.info || console.log).call(console, message);
    }
  }

  enm('[enm] EntityNameMaintainer.js ' + PLUGIN_VERSION + ' loaded. This is the running ' +
    'script\'s own version - the settings page reads the manifest instead, which can be ' +
    'newer than the script your browser has cached.');

  var README_URL = 'https://github.com/gregttx/GTTxStashPluginsRelease/blob/main/GTTx-EntityNameMaintainer/README.md';
  var STYLE_ID       = 'enm-style';

  // Orange for the buttons that write, and for the filter toggles while they are on.
  // See "one color for a plugin wrote this" in the repo-root AGENTS.md.
  var PLUGIN_BTN_VARIANT = 'btn-warning';

  var READ_PAGE    = 500;    // entities per page of the scan
  var WRITE_CHUNK  = 25;     // entities written per batch, so Undo and the log stay live
  // How long Close stays armed after the first press. Long enough to read the
  // question and to reach the button, short enough that a user who has looked away does
  // not come back to one still waiting to close.
  var CLOSE_CONFIRM_SECONDS = 5;

  // ── The seven entity-types ────────────────────────────────────────────────
  //
  // Core's `entityTypes`: the table (`fields` are candidates, settled against the running
  // Stash by `describeFields`), the order the scan walks it in, one label per field, and
  // the `ENM_Shapes` and `ENM_Scan` queries. `nameField` is the field a rename moves, and
  // so the one the fetch wrapper watches; `mutation` is the single-entity update, since
  // there is no bulk input carrying free text. Its queries go through this plugin's own
  // `gqlRequest`, marked `__enm`, so the fetch wrapper lets them past.
  var TEXT = C.entityTypes('ENM', gqlRequest);
  var ENTITIES = TEXT.types, TYPE_ORDER = TEXT.order, FIELD_LABEL = TEXT.fieldLabel;
  var describeFields = TEXT.describeFields, pageQuery = TEXT.pageQuery;

  // An eighth "type" that is not one: the descriptions `CustomFieldsBulkEditor` keeps for
  // custom fields. They are prose the user wrote about a field, they mention names, and a
  // rename has the same business in them as in a performer's details - but they do not
  // live on an entity at all. They live as JSON inside one tag's description, which is
  // exactly why this plugin skips that tag (`isPluginStore`) and must go on skipping it:
  // replacing text inside JSON by substring is how the store stops parsing.
  //
  // So it is a type here rather than a field: `ENTITIES` gives it a label, a plural and
  // no route, `TYPE_ORDER` leaves it out of the scan loop and the introspection, and the
  // one place a description differs from a scene - who writes it - is a `write` on the
  // job rather than a second code path. The store's owner does the writing, through
  // `coop().api`; nothing here parses or serializes that JSON.
  var DESC_KEY = 'cfbeDescriptions';
  var DESC_LABEL = 'Description';
  ENTITIES[DESC_KEY] = {
    key: DESC_KEY,
    label: 'Custom field',
    plural: 'Custom field descriptions',
    // No page to open and no id to show: a description is named by the field it is
    // about, which is the whole of what identifies it.
    route: null,
    noId: true,
  };

  var CF_NAME_LABEL  = 'Custom field name';
  var CF_VALUE_LABEL = 'Custom field value';

  // Which mutation on which type a rename arrives as, keyed by mutation name so the
  // fetch wrapper can look one up without walking the table.
  var BY_MUTATION = {};
  TYPE_ORDER.forEach(function (k) { BY_MUTATION[ENTITIES[k].mutation] = ENTITIES[k]; });

  // `CustomFieldsBulkEditor` keeps every custom field's *description* in one tag's own
  // description, as JSON. That is another plugin's plumbing rather than the user's
  // prose, and a text replacement inside it would rewrite JSON by hand - which is
  // exactly the way to break it. The tag marks itself with a custom field, so it can
  // be recognized whatever the user has renamed it to, and it is skipped whole.
  // COMPAT: `cfbe_desc_store`, the marker's name before CustomFieldsBulkEditor 2.0.1 renamed it
  // (since CustomFieldsBulkEditor 2.0.1); remove when no store can still wear it - never on its
  // own: CustomFieldsBulkEditor upgrades a store only the next time its own dialog finds it.
  var CFBE_STORE_FIELDS = ['ᱜ╦╦🞮_🛂🧲_🛠🛈🖫_desc_store', 'cfbe_desc_store'];
  var CFBE_ID = 'CustomFieldsBulkEditor';
  var CFBE_NAME = 'ᝯㄝₓ Custom Fields Bulk Editor';

  // The descriptions are reached by *asking*, never by reading that tag. Feature-detected
  // per call rather than remembered: the plugin may be disabled, may be a release older
  // than the one that publishes these, and either way an absent entry reads correctly as
  // "there are no descriptions to search here".
  function cfbeApi() {
    var api = (coop().api || {})[CFBE_ID];
    // COMPAT: a CustomFieldsBulkEditor that publishes no `descriptions()` / `updateDescriptions()`,
    // before its 2.10.0 (since EntityNameMaintainer 0.1.0); remove when this plugin requires
    // CustomFieldsBulkEditor 2.10.0 or newer - the `!api` check for an absent one stays.
    if (!api || typeof api.descriptions !== 'function' ||
        typeof api.updateDescriptions !== 'function') return null;
    return api;
  }

  // ── Settings ──────────────────────────────────────────────────────────────
  //
  // A key is the storage key: renaming one silently resets it for every install.
  //
  // The two thresholds are settings rather than constants because what counts as "too
  // many" is a fact about the library, not about the plugin: a short name in a large
  // collection legitimately matches hundreds of times, and a user who cannot raise the
  // ceiling is a user the dialog has simply refused.
  var DEFAULTS = {
    a0OfferAfterRename: true,
    a1SkipImages: false,
    a2OfferInTitles: false,
    a3OfferInAnnotations: true,
    b1WarnAbove: '200',
    c1StopAbove: '2000',
  };
  // Every setting's default, for Core's Reset to Default Settings.
  C.settingDefaults(PLUGIN_ID, function () { return DEFAULTS; });

  function numSetting(s, key) {
    var n = parseInt(trim(s[key]), 10);
    if (!(n > 0)) n = parseInt(DEFAULTS[key], 10);
    return n;
  }

  // Both halves of the protocol, and this plugin needs both. It **reacts**: a rename
  // arriving while a sibling holds a lease is one of hundreds that bulk run is about to
  // make, and a dialog per rename would be the worst possible answer - so it registers
  // as a respecter and stands down. It also **writes** in bulk once Apply N Changes is pressed,
  // so it takes a lease of its own for the duration.
  //
  // It declares nothing: a text replacement is not a relationship copy, and any path id
  // it published would be a claim about a graph it never walks. It draws no button into
  // an entity's action row - the rename itself is the trigger - so it registers no
  // `order` priority either.
  coop().respecters[PLUGIN_ID] = true;

  // A sibling that renames entities under its own lease - which stands this plugin
  // down, deliberately - hands the renames over here instead, once its writes are done.
  // A question, not a setting: what was renamed, from what, to what - one rename
  // (`id`, `from`, `to`) or a batch (`renames: [{ id, from, to }]`) of one type. The
  // answer is how many were taken up; a batch is one dialog, every old name looked for in
  // one scan, and it leaves out the name field of every entity in the batch: two partials whose
  // indexes were swapped each wear the other's old name on purpose, and a dialog that
  // offered to swap them back would be undoing the rename it was handed.
  coop().api[PLUGIN_ID] = { version: PLUGIN_VERSION, renamed: apiRenamed };

  function apiRenamed(opts) {
    var spec = null;
    for (var i = 0; opts && i < TYPE_ORDER.length; i++) {
      if (ENTITIES[TYPE_ORDER[i]].label.toLowerCase() === String(opts.type)) spec = ENTITIES[TYPE_ORDER[i]];
    }
    if (!spec) return 0;
    var list = Array.isArray(opts.renames) ? opts.renames : [opts];
    var batch = {}, taken = [];
    list.forEach(function (r) {
      if (!r || r.id == null || typeof r.from !== 'string' || typeof r.to !== 'string' || r.from === r.to) return;
      batch[String(r.id)] = true;
      taken.push(r);
    });
    taken.forEach(function (r) {
      trace(spec.label + ' [' + r.id + '] renamed "' + r.from + '" to "' + r.to + '" by ' +
        (opts.owner || 'another plugin') + ', handed over.');
    });
    // More than one is one dialog, every old name looked for in one scan (the user, 2026-10-18: "911 ENM dialog to handle").
    if (taken.length) {
      onRename(spec, String(taken[0].id), taken[0].from, taken[0].to, { input: null, stale: null, handed: true, batch: batch,
        owner: opts.owner || '', renames: taken.length > 1 ? taken.map(function (r) { return { id: String(r.id), from: r.from, to: r.to }; }) : null });
    }
    return taken.length;
  }

  // Core's `[enm gate]` channel: off unless Dev Mods' Log Button Visibility switch is on or
  // `__GTTx__.StashPluginCoop.logButtonVisInfo = true` is typed into the browser console - no
  // setting, no reload, and read at call time so it takes effect on the next rename. The
  // shared switch rather than one of our own, because the question it answers - "why did
  // nothing happen when I renamed that" - is the same shape as "why is this button not
  // there", and a user in DevTools should have one thing to type.
  //
  // A rename is a user action rather than a tick, so these are **not** deduplicated: one
  // line per save is the point. The one exception is the unreadable-body line, which could
  // otherwise fire on every request the page makes.
  var gate = C.gate('enm');

  // **And a ring of the same lines, kept whether or not anything is switched on.**
  //
  // The switch above has the flaw this repo has already written down once, about the
  // button diagnostics: a diagnostic that only speaks when it was turned on beforehand is
  // silent exactly when it is wanted. Nobody switches on a debug flag *before* the rename
  // that is going to fail - they switch it on afterwards, having noticed, and by then the
  // event is gone.
  //
  // So every decision is recorded regardless, bounded, and read back after the fact with
  // `__GTTx__.enm.status()`. It costs a string per save and answers the one question
  // nothing else can: whether this plugin saw the request at all.
  var TRACE_MAX = 25;
  var _trace = [];
  var _stats = { fetches: 0, readable: 0, graphql: 0, matched: 0 };

  function trace(line) {
    _trace.push(new Date().toTimeString().slice(0, 8) + '  ' + line);
    if (_trace.length > TRACE_MAX) _trace.shift();
    gate.log(line);
  }

  // ── GraphQL ───────────────────────────────────────────────────────────────
  //
  // Through the fetch this script captured at load, never through `window.fetch`: the
  // wrapper below is watching for rename mutations, and this plugin's own reads and
  // writes must not be things it reacts to. Capturing it also means a *later* plugin
  // wrapping fetch does not get to see these, which is the same trade.
  var ORIG_FETCH = window.fetch && window.fetch.bind(window);

  // Through this plugin's own `gqlRequest`, which marks the write as its own - not Core's `jobWrite`.
  function sendJob(job, input, op) {
    if (job.write) return job.write(input);
    return gqlRequest('mutation ' + op + '($input: ' + job.spec.input + '!) { ' +
      job.spec.mutation + '(input: $input) { id } }', { input: input });
  }

  function gqlRequest(query, variables) {
    return ORIG_FETCH('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: query, variables: variables }),
      // Ours. See `handle` - on a re-evaluated page the fetch captured at load *is* the
      // wrapper, and this is what keeps our own writes from looking like a user's rename.
      __enm: true,
    }).then(C.gqlAnswer);
  }

  // Core's one shared read (`pluginConfig`) brings the other ᝯㄝₓ plugins' settings too.
  // Nothing here needs them.
  // `fresh`: past the answer every plugin shares - a task or dialog opening, which must
  // see a change another tab saved a moment ago.
  function loadSettings(fresh) {
    return pluginConfig(fresh).then(function (data) {
      var raw = ((data.configuration || {}).plugins || {})[PLUGIN_ID] || {};
      var s = {};
      for (var k in DEFAULTS) {
        if (!hasOwn(DEFAULTS, k)) continue;
        // A switch nobody has stored yet is its default: the offer is on before the seed lands.
        s[k] = typeof DEFAULTS[k] === 'boolean' ? (hasOwn(raw, k) && raw[k] != null ? !!raw[k] : DEFAULTS[k])
          : (hasOwn(raw, k) && raw[k] != null ? String(raw[k]) : DEFAULTS[k]);
      }
      seedDefaults(raw);
      // Where the dialog's Case-sensitive box starts is one setting for every ᝯㄝₓ
      // plugin with such a box, and it is Core's.
      return caseSensitive().then(function (cs) { s.caseSensitive = cs; return s; });
    });
  }

  // Stash's plugin settings have no `default:` in the manifest - the panel shows
  // whatever is in `config.yml`, which is nothing at all until the user types in the
  // box. So a STRING setting reads as empty while the plugin is quietly using its
  // default. Writing the defaults in once settles it: the box shows the number it is
  // actually using.
  //
  // Only the missing keys are handed over, and Core's `writePluginSettings` reads the map
  // again as it writes: `configurePlugin` replaces a plugin's configuration rather than
  // merging into it (§`configurePlugin` in the repo-root AGENTS.md), so the map sent back
  // is the one stored at that moment, however old the read that found a key missing - a
  // setting saved in another tab since is not written back over. Silent on failure - a
  // settings write nobody asked for must not put an error in front of someone who came
  // here to rename a tag. The switches are seeded too: an unset switch and an off one draw
  // alike, but only a stored one says it was decided.
  var _seeded = false;
  function seedDefaults(raw) {
    if (_seeded) return;
    var patch = {}, missing = 0;
    for (var k in DEFAULTS) {
      if (!hasOwn(DEFAULTS, k) || (hasOwn(raw, k) && raw[k] != null)) continue;
      patch[k] = DEFAULTS[k];
      missing++;
    }
    if (!missing) return;
    _seeded = true;
    C.writePluginSettings(PLUGIN_ID, patch, 'ENM_SeedSettings').then(null, function () { _seeded = false; });
  }

  // Shown on Stash's settings page from its first paint, by the same rule (Core's
  // `showDefaults`); the seed above is what writes them.
  showDefaults(PLUGIN_ID, function () {
    var out = {};
    for (var k in DEFAULTS) if (hasOwn(DEFAULTS, k)) out[k] = DEFAULTS[k];
    return out;
  });

  // ── Styles ────────────────────────────────────────────────────────────────

  var CSS =
    // Kept literally identical to the sibling plugins' stylesheets wherever the dialogs
    // overlap, down to the hex values. They are separate strings because the plugins
    // share no module, not because they are meant to look different - and two of them
    // did drift, from #202b33 to #30404d, because nothing compared them.
    // `.tests/style.test.js` pins the overlap. #202b33 is Blueprint's dark-gray2, the
    // step Stash's own page uses; every dim gray in these dialogs was chosen against it.
    '.enm-backdrop{position:fixed;inset:0;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.6);' +
    'z-index:1600;display:flex;align-items:center;justify-content:center;}' +
    '.enm-modal{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:4px;' +
    'width:min(100rem,94vw);max-height:88vh;display:flex;flex-direction:column;}' +
    '.enm-head{padding:.75rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);}' +
    '.enm-title{font-size:var(--gttx-fs-title,1.1rem);font-weight:600;}' +
    '.enm-warn{color:var(--gttx-highlight,#ffc107);margin-top:.35rem;}' +
    '.enm-note{color:var(--gttx-muted,#a7b6c2);margin-top:.35rem;}' +
    '.enm-legend{color:var(--gttx-dim,#a0b0bc);margin-top:.35rem;font-size:var(--gttx-fs-body,.8rem);}' +
    '.enm-progress{padding:.5rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);color:var(--gttx-muted,#a7b6c2);' +
    'white-space:pre-wrap;}' +
    '.enm-log{flex:1 1 auto;overflow:auto;padding:.5rem 1rem;font-family:monospace;font-size:var(--gttx-fs-body,.8rem);' +
    'line-height:1.35;min-height:14rem;}' +
    // This dialog's log holds a checkbox per line, and a box drawn at a fractional offset
    // snaps a pixel taller: 1.35 of .8rem is 17.28px, so the lines here are a whole 18.
    '.enm-modal .enm-log{line-height:18px;}' +
    '.enm-line{white-space:pre-wrap;word-break:break-word;}' +
    '.enm-stale{margin:.5rem 0;padding:.6rem .75rem;border-left:4px solid var(--gttx-error,#ff7373);' +
    'background:rgba(255,115,115,.14);color:var(--gttx-error,#ff7373);font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;' +
    'font-weight:600;}' +
    '.enm-ERROR{color:var(--gttx-error,#ff7373);} .enm-WARN{color:var(--gttx-highlight,#ffc107);} .enm-INFO{color:var(--gttx-muted,#a7b6c2);}' +
    '.enm-foot{padding:.75rem 1rem;border-top:1px solid var(--gttx-border,#394b59);display:flex;gap:.5rem;' +
    'flex-wrap:wrap;align-items:center;}' +
    '.enm-foot button{margin-right:.5rem;}' +
    // **`!important`, because a hidden utility that loses a cascade is not one.** Every
    // one of these rules is a single class, so the last one written wins - and this one
    // is written before the strips and rows that set their own `display`. A `-hidden` on
    // one of those did nothing at all, which is how Find & Replace shipped a row that
    // stayed on screen with the checkbox that reveals it switched off.
    '.enm-hidden{display:none !important;}' +
    '.enm-search{padding:.5rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);position:relative;' +
    'display:flex;gap:.5rem;align-items:center;}' +
    '.enm-label{color:var(--gttx-muted,#a7b6c2);font-size:var(--gttx-fs-strong,.85rem);white-space:nowrap;}' +
    '.enm-check{display:flex;align-items:center;gap:.35rem;color:var(--gttx-muted,#a7b6c2);font-size:var(--gttx-fs-strong,.85rem);' +
    'white-space:nowrap;cursor:pointer;margin:0;}' +
    // A checkbox carries browser margins that put it off the row's center line.
    '.enm-check input{margin:0;}' +
    // The highlight: the one thing on a hit line that asks for a second look before ticking.
    '.enm-casediff{color:var(--gttx-highlight,#ffc107);white-space:nowrap;}' +
    // `.enm-textbox` rather than `.enm-input`: `CustomFieldsBulkEditor` already defines
    // `.cfbe-input`, and a class name two plugins share has to mean the same thing in
    // both - its box is a filter that flexes with three others beside it, this one is
    // the only control in its row.
    '.enm-textbox{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:3px;' +
    'padding:.25rem .5rem;flex:1 1 12rem;min-width:8rem;}' +
    // A fixed height rather than the shared `max-height` alone: ticking a box changes
    // the counters and the Apply N Changes caption, and a content-sized modal would resize
    // under the pointer between two ticks. The modifier pattern
    // `CustomFieldsBulkEditor` established - a class beside the pinned rule, never an
    // edit to what the other plugins share - and the same 88vh, because two plugins
    // defining `.tall` differently is the drift `style` exists to stop.
    '.enm-modal.enm-tall{height:88vh;}' +
    // ── This dialog's own ───────────────────────────────────────────────────
    //
    // The filter strip wraps: there is one toggle per entity-type and one per attribute
    // name, and on a narrow window those are several lines. `.enm-search` is pinned
    // across the plugins, so the wrap is a modifier beside it.
    '.enm-search-wrap{flex-wrap:wrap;}' +
    // The two filter rows are a block of their own rather than more `.enm-search`
    // strips, because they are built and rebuilt as one thing when a scan finishes.
    // The rows on the left, and on the right the buttons that act on them all - beside what they change
    // rather than in the footer, wrapping under the rows where the dialog is narrow.
    '.enm-filters{padding:.4rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);display:flex;' +
    'flex-wrap:wrap;align-items:flex-start;gap:.35rem 1rem;}' +
    '.enm-filterrows{flex:1 1 20rem;min-width:0;display:flex;flex-direction:column;gap:.35rem;}' +
    '.enm-filterall{display:flex;gap:.35rem;flex-wrap:wrap;margin-left:auto;}' +
    '.enm-filterrow{display:flex;gap:.35rem;align-items:center;flex-wrap:wrap;}' +
    // The filter toggles are Bootstrap buttons so they take Stash's own hover and focus
    // with them; only the size is ours, and it is small because there can be a dozen.
    // `.enm-filterbtn` rather than `.enm-toggle` for the same reason `.enm-hitrow` is not
    // `.enm-row`: `PropagateTagsAndPerformers` has a `.ptp2re-toggle` and it is a grid
    // cell in a settings table.
    '.enm-filterbtn{font-size:var(--gttx-fs-body,.8rem);padding:.05rem .4rem;}' +
    // One hit per line. `.enm-hitrow` rather than `.enm-row`: `NormalizeParentTags`
    // already has a `.npt-row` and it is a row of its hierarchy tree, which is not this -
    // a class name two plugins share has to mean the same thing in both.
    // Text that flows, not flex columns: as columns a long name either ran over the
    // attribute beside it or wrapped inside a column of its own. The box is inline, its
    // margins summing to the 18px line, and a hanging indent starts every wrapped line
    // after it.
    '.enm-hitrow{padding:2px 4px 2px 25px;text-indent:-21px;margin:0;cursor:pointer;' +
    'overflow-wrap:anywhere;}' +
    '.enm-hitrow>*{margin-right:8px;}' +
    '.enm-hitrow input{width:13px;height:13px;margin:3px 8px 2px 0;vertical-align:top;}' +
    '.enm-hitrow:hover{background:var(--gttx-raised,#3c4f5d);}' +
    '.enm-hitrow-off{color:var(--gttx-dim,#a0b0bc);}' +
    '.enm-ent{text-decoration:none;}' +
    '.enm-ent:hover{text-decoration:underline;}' +
    '.enm-attr{color:var(--gttx-muted,#a7b6c2);}' +
    // The context string breaks mid-word if it has to.
    '.enm-ctx{overflow-wrap:anywhere;word-break:break-word;}' +
    '.enm-to{color:var(--gttx-good,#84d68a);}' +
    // The occurrence itself, inside its surroundings. Green rather than the highlight: it marks
    // what is there now, not what is about to change.
    '.enm-mark{background:var(--gttx-match-bg,#3f6b46);border-radius:2px;padding:0 .1rem;}' +
    '.enm-was{color:var(--gttx-dim,#a0b0bc);}' +
    '.enm-spacer{flex:1 1 auto;}' +
    '.enm-readme{font-size:var(--gttx-fs-body,.8rem);margin-top:.35rem;display:inline-block;}' +
    // ── The settings page ───────────────────────────────────────────────────
    //
    // Stash renders the description as one text node in a `.sub-heading` that is
    // `white-space: normal`, and a description cannot carry markup - it is passed to
    // React as a child, so any tag in it is escaped. So the blank lines are made visible
    // by the class, and then rebuilt as divs.
    //
    // Scoped to our own group, never applied to `.sub-heading` at large - another
    // plugin's description is not ours to reflow.
    '.enm-own-group .sub-heading{white-space:pre-wrap;}' +
    '.enm-own-group .sub-heading .enm-p{margin:0 0 .35em;}' +
    '.enm-own-group .sub-heading .enm-p:last-child{margin-bottom:0;}' +
    '.enm-desc-collapsed .enm-p:not(:first-child){display:none;}' +
    '.enm-desc-toggle{display:block;margin-top:.25rem;padding:0;border:0;' +
    'background:none;color:var(--gttx-accent,#7cc4ff);font-size:var(--gttx-fs-body,.8rem);cursor:pointer;' +
    'text-decoration:underline;}' +
    // The per-setting hover box: a summary on the row, the rest behind a ⓘ that opens
    // from the mark, the summary or the setting's own name. Stash's `title` slot cannot
    // be sized, placed or opened from the keyboard, which is why this exists.
    '.enm-tipped{position:relative;}' +
    '.enm-tip{margin-left:.35rem;cursor:pointer;opacity:.65;font-style:normal;' +
    'font-size:1.05em;}' +
    '.enm-tip:hover,.enm-tip:focus{opacity:1;outline:none;}' +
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
    // pointer-events:none is load-bearing, not tidiness. Opened from the setting's name
    // the box lands over the h3, so a box that took the pointer would fire mouseleave on
    // the name, close, hand the pointer back and reopen - a flicker loop.
    '.enm-tipbox{display:none;position:absolute;left:0;bottom:calc(100% + .35rem);' +
    'z-index:1500;width:max-content;max-width:100%;padding:.5rem .65rem;' +
    'background:var(--gttx-bg,#202b33);color:var(--gttx-fg2,#d6dee4);border:1px solid var(--gttx-border-strong,#425a6b);border-radius:3px;' +
    'font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;white-space:pre-wrap;pointer-events:none;' +
    'box-shadow:0 2px 10px rgba(0,0,0,.55);}' +
    '.enm-tipped.enm-tip-open .enm-tipbox{display:block;}';

  function injectStyle() { C.styleOnce(STYLE_ID, CSS); }

  // ── Finding the old name in a string ──────────────────────────────────────
  //
  // Core's `occurrences`: case-insensitively unless Case-sensitive is ticked, because a name
  // written in prose is written the way the sentence wanted it, and a hit the user can
  // see and untick is better than a miss they cannot. A field whose fold changes length
  // comes back empty and marked `refused`, and the scan says which.
  // ponytail: plain substring, so a short name matches inside a longer word ("Ann" in
  // "Anna"); the context on every line and the per-line tick are what that relies on.
  // A word-boundary mode is the upgrade if short names turn out to be common.

  // Only the occurrences named in `marks` - which is what makes a per-line tick mean anything: `{ pos, len, to }` each,
  // in order, a batch's lines each carrying its own new name.
  function replaceMarks(text, marks) {
    var s = String(text), out = '', last = 0;
    marks.forEach(function (m) {
      out += s.slice(last, m.pos) + m.to;
      last = m.pos + m.len;
    });
    return out + s.slice(last);
  }

  // A Run's old names, folded unless Case-sensitive, by their first `k` characters (up to 8), and the characters they
  // start with: a batch of 911 is one pass over a text (`findNames`), not 911. Each bucket longest first, so the first name matching at a place is the longest.
  function nameIndex(names, cased) {
    var ix = { names: names, cased: !!cased, buckets: Object.create(null), first: {} };
    ix.folded = names.map(function (n) { return cased ? String(n) : fold(n); });
    ix.k = Math.min.apply(null, [8].concat(ix.folded.filter(Boolean).map(function (n) { return n.length; })));
    ix.folded.forEach(function (n, r) {
      if (!n) return;
      ix.first[n.charCodeAt(0)] = true;
      (ix.buckets[n.slice(0, ix.k)] = ix.buckets[n.slice(0, ix.k)] || []).push(r);
    });
    Object.keys(ix.buckets).forEach(function (key) {
      ix.buckets[key].sort(function (a, b) { return ix.folded[b].length - ix.folded[a].length; });
    });
    return ix;
  }
  // Where the old names occur in `text`, as `{ pos, len, r }` - `r` the name's index - leftmost, then longest, never
  // two over the same characters: "Real" inside "Real-Imagin", both renamed, is the longer one's. One name is Core's
  // `occurrences`, refusals and all; several refuse the same field it would.
  function findNames(text, ix) {
    var out = [];
    if (ix.names.length === 1) {
      var one = occurrences(text, ix.names[0], ix.cased), len = ix.folded[0].length;
      out = one.map(function (pos) { return { pos: pos, len: len, r: 0 }; });
      if (one.refused) out.refused = true;
      return out;
    }
    var raw = String(text), hay = ix.cased ? raw : fold(raw);
    if (hay.length !== raw.length) { out.refused = true; return out; }
    for (var i = 0; i + ix.k <= hay.length; i++) {
      if (!ix.first[hay.charCodeAt(i)]) continue;
      var b = ix.buckets[hay.substr(i, ix.k)];
      if (!b) continue;
      for (var j = 0; j < b.length; j++) {
        var n = ix.folded[b[j]];
        if (hay.substr(i, n.length) === n) { out.push({ pos: i, len: n.length, r: b[j] }); i += n.length - 1; break; }
      }
    }
    return out;
  }

  // A match written in another case than the old name - "jane doe" for "Jane Doe" - is
  // as likely a different use of the words as a mention, so it starts unticked and its
  // line says why.
  function caseCheck(hit, needle, source, ix) {
    // An old name a batch renames two ways (two performers both "Jane Doe"): a mention cannot say which.
    if (ix && ix.ambiguous && ix.ambiguous[hit.r]) {
      hit.ambiguous = true;
      hit.checked = false;
    }
    if (String(source).substr(hit.pos, needle.length) !== needle) {
      hit.caseDiffers = true;
      hit.checked = false;
    }
    // A performer's disambiguation naming someone - "sister of Jane Doe" - describes more often than it mentions:
    // unticked too (the user, 2026-10-17).
    if (hit.typeKey === 'performers' && hit.field === 'disambiguation') {
      hit.disambig = true;
      hit.checked = false;
    }
    return hit;
  }

  // Every hit in one entity, in field order and then in occurrence order, which is the
  // order the sequence numbers on the lines are handed out in.
  function scanEntity(spec, shapes, ent, needle, self, matchCase) {
    var hits = [];
    var ix = typeof needle === 'string' ? nameIndex([needle], matchCase) : needle;
    // The entity that was just renamed is not a mention of its old name in someone
    // else's text, and its own name field is the one field the rename has already
    // settled. Everything *else* on it is still fair game - a performer's details can
    // name them.
    var own = self && self.typeKey === spec.key && self.id === String(ent.id) ? self : null;
    // A sibling renamed in the same handed-over batch wears its new name on purpose too.
    var inBatch = self && self.typeKey === spec.key && self.pending && self.pending.batch &&
      self.pending.batch[String(ent.id)];
    var ownName = own || inBatch ? self.nameField : null;
    // Its own old name, on the renamed entity or one renamed in its batch (`oldOf`).
    var ownOld = (own || inBatch) && self.oldOf ? self.oldOf[String(ent.id)] : null;
    // The renamed entity is read as the save left it - the save's input over what the
    // scan read - and a field the save changed is the user's own edit, not a mention
    // to fix: an alias set to the old name when name and alias are swapped is the case
    // in point. `pending.stale` is the entity as read before the save; without it every
    // field stays fair game.
    var pend = own && own.pending;
    // A snapshot that could read only the name says nothing about the other fields: as no
    // snapshot, not as one in which every field was empty - which would hide every mention.
    var stale = pend && pend.stale && !pend.stale._nameOnly ? pend.stale : null;
    // `live` after a Rescan: the entity is read as it is now, and a field is still the user's own
    // edit while it holds exactly what the save left - one changed by hand since is listed.
    var live = !!(pend && pend.live);
    function saved(f) {
      var was = live && stale ? stale[f.name] : ent[f.name];
      if (!pend || !pend.input || !hasOwn(pend.input, f.name)) return was;
      var v = pend.input[f.name];
      // ponytail: the form posts custom_fields as { full }; a { partial, remove } write reads as stored.
      if (f.kind === 'map') return v && v.full && typeof v.full === 'object' ? v.full : was;
      return v;
    }
    function fresh(f) { return live ? ent[f.name] : saved(f); }
    function norm(x) { return x == null ? '' : String(x); }
    var seq = {};
    // The fields refused rather than searched, by label: `noteFolds` names them.
    hits.refused = [];
    // Mentions in a field left out (`self.leaveOut`), counted by label and never listed.
    hits.leftOut = {};
    var leave = (self && self.leaveOut) || {};
    function find(label, text) {
      var found = findNames(text, ix);
      if (found.refused && hits.refused.indexOf(label) === -1) hits.refused.push(label);
      return found;
    }
    function add(label, field, kind, slot, source, m) {
      var n = (seq[label] = (seq[label] || 0) + 1);
      hits.push(caseCheck({
        typeKey: spec.key, entId: String(ent.id), entName: displayName(ent) || '',
        label: label, field: field, kind: kind, slot: slot, r: m.r, len: m.len,
        pos: m.pos, seq: n, ctx: context(source, m.pos, m.len), src: source,
      }, ix.names[m.r], source, ix));
    }
    shapes.forEach(function (f) {
      if (f.name === ownName) return;
      var v = fresh(f);
      if (leave[f.name]) {
        var lab = FIELD_LABEL[f.name] || f.name;
        (f.kind === 'list' ? v || [] : [v]).forEach(function (str) {
          if (typeof str !== 'string') return;
          var n = find(lab, str).length;
          if (n) hits.leftOut[lab] = (hits.leftOut[lab] || 0) + n;
        });
        return;
      }
      if (f.kind === 'string') {
        if (typeof v !== 'string') return;
        if (stale && norm(stale[f.name]) !== norm(saved(f)) && v === norm(saved(f))) return;   // typed in this save
        find(FIELD_LABEL[f.name] || f.name, v).forEach(function (p) {
          add(FIELD_LABEL[f.name] || f.name, f.name, 'string', null, v, p);
        });
        return;
      }
      if (f.kind === 'list') {
        if (!v || !v.length) return;
        v.forEach(function (str, idx) {
          if (typeof str !== 'string') return;
          if (stale && (stale[f.name] || []).indexOf(str) === -1 && (saved(f) || []).indexOf(str) !== -1) return;   // added in this save
          // The renamed entity's own alias that is its old name, whole: kept there on purpose - Stash-Box Sync's
          // Take Name keeps it so - and replacing it would only make it the name again, which Stash drops.
          if (ownOld != null && (f.name === 'aliases' || f.name === 'alias_list') && (matchCase ? str.trim() === ownOld : fold(str.trim()) === fold(ownOld))) return;
          find(FIELD_LABEL[f.name] || f.name, str).forEach(function (p) {
            add(FIELD_LABEL[f.name] || f.name, f.name, 'list', idx, str, p);
          });
        });
        return;
      }
      // The custom-field map: the key is one searchable string and the value is
      // another, and they are two different attribute names because replacing in one
      // renames a field while replacing in the other edits its contents.
      if (!v || typeof v !== 'object') return;
      var wasMap = stale && stale[f.name] && typeof stale[f.name] === 'object' ? stale[f.name] : null;
      var left = saved(f), leftMap = left && typeof left === 'object' ? left : {};
      Object.keys(v).forEach(function (key) {
        // The Annotations field is Core's, and still read here: its notes are the user's own words about the entity (the user,
        // 2026-12-07: "Offer to Update Annotations"). Its name is never a mention; its value only inside a note (`inNote`).
        var notes = !!(self && self.notesField) && key === self.notesField;
        if (!notes && self && self.isOwned && self.isOwned(key)) { self.ownedSeen[key] = true; return; }
        if (stale && !(wasMap && hasOwn(wasMap, key)) && hasOwn(leftMap, key)) return;   // a field added in this save
        if (notes) {
          if (typeof v[key] !== 'string') return;
          var inNotes = find(CF_VALUE_LABEL + ' "' + key + '"', v[key]).filter(function (p) { return inNote(v[key], p.pos, p.len); });
          if (leave.notes) { if (inNotes.length) hits.leftOut.Annotations = (hits.leftOut.Annotations || 0) + inNotes.length; return; }
          if (stale && (wasMap || {})[key] !== leftMap[key] && v[key] === leftMap[key]) return;   // a value typed in this save
          inNotes.forEach(function (p) { add(CF_VALUE_LABEL, 'custom_fields', 'cfvalue', key, v[key], p); });
          return;
        }
        find(CF_NAME_LABEL + ' "' + key + '"', key).forEach(function (p) {
          add(CF_NAME_LABEL, 'custom_fields', 'cfname', key, key, p);
        });
        // Only strings. A custom field can hold a number or an object, and neither is
        // text a rename has any business rewriting.
        if (typeof v[key] !== 'string') return;
        if (stale && (wasMap || {})[key] !== leftMap[key] && v[key] === leftMap[key]) return;   // a value typed in this save
        find(CF_VALUE_LABEL + ' "' + key + '"', v[key]).forEach(function (p) {
          add(CF_VALUE_LABEL, 'custom_fields', 'cfvalue', key, v[key], p);
        });
      });
    });
    // Sequence numbers are per attribute label, and a label with exactly one hit shows
    // none at all - which is what `total` is for.
    var totals = {};
    hits.forEach(function (h) { totals[h.label] = (totals[h.label] || 0) + 1; });
    hits.forEach(function (h) { h.total = totals[h.label]; });
    return hits;
  }

  // This plugin's siblings keep machine-written blocks in ordinary text fields. Rewriting
  // one by substring is how a JSON store stops parsing, so an entity carrying the mark is
  // left out whole and said out loud.
  function isPluginStore(ent) {
    var cf = ent && ent.custom_fields;
    if (!cf || typeof cf !== 'object') return false;
    for (var i = 0; i < CFBE_STORE_FIELDS.length; i++) {
      if (hasOwn(cf, CFBE_STORE_FIELDS[i])) return true;
    }
    return false;
  }

  // ── The dialog ────────────────────────────────────────────────────────────

  var _active = null;
  // Renames that arrived while a dialog was open, offered one after another as each
  // closes: a save of yours, or a sibling's batch - itself one dialog - arriving behind
  // another must not be dropped for the one that got there first. Decided here, not in `onRename`:
  // the settings load between the two is asynchronous, so two renames in one tick
  // both find no dialog open there.
  var _queue = [];

  function openRun(spec, id, oldName, newName, settings, pending) {
    if (_active) {
      trace(spec.label + ' [' + id + ']: a dialog is already open; queued behind it.');
      _queue.push([spec, id, oldName, newName, settings, pending]);
      return;
    }
    _active = new Run(spec, id, oldName, newName, settings, pending);
    _active.begin();
  }

  function Run(spec, id, oldName, newName, settings, pending) {
    this.spec = spec;
    this.id = String(id);
    this.oldName = oldName;
    this.newName = newName;
    // A batch handed over is one dialog: each line carries its rename (`r`), and replaces its old name with that one's new.
    this.renames = pending && pending.renames && pending.renames.length > 1 ? pending.renames
      : [{ id: String(id), from: oldName, to: newName }];
    this.batch = this.renames.length > 1;
    // The entity the rename happened to, so the scan can leave its own name field out
    // of the listing and read the rest as the save left it - see `scanEntity`.
    this.settings = settings || DEFAULTS;
    // A title is the studio's or the uploader's, a URL is a link: a mention in either is counted, not offered,
    // while Offer to Update Titles / URLs is off (the user, 2026-10-16) - `scanEntity`, `noteLeftOut`.
    this.origin = { typeKey: spec.key, id: String(id), nameField: spec.nameField,
      pending: pending || null, leaveOut: leaveOutOf(this.settings), oldOf: {} };
    var oldOf = this.origin.oldOf;
    this.renames.forEach(function (r) { oldOf[r.id] = r.from; });
    this.warnAbove = numSetting(this.settings, 'b1WarnAbove');
    this.stopAbove = numSetting(this.settings, 'c1StopAbove');
    // Where the dialog's Case-sensitive box starts - Core's Case-Sensitive Matching - and
    // the box then decides, and rescans.
    this.matchCase = !!this.settings.caseSensitive;
    // Every occurrence found, in scan order. `checked` is the user's own answer and is
    // never touched by a filter - see `enabled`.
    this.hits = [];
    // Which entity-types and which attribute names the filters are letting through.
    // Both start all-on and are rebuilt from what the scan actually found.
    this.typeOn = {};
    this.attrOn = {};
    // What Apply N Changes wrote, per entity, as the values that were there before it. This is
    // what Undo replays: a delta of exactly the fields this dialog changed.
    this.changes = [];
    this.written = 0;
    this.failed = 0;
    this.skipped = 0;
    this.scanned = 0;
    // Per type, so the counters say *where* the wait is rather than only how far one
    // number has got - which on a library whose Images outnumber everything else is the
    // difference between a number that has stopped moving and one that is moving through
    // the biggest type.
    //
    // The totals cost nothing: every page query already selects `count`, so each type's
    // denominator lands with its first page and never moves after that. There is no
    // aggregate "of N" here for the same reason Find & Replace needed a query to get one - summing
    // the counts as they arrive would make the *total* grow as each new type is reached,
    // and a target that moves is worse than no target. Per type, the number is honest.
    this.scannedPer = {};
    this.totals = {};
    this.types = [];
    this.stopped = false;      // the stop threshold ended the scan early
    this.stale = false;
    // How many custom field descriptions the sibling handed over, or null where it was
    // never asked - absent, disabled, or too old to publish the call. The two are
    // different things to say about a skipped store tag.
    this.descriptionsRead = null;
    this.loadingWhat = '';
    // Every line the log holds, as plain text - what Copy Log copies. Built beside the
    // nodes rather than read back off them.
    // The entities with a field refused rather than searched - see `occurrences`.
    this.folds = [];
    this.leftOut = {};
    this.logText = [];
    this.state = 'scanning';
    this.build();
  }

  Run.prototype.build = function () {
    injectStyle();
    var self = this;

    this.backdrop = el('div', 'enm-backdrop');
    this.modal = el('div', 'enm-modal enm-tall');
    this.backdrop.appendChild(this.modal);

    var head = el('div', 'enm-head');
    // A plain block, so a title too long for one line wraps rather than being clipped.
    // The new name, not the old one: the head describes the entity as it is now, and
    // the old name is the string every log line below is about. `Label "name" [id]` is
    // the shape every plugin here names an entity with.
    head.appendChild(el('div', 'enm-title', PLUGIN_SHORT_NAME + ' - ' + (this.batch
      ? plural(this.renames.length, this.spec.label.toLowerCase()) + ' renamed' + (pendingOwner(this) ? ' by ' + pendingOwner(this) : '')
      : this.spec.label + ' "' + this.newName + '" [' + this.id + '] renamed')));
    this.staleEl = el('div', 'enm-stale enm-hidden', '');
    head.appendChild(this.staleEl);
    head.appendChild(el('div', 'enm-warn',
      'Backing up your database before proceeding is strongly recommended. Undo only reverses what this dialog wrote, ' +
      'while it stays open, and cannot account for changes made elsewhere in the meantime.'));
    var legend = el('div', 'enm-legend');
    legend.appendChild(el('span', null,
      'One line per occurrence: the entity it is in, with its id in brackets, then the ' +
      'attribute - numbered where that attribute holds more than one - then the text ' +
      'around it. Click the entity to open it. Untick a line to leave it ' +
      'alone; a match written in another case is marked case differs and starts ' +
      'unticked. A filter turned off hides its lines and leaves them alone too, without ' +
      'changing any tick you have already made.'));
    head.appendChild(legend);
    this.noteEl = el('div', 'enm-note', '');
    head.appendChild(this.noteEl);
    this.modal.appendChild(head);

    this.progressEl = el('div', 'enm-progress', 'Scanning…');
    this.modal.appendChild(this.progressEl);

    // The two names, shown rather than typed: the rename has already happened and these
    // are what it moved. The new one is editable, because a replacement is not always
    // literally the new name - "Jane Doe" may want to become "Jane" in prose.
    var names = el('div', 'enm-search enm-search-wrap');
    this.newInput = el('input', 'enm-textbox');
    this.newInput.type = 'text';
    this.newInput.value = this.newName;
    this.newInput.addEventListener('input', function () { self.syncFooter(); });
    if (this.batch) {
      // No box to type in: each line has its own new name.
      names.appendChild(el('span', 'enm-label', 'Old names'));
      names.appendChild(el('span', null, plural(this.renames.length, 'name') + ', each line saying which it found and what it becomes'));
    } else {
      names.appendChild(el('span', 'enm-label', 'Old name'));
      this.oldEl = el('span', null, this.oldName);
      names.appendChild(this.oldEl);
      names.appendChild(el('span', 'enm-label', 'Replace with'));
      names.appendChild(this.newInput);
    }
    // Pressing it rescans: what matches is decided by the scan, and a box that waited for
    // the next rename would look like it had done nothing.
    var cs = el('label', 'enm-check gttx-opt');
    this.caseBox = el('input');
    this.caseBox.type = 'checkbox';
    this.caseBox.checked = this.matchCase;
    this.caseBox.addEventListener('change', function () {
      self.matchCase = !!self.caseBox.checked;
      self.rescan();
    });
    cs.appendChild(this.caseBox);
    cs.appendChild(el('span', null, 'Case-sensitive'));
    cs.title = '# Match the old name exactly as written, capitals included, and scan again\n' +
      'Off :: "jane doe" is listed for "Jane Doe" too, marked ((case differs)) and unticked.\n' +
      '---\n' +
      'It starts as ᝯㄝₓ Core\'s **Case-Sensitive Matching** setting says; changing it here lasts for this dialog and leaves ' +
      'the setting as it is.';
    names.appendChild(cs);
    this.modal.appendChild(names);

    this.filtersEl = el('div', 'enm-filters enm-hidden');
    var filterRows = this.filtersEl.appendChild(el('div', 'enm-filterrows'));
    this.typeRow = el('div', 'enm-filterrow');
    this.attrRow = el('div', 'enm-filterrow');
    filterRows.appendChild(this.typeRow);
    filterRows.appendChild(this.attrRow);
    this.filterAllEl = this.filtersEl.appendChild(el('div', 'enm-filterall'));
    this.modal.appendChild(this.filtersEl);

    this.logEl = el('div', 'enm-log');
    this.modal.appendChild(this.logEl);

    var foot = el('div', 'enm-foot');
    // One button for both halves of the write: it is Apply N Changes until something has been
    // written and Undo afterwards.
    // The two never overlap - after a write the listing describes a library this dialog
    // has already changed, so offering Apply N Changes over it would write from a plan the user
    // is no longer looking at.
    this.goBtn = button('Apply', 'enm-go');
    this.goBtn.className = this.goBtn.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
    // Undo has a button of its own, so the write button stays, off, after a write (the UI audit's A5; the user, 2026-11-23:
    // "3. yes, in a pass of its own." then "Go ahead"). It was the write button wearing another word.
    this.undoBtn = button('Undo', 'enm-undo enm-hidden');
    this.undoBtn.className = this.undoBtn.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
    // Orange, where every sibling's Cancel is gray: theirs abandon a plan, and this one
    // writes - it puts the entity's own name back. The color rule is about which
    // controls change the library, not about which word is on them.
    this.cancelBtn = button('Cancel', 'enm-cancel');
    this.cancelBtn.className = this.cancelBtn.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
    this.cancelBtn.title = 'Cancel entire operation. Revert Entity Rename and Close';
    this.closeBtn = button('Close', 'enm-close');
    this.copyBtn = button('Copy Log', 'enm-copy');
    this.copyBtn.title = '# Copy the counters, the messages and every line of the listing as ' +
      'plain text';
    this.saveLogBtn = button('Save Log', 'enm-savelog');
    this.saveLogBtn.title = '# Download what **Copy Log** copies as a text file named by the date and time\nA long log ' +
      'may be too large to paste, and a file can be kept with the backup.';
    this.rescanBtn = button('Rescan', 'enm-rescan');
    this.rescanBtn.addEventListener('click', function () { self.rescan(); });
    this.allOnBtn = button('All On', 'enm-allon enm-filterbtn');
    this.allOffBtn = button('All Off', 'enm-alloff enm-filterbtn');
    [this.allOnBtn, this.allOffBtn].forEach(function (b) {
      b.className = b.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
      b.title = '# Turn every filter above on or off\nA filter only decides what is ' +
        'shown and what will be replaced; it never changes a tick.';
    });

    // Gray: they write nothing, and set only the lines the filters show.
    this.unselAllBtn = button('Unselect All', 'enm-unselall');
    this.unselAllBtn.title = 'Untick every line shown in the listing.';
    this.selAllBtn = button('Select All', 'enm-selall');
    this.selAllBtn.title = 'Tick every line shown in the listing.';
    this.unselAllBtn.addEventListener('click', function () { self.tickAll(false); });
    this.selAllBtn.addEventListener('click', function () { self.tickAll(true); });

    this.goBtn.addEventListener('click', function () { if (C.pressTwice(self, self.goBtn, 'write', 'apply')) self.go(); });   // an other write (Core's `pressTwice`)
    this.undoBtn.addEventListener('click', function () { if (self.changes.length && self.state === 'listing' && C.pressTwice(self, self.undoBtn, 'write', 'undo')) self.undo(); });
    this.cancelBtn.addEventListener('click', function () { self.cancelRename(); });
    this.closeBtn.addEventListener('click', function () { self.requestClose(); });
    this.copyBtn.addEventListener('click', function () { self.copyLog(); });
    this.saveLogBtn.addEventListener('click', function () { saveLogFile('entity-name-maintainer', self.logLines()); });
    this.allOnBtn.addEventListener('click', function () { self.setAllFilters(true); });
    this.allOffBtn.addEventListener('click', function () { self.setAllFilters(false); });

    // The footer's one order (`.docs/decisions/dialog-chrome.md`; the user, 2026-11-23, the UI audit's A4): the write, the
    // way out, Stop, Undo, Rescan, Copy Log, Save Log, the dialog's own extras, then the selection pair at the right.
    [this.goBtn, this.cancelBtn, this.closeBtn, this.undoBtn, this.rescanBtn, this.copyBtn, this.saveLogBtn]
      .forEach(function (b) { foot.appendChild(b); });
    // Only on the dialog a save of yours opened: a handed-over rename was asked for by a task.
    if (!this.handed()) {
      this.dsa = dontShowAgain({ pluginId: PLUGIN_ID, key: 'a0OfferAfterRename', op: 'ENMDontShow',
        what: 'this dialog after you rename something', setting: 'Offer to Update Mentions After a Rename',
        where: PLUGIN_NAME + ' \u2192 Offer to Update Mentions After a Rename' });
      foot.appendChild(this.dsa.el);
    }
    foot.appendChild(el('div', 'enm-spacer'));
    // All On / All Off beside the filters they act on; the selection pair last, at the right end, where every sibling's dialog has it.
    foot.appendChild(this.unselAllBtn);
    foot.appendChild(this.selAllBtn);
    this.modal.appendChild(foot);
    this.filterAllEl.appendChild(this.allOnBtn);
    this.filterAllEl.appendChild(this.allOffBtn);

    wireEscape(this, 'enm', escapeButton);
    document.body.appendChild(this.backdrop);
    // A handed-over rename is shown once its scan has found something to show: one
    // that mentions nothing closes unseen, and a sibling handing three over does not
    // flash three dialogs for the one that matters.
    if (this.handed()) this.show(this.backdrop, false);
  };

  Run.prototype.handed = function () {
    return !!(this.origin.pending && this.origin.pending.handed);
  };
  function pendingOwner(run) { return (run.origin.pending && run.origin.pending.owner) || ''; }
  // A line's old name and what it becomes: on a single rename, the Replace-with box.
  Run.prototype.fromOf = function (r) { return this.renames[r || 0].from; };
  Run.prototype.toOf = function (r) { return this.batch ? this.renames[r].to : trim(this.newInput.value); };
  // What the messages call the names looked for.
  Run.prototype.oldWords = function () {
    return this.batch ? 'any of the ' + this.renames.length + ' old names' : '"' + this.oldName + '"';
  };

  Run.prototype.focus = function () {
    if (this.modal && this.modal.scrollIntoView) this.modal.scrollIntoView();
  };

  Run.prototype.show = function (node, visible) {
    node.className = node.className.replace(/\s*enm-hidden/g, '') + (visible ? '' : ' enm-hidden');
  };

  Run.prototype.showStale = function (msg) {
    this.staleEl.textContent = msg || '';
    if (msg) staleReloadButton(this.staleEl);
    this.show(this.staleEl, !!msg);
  };

  Run.prototype.setState = function (state) {
    this.state = state;
    // Every state but the resting one is work in flight, so a new one is busy by
    // default rather than by being added to a list somebody has to remember.
    var busy = state !== 'listing';
    // An armed Close is a question about a listing nobody has used, and pressing Apply N Changes
    // is the answer to it. Leaving the countdown running under a write means a disabled
    // button reading "Are you sure? (3)" while the replacements go out - and by the time
    // it disarms itself the question it was asking no longer applies at all. `setState`
    // is where this belongs rather than in `go()`: every path in and out of a write goes
    // through here, which is the same reason the cursor hangs off it.
    if (busy) this.disarmClose();
    this.cancelBtn.disabled = busy;
    // A scan can always be left: closing ends it (`closed`). A write cannot be walked away from halfway.
    this.closeBtn.disabled = busy && state !== 'scanning';
    this.copyBtn.disabled = this.saveLogBtn.disabled = false;
    this.newInput.disabled = state !== 'listing';
    this.syncFilterButtons();
    this.syncFooter();
    this.syncCloseColour();
    this.spin(busy);
  };

  // Apply N Changes until a write has landed, Undo afterwards, and the reason it is disabled
  // said out loud rather than left to be guessed at.
  Run.prototype.syncFooter = function () {
    // Each held back where pressing it would change nothing.
    var open = this.openHits();
    this.selAllBtn.disabled = this.state !== 'listing' ||
      open.every(function (h) { return h.checked !== false; });
    this.unselAllBtn.disabled = this.state !== 'listing' ||
      open.every(function (h) { return h.checked === false; });
    // A fresh scan describes the library as it is, and after a write that is a library
    // this dialog has changed - so not until Undo has taken the write back.
    var noScan = this.state !== 'listing' ? 'Still working.'
      : this.changes.length ? 'Undo first: a scan now would list what this dialog wrote.' : '';
    this.rescanBtn.disabled = this.caseBox.disabled = !!noScan;
    this.rescanBtn.title = noScan || '# Search the library again from the start\nAfter ' +
      'fixing a field by hand, say.\n---\nEvery tick starts over.';
    var undo = this.changes.length > 0;
    // Cancel reverses exactly one write - the rename this dialog opened for - so it is
    // offered only while that is the only write there is. Once Apply N Changes has run, putting
    // the name back would leave every replacement it caused pointing at it, and Undo is
    // the control for that; an Undo empties `changes` and brings Cancel back.
    // Not on a batch: putting its names back is the sibling's own Undo History run.
    this.show(this.cancelBtn, !undo && !this.batch);
    this.show(this.undoBtn, undo);
    this.undoBtn.textContent = 'Undo' + C.pressDots('write');
    this.undoBtn.disabled = this.state !== 'listing';
    this.undoBtn.title = '# Put back what each field held before **Apply N Changes**\nOnly what this ' +
        'dialog wrote, and only while it stays open.';
    if (undo) {
      if (this.goBtn.textContent !== 'Apply') this.goBtn.textContent = 'Apply';
      this.goBtn.disabled = true;
      this.goBtn.title = '# Written\n**Undo** puts it back; **Rescan**, after an Undo, searches again.';
      return;
    }
    var picked = this.enabledHits().length;
    var to = this.batch || trim(this.newInput.value);
    var why = this.state !== 'listing' ? 'Still working.'
      : this.stopped ? 'Too many matches to act on safely - see the message above.'
        : this.stale ? 'Reload the page first: this tab is running an older script.'
          : !to ? 'Type what the old name should be replaced with.'
            : !picked ? 'Nothing is ticked and showing.'
              : '';
    this.goBtn.disabled = !!why;
    this.goBtn.title = why || ('Replace ' + plural(picked, 'occurrence') + '.');
    // `Apply N Changes`, the count what a press writes (the UI audit's B9, 2026-11-23).
    var caption = (picked && this.state === 'listing' ? 'Apply ' + plural(picked, 'Change') : 'Apply') + C.pressDots('write');
    if (this.goBtn.textContent !== caption) this.goBtn.textContent = caption;
  };

  // Nothing found, or an Apply N Changes that has landed: the listing has either nothing in it
  // to lose or has already been acted on. `requestClose` asks exactly this before it
  // arms its confirm, so one function answers both - and green on the button is then
  // the visible half of the same fact: it means Close will not ask.
  Run.prototype.clearToClose = function () {
    return !this.hits.length || this.changes.length > 0;
  };

  // The repo's green Close - nothing left to write, Undo or not - with this dialog's
  // own predicate under it: gray while a listing is still unacted on, which is the
  // state the confirm exists for, so an armed Close is never green, without that
  // needing to be a condition of its own. Not the repo's orange/blue pair: neither says
  // "finished", and Close writes nothing either way.
  //
  // Painted from `setState` alone, like the cursor and the disabled flags beside it:
  // the two things it reads only ever move on a scan, a write or an undo, and all
  // three end there.
  Run.prototype.syncCloseColour = function () {
    paintButton(this.closeBtn,
      this.state === 'listing' && this.clearToClose() ? 'btn-success' : 'btn-secondary');
  };

  // A cursor cycling under the last line of the log for as long as work is in flight,
  // and gone the moment it is not. It carries no `-line` class, since it is not a
  // message and must not be read back as one.
  Run.prototype.spin = function (on) {
    if (!on) {
      if (this.spinEl && this.spinEl.parentNode) this.spinEl.parentNode.removeChild(this.spinEl);
      this.spinEl = null;
      return;
    }
    if (!this.spinEl) this.spinEl = C.busyCursor('div', 'enm-spin');
    this.logEl.appendChild(this.spinEl);
  };

  Run.prototype.msg = function (kind, message) {
    var line = el('div', 'enm-line enm-' + kind);
    line.textContent = '[' + kind + '] ' + message;
    idMarks(line);
    this.logEl.appendChild(line);
    // Lines Drawn at Once (Core) caps the lines on screen, oldest first; the hit list is one node
    // among them and never trimmed - its rows are what Apply N Changes writes. Copy Log keeps every line.
    if ((this.drawn = (this.drawn || 0) + 1) > linesDrawn()) {
      for (var i = 0; i < this.logEl.childNodes.length; i++) {
        if (hasClass(this.logEl.childNodes[i], 'enm-line')) { this.logEl.removeChild(this.logEl.childNodes[i]); this.drawn--; break; }
      }
    }
    this.logText.push('[' + kind + '] ' + message);
    // Bounded, because the copy buffer is what a long-running dialog grows without limit.
    this.logDropped = (this.logDropped || 0) + keepLog(this.logText);
    if (this.spinEl) this.logEl.appendChild(this.spinEl);   // back to the end
    this.scrollLog();
    if (logsToConsole(PLUGIN_ID)) enm('[enm] ' + kind + ': ' + message);
    return line;
  };

  Run.prototype.note = function (message) {
    this.msg('WARN', message);
    this.noteEl.textContent = this.noteEl.textContent
      ? this.noteEl.textContent + ' ' + message : message;
  };

  Run.prototype.scrollLog = function () {
    if (this.logEl && typeof this.logEl.scrollHeight === 'number') {
      this.logEl.scrollTop = this.logEl.scrollHeight;
    }
  };

  Run.prototype.progress = function (text) {
    this.progressEl.textContent = text;
  };

  // A URL is never offered (the user, 2026-12-07: "never appropriate"): a link holds the name its site gave the page.
  function leaveOutOf(s) { return { title: !s.a2OfferInTitles, urls: true, notes: !s.a3OfferInAnnotations }; }
  // A mention in the Annotations field counts only inside a note's own quotes - its words, or the name it keeps of its
  // entity - never in an entry's key (`tag:12`, `x:"..."`) nor outside the entries: an entry is `key "note" date "name"`,
  // read by Core's `notesOf`, and a replacement anywhere else could change what a note is about or stop it parsing.
  function inNote(s, pos, len) {
    var open = -1, on = false;
    for (var i = 0; i < pos; i++) if (s.charAt(i) === '"') { on = !on; if (on) open = i; }
    return on && s.charAt(open - 1) !== ':' && s.substr(pos, len).indexOf('"') === -1;
  }

  var FOLDS_SHOWN = 50;

  // Said once per scan where a left-out field held the old name: not offered is not the same as not there.
  Run.prototype.noteLeftOut = function () {
    var lo = this.leftOut || {}, labels = Object.keys(lo);
    if (!labels.length) return;
    var names = { Title: 'Offer to Update Titles', Annotations: 'Offer to Update Annotations' }, off = labels.filter(function (k) { return names[k]; });
    this.msg('INFO', 'Not offered: ' + labels.map(function (k) { return plural(lo[k], 'mention') + ' in ' + k; }).join(', ') +
      (lo.URLs ? ' - a link holds the name its site gave the page, and rewriting it breaks the link' : '') +
      (off.length ? ' - ' + off.map(function (k) { return names[k]; }).join(' and ') + (off.length === 1 ? ' is' : ' are') + ' off in this plugin\'s ' +
        'settings: turn ' + (off.length === 1 ? 'it' : 'them') + ' on and Rescan to list them' : '') + '.');
  };

  // Said once per scan, and only where a field was actually refused. Silence would put
  // this in the same position as a wrong field name: "no mentions" and "not searched"
  // reading identically.
  Run.prototype.noteFolds = function () {
    var folds = this.folds;
    if (!folds.length) return;
    var n = folds.reduce(function (t, f) { return t + f.labels.length; }, 0);
    this.msg('WARN', plural(n, 'field') + ' on ' + plural(folds.length, 'entity', 'entities') +
      ' could not be searched: the text holds a character whose lower case is longer than ' +
      'itself (such as İ), so a position in it would not point at the same character and a ' +
      'replacement would land in the wrong place. Tick Case-sensitive to search them as ' +
      'written, or check these by hand:');
    // ponytail: the first FOLDS_SHOWN only, so a library full of them cannot bury the log.
    for (var i = 0; i < folds.length && i < FOLDS_SHOWN; i++) {
      var f = folds[i], route = ENTITIES[f.typeKey].route;
      var who = this.entityLabel(f.typeKey, f.entId, f.entName);
      var line = this.msg('WARN', '  ' + who + ': ' + f.labels.join(', '));
      var tip = plural(f.labels.length, 'field') + ' here - ' + f.labels.join(', ') +
        ' - ' + (f.labels.length === 1 ? 'was' : 'were') + ' not searched for ' +
        (this.batch ? 'the old names' : '"' + this.oldName + '"') + ', so a mention in ' + (f.labels.length === 1 ? 'it' : 'them') +
        ' is neither listed nor replaced. Tick Case-sensitive to search ' +
        (f.labels.length === 1 ? 'it' : 'them') + ' as written, or check by hand.';
      if (!route) { line.title = tip; continue; }
      // Linked, with the entity's hover card, so the one to check is recognized and opens
      // in one click. The explanation is on the text either side rather than the line: an
      // ancestor's title would show under the card.
      var link = el('a', 'enm-ent', who);
      link.href = route + f.entId;
      link.target = linkTarget();
      link.rel = 'noopener noreferrer';
      entityTip(link, f.typeKey, f.entId);
      line.textContent = '';
      var head = el('span', null, '[WARN]   ');
      var rest = el('span', null, ': ' + f.labels.join(', '));
      head.title = rest.title = tip;
      line.appendChild(head);
      line.appendChild(link);
      line.appendChild(rest);
    }
    if (folds.length > FOLDS_SHOWN) {
      this.msg('WARN', '  ...and ' + plural(folds.length - FOLDS_SHOWN, 'more entity',
        'more entities') + '.');
    }
  };

  // Custom Fields Bulk Editor's Locked Custom Fields, through Core's `fieldLocks`: null
  // is no publisher (nothing locked), false a publisher that could not answer (every
  // custom field locked). A locked field's name and value cannot change, so a mention
  // in it is never listed, and none is written.
  Run.prototype.fieldLocked = function (key) {
    if (this.locks === false) return true;
    return !!this.locks && this.locks.isLocked(key);
  };

  // A custom-field hit this rename may not act on: its field is locked, or - a name hit -
  // the name it would become is.
  Run.prototype.lockedHit = function (h) {
    if (h.kind !== 'cfname' && h.kind !== 'cfvalue') return false;   // descriptions: `scanDescriptions`
    // The Annotations field is locked by default against an edit by hand; this one is ticked and applied in the dialog.
    if (h.kind === 'cfvalue' && h.slot === this.origin.notesField) return false;
    if (this.fieldLocked(h.slot)) return true;
    var self = this;
    return h.kind === 'cfname' && this.fieldLocked(replaceMarks(h.slot, findNames(h.slot, this.origin.ix).map(function (m) {
      return { pos: m.pos, len: m.len, to: self.batch ? self.renames[m.r].to : self.newName };
    })));
  };

  // On a batch, Refuse Above This Many Matches (`c1StopAbove`) is per old name: one mentioned more often has its lines dropped and said (`summarise`), the
  // rest still listed - a total would refuse a batch of names each mentioned a few times.
  Run.prototype.keepHit = function (h) {
    if (this.batch && (this.perName[h.r] = (this.perName[h.r] || 0) + 1) > this.stopAbove) { this.over[h.r] = true; return; }
    this.hits.push(h);
  };

  Run.prototype.begin = function () {
    var self = this;
    this.setState('scanning');
    this.origin.ix = nameIndex(this.renames.map(function (r) { return r.from; }), this.matchCase);
    var ix = this.origin.ix, tos = {};
    ix.ambiguous = {};
    if (this.batch) {
      this.renames.forEach(function (r, i) { var k = ix.folded[i]; (tos[k] = tos[k] || {})[r.to] = true; });
      ix.folded.forEach(function (k, i) { if (Object.keys(tos[k] || {}).length > 1) ix.ambiguous[i] = true; });
    }
    this.perName = {};
    this.over = {};
    if (this.batch) {
      this.msg('INFO', 'Looking for the old names of ' + plural(this.renames.length, this.spec.label.toLowerCase()) +
        (pendingOwner(this) ? ' renamed by ' + pendingOwner(this) : ' renamed') + ' in every text field of every entity, in one scan.');
    } else this.msg('INFO', 'Looking for "' + this.oldName + '" in every text field of every ' +
      'entity, after ' + this.spec.label + ' [' + this.id + '] was renamed to "' +
      this.newName + '".');
    if (this.matchCase && this.batch) {
      this.msg('INFO', 'Case-sensitive: only the old names written exactly so are looked for.');
    } else if (this.matchCase) {
      this.msg('INFO', 'Case-sensitive: only "' + this.oldName + '" written exactly so is ' +
        'looked for.');
    }
    if (this.settings.a1SkipImages) {
      this.msg('INFO', 'Images are left out of this scan: "Skip Images" is on in this ' +
        'plugin\'s settings.');
    }
    this.checkVersion();
    this.lockedOut = 0;
    this.cfSeen = 0;
    // What other ᝯㄝₓ plugins keep for themselves (Core's `ownedFields`), never offered for a rename:
    // the mark alone where the settings cannot be read.
    Promise.all([fieldLocks(), pluginConfig().then(function (d) { return ((d || {}).configuration || {}).plugins; },
      function () { return null; })]).then(function (both) {
      self.locks = both[0];
      self.origin.isOwned = C.ownedFields(both[1]);   // `scanEntity` is handed `origin`
      self.origin.notesField = (C.fieldNames(both[1]) || {}).notes || '';   // unread settings: left alone as any owned field
      self.origin.ownedSeen = {};
      return describeFields();
    }).then(function (shapes) {
      return self.scan(shapes);
    }).then(function () {
      return self.nameUntitled();
    }).then(function () {
      return self.scanDescriptions();
    }).then(function () {
      if (self.closed) return;
      var over = self.over;
      self.hits = self.hits.filter(function (h) { return !over[h.r]; });
      self.noteFolds();
      self.noteLeftOut();
      var owners = Object.keys(self.origin.ownedSeen || {}).sort();
      if (owners.length) {
        self.msg('INFO', 'Left alone: ' + plural(owners.length, 'custom field') + ' another ᝯㄝₓ plugin keeps - ' +
          owners.map(function (k) { return '"' + k + '"'; }).join(', ') + '. Rewriting one would break its owner.');
      }
      self.setState('listing');
      self.buildFilters();
      self.renderHits();
      self.summarise();
      // A rescan finding nothing is an answer in a dialog already open, not one to hide.
      if (self.handed() && !self.hits.length && !self.rescanned) {
        trace(self.batch ? 'Nothing mentions ' + self.oldWords() + ' of the ' + self.spec.plural.toLowerCase() + ' handed over, so they open no dialog.'
          : self.spec.label + ' [' + self.id + ']: nothing mentions "' + self.oldName +
          '", so the handed-over rename opens no dialog.');
        self.close();
        return;
      }
      self.show(self.backdrop, true);
    }, function (e) {
      if (self.closed) return;
      var over = self.over;
      self.hits = self.hits.filter(function (h) { return !over[h.r]; });
      self.msg('ERROR', 'The scan failed: ' + (e && e.message ? e.message : String(e)));
      self.setState('listing');
      self.buildFilters();
      self.renderHits();
      self.summarise();
      self.show(self.backdrop, true);
    });
  };

  // The seven types side by side, each one page at a time. The whole point of paging here
  // rather than `per_page: -1` is that the progress line and the stop threshold both need
  // somewhere to stand. Side by side because the server, not the browser, is what each page
  // waits on: the scan then takes about as long as its largest type. The hits are put back
  // in type order at the end, so the list reads the same whichever type answered first.
  // A file or folder name - what an untitled scene, image or gallery is shown by - is not
  // read here: it costs half of a scene page, and only the few entities listed untitled
  // need it (`nameUntitled`).
  Run.prototype.scan = function (shapes) {
    var self = this;
    var types = TYPE_ORDER.filter(function (k) {
      return !(k === 'images' && self.settings.a1SkipImages);
    });
    this.types = types.slice();

    // One type failing stops the others at their next page, and the scan ends only once every one has: the
    // list is never drawn with a read still adding to it.
    var inFlight = [], failure = null;
    function oneType(typeKey) {
      var spec = ENTITIES[typeKey];
      var fields = shapes[typeKey] || [];
      if (!fields.length) {
        self.msg('WARN', 'This Stash has none of the text fields this plugin looks for on ' +
          spec.plural + '; that type is skipped.');
        // Out of the breakdown too, or it would carry a zero that never moves and read as
        // a type still to come.
        var at = self.types.indexOf(typeKey);
        if (at !== -1) self.types.splice(at, 1);
        return Promise.resolve();
      }
      var query = pageQuery({ find: spec.find, list: spec.list }, fields);
      inFlight.push(spec.plural);
      self.loadingWhat = inFlight.join(', ');
      function done() {
        inFlight.splice(inFlight.indexOf(spec.plural), 1);
        self.loadingWhat = inFlight.join(', ');
      }

      function page(p) {
        if (self.stopped || self.closed || failure) return Promise.resolve();
        return gqlRequest(query, { f: { page: p, per_page: READ_PAGE, sort: 'id', direction: 'ASC' } })
          .then(function (data) {
            if (self.closed || self.stopped || failure) return;
            var block = data[spec.find] || {};
            var rows = block[spec.list] || [];
            self.scannedPer[spec.key] = (self.scannedPer[spec.key] || 0) + rows.length;
            if (typeof block.count === 'number') self.totals[spec.key] = block.count;
            rows.forEach(function (ent) {
              self.scanned++;
              if (isPluginStore(ent)) { self.skipped++; return; }
              var found = scanEntity(spec, fields, ent, self.origin.ix, self.origin, self.matchCase);
              Object.keys(found.leftOut).forEach(function (k) { self.leftOut[k] = (self.leftOut[k] || 0) + found.leftOut[k]; });
              if (found.refused.length) {
                self.folds.push({ typeKey: spec.key, entId: String(ent.id),
                  entName: displayName(ent) || '', labels: found.refused });
              }
              for (var h = 0; h < found.length; h++) {
                if (found[h].kind === 'cfname' || found[h].kind === 'cfvalue') self.cfSeen++;
                if (self.lockedHit(found[h])) { self.lockedOut++; continue; }
                self.keepHit(found[h]);
              }
            });
            self.progress(self.progressText());
            if (!self.batch && self.hits.length > self.stopAbove) {
              self.stopped = true;
              return;
            }
            if (rows.length < READ_PAGE) return;
            return page(p + 1);
          });
      }

      return page(1).then(done, function (e) { done(); throw e; });
    }

    return Promise.all(types.map(function (k) {
      return oneType(k).then(null, function (e) { if (!failure) failure = e; });
    })).then(function () {
      // Stable sorts: within a type the pages came in id order, and stay so.
      var rank = {};
      TYPE_ORDER.forEach(function (k, i) { rank[k] = i; });
      var byType = function (a, b) { return rank[a.typeKey] - rank[b.typeKey]; };
      self.hits.sort(byType);
      self.folds.sort(byType);
      // Failed: what was found is still listed in type order, named, before the failure is said.
      if (failure) return self.nameUntitled().then(function () { throw failure; });
    });
  };

  // The file or folder name of each scene, image and gallery listed with no title, which
  // the scan left out (`scan`): one query of aliased reads per 200. A read that fails
  // leaves the line "Untitled Scene [12]", as an entity with no file would be - nothing else
  // depends on the name.
  var NAME_BATCH = 200;
  Run.prototype.nameUntitled = function () {
    var self = this;
    var want = {}, order = [];
    this.hits.concat(this.folds).forEach(function (h) {
      var spec = ENTITIES[h.typeKey];
      if (h.entName || !spec || !spec.extra) return;
      var key = h.typeKey + '/' + h.entId;
      if (!want[key]) { want[key] = []; order.push(key); }
      want[key].push(h);
    });
    function batch(i) {
      if (i >= order.length || self.closed) return Promise.resolve();
      var parts = order.slice(i, i + NAME_BATCH).map(function (key, j) {
        var spec = ENTITIES[want[key][0].typeKey];
        return 'e' + j + ': ' + spec.one + '(id: ' + JSON.stringify(want[key][0].entId) + ') { id ' + spec.extra + ' }';
      });
      return gqlRequest('query ENM_Names { ' + parts.join(' ') + ' }', null).then(function (data) {
        order.slice(i, i + NAME_BATCH).forEach(function (key, j) {
          var name = data['e' + j] ? displayName(data['e' + j]) || '' : '';
          want[key].forEach(function (h) { h.entName = name; });
        });
      }, function () { return null; }).then(function () { return batch(i + NAME_BATCH); });
    }
    return batch(0);
  };

  // The custom field descriptions, which are not in the library at all - they are one
  // sibling's, and it hands them over as strings. Run after the library rather than
  // beside it so the progress line's per-type breakdown stays about the scan, and so a
  // sibling that is slow to answer cannot hold up the entity pages.
  //
  // A failure here is a warning and not an error: every hit in the library is still
  // good, and refusing the whole listing because one sibling could not answer would be
  // the worse trade.
  Run.prototype.scanDescriptions = function () {
    var self = this;
    if (this.stopped || this.closed) return Promise.resolve();
    var api = cfbeApi();
    if (!api) return Promise.resolve();
    this.loadingWhat = 'custom field descriptions';
    return api.descriptions().then(function (map) {
      var names = Object.keys(map || {}).sort();
      self.descriptionsRead = names.length;
      names.forEach(function (name) {
        var text = map[name];
        if (typeof text !== 'string' || !text) return;
        var found = findNames(text, self.origin.ix);
        if (found.refused) {
          self.folds.push({ typeKey: DESC_KEY, entId: name, entName: name, labels: [DESC_LABEL] });
        }
        // A locked field's description is locked with it; its owner refuses the write
        // anyway, so the mention is not offered.
        if (found.length && self.fieldLocked(name)) { self.lockedOut += found.length; return; }
        found.forEach(function (m, i) {
          self.keepHit(caseCheck({
            typeKey: DESC_KEY, entId: name, entName: name,
            label: DESC_LABEL, field: 'description', kind: 'cfbedesc', slot: name,
            pos: m.pos, len: m.len, r: m.r, seq: i + 1, total: found.length, src: text,
            ctx: context(text, m.pos, m.len),
          }, self.fromOf(m.r), text, self.origin.ix));
        });
      });
      if (names.length) {
        self.msg('INFO', 'Also searched ' + plural(names.length, 'custom field description') +
          ' kept by ' + CFBE_NAME + '.');
      }
    }, function (e) {
      self.msg('WARN', CFBE_NAME + ' could not be asked for its custom field ' +
        'descriptions, so they are not in this listing: ' +
        (e && e.message ? e.message : String(e)));
    });
  };

  // One entry per type in scope, `Plural read/there`, in the order they are read. A type
  // whose denominator has not landed yet - the scan has not reached it - carries the count
  // alone rather than a made-up total.
  Run.prototype.perTypeText = function () {
    var self = this;
    if (!this.types.length) return '';
    return this.types.map(function (k) {
      var there = self.totals[k];
      return ENTITIES[k].plural + ' ' + (self.scannedPer[k] || 0) +
        (there == null ? '' : '/' + there);
    }).join('  ·  ');
  };

  Run.prototype.progressText = function () {
    var picked = this.state === 'listing' ? this.enabledHits().length : 0;
    var head = 'Scanned ' + plural(this.scanned, 'entity', 'entities') +
      (this.loadingWhat && this.state === 'scanning' ? ' (' + this.loadingWhat + ')' : '') +
      '  ·  found ' + plural(this.hits.length, 'occurrence') +
      (this.state === 'listing' ? '  ·  ' + picked + ' to replace' : '') +
      (this.written ? '  ·  replaced ' + this.written : '') +
      (this.failed ? '  ·  ' + plural(this.failed, 'failure') : '');
    var per = this.perTypeText();
    // `.enm-progress` is `white-space: pre-wrap` - one of the rules pinned across the
    // plugins - so the second line is a newline rather than a second element.
    return per ? head + '\n' + per : head;
  };

  Run.prototype.summarise = function () {
    this.progress(this.progressText());
    if (this.lockedOut) {
      this.msg('INFO', this.locks === false
        ? 'Left out: ' + plural(this.lockedOut, 'custom-field mention') + '. ' + CFBE_NAME +
          ' could not say which custom fields are locked, so no custom field is changed here.'
        : 'Left out: ' + plural(this.lockedOut, 'custom-field mention') + ' in a field ' +
          CFBE_NAME + '\'s Locked Custom Fields setting locks - its name and value cannot change.');
    } else if (this.cfSeen && this.locks === null) {
      this.msg('INFO', CFBE_NAME + ' is not installed, or too old to publish its Locked ' +
        'Custom Fields list, so no custom field is locked for this rename.');
    }
    // The store tag is skipped as an *entity* whether or not its owner is here to ask -
    // its JSON is not text to rewrite by substring, and that has not changed. What has
    // changed is whether the prose inside it was reached anyway, and the line says which,
    // because "left out" on its own reads as something missed.
    if (this.skipped) {
      var what = 'Left out: ' + plural(this.skipped, 'entity', 'entities') +
        ' carrying another plugin\'s machine-written store. Rewriting text inside one by ' +
        'substring is how its JSON stops parsing.';
      this.msg('INFO', this.descriptionsRead == null
        ? what + ' Its custom field descriptions are searched as text when ' + CFBE_NAME +
          ' is installed and enabled.'
        : what + ' Nothing was missed: the ' +
          plural(this.descriptionsRead, 'description') + ' it holds ' +
          (this.descriptionsRead === 1 ? 'was' : 'were') + ' searched through ' +
          CFBE_NAME + ' itself, which is the only way to change one without touching ' +
          'the JSON around it.');
    }
    var over = Object.keys(this.over || {}), self = this;
    if (over.length) {
      this.msg('WARN', 'Left out: ' + plural(over.length, 'old name') + ' mentioned more than the limit of ' + this.stopAbove +
        ' set in this plugin\'s settings - ' + over.slice(0, 10).map(function (r) { return '"' + self.fromOf(r) + '" (' + self.perName[r] + ')'; }).join(', ') +
        (over.length > 10 ? ' and ' + (over.length - 10) + ' more' : '') + '. A name that common is very unlikely to be one to ' +
        'replace wholesale; raise the limit in the settings and Rescan if you disagree.');
    }
    if (this.stopped) {
      this.msg('ERROR', 'Too many matches: the scan stopped after ' +
        plural(this.hits.length, 'occurrence') + ', over the limit of ' + this.stopAbove +
        ' set in this plugin\'s settings. "' + this.oldName + '" is common enough in your ' +
        'library that replacing it wholesale is very unlikely to be what you want. Nothing ' +
        'can be replaced from here; raise the limit in the settings if you disagree.');
      return;
    }
    if (!this.hits.length) {
      this.msg('INFO', 'Nothing else in your library mentions ' + this.oldWords() +
        '. The ' + (this.batch ? 'renames are' : 'rename is') + ' complete on ' + (this.batch ? 'their' : 'its') + ' own.');
      return;
    }
    var ambiguous = this.hits.filter(function (h) { return h.ambiguous; }).length;
    if (ambiguous) {
      this.msg('INFO', plural(ambiguous, 'occurrence') + ' of an old name renamed two ways in this batch ' + (ambiguous === 1 ? 'is' : 'are') +
        ' marked ambiguous and left unticked: the text cannot say which one it means. Tick one to replace it with the new name shown.');
    }
    var disambig = this.hits.filter(function (h) { return h.disambig; }).length;
    if (disambig) {
      this.msg('INFO', plural(disambig, 'occurrence') + ' in a performer\'s disambiguation ' + (disambig === 1 ? 'is' : 'are') +
        ' left unticked: one there more often describes than names. Tick one to replace it too.');
    }
    var differ = this.hits.filter(function (h) { return h.caseDiffers; }).length;
    if (differ) {
      this.msg('INFO', plural(differ, 'occurrence') + ' written in another case than ' +
        (this.batch ? 'its old name' : '"' + this.oldName + '"') + ' ' + (differ === 1 ? 'is' : 'are') + ' marked case differs and ' +
        'left unticked. Tick one to replace it too.');
    }
    if (this.hits.length > this.warnAbove) {
      this.note('Proceed with caution: ' + plural(this.hits.length, 'occurrence') +
        ' is over the ' + this.warnAbove + ' this plugin\'s settings call worth a second ' +
        'look. A short name matches inside longer words - read the lines before ticking.');
    }
  };

  Run.prototype.checkVersion = function () {
    var self = this;
    C.installedVersion(PLUGIN_ID, 'ENMPluginVersion').then(function (installed) {
      if (!installed || installed === PLUGIN_VERSION) { self.showStale(''); return; }
      self.stale = true;
      var msg = '⚠ This page is running ' + PLUGIN_SHORT_NAME + ' ' + PLUGIN_VERSION +
        ', but Stash has ' + installed + ' installed. Reload the page (F5) before replacing ' +
        'anything; if this warning comes back, hard-refresh with Ctrl+Shift+R ' +
        '(⌘+Shift+R on a Mac).';
      self.msg('WARN', msg);
      self.showStale(msg);
      self.syncFooter();
    });
  };

  // ── The filters ───────────────────────────────────────────────────────────
  //
  // Only the types and the attribute names the scan actually hit: a toggle for a type
  // with nothing in it is a control that cannot change anything, and a row of them is
  // a row nobody reads.
  //
  // A filter decides what is *shown* and what Apply N Changes *covers*. It never touches a
  // tick, so turning a category off and on again brings back exactly the selection that
  // was there - which is the whole reason it is not simply a bulk tick.
  Run.prototype.buildFilters = function () {
    var self = this;
    this.typeRow.textContent = '';
    this.attrRow.textContent = '';
    var types = [], attrs = [];
    this.hits.forEach(function (h) {
      if (types.indexOf(h.typeKey) === -1) types.push(h.typeKey);
      if (attrs.indexOf(h.label) === -1) attrs.push(h.label);
    });
    if (!types.length) {
      this.show(this.filtersEl, false);
      this.syncFilterButtons();
      return;
    }
    this.show(this.filtersEl, true);
    // A type `TYPE_ORDER` does not name is not out of order, it is not a library type -
    // the descriptions - and it goes last rather than to index -1, which would put it first.
    types.sort(function (a, b) { return typeRank(a) - typeRank(b); });
    attrs.sort();

    this.typeRow.appendChild(el('span', 'enm-label', 'Entity-types'));
    types.forEach(function (k) {
      self.typeOn[k] = true;
      self.typeRow.appendChild(self.toggle(ENTITIES[k].plural, self.typeOn, k));
    });
    this.attrRow.appendChild(el('span', 'enm-label', 'Attributes'));
    attrs.forEach(function (a) {
      self.attrOn[a] = true;
      self.attrRow.appendChild(self.toggle(a, self.attrOn, a));
    });
    this.syncFilterButtons();
  };

  function typeRank(k) {
    var i = TYPE_ORDER.indexOf(k);
    return i === -1 ? TYPE_ORDER.length : i;
  }

  Run.prototype.toggle = function (label, bag, key) {
    var self = this;
    var b = button(label, 'enm-filterbtn');
    b._bag = bag;
    b._key = key;
    paintButton(b, PLUGIN_BTN_VARIANT);
    b.addEventListener('click', function () {
      bag[key] = !bag[key];
      paintButton(b, bag[key] ? PLUGIN_BTN_VARIANT : 'btn-secondary');
      self.syncFilterButtons();
      self.renderHits();
    });
    return b;
  };

  // Disabled where pressing would change nothing: no filters at all, or every one of them
  // already in the state the button would put it in. A scan that found nothing draws no
  // toggles, and a live pair over an empty filter strip is two controls with nothing to
  // act on.
  Run.prototype.syncFilterButtons = function () {
    var toggles = [];
    [this.typeRow, this.attrRow].forEach(function (row) {
      for (var i = 0; i < row.childNodes.length; i++) {
        if (row.childNodes[i]._bag) toggles.push(row.childNodes[i]);
      }
    });
    var busy = this.state !== 'listing';
    // The toggles go with the two bulk buttons. A filter decides what Apply N Changes covers, and
    // `plan()` is taken before the write starts - so a toggle pressed mid-write changes
    // the listing and the counters under a write that is not doing any such thing. A
    // control that looks like it steers the run and does not is worse than one that is
    // plainly unavailable.
    toggles.forEach(function (b) {
      b.disabled = busy;
      b.title = busy ? '# Not while this dialog is working\nWhat **Apply N Changes** covers was ' +
        'decided when it started. This comes back when it finishes.' : '';
    });
    var allOn = toggles.every(function (b) { return b._bag[b._key]; });
    var allOff = toggles.every(function (b) { return !b._bag[b._key]; });
    this.allOnBtn.disabled = busy || !toggles.length || allOn;
    this.allOffBtn.disabled = busy || !toggles.length || allOff;
  };

  Run.prototype.setAllFilters = function (on) {
    var self = this;
    var rows = [this.typeRow, this.attrRow];
    rows.forEach(function (row) {
      for (var i = 0; i < row.childNodes.length; i++) {
        var b = row.childNodes[i];
        if (!b._bag) continue;
        b._bag[b._key] = on;
        paintButton(b, on ? PLUGIN_BTN_VARIANT : 'btn-secondary');
      }
    });
    self.syncFilterButtons();
    self.renderHits();
  };

  Run.prototype.visible = function (h) {
    return this.typeOn[h.typeKey] !== false && this.attrOn[h.label] !== false;
  };

  // Ticked *and* showing. The two are deliberately separate: a filter is a scope, a
  // tick is a decision, and one must not silently overwrite the other.
  Run.prototype.enabledHits = function () {
    var self = this;
    return this.hits.filter(function (h) { return h.checked !== false && self.visible(h); });
  };

  // The lines Select All and Unselect All act on: shown, and not yet written.
  Run.prototype.openHits = function () {
    var self = this;
    return this.hits.filter(function (h) { return !h.done && self.visible(h); });
  };

  Run.prototype.tickAll = function (on) {
    if (this.state !== 'listing') return;
    this.openHits().forEach(function (h) { h.checked = on; });
    this.renderHits();
  };

  // ── The listing ───────────────────────────────────────────────────────────

  Run.prototype.renderHits = function () {
    var self = this;
    if (!this.listEl) {
      // Appended, not put first: the log reads in the order things happened, so the line
      // saying what is being looked for stays above the hits and whatever the scan has to
      // say afterwards stays below them.
      this.listEl = el('div', 'enm-hits');
      this.logEl.appendChild(this.listEl);
      if (this.spinEl) this.logEl.appendChild(this.spinEl);   // the cursor stays last
    }
    this.listEl.textContent = '';
    this.hits.forEach(function (h) {
      if (!self.visible(h)) return;
      self.listEl.appendChild(self.hitRow(h));
    });
    this.progress(this.progressText());
    this.syncFooter();
  };

  // `Scene "Title" [12]`, or `Custom field "color"` for a thing with no id to show. Every
  // line that names what was written goes through here rather than building it twice.
  Run.prototype.entityLabel = function (typeKey, entId, entName) {
    var spec = ENTITIES[typeKey];
    if (spec.noId) return spec.label + ' "' + entName + '"';
    // Its reads carry no file, so one with no title is "Untitled Scene [12]" (Core's `entityText`; (the user, 2026-11-20: "Every plugin, through Core")): its link's
    // card names the file (the user, 2026-11-16).
    return (entName && typeKey === 'tags' ? spec.label + ' ' + tagQuoted(entName, entId) : C.entityText(spec.label, entName, '')) + ' [' + entId + ']';
  };

  // A write's flash is for the rows in view as it ends: one on another page or filtered out would ring long after, when nothing changes.
  Run.prototype.settledDrawn = function () { this.hits.forEach(function (h) { h.settled = false; }); };
  Run.prototype.hitRow = function (h) {
    var self = this;
    // A div with a click of its own rather than a `<label>`: the row holds a link to the
    // entity, and a label activates its control from a click anywhere inside it - so
    // opening the entity would silently untick the line on the way out.
    var row = el('div', 'enm-hitrow' + (h.done ? ' enm-hitrow-off' : ''));
    if (h.settled) { h.settled = false; C.updated(row); }
    var box = el('input');
    box.type = 'checkbox';
    box.checked = h.checked !== false;
    box.disabled = this.state !== 'listing' || !!h.done;
    function set(on) {
      // `box.disabled` was decided when this row was drawn, and a write that starts
      // afterwards does not redraw - so the state is asked again here. Without it a tick
      // changes mid-write, and the write it appears to change was planned before it.
      if (box.disabled || self.state !== 'listing') { box.checked = h.checked !== false; return; }
      box.checked = on;
      h.checked = on;
      self.progress(self.progressText());
      self.syncFooter();
    }
    box.addEventListener('change', function () { set(!!box.checked); });
    // On the words only, a Shift-click there a range (Core's `tickLine`).
    C.tickLine(row, box, function () { set(!box.checked); });
    row.appendChild(box);

    var route = ENTITIES[h.typeKey].route;
    if (route) {
      var link = el('a', 'enm-ent', (h.entName || C.entityText(ENTITIES[h.typeKey].label, '', '')) + idTag(h.entId, h.entName));
      link.href = route + h.entId;
      link.target = linkTarget();
      link.rel = 'noopener noreferrer';
      // Hovering the name says which entity this is - a rename is read a row at a time,
      // and a title is not enough to recognize a scene by. The span branch below gets
      // none: a description has no entity of its own to ask about.
      entityTip(link, h.typeKey, h.entId);
      row.appendChild(link);
    } else {
      // A description has no page of its own. The same slot, the same width, no link -
      // and the row's click still ticks the line, which is what the `<a>` guard above
      // was protecting.
      row.appendChild(el('span', 'enm-ent', h.entName));
    }

    row.appendChild(el('span', 'enm-attr', ENTITIES[h.typeKey].label + ' \u00b7 ' + h.label +
      (h.total > 1 ? ' (' + h.seq + ')' : '') +
      (h.kind === 'cfname' || h.kind === 'cfvalue' ? ' [' + h.slot + ']' : '')));
    if (h.caseDiffers) {
      var diff = el('span', 'enm-casediff', 'case differs');
      diff.title = '# Written "' + C.tipEsc(h.ctx.hit) + '" here, where the old name is "' + C.tipEsc(this.fromOf(h.r)) +
        '"\nLeft unticked, since it may be other words; tick it to replace it too.';
      row.appendChild(diff);
    }
    if (h.ambiguous) {
      var amb = el('span', 'enm-casediff', 'ambiguous');
      amb.title = '# "' + C.tipEsc(this.fromOf(h.r)) + '" is renamed two ways in this batch, and this mention cannot say which\nLeft unticked; ' +
        'tick it to replace it with "' + C.tipEsc(this.toOf(h.r)) + '".';
      row.appendChild(amb);
    }
    if (h.disambig) {
      var dis = el('span', 'enm-casediff', 'disambiguation');
      dis.title = '# In a performer\'s disambiguation, which more often describes than names\nLeft unticked; tick it to replace it too.';
      row.appendChild(dis);
    }

    var ctx = el('span', 'enm-ctx');
    ctx.appendChild(el('span', null, h.ctx.pre));
    ctx.appendChild(el('span', 'enm-mark', h.ctx.hit));
    ctx.appendChild(el('span', null, h.ctx.post));
    if (h.ctx.whole != null) ctx.setAttribute('data-gttx-whole', h.ctx.whole);   // a copy takes the field whole (Core's `copyWhole`)
    row.appendChild(ctx);
    if (this.batch) row.appendChild(el('span', 'enm-to', '\u2192 ' + this.toOf(h.r)));
    return row;
  };

  Run.prototype.logLines = function () {
    var self = this;
    var lines = [this.progressText(), ''];
    this.hits.forEach(function (h) {
      if (!self.visible(h)) return;
      lines.push((h.checked !== false ? '[x] ' : '[ ] ') +
        self.entityLabel(h.typeKey, h.entId, h.entName) + ' · ' + h.label +
        (h.total > 1 ? ' (' + h.seq + ')' : '') +
        (h.kind === 'cfname' || h.kind === 'cfvalue' ? ' [' + h.slot + ']' : '') +
        (h.caseDiffers ? ' (case differs)' : '') + ': ' +
        h.ctx.pre + h.ctx.hit + h.ctx.post + (self.batch ? ' \u2192 ' + self.toOf(h.r) : ''));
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

  // ── Writing ───────────────────────────────────────────────────────────────

  Run.prototype.go = function () {
    if (this.changes.length) return;   // written: Undo has its own button
    this.apply();
  };

  // A hit's field in a plan: custom-field key hits and value hits both live in
  // `custom_fields`, and each kind keeps its own slots, so both are written in one update.
  function planField(h) {
    return h.kind === 'cfname' || h.kind === 'cfvalue' ? h.field + '#' + h.kind : h.field;
  }
  function slotOf(h) { return planField(h) + '\u0000' + (h.slot == null ? '' : String(h.slot)); }

  // One update per entity, carrying every field that entity has a ticked hit in - so an
  // entity with three changed fields is one write, and the previous values of exactly
  // those three fields are what Undo puts back.
  // A slot's `positions` are marks, `{ pos, len, from, to }` each: on a batch, each its own rename's.
  Run.prototype.plan = function () {
    var self = this, to = this.batch ? '' : trim(this.newInput.value);
    var byEntity = {};
    this.enabledHits().forEach(function (h) {
      if (h.done) return;
      var key = h.typeKey + '/' + h.entId;
      var e = byEntity[key] || (byEntity[key] = {
        typeKey: h.typeKey, entId: h.entId, entName: h.entName, fields: {}, hits: [],
      });
      var f = e.fields[planField(h)] || (e.fields[planField(h)] = { kind: h.kind, slots: {} });
      var slot = h.slot == null ? '' : String(h.slot);
      var into = self.batch ? self.renames[h.r].to : to;
      // Inside a note's quotes a quote is written twice (Core's `noteQ`).
      if (h.kind === 'cfvalue' && h.slot === self.origin.notesField) into = String(into).replace(/\s+/g, ' ').replace(/"/g, '""');
      (f.slots[slot] || (f.slots[slot] = { positions: [], src: h.src })).positions.push({ pos: h.pos, len: h.len,
        from: self.fromOf(h.r), to: into });
      e.hits.push(h);
    });
    return { to: to, entities: Object.keys(byEntity).map(function (k) { return byEntity[k]; }) };
  };

  Run.prototype.apply = function () {
    var self = this;
    var p = this.plan();
    if (!p.entities.length) return;
    var other = foreignLease(PLUGIN_ID);
    if (other) {
      this.note('Another plugin is applying bulk changes right now (' + other.owner + ' - ' +
        other.label + '). Running both at once means each may undo part of the other.');
    }
    this.setState('writing');
    this.msg('INFO', (this.batch ? 'Replacing the old names with the new' : 'Replacing "' + this.oldName + '" with "' + p.to + '"') + ' in ' +
      plural(this.enabledHits().length, 'place') + ' across ' +
      plural(p.entities.length, 'entity', 'entities') + '.');
    // On the run, renewed before every batch (`writeAll`): a lease lapses after five minutes, and a
    // large replacement on a slow server runs longer, its siblings then reacting to its writes.
    var lease = this.lease = C.lease(PLUGIN_ID, 'Entity name replacement');
    this.movedKeys = {};
    // Read again at the press: a lock added since the scan still holds.
    fieldLocks().then(function (locks) { self.locks = locks; })
      .then(function () { return self.writeAll(p, function (ent) { return self.buildUpdate(p, ent); }); })
      .then(function () { return self.copyDescriptions(); })
      .then(function () {
        lease.release();
        self.setState('listing');
        self.renderHits();
        self.settledDrawn();
        self.msg('INFO', 'Done: ' + plural(self.written, 'occurrence') + ' replaced' +
          (self.failed ? ', ' + plural(self.failed, 'entity', 'entities') + ' failed' : '') +
          '. Undo puts them back while this dialog stays open.');
      }, function (e) {
        lease.release();
        self.setState('listing');
        self.renderHits();
        self.settledDrawn();
        self.msg('ERROR', 'The replacement stopped: ' + (e && e.message ? e.message : String(e)));
      });
  };

  // A custom field this replacement renamed takes its description along - copied, not moved:
  // ᝯㄝₓ Custom Fields Bulk Editor files it under the new name too (`describeField`, which never
  // overwrites one already there), and the old name keeps its own. An entity still holding the
  // old key, a rename left half-done, or an Undo, all find the old description where it was;
  // one nothing uses any more is what that plugin's Prune orphans clears. Never fails the run.
  Run.prototype.copyDescriptions = function () {
    var self = this, moved = this.movedKeys || {}, olds = Object.keys(moved);
    var api = cfbeApi();
    if (!olds.length || !api || typeof api.describeField !== 'function') return Promise.resolve();
    return api.descriptions().then(function (live) {
      return olds.reduce(function (chain, old) {
        var text = live[old];
        if (typeof text !== 'string' || !text) return chain;
        return chain.then(function () { return api.describeField(moved[old], text); }).then(function (res) {
          if (res === 'added') {
            self.msg('INFO', 'The description of custom field "' + old + '" is copied to "' + moved[old] +
              '"; the old one stays for whatever still uses that name.');
          } else if (res === 'queued') {
            // Queued in the page: its store is not writable now, or the write failed.
            self.msg('INFO', 'The description of custom field "' + old + '" will be filed under "' +
              moved[old] + '" when ' + CFBE_NAME + ' can write its store; the old one stays.');
          }
        });
      }, Promise.resolve());
    }).then(null, function (e) {
      self.msg('WARN', 'The descriptions of the renamed custom fields could not be copied: ' +
        (e && e.message ? e.message : String(e)));
    });
  };

  // Re-reads the entity before writing it, rather than editing the copy the scan
  // returned. The scan may be minutes old by the time Apply N Changes is pressed, and a field
  // somebody else has changed in the meantime is one this plugin must not overwrite
  // with a stale string - the occurrence positions are checked against what is there
  // now, and a field that no longer matches is skipped and said out loud.
  Run.prototype.buildUpdate = function (p, ent) {
    var self = this;
    if (ent.typeKey === DESC_KEY) return this.buildDescriptionUpdate(p, ent);
    var spec = ENTITIES[ent.typeKey];
    var fields = (TEXT.cachedFields()[ent.typeKey] || []).map(function (f) { return f.name; });
    return gqlRequest('query ENM_One($id: ID!) { ' + spec.one + '(id: $id) { id ' +
      fields.join(' ') + ' } }', { id: ent.entId }).then(function (data) {
      var live = data[spec.one];
      if (!live) throw new Error('it no longer exists.');
      var who = self.entityLabel(ent.typeKey, ent.entId, ent.entName);
      var input = { id: ent.entId };
      var before = { id: ent.entId };
      var partial = {}, remove = [], oldPartial = {}, oldRemove = [], keys = {};
      var touched = 0, written = {}, cfKinds = {};
      // Only the hits of a slot that is written are done; any other stays to be offered again.
      function wrote(name, slot) { written[name + '\u0000' + slot] = true; }

      Object.keys(ent.fields).forEach(function (name) {
        var f = ent.fields[name];
        if (f.kind === 'cfname' || f.kind === 'cfvalue') { cfKinds[f.kind] = name; return; }
        if (f.kind === 'string') {
          var cur = live[name];
          var pos = f.slots[''].positions;
          if (typeof cur !== 'string' || !self.stillThere(cur, pos, f.slots[''].src)) {
            self.msg('WARN', who + ': ' + name + ' has changed ' +
              'since the scan and is left alone.');
            return;
          }
          before[name] = cur;
          input[name] = replaceMarks(cur, pos);
          touched += pos.length;
          wrote(name, '');
          return;
        }
        if (f.kind === 'list') {
          var arr = (live[name] || []).slice();
          var ok = true;
          Object.keys(f.slots).forEach(function (idx) {
            var i = parseInt(idx, 10);
            var s = arr[i];
            if (typeof s !== 'string' || !self.stillThere(s, f.slots[idx].positions, f.slots[idx].src)) {
              ok = false;
              return;
            }
            arr[i] = replaceMarks(s, f.slots[idx].positions);
          });
          if (!ok) {
            self.msg('WARN', who + ': ' + name + ' has changed ' +
              'since the scan and is left alone.');
            return;
          }
          before[name] = (live[name] || []).slice();
          input[name] = arr;
          Object.keys(f.slots).forEach(function (idx) {
            touched += f.slots[idx].positions.length;
            wrote(name, idx);
          });
          return;
        }
      });
      // The custom-field map. Structural throughout: a key is moved by writing the new
      // one and removing the old, and a value by writing the key again - so nothing
      // here edits JSON as text and a map cannot come out malformed. Values first, so a
      // key both renamed and edited moves with its new value.
      var cf = live.custom_fields || {}, vals = {};
      var cfStale = function (key) {
        self.msg('WARN', who + ': custom field "' + key + '" has changed ' +
          'since the scan and is left alone.');
      };
      var vf = cfKinds.cfvalue && ent.fields[cfKinds.cfvalue];
      if (vf) {
        Object.keys(vf.slots).forEach(function (key) {
          var positions = vf.slots[key].positions;
          var val = cf[key];
          if (self.fieldLocked(key) && key !== self.origin.notesField) {
            self.msg('WARN', who + ': custom field "' + key +
              '" is locked. Its value is left alone.');
            return;
          }
          if (typeof val !== 'string' || !self.stillThere(val, positions, vf.slots[key].src)) { cfStale(key); return; }
          vals[key] = replaceMarks(val, positions);
          oldPartial[key] = val;
          touched += positions.length;
          wrote(cfKinds.cfvalue, key);
        });
      }
      var nf = cfKinds.cfname && ent.fields[cfKinds.cfname];
      if (nf) {
        Object.keys(nf.slots).forEach(function (key) {
          var positions = nf.slots[key].positions;
          if (!hasOwn(cf, key) || !self.stillThere(key, positions)) { cfStale(key); return; }
          var moved = replaceMarks(key, positions);
          if (moved === key) return;
          if (self.fieldLocked(key) || self.fieldLocked(moved)) {
            self.msg('WARN', who + ': custom field "' + key +
              '" is locked, or would become the locked "' + moved + '". Left alone.');
            return;
          }
          if (hasOwn(cf, moved)) {
            self.msg('WARN', who + ': custom field "' + key +
              '" would become "' + moved + '", which it already has. Left alone.');
            return;
          }
          // Two keys renamed to one in this write - "Foo_x" and "foo_x" to "Bar_x" when the
          // case is ignored: the second would overwrite the first's value.
          if (hasOwn(partial, moved)) {
            self.msg('WARN', who + ': custom field "' + key +
              '" would become "' + moved + '", which another field is renamed to in the same ' +
              'write. Left alone.');
            return;
          }
          partial[moved] = hasOwn(vals, key) ? vals[key] : cf[key];
          delete vals[key];
          keys[key] = moved;
          remove.push(key);
          oldPartial[key] = cf[key];
          oldRemove.push(moved);
          touched += positions.length;
          wrote(cfKinds.cfname, key);
        });
      }
      Object.keys(vals).forEach(function (key) { partial[key] = vals[key]; });

      if (Object.keys(partial).length || remove.length) {
        input.custom_fields = { partial: partial };
        if (remove.length) input.custom_fields.remove = remove;
        before.custom_fields = { partial: oldPartial };
        if (oldRemove.length) before.custom_fields.remove = oldRemove;
      }
      if (!touched) return null;
      return { spec: spec, input: input, before: before, count: touched, keys: keys,
        hits: ent.hits.filter(function (h) { return hasOwn(written, slotOf(h)); }) };
    });
  };

  // The same shape as `buildUpdate`, for a store this plugin does not own: re-read the
  // description as it is *now*, check the recorded positions against it, and hand the
  // changed string back to whoever keeps it. The job carries a `write` because that is
  // the only thing about it that differs - the plan, the stale check, the counters, the
  // log line and the undo are the entity path's, unchanged.
  Run.prototype.buildDescriptionUpdate = function (p, ent) {
    var self = this;
    var api = cfbeApi();
    if (!api) {
      this.msg('WARN', CFBE_NAME + ' is no longer available, so its descriptions are ' +
        'left alone.');
      return Promise.resolve(null);
    }
    return api.descriptions().then(function (live) {
      var name = ent.entId;
      var slot = ent.fields.description && ent.fields.description.slots[name];
      var positions = (slot && slot.positions) || [];
      var cur = live[name];
      if (typeof cur !== 'string' || !self.stillThere(cur, positions, slot && slot.src)) {
        self.msg('WARN', 'The description of custom field "' + name + '" has changed ' +
          'since the scan and is left alone.');
        return null;
      }
      var after = {}, before = {};
      after[name] = replaceMarks(cur, positions);
      before[name] = cur;
      // One field per job, so a description that has moved on takes only itself out.
      return {
        spec: ENTITIES[DESC_KEY], input: after, before: before,
        count: positions.length, hits: ent.hits,
        write: function (input) {
          return api.updateDescriptions(input).then(function (res) {
            if (res && res.skipped && res.skipped.length) {
              throw new Error('"' + res.skipped.join('", "') + '" is not a field the ' +
                'description store knows about any more.');
            }
            return res;
          });
        },
      };
    });
  };

  // The text the scan read, and the occurrence positions in it, checked against the string
  // as it is now. Any change to the text counts, not only one that moves an occurrence: a
  // name fixed by hand ("Jane Doe Jr" from "Jane Doe") keeps its positions, and replacing
  // into it again would write "Jane Doe Jr Jr".
  Run.prototype.stillThere = function (text, positions, src) {
    if (src !== undefined && String(text) !== src) return false;
    var raw = String(text);
    var s = this.matchCase ? raw : fold(raw);
    // The same refusal as `occurrences`, restated because this is the gate the *write*
    // goes through: a value that has grown such a character since the scan is one whose
    // recorded positions no longer point at the same characters, so it is treated as
    // changed underneath us - which is exactly what it is.
    if (s.length !== raw.length) return false;
    for (var i = 0; i < positions.length; i++) {
      var m = positions[i];
      if (s.substr(m.pos, m.len) !== (this.matchCase ? m.from : fold(m.from))) return false;
    }
    return true;
  };

  // Every write goes out through here, whether it is one of Stash's own mutations or a
  // sibling's call. `job.write` is what says which, and it is the only fork: a job with
  // no writer of its own is an entity, and an entity is a `<Type>Update`.
  // `op` is the operation name, and it is not decoration: `ENM_Write` and `ENM_Undo` are
  // how a write of this plugin's is told from a replay of one, in a Stash log and in
  // this repo's own suites. The fork stays about *who writes*, not about which of the
  // two this is.
  // Undo History, which ᝯㄝₓ Core keeps: an entity's text rewritten is recorded from
  // the input sent and the one that puts it back. A job with a writer of its own - the
  // custom field descriptions, which live in another plugin's store - is not an entity
  // write, and is left to that store. Library-wide for the replacement and its Undo; a
  // canceled rename is one entity, whose image entry is kept.
  function journalPass(label, one) {
    return coop().journal.pass({ plugin: PLUGIN_SHORT_NAME, label: label, libraryWide: !one });
  }

  function journalJob(pass, job, name, forward, back) {
    if (!pass || job.write || !job.spec || !forward) return;
    pass.add(job.spec.key, forward.id, name || '', forward, back || {});
  }

  // Batched so the log and the counters stay live on a long run, and so a failure is one
  // entity rather than the whole plan.
  Run.prototype.writeAll = function (p, build) {
    var self = this;
    var list = p.entities;
    // What was written in, which is the Replace-with box - not the entity's new name when the box was edited.
    var pass = journalPass(self.batch ? 'Names replaced: ' + plural(self.renames.length, 'rename') + (pendingOwner(self) ? ' by ' + pendingOwner(self) : '')
      : 'Name replaced: "' + (self.oldName || '') + '" to "' + (p.to != null ? p.to : self.newName || '') + '"');

    function batch(i) {
      if (i >= list.length) {
        pass.finish().then(function (line) { if (line) self.msg('INFO', line); });
        return Promise.resolve();
      }
      if (self.lease) self.lease.renew();
      var slice = list.slice(i, i + WRITE_CHUNK);
      return Promise.all(slice.map(function (ent) {
        var what = self.entityLabel(ent.typeKey, ent.entId, ent.entName);
        return build(ent).then(function (job) {
          if (!job) return null;
          return sendJob(job, job.input, 'ENM_Write').then(function () {
            self.written += job.count;
            for (var k in job.keys || {}) if (hasOwn(job.keys, k)) self.movedKeys[k] = job.keys[k];
            // The undo entry carries the writer as well as the values, so replaying it
            // does not have to work out again who owns the thing being put back.
            self.changes.push({ spec: job.spec, input: job.before, write: job.write,
              label: what, run: !job.write ? pass.id : null, hits: job.hits });
            journalJob(pass, job, ent.entName, job.input, job.before);
            job.hits.forEach(function (h) { h.done = true; h.settled = true; });
            self.msg('INFO', what + ': ' + plural(job.count, 'occurrence') + ' replaced.');
            return null;
          });
        }).then(null, function (e) {
          self.failed++;
          self.msg('ERROR', what + ': ' + (e && e.message ? e.message : String(e)));
          return null;
        });
      })).then(function () {
        self.progress(self.progressText());
        return batch(i + WRITE_CHUNK);
      });
    }

    return batch(0);
  };

  // Replays the recorded previous values, newest first, so an entity written twice ends
  // up holding what it had before the first write. A step that fails stays: its change
  // is still in the library, so Undo stays the button to retry it, rather than a fresh
  // Apply N Changes that would replace into text already replaced.
  Run.prototype.undo = function () {
    var self = this;
    var jobs = this.changes.slice().reverse();
    this.setState('undoing');
    this.msg('INFO', 'Putting back what ' + plural(jobs.length, 'entity', 'entities') +
      ' held before.');
    var lease = C.lease(PLUGIN_ID, 'Entity name replacement (undo)');
    var undone = 0;
    var failed = 0;
    var left = [];
    var pass = journalPass('Name replacement, undone');

    function step(i) {
      if (i >= jobs.length) {
        pass.finish().then(function (line) { if (line) self.msg('INFO', line); });
        return Promise.resolve();
      }
      lease.renew();
      var job = jobs[i];
      return sendJob(job, job.input, 'ENM_Undo')
        .then(function () {
          undone++;
          // Recorded from the replacement's own run in the history, reversed.
          if (job.run && job.spec) pass.reverse(job.run, job.spec.key, job.input.id);
        }, function (e) {
          failed++;
          left.push(job);
          self.msg('ERROR', job.label + ': ' + (e && e.message ? e.message : String(e)));
        }).then(function () { return step(i + 1); });
    }

    step(0).then(function () {
      lease.release();
      jobs.forEach(function (j) {
        if (left.indexOf(j) === -1) (j.hits || []).forEach(function (h) { h.done = false; h.settled = true; });
      });
      self.changes = left.reverse();
      if (!left.length) self.written = 0;
      self.setState('listing');
      self.renderHits();
      self.settledDrawn();
      self.msg(failed ? 'WARN' : 'INFO', 'Undone: ' + plural(undone, 'entity', 'entities') + ' put back' +
        (failed ? ', ' + plural(failed, 'failure') + ' still holding the replacement - Undo again to retry' : '') + '.');
    });
  };

  // Cancel: put the entity back to the name it had when this dialog opened, and close.
  // The one control here that writes with no plan in front of it, and it is allowed to
  // because the write is the *reversal* of one the user just made by hand - there is
  // nothing to review that they did not type themselves a moment ago.
  Run.prototype.cancelRename = function () {
    var self = this;
    this.setState('reverting');
    this.msg('INFO', 'Putting "' + this.newName + '" back to "' + this.oldName + '".');
    var lease = C.lease(PLUGIN_ID, 'Entity rename (cancel)');
    // Re-read immediately before writing, like every other write here: a name that has
    // moved again since this dialog opened is not this dialog's to put back, and saying
    // so beats writing over somebody else's edit.
    currentName(this.spec, this.id).then(function (now) {
      if (now !== self.newName) {
        throw new Error(now === null ? 'it could not be read back now'
          : 'it is now named "' + now + '", which is not what this dialog saw');
      }
      var input = { id: self.id };
      input[self.spec.nameField] = self.oldName;
      // The entity decides whether this landed, never the response: a mutation can come
      // back 200 carrying `errors`, and a request that rejects can still have been
      // applied. Reporting "not reverted" over a name that is already back would leave
      // the dialog describing a library it no longer matches, with no reload to show it.
      // So the write's own error is carried along and only used if the read agrees.
      return sendJob({ spec: self.spec }, input, 'ENM_Cancel')
        .then(function () {
          var pass = journalPass('Rename canceled', true);
          var back = { id: self.id };
          back[self.spec.nameField] = self.newName;
          journalJob(pass, { spec: self.spec }, self.oldName, input, back);
          pass.finish();
          return null;
        }, function (err) { return err; })
        .then(function (err) {
          return currentName(self.spec, self.id).then(function (after) {
            if (after === self.oldName) return null;
            throw err || new Error(after === null
              ? 'it could not be read back afterwards'
              : 'it is still named "' + after + '"');
          });
        });
    }).then(function () {
      lease.release();
      var waiting = _queue.length;
      self.close();
      // The page behind the dialog is React holding the name the user just saved, and
      // nothing this plugin can reach re-renders it - the form's state is not ours and
      // the entity was changed from outside Stash's own UI. So the reload is the whole
      // of the answer: it is what the user would press F5 for - except while renames wait
      // behind this dialog, which a reload would drop unasked. The next one says so instead.
      if (waiting) {
        if (_active) _active.msg('INFO', 'The page behind still shows "' + self.newName + '", which the Cancel put back to "' +
          self.oldName + '", until it is reloaded. Press F5 once the renames waiting here are done; a reload now would drop them.');
        return;
      }
      if (window.location && window.location.reload) window.location.reload();
    }, function (e) {
      lease.release();
      self.setState('listing');
      self.msg('ERROR', 'The rename was not reverted: ' +
        (e && e.message ? e.message : String(e)) + '.');
    });
  };

  // ── Escape ────────────────────────────────────────────────────────────────
  //
  // Core's `wireEscape`, with this dialog's own `pick`. Escape acts through a footer exit
  // that is actually showing and enabled, never by calling `close()` itself: the footer is
  // the dialog's own statement of what it will let you do right now, so the key can never
  // reach a button that is hidden or disabled - and in particular does nothing mid-write.
  // `closeBtn` and never `cancelBtn`, which is where this differs from Core's default pick:
  // the siblings' Cancel abandons a plan, and this one writes. A key press must not reach a
  // control that changes the library.
  // Not while the dialog is hidden: a handed-over rename scans unseen, and an Escape meant for
  // Stash's own edit dialog must not end it.
  function escapeButton(run) {
    var b = run.closeBtn;
    return b && !b.disabled && !hasClass(b, 'enm-hidden') && !hasClass(run.backdrop, 'enm-hidden') ? b : null;
  }

  // The same scan from the start: every count, filter, tick and message goes, and the
  // renamed entity's save is read as it was, so its own edits still are not listed.
  Run.prototype.rescan = function () {
    if (this.state !== 'listing' || this.changes.length) return;
    // The renamed entity read live from here on, not as the save left it: a mention typed on it by
    // hand since, or taken off, is what a rescan is for. Its own name and its batch stay excluded.
    // The save and the snapshot stay, so its own edits are still not listed (`scanEntity`'s `live`).
    if (this.origin.pending) this.origin.pending.live = true;
    this.hits = [];
    this.typeOn = {};
    this.attrOn = {};
    this.written = this.failed = this.skipped = this.scanned = 0;
    this.scannedPer = {};
    this.totals = {};
    this.types = [];
    this.stopped = false;
    this.descriptionsRead = null;
    this.folds = [];
    this.leftOut = {};
    this.noteEl.textContent = '';
    while (this.logEl.firstChild) this.logEl.removeChild(this.logEl.firstChild);
    this.drawn = 0;
    this.listEl = null;
    this.logText = [];
    this.logDropped = 0;
    this.rescanned = true;
    this.caseBox.checked = this.matchCase;
    // The two Offer to Update switches read again: the log's "turn them on and Rescan" is meant.
    var self = this;
    loadSettings(true).then(function (st) { self.settings = st; self.origin.leaveOut = leaveOutOf(st); }, function () {})
      .then(function () { if (!self.closed) self.begin(); });
  };

  // ── Closing throws away a listing that cannot be got back ─────────────────
  //
  // The scan runs off a rename that has already happened, so once this dialog is gone
  // there is no way to ask for the same listing again - the old name is only known
  // because the plugin saw it go. A stray Escape over a hundred found occurrences is
  // therefore unrecoverable, which is what earns a confirm on a button that is
  // otherwise the harmless one.
  //
  // The first press arms and counts down rather than closing; a second press while it
  // is armed closes. Nothing to dismiss and nothing to undo if the user simply walks
  // away - the countdown disarms itself. Only when something was found: an empty
  // listing is nothing to lose.
  Run.prototype.requestClose = function () {
    // Nothing found is nothing to lose, and neither is a listing that has been *acted
    // on*: after Apply N Changes the replacements are in the library and the listing has done
    // its job. `changes` is exactly that fact - Apply N Changes fills it and Undo empties it -
    // so an undone run is guarded again, which is right, because it is back to being a
    // listing nobody has used.
    if (this.clearToClose() || this._armed || !C.asks('leave')) { this.close(); return; }   // Core's Ask Twice: Leaving With Unsaved Changes
    var self = this;
    var left = CLOSE_CONFIRM_SECONDS;
    this._armed = true;
    this._closeLabel = this.closeBtn.textContent;
    this.closeBtn.title = 'Some cross-references might be lost. Copy Log just in case.';
    var tick = function () {
      self.closeBtn.textContent = 'Are you sure? (' + left + ')';
      if (left-- <= 0) self.disarmClose();
    };
    tick();
    this._armTimer = setInterval(tick, 1000);
  };

  Run.prototype.disarmClose = function () {
    if (this._armTimer) clearInterval(this._armTimer);
    this._armTimer = null;
    if (!this._armed) return;
    this._armed = false;
    this.closeBtn.textContent = this._closeLabel || 'Close';
    this.closeBtn.title = '';
  };

  Run.prototype.close = function () {
    // However it closes. A failed write leaves the switch on, so the dialog comes back next time.
    if (this.dsa) this.dsa.apply().then(null, function (e) {
      enm('[enm] Don\'t show this again was not saved: ' + (e && e.message ? e.message : e));
    });
    this.closed = true;   // also what ends a scan still running
    unwireEscape(this);
    if (this._armTimer) clearInterval(this._armTimer);
    this._armTimer = null;
    this.spin(false);
    if (this.backdrop && this.backdrop.parentNode) {
      this.backdrop.parentNode.removeChild(this.backdrop);
    }
    _active = null;
    // Ticked, the renames of yours waiting behind this dialog open nothing either; a handed-over one still does.
    if (this.dsa && this.dsa.checked()) {
      var kept = _queue.filter(function (args) { return args[5] && args[5].handed; });
      if (kept.length < _queue.length) trace(plural(_queue.length - kept.length, 'waiting rename') + ' dropped: Don\'t show this again was ticked.');
      _queue = kept;
    }
    var next = _queue.shift();
    if (next) openRun.apply(null, next);
  };

  // ── Noticing a rename ─────────────────────────────────────────────────────
  //
  // Stash's edit forms post one `<type>Update` mutation carrying the whole form, name
  // field included - so a rename is not distinguishable from any other save by looking
  // at the request. What distinguishes it is the name the entity had a moment earlier,
  // and the only reliable way to have that is to ask before the write lands: the
  // wrapper reads the current name, *then* passes the request through. One small query
  // in front of a save the user has just pressed, and it is exact where a cache of names
  // seen earlier would be a guess about which page they came from.
  //
  // The wrap is registered on the shared object rather than as a local flag: this file
  // can be evaluated twice - a reload of plugins in a tab that already had it - and a
  // second wrap would double every request.
  // **One wrapper ever, delegating to the newest script that loaded.**
  //
  // A flag that simply says "already wrapped" latches: Stash's Reload plugins re-injects
  // the script into a page that is not reloading, so the new evaluation announces its
  // version in the console, finds the flag set, and installs nothing - leaving the
  // *previous* release's closure in charge of every rename while the banner says otherwise.
  // That is indistinguishable from a plugin that has stopped working, and it is the one
  // failure mode a version banner cannot warn about, because the banner is printed by the
  // half that is not running.
  //
  // So the handler lives on the shared object and the wrapper only forwards to it. The
  // newest evaluation overwrites the handler; nothing installs a second wrapper.
  function installRenameWatch() {
    var ns = window.__GTTx__;
    if (!ns || typeof ns !== 'object') ns = window.__GTTx__ = {};
    ns.enmHandle = handle;
    if (ns.enmFetchWrap || !ORIG_FETCH || !window.fetch) return;
    ns.enmFetchWrap = true;
    var orig = window.fetch.bind(window);
    _ourFetch = window.fetch = function (input, init) {
      var fn = ns.enmHandle;
      return fn ? fn(orig, input, init) : orig(input, init);
    };
  }

  // The wrapper this plugin put on the page, so `status()` can say whether it is still
  // the outermost one - which is normal and harmless when a sibling has wrapped since.
  var _ourFetch = null;

  // The operations in one request. A GraphQL POST is normally one object, but the
  // transport permits an **array** of them - a client that batches sends several
  // operations in one body - and a rename batched with whatever else the page happened to
  // be doing would otherwise go unseen, which from the outside reads as "it works on some
  // of them and not others".
  function operations(init) {
    _stats.fetches++;
    if (!init || typeof init.body !== 'string') {
      // Not an error: most requests a page makes are not this. Worth one line under the
      // button-visibility log, because `fetch(new Request(...))` carries its body on the request
      // rather than on `init`, and that is where it would show up.
      gate.once('body', 'a request went past with no readable body on init; if renames are ' +
        'not being noticed at all, this is why.');
      return [];
    }
    _stats.readable++;
    var parsed;
    try { parsed = JSON.parse(init.body); } catch (e) { return []; }
    if (!parsed) return [];
    var ops = Array.isArray(parsed) ? parsed : [parsed];
    if (ops.length && typeof ops[0].query === 'string') _stats.graphql++;
    return ops;
  }

  // The rename this request is about, or null. Deliberately narrow: one of the seven
  // update mutations, an `input` carrying an id, and a name field that is actually
  // present in it. Everything else - a bulk update, a merge, a scrape - is somebody
  // else's business.
  function renameOf(init) {
    var ops = operations(init);
    for (var i = 0; i < ops.length; i++) {
      var hit = renameOfOne(ops[i]);
      if (hit) return hit;
    }
    return null;
  }

  // Names, never values. A diagnostic that printed what the user typed would be one they
  // could not paste into a bug report.
  function keysOf(obj) {
    if (!obj || typeof obj !== 'object') return '';
    var out = [];
    for (var k in obj) if (hasOwn(obj, k)) out.push(k);
    return out.join(', ');
  }

  var GO_SPACE = /^[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+|[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+$/g;
  function renameOfOne(body) {
    if (!body || typeof body.query !== 'string') return null;
    for (var name in BY_MUTATION) {
      if (!hasOwn(BY_MUTATION, name)) continue;
      // The mutation name as it appears in the selection set, not merely anywhere in the
      // document: `sceneUpdate` is a substring of nothing else here, but `groupUpdate`
      // would match a document that only mentions it in a comment.
      if (body.query.indexOf(name + '(') === -1) continue;
      var spec = BY_MUTATION[name];
      var input = (body.variables || {}).input;
      if (!input || input.id == null) {
        // The variable *names* only - never their values, which are the user's data. What
        // this has to distinguish is a client that puts the entity in `variables.input`
        // from one that names it something else or writes it into the query text.
        trace(spec.mutation + ' posted with no id in variables.input. Variables carried: [' +
          keysOf(body.variables) + '].');
        return null;
      }
      var to = input[spec.nameField];
      if (typeof to !== 'string') {
        trace(spec.mutation + ' for ' + spec.label + ' [' + input.id + '] carries no ' +
          spec.nameField + '. Input carried: [' + keysOf(input) + '].');
        return null;
      }
      _stats.matched++;
      // The name as Stash saves it: trimmed by Go's strings.TrimSpace (internal/api/changeset_translator.go:113), whose
      // spaces count U+0085 and not U+FEFF - JavaScript's trim() the other way round (review 2026-11-02, check 3).
      return { spec: spec, id: String(input.id), to: to.replace(GO_SPACE, ''), input: input };
    }
    return null;
  }

  function currentName(spec, id) {
    return gqlRequest('query ENM_Name($id: ID!) { ' + spec.one + '(id: $id) { id ' +
      spec.nameField + ' } }', { id: id })
      .then(function (data) {
        var e = data[spec.one];
        return e ? e[spec.nameField] : null;
      }, function () { return null; });
  }

  // The entity as it was a moment before the save: its name, and every searchable field,
  // which is the stale version the save's pending changes are read against in
  // `scanEntity`. The name alone when the shapes cannot be read, so a rename is still
  // seen; null when the entity cannot be read at all.
  function snapshotBefore(spec, id) {
    function nameOnly() {
      return currentName(spec, id).then(function (name) {
        if (name == null) return null;
        var e = { _nameOnly: true };
        e[spec.nameField] = name;
        return e;
      });
    }
    return describeFields().then(function (shapes) {
      var sel = ['id', spec.nameField];
      (shapes[spec.key] || []).forEach(function (f) {
        if (sel.indexOf(f.name) === -1) sel.push(f.name);
      });
      // A field the shapes named that the query then refuses is the same case as shapes
      // that could not be read: the name alone still sees the rename.
      return gqlRequest('query ENM_Before($id: ID!) { ' + spec.one + '(id: $id) { ' +
        sel.join(' ') + ' } }', { id: id })
        .then(function (data) { return data[spec.one] || null; }, nameOnly);
    }, nameOnly).then(null, function () { return null; });
  }

  // A rename to offer: one a save of the user's made, or one a sibling handed over. The lease
  // that stands this plugin down is `handle`'s to decide, before any read: one already held
  // when the mutation was posted - a bulk run - never one sampled after the response, which a
  // sibling reacting to this very save (NormalizeParentTags' auto-prune, MergePerformerTagsToScenes'
  // auto-merge) takes in the same instant and would read as a bulk run.
  function onRename(spec, id, from, to, pending) {
    trace(spec.label + ' [' + id + '] renamed "' + from + '" to "' + to + '"; opening.');
    loadSettings(true).then(function (s) {
      // The switch is for the dialog a save of yours opens. A rename handed over by a sibling's
      // task is offered whatever it says: that task's log has already promised the dialog.
      if (!s.a0OfferAfterRename && !(pending && pending.handed)) {
        trace(spec.label + ' [' + id + ']: Offer to Update Mentions After a Rename is off; no dialog.');
        return;
      }
      openRun(spec, id, from, to, s, pending);
    }, function () { openRun(spec, id, from, to, DEFAULTS, pending); });
  }

  // **Nothing here reads the response body, and that is a decision paid for in the
  // field.** It used to: `resp.clone().json()`, checking for GraphQL errors before
  // reacting. On a page carrying five of these plugins - each with its own `fetch`
  // wrapper, each cloning and reading the same response - that `json()` rejected on a
  // real `tagUpdate`, and the only symptom was a dialog that did not open. The cause was
  // never pinned down, and pinning it down would have bought a fix good until the sixth
  // plugin.
  //
  // So the question "did the write land" is asked of the *server* instead: one more by-id
  // read, and the entity either carries the new name or it does not. That is both cheaper
  // to reason about and strictly more accurate - a mutation can return 200 with errors, or
  // succeed in part, and what this plugin needs to know is whether the old name is now
  // gone.
  //
  // **The general rule: a response body is shared, and a plugin that reads it is one of an
  // unknown number doing so.** Anything that can be re-read from the server should be.
  function handle(orig, input, init) {
    // This plugin's own reads and writes, marked rather than inferred. On a page where the
    // script has been re-evaluated, `ORIG_FETCH` is the delegating wrapper above, so an
    // `ENM_Write` carrying a replaced title would otherwise come back through here and be
    // read as a user's rename. A property on the init object; `fetch` ignores what it does
    // not know.
    if (init && init.__enm) return orig(input, init);
    {
      var rename = renameOf(init);
      if (!rename) return orig(input, init);
      // Sampled here, before the write goes out - see `onRename`.
      var held = foreignLease(PLUGIN_ID);
      trace(rename.spec.mutation + ' for ' + rename.spec.label + ' [' + rename.id +
        '] posts ' + rename.spec.nameField + ' as "' + rename.to + '"' +
        (held ? '; ' + held.owner + ' already holds a lease (' + held.label + ')' : '') + '.');
      // A bulk run already holding its lease: no dialog opens for its renames, so nothing is read for one either - the
      // name before and after made each rename of a sibling's Apply three requests (review 2026-11-02).
      if (held) {
        enm('[enm] ' + rename.spec.label + ' [' + rename.id + '] renamed while ' + held.owner +
          ' holds a lease (' + held.label + '); standing down.');
        return orig(input, init);
      }
      var before = null, stale = null;
      return snapshotBefore(rename.spec, rename.id).then(function (snap) {
        stale = snap;
        before = snap ? snap[rename.spec.nameField] : null;
        return orig(input, init);
      }).then(function (resp) {
        // Only after the write is known to have landed, and only if the name actually
        // moved: Stash's edit form posts the name on every save, unchanged or not.
        if (!before) {
          trace(rename.spec.label + ' [' + rename.id + ']: its name could not be read ' +
            'before the write, so there is no old name to look for.');
          return resp;
        }
        if (before === rename.to) {
          trace(rename.spec.label + ' [' + rename.id + ']: saved as "' + rename.to +
            '", which is what it was already called. Not a rename.');
          return resp;
        }
        if (!resp || !resp.ok) {
          trace(rename.spec.label + ' [' + rename.id + ']: the save did not come back as a ' +
            'success (' + (resp ? 'status ' + resp.status : 'no response') + ').');
          return resp;
        }
        // **The response body is deliberately not read.** See the note above `handle`.
        // One more by-id query instead: if the entity is now called what was posted, the
        // rename landed - which is the thing actually being asked, rather than the
        // absence of a GraphQL error in a body several plugins may all be cloning at once.
        currentName(rename.spec, rename.id).then(function (now) {
          if (now === rename.to) {
            onRename(rename.spec, rename.id, before, rename.to, { input: rename.input, stale: stale });
            return;
          }
          trace(rename.spec.label + ' [' + rename.id + ']: the save came back but it is ' +
            (now == null ? 'no longer readable' : 'still called "' + now + '"') +
            ', so nothing was renamed.');
        });
        return resp;
      });
    }
  }

  // ── The settings page ─────────────────────────────────────────────────────
  //
  // Core's shared treatment: the description split with the rest behind **Show more**, a
  // labeled README link under it, the per-setting hover box, and the stale-script banner.
  // The group is found from the `plugin-<id>-<key>` ids over `DEFAULTS`, the heading the
  // fallback.
  var page = C.settingsPage({
    id: PLUGIN_ID, name: PLUGIN_NAME, shortName: PLUGIN_SHORT_NAME, version: PLUGIN_VERSION,
    prefix: 'enm', keys: Object.keys(DEFAULTS), tasks: [], readmeUrl: README_URL,
    readmeLabel: 'GTTx-EntityNameMaintainer/README.md', injectStyle: injectStyle,
  });

  function settingsTick() {
    var group = page.group();
    page.decorate(group);
    // The offer opens a dialog by itself on a save: its heading in Core's highlight level.
    if (group) C.levelRow(C.settingRow(PLUGIN_ID, 'a0OfferAfterRename'), true);
  }

  // ── ⇆ on an alias: the alias and the name swapped in the Edit form ─────────
  //
  // The user, 2026-11-16: "Can you add a button to swap the an alias with the name on entities that support it?", then "Go ahead". A
  // performer's, studio's or tag's Edit form - Stash's alias list (`StringListInput`) - each row's ⇆ before Stash's own remove button;
  // a group's aliases are one free text box, so none there. The alias put in the Name box and the name in that alias's box through
  // Core's `putValue`, as typing would, as ATS's ⇆ puts an alternate title in the Title box. Nothing is written until Save, whose
  // rename this plugin then follows as any other (`installRenameWatch`), leaving the alias now holding the old name alone.
  var SWAP_FORMS = [{ form: '#performer-edit', field: 'alias_list' }, { form: '#studio-edit', field: 'aliases' }, { form: '#tag-edit', field: 'aliases' }];
  var SWAP_TIP = '# Swap with the name\nThis alias becomes the name, and the name takes its place among the aliases.\n---\nWritten when you press ' +
    '**Save** - and then, as after any rename, this plugin offers to update where the old name is written.';
  function swapBoxes(b) {
    var a = b.closest('.input-group'), form = b.closest('form'), n = form && form.querySelectorAll('[data-field="name"] input')[0];
    return { alias: a && a.querySelector('input'), name: n || null };
  }
  // Why the ⇆ is off, '' when it is live - read again on a click.
  function swapOff(x) {
    return !x.alias || !x.name ? 'this row or the Name box is not found' : !trim(x.alias.value) ? 'this alias box is empty' : !trim(x.name.value) ? 'the Name box is empty' : '';
  }
  function swapState(b) {
    var why = swapOff(swapBoxes(b)), tip = why ? SWAP_TIP.replace('\n---\n', '\n---\nOff while ' + why + '.\n') : SWAP_TIP;
    if (b.disabled !== !!why) b.disabled = !!why;
    if (b.getAttribute('title') !== tip) b.setAttribute('title', tip);
  }
  function swapButton() {
    var b = button('\u21C6', 'enm-alias-swap');
    b.setAttribute('aria-label', 'Make this alias the name');
    b.addEventListener('click', function (ev) {
      ev.preventDefault();
      var x = swapBoxes(b), name;
      if (swapOff(x)) return;
      name = x.name.value;
      C.putValue(x.name, x.alias.value);
      C.putValue(x.alias, name);
      C.updated(x.name);
      C.updated(x.alias);
    });
    return b;
  }
  // What is typed in the form turns each ⇆ on or off at once, not at the next tick - one listener a form.
  function swapWatch(form) {
    if (!form || form._enmSwap) return;
    form._enmSwap = true;
    form.addEventListener('input', function () {
      var all = document.querySelectorAll('.enm-alias-swap');
      for (var j = 0; j < all.length; j++) swapState(all[j]);
    });
  }
  function swapTick() {
    SWAP_FORMS.forEach(function (f) {
      var form = document.querySelectorAll(f.form)[0], rows = form ? form.querySelectorAll('[data-field="' + f.field + '"] .input-group') : [];
      for (var i = 0; i < rows.length; i++) {
        var row = rows[i], b = row.querySelector('.enm-alias-swap');
        if (!b) {
          b = swapButton();
          var bin = row.querySelectorAll('.btn-danger')[0];
          if (bin && bin.parentNode) bin.parentNode.insertBefore(b, bin); else row.appendChild(b);
          swapWatch(form);
        }
        swapState(b);
      }
    });
  }

  // ── Ticking ───────────────────────────────────────────────────────────────
  //
  // Core's shared page tick (`pageTick`), on its timer and on a page change: the settings
  // page is decoration in a panel and the ⇆ a button on a form, neither something that has
  // to land before the user can click it. The navigation hooks run beside it.
  function tick() {
    try { settingsTick(); } catch (e) { console.error('[enm] settings tick failed', e); }
    try { swapTick(); } catch (e) { console.error('[enm] alias swap tick failed', e); }
  }

  if (window.addEventListener) {
    window.addEventListener('load', function () { tick(); });
    window.addEventListener('popstate', function () { setTimeout(tick, 300); });
  }
  C.pageTick(tick);
  tick();
  installRenameWatch();

  // Everything a "why did nothing happen" report needs, in one line the user can paste:
  // `__GTTx__.enm.status()`. It reads back the trace kept above, so it answers about
  // renames that have *already* been made rather than only about the next one - and the
  // counters answer the question that comes before all the others, which is whether this
  // plugin is seeing the page's requests at all. A zero there means the hook is bypassed
  // and nothing about tags or names is relevant.
  function status() {
    var c = coop();
    var lines = [PLUGIN_NAME + ' ' + PLUGIN_VERSION];
    lines.push('fetch hook: ' + (window.__GTTx__.enmFetchWrap ? 'installed' : 'NOT INSTALLED') +
      (_ourFetch && window.fetch !== _ourFetch
        ? ', another plugin has wrapped since (normal - we are still in the chain)' : '') +
      (window.__GTTx__.enmHandle === handle ? '' : ', but a DIFFERENT evaluation of this ' +
        'script owns the handler'));
    lines.push('requests seen: ' + _stats.fetches + '  ·  with a readable body: ' +
      _stats.readable + '  ·  GraphQL: ' + _stats.graphql + '  ·  renames matched: ' +
      _stats.matched);
    lines.push('dialog open: ' + (_active ? 'yes' : 'no'));
    lines.push('renames waiting for the open dialog to close: ' + _queue.length);
    lines.push('leases held now: ' + (c.leases.map(function (l) {
      return l.owner + ' (' + l.label + ')';
    }).join(', ') || 'none'));
    lines.push(_trace.length ? 'last ' + plural(_trace.length, 'decision') + ', oldest first:'
      : 'no save has looked like a rename yet.');
    _trace.forEach(function (t) { lines.push('  ' + t); });
    var text = lines.join('\n');
    if (typeof console !== 'undefined' && console.log) console.log(text);
    return text;
  }

  // What this plugin exposes for its own suites, and `status()` for a report: there is no page
  // state a test can drive it through, since the trigger is a mutation someone else posts.
  // Under `__GTTx__` rather than on `window`, like everything else shared here.
  window.__GTTx__.enm = {
    occurrences: occurrences,
    replaceMarks: replaceMarks,
    nameIndex: nameIndex,
    findNames: findNames,
    context: context,
    scanEntity: scanEntity,
    renameOf: renameOf,
    status: status,
    dialog: function () { return _active; },
  };
}());
