// Scene Filename Manager
//
// Requires Stash 0.31.0 or newer: a scene's `custom_fields` is where the original
// filename is kept.
//
// A file's name is metadata nothing else in Stash remembers: rename the file - by hand,
// by a renamer plugin, by a scraper-driven tidy-up - and the old name is gone. This
// plugin keeps a copy of a scene's filenames in one custom field per scene, and puts
// them back on request.
//
// Three Settings → Tasks entries, one dialog:
//
//   - **Archive** writes each file's name, without its extension, into the field
//     wherever a file's name is not there yet, as JSON by file id. It never overwrites
//     a name, and deleting the field by hand is how a scene is re-archived under its
//     current names.
//   - **Restore** renames each file the field names back to its archived name, keeping
//     the file's current extension.
//   - **Rename** gives files the name the rename template builds from the scene's
//     metadata, archiving first; the template has its own editor on the settings page.
//
// All list what they would touch before anything is written, and Undo reverses what
// the dialog wrote while it stays open. The design notes are in AGENTS.md and NOTES.md
// next to this file.
(function () {
  'use strict';

  // ── The shared blocks, from ᝯㄝₓ Core ─────────────────────────────────────
  //
  // `ui: requires:` in the .yml is topologically sorted by Stash and `useScript` sets
  // `async = false`, so Core has finished running before this line - when it is present.
  var C = (window.__GTTx__ || {}).core;
  // The Core floor, ᝯㄝₓ Core 6.61.6 or newer, told by the newest export it binds (`pressTwice`, a button that asks twice).
  // Below it nothing else in this file can run, and no shared code is left to say so.
  if (!C || typeof C.pressTwice !== 'function') {
    var NAME = 'ᝯㄝₓ Scene Filename Manager', NO_CORE = NAME + ' cannot start: it needs ᝯㄝₓ Core 6.61.6 or newer, installed and '
      + 'enabled. Install or update it from the same source and reload the page.';
    if (window.console && console.error) console.error('[sfm] ' + NO_CORE);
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
  var idCut = C.idCut || function (t) { return t; }, idMarks = C.idMarks || function (n) { return n; };
  // Every plugin's settings through Core's one shared read.
  // Shared with every ᝯㄝₓ plugin, from Core.
  var trim = C.trim, button = C.button;
  var pluginConfig = C.pluginConfig;
  var showDefaults = C.showDefaults, coop = C.coop, plural = C.plural, el = C.el,
    hasOwn = C.hasOwn, gqlRequest = C.gqlRequest, coreSettingRow = C.settingRow, linkTarget = C.linkTarget,
    entityTip = C.entityTip, copyToClipboard = C.copyToClipboard, saveLogFile = C.saveLogFile, keepLog = C.keepLog, droppedLine = C.droppedLine,
    holdWidth = C.holdWidth, fieldLocks = C.fieldLocks, settle = C.settle,
    staleReloadButton = C.staleReloadButton, paintButton = C.paintButton, foreignLease = C.foreignLease,
    wireEscape = C.wireEscape, unwireEscape = C.unwireEscape;

  // How many lines a dialog draws at once: Core's Lines Drawn at Once, read where it is used.
  var linesDrawn = C.linesDrawn;
  var PLUGIN_ID = 'SceneFilenameManager';
  // The settings that name tags, which a tag rename made by a sibling plugin follows, and nothing else of ours (Core's
  // `tagSettings`; the user, 2026-11-03, review 2026-11-02 #57).
  C.tagSettings(PLUGIN_ID, { names: function (key) { return key === 'b1RenameTemplate'; },
    follow: function (key, value, renamed) { return templateTagsRenamed(value, renamed); } });
  // Byte-identical to the `.yml`: Core's `settingsPage` and `ownTaskName` find this
  // plugin's settings group and task buttons by it.
  var PLUGIN_NAME = 'ᝯㄝₓ Scene Filename Manager';
  var PLUGIN_SHORT_NAME = PLUGIN_NAME;
  // The one version that proves which code is running; the settings page reads the
  // manifest, which can be newer than the script this browser cached.
  var PLUGIN_VERSION = '4.0.0';

  function sfm(message) {
    if (typeof console !== 'undefined' && (console.info || console.log)) {
      (console.info || console.log).call(console, message);
    }
  }

  sfm('[sfm] SceneFilenameManager.js ' + PLUGIN_VERSION + ' loaded. This is the running ' +
    'script\'s own version - the settings page reads the manifest instead, which can be ' +
    'newer than the script your browser has cached.');

  var README_URL = 'https://github.com/gregttx/GTTxStashPluginsRelease/blob/main/GTTx-SceneFilenameManager/README.md';
  var STYLE_ID = 'sfm-style';

  // Orange: both tasks write.
  var PLUGIN_BTN_VARIANT = 'btn-warning';

  var READ_PAGE = 500;          // scenes per page of the scan
  var SETTINGS_TTL_MS = 10000;
  var LEASE_TTL_MS = 60000;

  // The field's name when the setting is empty. Written into the setting the first time
  // the plugin loads (`seedDefaults`), because Stash has no default for a plugin
  // setting and an empty box would not say which field to look for.
  var FIELD_DEFAULT = 'ᱜ╦╦🞮_Original_Filename';

  // The rename template's default and the performer cap's, seeded the same way.
  var TEMPLATE_DEFAULT = '{[|studio|] }{|basetitle|}{|!basetitle|{|origfilename|}}{ (|year|)}' +
    '{ |variantpostfix|}{ [|performers|]}{ by |director|}{ |autoindex2|}';
  var MAX_PERFORMERS_DEFAULT = 3;
  // The whole name, extension included, in UTF-8 bytes: what ext4, Btrfs and ZFS count,
  // and never more than NTFS's UTF-16 units. 60 to 255; 140 fits an eCryptfs folder.
  var NAME_BYTES_DEFAULT = 200;
  var NAME_BYTES_MIN = 60;
  var NAME_BYTES_MAX = 255;
  // The folder's path, a separator and the name, in UTF-16 units as Windows counts
  // them. 0 checks nothing; 259 is Windows' limit without long paths turned on. Auto,
  // the default, picks one from the operating systems it can see (`autoPath`).
  var PATH_MIN = 100;
  var PATH_AUTO = 'Auto';
  var PATH_WINDOWS = 259, PATH_MAC = 1023, PATH_LINUX = 4095;

  // ── Filenames ─────────────────────────────────────────────────────────────
  //
  // The extension is the part after the last dot, where it is one. Stash scans a file by that
  // part, so one in Stash's video extensions is the extension whatever its characters (".264"),
  // as Stash reads it. Any other is one when it is one to five letters and digits, a letter among
  // them, after a name that does not start with the dot: `.hidden` has no extension, and a name
  // with no extension takes none from "v1.5" or "Vol. 2" (review 2026-11-02).
  // shortcut: "take.final" still reads ".final" as one; read the file's format instead if that ever shows.
  var EXT_RE = /^(.+)(\.(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{1,5})$/;
  // Stash's video extensions, lower-case, as each run read them at its start (`readExtensions`).
  var videoExts = {};
  function extOf(basename) {
    var b = String(basename || ''), dot = b.lastIndexOf('.');
    if (dot !== -1 && hasOwn(videoExts, b.slice(dot + 1).toLowerCase())) return b.slice(dot);
    var m = EXT_RE.exec(b);
    return m ? m[2] : '';
  }

  function stemOf(basename) {
    var b = String(basename || '');
    return b.slice(0, b.length - extOf(b).length);
  }

  // A run that cannot read them stops: without them a rename could drop an extension Stash scans by.
  function readExtensions() {
    return gqlRequest('query SFMVideoExtensions { configuration { general { videoExtensions } } }', null)
      .then(function (d) {
        var list = d && d.configuration && d.configuration.general && d.configuration.general.videoExtensions;
        if (!Array.isArray(list)) throw new Error('Stash gave no list');
        videoExts = {};
        list.forEach(function (e) { videoExts[String(e).toLowerCase()] = true; });
      }).then(null, function (e) {
        throw new Error('Stash\'s video extensions could not be read (' + (e && e.message ? e.message : e) +
          '), and without them a new name could leave out a file\'s extension.');
      });
  }

  // What an archived value may not be renamed to: nothing at all, a path, or the two
  // names a folder reserves. The field is the user's to edit, so this is a trust boundary.
  function badStem(v) {
    if (!trim(v)) return 'it is empty';
    if (/[\/\\]/.test(v)) return 'it contains a path separator';
    if (v === '.' || v === '..') return 'it names a folder';
    return null;
  }

  function primaryFile(scene) {
    return (scene && scene.files && scene.files[0]) || null;
  }

  function sceneName(scene) {
    var f = primaryFile(scene);
    return trim(scene.title) || (f && f.basename) || 'Scene ' + scene.id;
  }

  // ── Settings ──────────────────────────────────────────────────────────────
  //
  // A key is the storage key: renaming one silently resets it for every install.
  var DEFAULTS = {
    a1FilenameField: '',
    b1RenameTemplate: '',
    b2MaxPerformers: '',
    b3PerformersAlphabetical: '',
    b4MaxNameBytes: '',
    b5MaxPathLength: '',
  };
  // Every setting's default, for Core's Reset to Default Settings.
  C.settingDefaults(PLUGIN_ID, function () { return DEFAULTS; });

  var SEED_DEFAULTS = {
    a1FilenameField: FIELD_DEFAULT,
    b1RenameTemplate: TEMPLATE_DEFAULT,
    b2MaxPerformers: MAX_PERFORMERS_DEFAULT,
    b3PerformersAlphabetical: false,
    b4MaxNameBytes: NAME_BYTES_DEFAULT,
    b5MaxPathLength: PATH_AUTO,
  };

  // Shown on Stash's settings page from its first paint, by the same rule (Core's
  // `showDefaults`); `seedDefaults` below is what writes them.
  showDefaults(PLUGIN_ID, function () { return SEED_DEFAULTS; });

  // **Absent is seeded, present is answered** - even an empty box, which means the
  // default anyway. A saved template naming `base` or `postfix` is promoted to their new
  // names in the same write. **The whole stored map goes back**, read again as it is written (Core's
  // `writePluginSettings`): `configurePlugin` replaces `plugins.<id>` rather than merging into it, and the map
  // the shared read gave may be seconds old.
  var _seeded = false;

  function seedDefaults(raw, s) {
    var missing = [], k;
    for (k in SEED_DEFAULTS) if (hasOwn(SEED_DEFAULTS, k) && !hasOwn(raw, k)) missing.push(k);
    // An unanswered box is its default on every read, not only the one that writes the seed.
    missing.forEach(function (key) { s[key] = SEED_DEFAULTS[key]; });
    if (_seeded) return;
    // COMPAT: a template saved naming `base` or `postfix` (since SceneFilenameManager 0.4.0);
    // remove when never on its own: an install may skip releases, and the template is kept.
    var promoted = raw.b1RenameTemplate == null ? null : promoteTemplate(raw.b1RenameTemplate);
    if (!missing.length && promoted == null) return;
    _seeded = true;
    var patch = {};
    missing.forEach(function (key) { patch[key] = SEED_DEFAULTS[key]; });
    if (promoted != null) {
      s.b1RenameTemplate = patch.b1RenameTemplate = promoted;
      sfm('[sfm] the rename template\'s base and postfix tokens are now basetitle and ' +
        'variantpostfix: "' + raw.b1RenameTemplate + '" is saved as "' + promoted + '".');
    }
    C.writePluginSettings(PLUGIN_ID, patch, 'SFMSeedSettings')
      .then(refreshConfiguration, function () {
        _seeded = false;
        sfm('[sfm] the default field name could not be written into the settings; ' +
          'it is in force all the same.');
      });
  }

  // The settings page reads the configuration through Stash's Apollo cache, usually
  // before the seed lands, so the box would stay empty until a later visit. Evicting
  // the cached root field makes the page ask again and show the seeded name. Where
  // Apollo is absent the box fills on the next visit instead.
  function refreshConfiguration() {
    var client = window.__APOLLO_CLIENT__;
    if (!client || !client.cache || !client.cache.evict) return;
    try {
      client.cache.evict({ id: 'ROOT_QUERY', fieldName: 'configuration' });
      if (client.cache.gc) client.cache.gc();
    } catch (e) {
      sfm('[sfm] the settings page could not be told to re-read the seeded default: ' + e);
    }
  }

  function loadSettings() {
    return pluginConfig().then(function (data) {
      var raw = ((data.configuration || {}).plugins || {})[PLUGIN_ID] || {};
      var s = {};
      for (var k in DEFAULTS) {
        if (hasOwn(DEFAULTS, k)) s[k] = raw[k] == null ? '' : String(raw[k]);
      }
      seedDefaults(raw, s);
      return s;
    });
  }

  // `_settingsError`: the last read failed, so what `settings()` holds is the defaults, or older.
  var _settings = null, _settingsAt = 0, _settingsWait = null, _settingsError = null;

  function settings() {
    if (!_settings) {
      _settings = {};
      for (var k in DEFAULTS) if (hasOwn(DEFAULTS, k)) _settings[k] = DEFAULTS[k];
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

  // Rejects while the last read failed: a run on the default field and template would archive into
  // a second field and rename to the wrong pattern. The dialog's scan says so; a move lets the save
  // through untouched; a sibling asking for the archive field hears the failure.
  function settingsReady() {
    settings();
    var ready = function () { if (_settingsError) throw _settingsError; return _settings; };
    return _settingsWait ? _settingsWait.then(ready) : Promise.resolve().then(ready);
  }

  // An empty box means the default, never "no field".
  function fieldName(s) {
    return trim((s || settings()).a1FilenameField) || FIELD_DEFAULT;
  }

  function templateOf(s) {
    var v = (s || settings()).b1RenameTemplate;
    return trim(v) ? String(v) : TEMPLATE_DEFAULT;
  }

  function maxNameBytes(s) {
    var n = parseInt((s || settings()).b4MaxNameBytes, 10);
    return isNaN(n) ? NAME_BYTES_DEFAULT : Math.max(NAME_BYTES_MIN, Math.min(NAME_BYTES_MAX, n));
  }

  // PATH_AUTO where the box says Auto, is empty or holds no number; 0 (or less) is no
  // limit; any other number is at least PATH_MIN.
  function maxPathLength(s) {
    var n = parseInt((s || settings()).b5MaxPathLength, 10);
    return isNaN(n) ? PATH_AUTO : n <= 0 ? 0 : Math.max(PATH_MIN, n);
  }

  // Auto: Windows' limit where the Stash server or this browser runs on Windows - the
  // browser standing in for the machine the files are opened from - else the server's own.
  // Resolves to { max, why }. A server that cannot say is taken for Linux.
  function autoPath() {
    var nav = window.navigator || {};
    var ua = String((nav.userAgentData && nav.userAgentData.platform) || nav.platform || nav.userAgent || '');
    var browserWin = /win/i.test(ua) && !/darwin/i.test(ua);
    return gqlRequest('query SFMServerOs { systemStatus { os } }', null)
      .then(function (d) { return String(((d && d.systemStatus) || {}).os || ''); }, function () { return ''; })
      .then(function (os) {
        if (/windows/i.test(os)) return { max: PATH_WINDOWS, why: 'Stash runs on Windows' };
        if (browserWin) return { max: PATH_WINDOWS, why: 'this browser runs on Windows, where the files are likely opened' };
        if (/darwin/i.test(os)) return { max: PATH_MAC, why: 'Stash runs on macOS' };
        return { max: PATH_LINUX, why: os ? 'Stash runs on ' + os + ' and this browser not on Windows'
          : 'Stash did not say what it runs on, and this browser does not run on Windows' };
      });
  }

  function maxPerformers(s) {
    var n = parseInt((s || settings()).b2MaxPerformers, 10);
    return isNaN(n) || n < 0 ? MAX_PERFORMERS_DEFAULT : n;
  }

  // ── Styles ────────────────────────────────────────────────────────────────

  var CSS =
    // The shared dialog chrome, identical to the siblings' with the prefix swapped;
    // `.tests/style.test.js` pins the overlap.
    '.sfm-backdrop{position:fixed;inset:0;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.6);' +
    'z-index:1600;display:flex;align-items:center;justify-content:center;}' +
    '.sfm-modal{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:4px;' +
    'width:min(100rem,94vw);max-height:88vh;display:flex;flex-direction:column;}' +
    '.sfm-head{padding:.75rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);}' +
    '.sfm-title{font-size:var(--gttx-fs-title,1.1rem);font-weight:600;}' +
    '.sfm-warn{color:var(--gttx-highlight,#ffc107);margin-top:.35rem;}' +
    '.sfm-note{color:var(--gttx-muted,#a7b6c2);margin-top:.35rem;}' +
    '.sfm-legend{color:var(--gttx-dim,#a0b0bc);margin-top:.35rem;font-size:var(--gttx-fs-body,.8rem);}' +
    '.sfm-progress{padding:.5rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);color:var(--gttx-muted,#a7b6c2);' +
    'white-space:pre-wrap;}' +
    '.sfm-log{flex:1 1 auto;overflow:auto;padding:.5rem 1rem;font-family:monospace;font-size:var(--gttx-fs-body,.8rem);' +
    'line-height:1.35;min-height:14rem;}' +
    '.sfm-line{white-space:pre-wrap;word-break:break-word;}' +
    '.sfm-elink{text-decoration:none;}' +
    '.sfm-elink:hover{text-decoration:underline;}' +
    '.sfm-filter{padding:.25rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);display:flex;gap:.35rem 1rem;' +
    'flex-wrap:wrap;align-items:center;font-size:var(--gttx-fs-body,.8rem);}' +
    '.sfm-filter-label{color:var(--gttx-muted,#a7b6c2);}' +
    '.sfm-filter-kind{display:inline-flex;gap:.25rem;align-items:center;margin:0;cursor:pointer;}' +
    '.sfm-filter-cut{color:var(--gttx-muted,#a7b6c2);}' +
    '.sfm-filter-find{flex:1 1 12rem;min-width:8rem;background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);' +
    'border:1px solid var(--gttx-border,#394b59);border-radius:3px;padding:.1rem .35rem;}' +
    '.sfm-ERROR{color:var(--gttx-error,#ff7373);} .sfm-WARN{color:var(--gttx-highlight,#ffc107);} .sfm-INFO{color:var(--gttx-muted,#a7b6c2);}' +
    '.sfm-EDIT,.sfm-RENAME{color:var(--gttx-good,#84d68a);} .sfm-SAME{color:var(--gttx-dim,#a0b0bc);}' +
    '.sfm-foot{padding:.75rem 1rem;border-top:1px solid var(--gttx-border,#394b59);display:flex;gap:.5rem;' +
    'flex-wrap:wrap;align-items:center;}' +
    '.sfm-foot button{margin-right:.5rem;}.sfm-foot .sfm-unselall{margin-left:auto;}' +
    '.sfm-hidden{display:none !important;}' +
    // The template editor: the box is transparent over a colored copy of its text, so
    // the two share every metric - and no bold, which some fonts draw wider.
    '.sfm-edit-body{flex:1 1 auto;overflow:auto;padding:.75rem 1rem;}' +
    '.sfm-tpl-wrap{position:relative;}' +
    '.sfm-tpl-mirror,.sfm-tpl-input{font-family:monospace;font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;' +
    'padding:.5rem .65rem;border:1px solid var(--gttx-border,#394b59);border-radius:3px;white-space:pre-wrap;' +
    'word-break:break-all;margin:0;box-sizing:border-box;}' +
    '.sfm-tpl-mirror{min-height:4.5rem;background:var(--gttx-sunken,#111a20);color:var(--gttx-fg,#f5f8fa);}' +
    '.sfm-tpl-input{position:absolute;top:0;left:0;width:100%;height:100%;resize:none;' +
    'overflow:hidden;background:transparent;color:transparent;caret-color:var(--gttx-fg,#f5f8fa);outline:none;}' +
    '.sfm-hl-tok{color:var(--gttx-good,#84d68a);} .sfm-hl-not{color:var(--gttx-accent,#7cc4ff);} .sfm-hl-bad{color:var(--gttx-error,#ff7373);}' +
    '.sfm-hl-pair{color:#48aff0;} .sfm-hl-open{color:var(--gttx-highlight,#ffc107);}' +
    '.sfm-hl-err{background:rgba(255,115,115,.4);}' +
    '.sfm-tpl-error{color:var(--gttx-error,#ff7373);margin-top:.35rem;}' +
    '.sfm-palette{display:flex;flex-wrap:wrap;gap:.35rem;margin:.6rem 0;}' +
    '.sfm-vhead{color:var(--gttx-muted,#a7b6c2);margin:.6rem 0 .3rem;font-weight:600;}' +
    '.sfm-values{display:grid;grid-template-columns:max-content 1fr max-content;gap:.35rem .5rem;' +
    'align-items:center;}' +
    '.sfm-val{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:3px;' +
    'padding:.1rem .35rem;}' +
    '.sfm-val-name{font-weight:700;}' +
    '.sfm-val-on{color:var(--gttx-good,#84d68a);} .sfm-val-off{color:var(--gttx-bad,#ff7b72);}' +
    '.sfm-val-missing{margin:0;white-space:nowrap;}' +
    '.sfm-vhead-row{display:flex;align-items:center;justify-content:space-between;}' +
    '.sfm-kept{display:flex;align-items:center;gap:.35rem;margin:0;font-weight:400;' +
    'font-size:var(--gttx-fs-strong,.85rem);white-space:nowrap;}' +
    '.sfm-limits{display:flex;flex-wrap:wrap;gap:.35rem 1.25rem;margin-bottom:.25rem;}' +
    '.sfm-limit{display:inline-flex;align-items:center;gap:.35rem;margin:0;font-weight:400;cursor:help;}' +
    '.sfm-limit-box{width:5.5rem;background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:3px;' +
    'padding:.1rem .35rem;}' +
    '.sfm-limits-line{font-family:var(--font-family-sans-serif,var(--bs-font-sans-serif,sans-serif));color:var(--gttx-muted,#a7b6c2);font-size:var(--gttx-fs-strong,.85rem);margin-top:.15rem;}' +
    '.sfm-num{direction:rtl;text-align:right;background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:3px;' +
    'padding:.25rem .35rem;width:4rem;}' +
    '.sfm-out{font-family:monospace;padding:.4rem .65rem;background:var(--gttx-sunken,#111a20);border-radius:3px;' +
    'word-break:break-all;}' +
    // The settings page: the description in paragraphs, all but the first behind
    // Show more, and each setting's detail in a hover box. Scoped to our own group.
    '.sfm-own-group .sub-heading{white-space:pre-wrap;}' +
    '.sfm-own-group .sub-heading .sfm-p{margin:0 0 .35em;}' +
    '.sfm-own-group .sub-heading .sfm-p:last-child{margin-bottom:0;}' +
    '.sfm-tipped{position:relative;}' +
    '.sfm-tip{margin-left:.35rem;cursor:pointer;opacity:.65;font-style:normal;' +
    'font-size:1.05em;}' +
    '.sfm-tip:hover,.sfm-tip:focus{opacity:1;outline:none;}' +
    '.sfm-tipbox{display:none;position:absolute;left:0;bottom:calc(100% + .35rem);' +
    'z-index:1500;width:max-content;max-width:100%;padding:.5rem .65rem;' +
    'background:var(--gttx-bg,#202b33);color:var(--gttx-fg2,#d6dee4);border:1px solid var(--gttx-border-strong,#425a6b);border-radius:3px;' +
    'font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;white-space:pre-wrap;pointer-events:none;' +
    'box-shadow:0 2px 10px rgba(0,0,0,.55);}' +
    '.sfm-tipped.sfm-tip-open .sfm-tipbox{display:block;}' +
    '.sfm-desc-collapsed .sfm-p:not(:first-child){display:none;}' +
    '.sfm-desc-toggle{display:block;margin-top:.25rem;padding:0;border:0;' +
    'background:none;color:var(--gttx-accent,#7cc4ff);font-size:var(--gttx-fs-body,.8rem);cursor:pointer;' +
    'text-decoration:underline;}' +
    '.sfm-stale{margin:.5rem 0;padding:.6rem .75rem;border-left:4px solid var(--gttx-error,#ff7373);' +
    'background:rgba(255,115,115,.14);color:var(--gttx-error,#ff7373);font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;' +
    'font-weight:600;}';

  function injectStyle() { C.styleOnce(STYLE_ID, CSS); }

  // ── The two tasks ─────────────────────────────────────────────────────────
  //
  // Each is a scan (`plan` turns one scene into a job or nothing), a write and its
  // inverse. The dialog around them is shared.
  var SCENE_QUERY = 'query SFMScenes($filter: FindFilterType) { findScenes(filter: $filter) ' +
    '{ count scenes { id title custom_fields files { id basename parent_folder { id } } } } }';
  var FILES_QUERY = 'query SFMScenesFiles($filter: FindFilterType) { findScenes(filter: $filter) ' +
    '{ count scenes { id files { id basename parent_folder { id } } } } }';
  var RENAME_QUERY = 'query SFMScenes($filter: FindFilterType) { findScenes(filter: $filter) ' +
    '{ count scenes { id title code date director rating100 o_counter organized ' +
    'studio { name } tags { id } stash_ids { endpoint stash_id } ' +
    'performers { name scene_count } custom_fields ' +
    'files { id basename width height duration parent_folder { id path } } } } }';

  var ARCHIVE_TASK = {
    name: 'Archive Original Filenames...',
    title: 'Archive Original Filenames',
    legend: 'One line per scene with a file whose name is not archived yet: the scene with ' +
      'its id in brackets, then the names its files have now, without the extension, each ' +
      'with its file id, and the custom field Apply N Changes writes them into, by file id. A name ' +
      'already archived is never ' +
      'overwritten - delete the field on a scene to archive it again under its current names. ' +
      'A scene holding the older bare name gets a line too: Apply N Changes rewrites it by file id, ' +
      'the name unchanged. A line adding to a value already there ends on what the field ' +
      'then holds.',
    verb: 'to archive',
    plan: function (scene, field, run) {
      var files = filesOf(scene);
      if (!files.length) {
        if (archivedNames(scene, field).raw == null) run.noFile++;
        return null;
      }
      var names = namesOf(run, scene, field);
      if (!names) return null;
      var map = withEveryFile(scene, names.map);
      var added = files.filter(function (f) { return !hasOwn(names.map, f.id); })
        .map(function (f) { return { id: f.id, name: map[f.id] }; });
      // The older bare value is rewritten by file id, its name kept.
      // COMPAT: a bare-stem value, written before names were stored by file id (since
      // SceneFilenameManager 1.0.4); remove when never on its own: a value stays until rewritten.
      var bare = names.bare ? Object.keys(names.map).map(function (k) {
        return { id: k, name: names.map[k] };
      })[0] : null;
      if (!added.length && !bare) return null;
      // Every name the field holds kept under its own file (`withEveryFile`), so a locked field is written too: only added to.
      return { scene: scene, value: archiveValue(map), prev: names.raw, added: added, bare: bare };
    },
    tail: function (job, field, undone) {
      if (!job.added.length) {
        return ': "' + job.bare.name + '" [' + job.bare.id + '] rewritten by file id in "' + field + '"';
      }
      var named = function (a) { return '"' + a.name + '" [' + a.id + ']'; };
      if (job.prev == null) return ': ' + job.added.map(named).join(', ') + ' into "' + field + '"';
      // An Undo line names what was taken back; the field then holds what it held before.
      if (undone) return ': ' + job.added.map(named).join(', ') + ' added to "' + field + '"';
      // Added to a value already there: the line ends on what the field holds once written,
      // every name by file id, so the merge reads in the log as it lands.
      var now = JSON.parse(job.value);
      return ': ' + job.added.map(named).join(', ') + ' added to "' + field + '", which then holds ' +
        Object.keys(now).map(function (id) { return named({ id: id, name: now[id] }); }).join(', ');
    },
    op: 'SFMArchive',
    // Undo takes the field off again, through a lock in Custom Fields Bulk Editor - said once, as INFO.
    undoRemovesField: true,
    write: function (job, field) {
      var partial = {};
      partial[field] = job.value;
      return { field: 'sceneUpdate', type: 'SceneUpdateInput', sel: ' { id }',
        input: { id: job.scene.id, custom_fields: { partial: partial } } };
    },
    // The field was absent before the write, so taking it off is the exact inverse -
    // or it held fewer files, and they go back.
    undo: function (job, field) {
      if (job.prev != null) return ARCHIVE_TASK.write({ scene: job.scene, value: job.prev }, field);
      return { field: 'sceneUpdate', type: 'SceneUpdateInput', sel: ' { id }',
        input: { id: job.scene.id, custom_fields: { remove: [field] } } };
    },
  };

  var RESTORE_TASK = {
    name: 'Restore Original Filenames...',
    title: 'Restore Original Filenames',
    legend: 'One line per file named differently from what the field archived for it: ' +
      'its scene with the id in brackets, then the file\'s name now and the name Apply N Changes ' +
      'renames it to - the archived name with the file\'s current extension, in the same ' +
      'folder.',
    verb: 'to rename',
    unit: 'file',
    plan: function (scene, field, run) {
      var names = namesOf(run, scene, field);
      if (!names || names.raw == null) return null;
      var files = filesOf(scene);
      if (!files.length) { run.noFile++; return null; }
      return files.map(function (f) {
        if (!hasOwn(names.map, f.id)) return null;
        var want = String(names.map[f.id]);
        if (want === stemOf(f.basename)) return null;
        var bad = badStem(want);
        if (bad) {
          run.msg('WARN', sceneName(scene) + ' [' + scene.id + '] is skipped: the archived ' +
            'name "' + want + '" cannot be a filename, because ' + bad + '.');
          return null;
        }
        return { scene: scene, file: f, folder: folderOf(f), from: f.basename,
          to: want + extOf(f.basename) };
      }).filter(function (j) { return j; });
    },
    tail: function (job) { return ': "' + job.from + '" → "' + job.to + '"'; },
    op: 'SFMRename',
    write: function (job) { return moveFile(job, job.to); },
    undo: function (job) { return moveFile(job, job.from); },
  };

  // ── Renaming from metadata ──────────────────────────────────────────────────
  //
  // The template is text with `{prefix|token|postfix}` groups: a group is written only
  // where its token has a value, so a separator never dangles beside a missing year or
  // director. `{prefix|!token|postfix}` is written only where the token has no value, and
  // writes no value of its own. A prefix or postfix may hold groups of its own, written
  // only when the group around them is. `{token}` is a group with nothing around it. Text
  // outside braces is always written; a stray `{`, `}` or `|` fails the template. A token
  // is read in lower case, so `|Title|` is `title`.
  var TOKENS = ['title', 'basetitle', 'variantpostfix', 'year', 'date', 'studio', 'code',
    'director', 'performers', 'performercount', 'filename', 'origfilename', 'ocount', 'stashid', 'organized',
    'fileresolution', 'filereslabel', 'fileduration'];

  // What each token gives, for the template editor's palette. The three that take an
  // argument are listed in the form the palette inserts.
  var TOKEN_HELP = {
    title: 'The scene\'s title.',
    basetitle: 'The variant set\'s base title from ᝯㄝₓ Scene Variants, otherwise the title.',
    variantpostfix: 'The partial-duration postfix and index from ᝯㄝₓ Scene Variants, ' +
      'otherwise nothing.',
    year: 'The year of the scene\'s date.',
    date: 'The scene\'s date, 2021-05-01.',
    studio: 'The studio\'s name.',
    code: 'The studio code.',
    director: 'The director.',
    performers: 'The performers with the most scenes, then +N for the rest. Nothing at all ' +
      'where Max Performers In Filename is 0.',
    performercount: 'How many performers the scene has, whatever the filename names.',
    filename: 'The file\'s name now, without its extension.',
    origfilename: 'The file\'s archived original name, otherwise its name now.',
    ocount: 'The O-count, when it is not 0.',
    stashid: 'The scene\'s stash-id, otherwise its Variant Stash ID from ᝯㄝₓ Scene ' +
      'Variants: stashdb.org:9f3c1e2a-…',
    organized: 'Present when the scene is organized: the prefix and postfix alone, or 1.',
    fileresolution: 'The file\'s width x height, 1920x1080.',
    filereslabel: 'The file\'s resolution as Stash shows it: 144p-, 144p … 8K, ' +
      'Huge, Huge+.',
    fileduration: 'The file\'s duration, 01h02m03s.',
    'tag=': 'Present when the scene has the tag named after = (a name or an alias), or ' +
      'one of its children: the prefix and postfix alone, or 1.',
    rating5: 'The rating on a scale of 5 (any scale from 5 to 100), rounded up.',
    autoindex2: 'Given only when the name is already taken in the folder: the lowest free ' +
      'index from 2 (or the number written). Every file of a scene is renamed.',
  };

  // Given by Scene Variants' naming, and renamed so they say so. A saved template is
  // promoted once, when the plugin loads.
  // COMPAT: `base` and `postfix`, the tokens' names before (since SceneFilenameManager 0.4.0);
  // remove when never on its own: an install may skip releases, and the template is kept.
  var RENAMED_TOKENS = { base: 'basetitle', postfix: 'variantpostfix' };

  // What a token is, from its lower-case text: `{ kind, arg }`, `{ error }` for a known
  // form with a bad argument, or null for no token at all.
  function tokenSpec(tok) {
    if (TOKENS.indexOf(tok) !== -1) return { kind: tok };
    var m = /^tag=(.*)$/.exec(tok);
    if (m) return trim(m[1]) ? { kind: 'tag', arg: trim(m[1]) } : { error: 'it names no tag' };
    if ((m = /^rating(\d*)$/.exec(tok))) {
      var max = m[1] ? parseInt(m[1], 10) : 5;
      return max >= 5 && max <= 100 ? { kind: 'rating', arg: max }
        : { error: 'a rating\'s scale is 5 to 100' };
    }
    if ((m = /^autoindex(\d*)$/.exec(tok))) {
      return { kind: 'autoindex', arg: m[1] ? parseInt(m[1], 10) : 2 };
    }
    return null;
  }

  // Tokens whose value is only "present": a group around one writes its prefix and
  // postfix alone, and a bare one writes 1.
  function isFlag(tok) { return tok === 'organized' || tok.indexOf('tag=') === 0; }

  // Parsed into text strings and {not, tok, pre, post, from, to} groups, pre and post
  // parsed alike; `from`/`to` are where the token's text sits in the template.
  // The template with each renamed tag's `tag=` token naming the new one: read by the template's own parser, so nothing
  // else in it - text, another token - is taken for a tag's name (review 2026-11-02 #57). `renamed`: old name lower-cased
  // → new. A template that does not parse is left as it is.
  function templateTagsRenamed(value, renamed) {
    var v = String(value), nodes, cuts = [];
    try { nodes = parseTemplate(v); } catch (e) { return value; }
    (function walk(list) {
      list.forEach(function (n) {
        if (typeof n === 'string') return;
        walk(n.pre);
        walk(n.post);
        var m = /^(\s*tag=\s*)(.*?)(\s*)$/i.exec(v.slice(n.from, n.to)), k = m ? m[2].toLowerCase() : '';
        // A new name holding | { or } would break the template's own syntax: that token keeps the old name (review 2026-11-03).
        if (m && hasOwn(renamed, k) && !/[{}|]/.test(renamed[k])) cuts.push({ at: n.from + m[1].length, len: m[2].length, to: renamed[k] });
      });
    })(nodes);
    cuts.sort(function (a, b) { return b.at - a.at; }).forEach(function (c) { v = v.slice(0, c.at) + c.to + v.slice(c.at + c.len); });
    return cuts.length ? v : value;
  }
  function parseTemplate(tpl) {
    var s = String(tpl), i = 0;
    var fail = function (what, at) {
      var e = new Error('the rename template has ' + what + ' at character ' + (at + 1) + '.');
      e.at = at;
      throw e;
    };
    var node = function (m, start, pre, post) {
      var from = start + m[1].length;
      return { not: !!m[1], tok: trim(m[2]).toLowerCase(), from: from, to: from + m[2].length,
        pre: pre, post: post };
    };
    var seq = function (inGroup) {
      var out = [], text = '';
      while (i < s.length) {
        var c = s.charAt(i);
        if (c === '}' || c === '|') {
          if (!inGroup) fail(c === '}' ? 'a "}" with no "{"' : 'a "|" outside braces', i);
          break;
        }
        if (c === '{') {
          if (text) out.push(text);
          text = '';
          out.push(group());
        } else {
          text += c;
          i++;
        }
      }
      if (text) out.push(text);
      return out;
    };
    var group = function () {
      var at = i++, m;
      var pre = seq(true);
      if (s.charAt(i) === '}') {
        m = pre.length === 1 && typeof pre[0] === 'string' && /^(!?)([^{}|]+)$/.exec(pre[0]);
        if (!m) fail('a "{...}" that is neither a token nor a {prefix|token|postfix} group', at);
        i++;
        return node(m, at + 1, [], []);
      }
      if (s.charAt(i) !== '|') fail('a "{" that is never closed', at);
      m = /^(!?)([^{}|]+)\|/.exec(s.slice(i + 1));
      if (!m) fail('a "|" not followed by a token and a "|"', i);
      var start = i + 1;
      i += 1 + m[0].length;
      var post = seq(true);
      if (i === s.length) fail('a "{" that is never closed', at);
      if (s.charAt(i) !== '}') fail('a third "|" in one group', i);
      i++;
      return node(m, start, pre, post);
    };
    return seq(false);
  }

  function eachGroup(nodes, fn) {
    nodes.forEach(function (n) {
      if (typeof n === 'string') return;
      fn(n);
      eachGroup(n.pre, fn);
      eachGroup(n.post, fn);
    });
  }

  function templateTokens(nodes) {
    var out = [];
    eachGroup(nodes, function (n) { if (out.indexOf(n.tok) === -1) out.push(n.tok); });
    return out;
  }

  // The template with `base` and `postfix` spelled as their new names, or null when it
  // names neither - or does not parse, which is left for the user to see.
  function promoteTemplate(tpl) {
    var nodes;
    try { nodes = parseTemplate(tpl); } catch (e) { return null; }
    var hits = [], out = String(tpl);
    eachGroup(nodes, function (n) { if (hasOwn(RENAMED_TOKENS, n.tok)) hits.push(n); });
    if (!hits.length) return null;
    hits.sort(function (a, b) { return b.from - a.from; }).forEach(function (n) {
      out = out.slice(0, n.from) + RENAMED_TOKENS[n.tok] + out.slice(n.to);
    });
    return out;
  }

  // An index's group is fenced with two private-use characters, so `cleanReport` can cut
  // the name before it rather than the index.
  var INDEX_OPEN = '', INDEX_CLOSE = '';

  function renderTemplate(nodes, values) {
    return nodes.map(function (n) {
      if (typeof n === 'string') return n;
      var v = trim(values[n.tok]);
      if (n.not ? v : !v) return '';
      if (isFlag(n.tok) && (n.pre.length || n.post.length)) v = '';
      var out = renderTemplate(n.pre, values) + (n.not ? '' : v) + renderTemplate(n.post, values);
      return /^autoindex/.test(n.tok) && !n.not ? INDEX_OPEN + out + INDEX_CLOSE : out;
    }).join('');
  }

  function byName(a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; }

  // The `max` performers with the most scenes - ties by name - listed by scene count or
  // alphabetically, and "+N" for the ones left out.
  function namedPerformers(scene) {
    return (scene.performers || []).filter(function (p) { return trim(p.name); })
      .sort(function (a, b) { return (b.scene_count || 0) - (a.scene_count || 0) || byName(a, b); });
  }

  // None kept is no performers at all, not "+5": the count has `performercount` of its own.
  function performersText(scene, max, alphabetical) {
    if (max < 1) return '';
    var all = namedPerformers(scene);
    var kept = all.slice(0, max);
    if (alphabetical) kept.sort(byName);
    var names = kept.map(function (p) { return trim(p.name); });
    if (all.length > max) names.push('+' + (all.length - max));
    return names.join(', ');
  }

  // Stash's resolution names, by the shorter side: `pkg/models/resolution.go`.
  var RES_LABELS = [[144, '144p'], [240, '240p'], [360, '360p'], [480, '480p'], [540, '540p'],
    [720, '720p'], [1080, '1080p'], [1440, '1440p'], [1920, '4K'], [2560, '5K'], [3000, '6K'],
    [3584, '7K'], [3840, '8K'], [6144, 'Huge'], [10000, 'Huge+']];

  function resLabel(w, h) {
    var side = Math.min(w, h), out = '144p-';
    RES_LABELS.forEach(function (r) { if (side >= r[0]) out = r[1]; });
    return out;
  }

  function durationText(seconds) {
    var t = Math.round(seconds);
    var two = function (n) { return (n < 10 ? '0' : '') + n; };
    return two(Math.floor(t / 3600)) + 'h' + two(Math.floor(t / 60) % 60) + 'm' + two(t % 60) + 's';
  }

  // What a filename may not hold on any system Stash runs on: `/` and `\` and control
  // characters are dropped, the rest become the look-alike a filename can hold. Spaces
  // are collapsed, and no trailing dot or space, which Windows drops. Capped in UTF-8
  // bytes, the unit filesystems count, leaving room for the extension.
  var ELLIPSIS = '\u2026';
  var LOOK_ALIKES = { ':': '∶', '*': '∗', '?': '？', '"': '＂', '<': '‹',
    '>': '›', '|': '∣' };

  // The names Windows keeps for devices, in any case and whatever follows a dot: a file
  // cannot be called CON, nul.mp4 or Com1.part.mp4 there. Microsoft's list runs COM0-COM9
  // and LPT0-LPT9 with the superscript ¹²³ as digits too, and CONIN$ and CONOUT$ are devices.
  var RESERVED_NAME = /^(con|prn|aux|nul|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3]|conin\$|conout\$) *(\.|$)/i;

  function utf8Length(text) { return unescape(encodeURIComponent(text)).length; }

  // One character off the end, both halves of a surrogate pair together:
  // `encodeURIComponent` throws on half of one.
  function chop(text) { return text.slice(0, /[\uDC00-\uDFFF]$/.test(text) ? -2 : -1); }

  // The stem, and what was done to get it: `replaced` and `dropped` characters, and the
  // text `cut` to fit. The cut comes out of what precedes an index, and out of what
  // follows it only where that alone does not fit.
  // `room` is what the name may take before its extension: `bytes` in UTF-8, `units` in
  // UTF-16 (Infinity where no path limit applies).
  function cleanReport(text, room) {
    room = room || { bytes: NAME_BYTES_DEFAULT, units: Infinity };
    var fits = function (x) { return utf8Length(x) <= room.bytes && x.length <= room.units; };
    var r = { replaced: [], dropped: [], cut: '', by: '', reserved: '' };
    var note = function (list, c) { if (list.indexOf(c) === -1) list.push(c); };
    // Half a surrogate pair - a scrape that cut an emoji in two - is no character a file
    // name can hold, and would throw in `utf8Length`: dropped, and said, like any other.
    var v = String(text).replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, function (c) {
      if (c.length === 2) return c;
      note(r.dropped, '\uFFFD');
      return '';
    }).replace(/[\/\\:*?"<>|\u0000-\u001f]/g, function (c) {
      if (hasOwn(LOOK_ALIKES, c)) { note(r.replaced, c); return LOOK_ALIKES[c]; }
      note(r.dropped, c);
      return '';
    }).replace(/\s+/g, ' ');
    v = trim(v).replace(/[. ]+$/, '');
    var at = v.indexOf(INDEX_OPEN), head = at === -1 ? v : v.slice(0, at);
    var keep = at === -1 ? '' : v.slice(at).split(INDEX_OPEN).join('').split(INDEX_CLOSE).join('');
    // A device name takes an underscore after the word, before the fit counts it.
    var dev = RESERVED_NAME.exec(head + keep);
    if (dev && dev[1].length <= head.length) {
      r.reserved = dev[1];
      head = dev[1] + '_' + head.slice(dev[1].length);
    }
    var whole = head;
    if (!fits(head + keep)) {
      r.by = utf8Length(head + keep) > room.bytes ? 'bytes' : 'path';
      // The ellipsis says a name was cut, and takes room of its own. Trailing dots and
      // spaces go before it, so a cut never reads "word . …".
      while (head && !fits(trim(head).replace(/[. ]+$/, '') + ELLIPSIS + keep)) head = chop(head);
      head = trim(head).replace(/[. ]+$/, '');
      // What was cut is read off the text before the ellipsis was added, and only here:
      // computed after the branch, a name that fits reported its own last character.
      r.cut = whole.slice(head.length);
      if (head) head += ELLIPSIS;
    }
    // What follows the index is kept as it is, bar the trailing dots and spaces every
    // name loses, unless it alone does not fit: then it is cut from its end and ends in the
    // ellipsis too, its cut added to what the report says was cut.
    if (keep && !fits(keep)) {
      var kept = keep;
      r.by = r.by || (utf8Length(keep) > room.bytes ? 'bytes' : 'path');
      while (keep && !fits(trim(keep).replace(/[. ]+$/, '') + ELLIPSIS)) keep = chop(keep);
      keep = trim(keep).replace(/[. ]+$/, '');
      r.cut += kept.slice(keep.length);
      if (keep) keep += ELLIPSIS;
    }
    r.stem = trim(head + keep).replace(/[. ]+$/, '');
    // A device name only the cut or the index made - the head cut away, or a template
    // opening with `{COM|autoindex1|}` - takes its underscore here, or no name where that
    // does not fit.
    var late = RESERVED_NAME.exec(r.stem);
    if (late) {
      var fixed = late[1] + '_' + r.stem.slice(late[1].length);
      r.reserved = late[1];
      r.stem = fits(fixed) ? fixed : '';
      if (!r.stem) r.by = 'device';
    }
    return r;
  }

  // The room a file's new name has before its extension, under the run's limits.
  function roomFor(run, file) {
    var ext = extOf(file.basename), folder = (file.parent_folder && file.parent_folder.path) || '';
    return { bytes: run.maxNameBytes - utf8Length(ext),
      units: run.maxPath && folder ? run.maxPath - folder.length - 1 - ext.length : Infinity };
  }

  function filesOf(scene) {
    return (scene.files || []).filter(function (f) { return f && f.basename; });
  }

  function folderOf(f) { return f.parent_folder && f.parent_folder.id; }

  // Case-blind, because some filesystems are, and blind to how an accent is composed,
  // because macOS's are: "é" typed and "é" from a Mac's filename are one name there.
  function nameKey(folder, basename) { return folder + '/' + String(basename).normalize('NFC').toLowerCase(); }

  // Every token the template names, for one file of one scene.
  function valuesOf(scene, file, run, names) {
    var parts = (run.titleParts && run.titleParts[String(scene.id)]) || {};
    var date = trim(scene.date), w = +file.width || 0, h = +file.height || 0;
    var seconds = +file.duration || 0;
    var plain = {
      title: scene.title,
      basetitle: trim(parts.base) || scene.title,
      variantpostfix: parts.postfix || '',
      year: date.slice(0, 4),
      date: date,
      studio: scene.studio && scene.studio.name,
      code: scene.code,
      director: scene.director,
      performers: performersText(scene, run.maxPerformers, run.alphabetical),
      performercount: namedPerformers(scene).length || '',
      filename: stemOf(file.basename),
      origfilename: hasOwn(names.map, file.id) ? names.map[file.id] : stemOf(file.basename),
      ocount: scene.o_counter > 0 ? String(scene.o_counter) : '',
      stashid: run.stashIdsOf ? run.stashIdsOf(scene)[0] || '' : '',
      organized: scene.organized ? '1' : '',
      fileresolution: w && h ? w + 'x' + h : '',
      filereslabel: w && h ? resLabel(w, h) : '',
      fileduration: seconds > 0 ? durationText(seconds) : '',
    };
    var tags = {};
    (scene.tags || []).forEach(function (t) { tags[t.id] = true; });
    var out = {};
    run.used.forEach(function (tok) {
      var spec = run.specs[tok];
      if (spec.kind === 'tag') {
        out[tok] = run.tagSets[tok].some(function (id) { return hasOwn(tags, id); }) ? '1' : '';
      } else if (spec.kind === 'rating') {
        out[tok] = scene.rating100 == null ? '' : String(Math.ceil(scene.rating100 * spec.arg / 100));
      } else if (spec.kind === 'autoindex') out[tok] = '';
      else out[tok] = plain[tok];
    });
    return out;
  }

  // Who has a name in a folder, other than `file`: a file given it earlier in this plan,
  // else a file named so now.
  // ponytail: a name another file is being renamed away from still counts as taken, so a
  // reshuffle takes an index and settles on the next run; freeing it would make the
  // order of the moves matter.
  function holderOf(run, folder, basename, file) {
    var k = nameKey(folder, basename);
    var c = run.claimed[k];
    if (c && c.file.id !== file.id) return { scene: c.scene, planned: true };
    // The name the file has now, to the letter, is its own whoever shares it in another case.
    if (basename === file.basename) return null;
    var e = run.existing[k];
    if (e && e.file.id !== file.id) return { scene: e.scene, planned: false };
    if (e && e.twin && e.twin.file.id !== file.id) return { scene: e.twin.scene, planned: false };
    return null;
  }

  // The name the template gives a file: without an index first, then with the lowest
  // free one where the template has an index. `{ to }` or `{ why }`.
  function nameFor(scene, file, run, names) {
    var values = valuesOf(scene, file, run, names), ext = extOf(file.basename);
    var room = roomFor(run, file);
    var noRoom = function () {
      return { why: 'its folder\'s path is already ' + file.parent_folder.path.length + ' characters, ' +
        'leaving no room for a name under the ' + run.maxPath + '-character path limit' };
    };
    if (room.units < 1) return noRoom();
    var folder = folderOf(file);
    var render = function (k) {
      run.autoTokens.forEach(function (t) { values[t] = k ? String(run.specs[t].arg + k - 1) : ''; });
      return cleanReport(renderTemplate(run.nodes, values), room);
    };
    // Cut to nothing for the path is the folder's doing, not the template's.
    var empty = function (rep) {
      return rep.by === 'path' ? noRoom() : rep.by === 'device'
        ? { why: 'the name would be "' + rep.reserved + '", which Windows keeps for a device, with no room for an underscore after it' }
        : { why: 'the template gives it an empty name' };
    };
    // `by`, not `cut`: what follows the index can be cut too, where it alone is too long.
    var given = function (rep) {
      return { to: rep.stem + ext, cut: !!rep.by, cutBy: rep.by, full: rep.by ? rep.stem.length + ext.length : 0 };
    };
    var taken = function (to, holder) {
      return { why: '"' + to + '" is already ' + (holder.planned ? 'the new name of scene '
        : 'the name of a file of scene ') + holder.scene.id + ' in the same folder' };
    };
    var rep = render(0);
    if (!rep.stem) return empty(rep);
    var to = rep.stem + ext, holder = holderOf(run, folder, to, file);
    if (!holder) return given(rep);
    if (!run.autoTokens.length) return taken(to, holder);
    // The lowest free index, searched on from where the last file of the same name stopped
    // rather than from 1: a name held stays held for the rest of the plan, so every index
    // below `next` is still taken - but for the file's own name, which `at` finds again.
    // Restarting per file rendered n names for the nth file of a folder, n squared in all.
    var r1 = render(1);
    if (!r1.stem) return empty(r1);
    var key = nameKey(folder, r1.stem + ext);
    var seq = run.indexSeq[key] || (run.indexSeq[key] = { next: 1, lastTo: to, at: {} });
    var held = function (name) { var k = nameKey(folder, name); return !!(run.claimed[k] || run.existing[k]); };
    for (;;) {
      var r = render(seq.next), name = r.stem + ext;
      if (!r.stem) return empty(r);
      // An index the cut leaves no room for repeats the name before it: no index frees it.
      if (name === seq.lastTo) {
        var h = holderOf(run, folder, name, file);
        return h ? taken(name, h) : given(r);
      }
      seq.at[nameKey(folder, name)] = seq.next;
      if (!held(name)) break;
      seq.lastTo = name;
      seq.next++;
    }
    var own = seq.at[nameKey(folder, file.basename)];
    if (own != null && own < seq.next) {
      var mine = render(own);
      if (!holderOf(run, folder, mine.stem + ext, file)) return given(mine);
    }
    return given(r);
  }

  // The field's value read as names by file id: a JSON object of them. A value that does
  // not open with `{` is the older bare stem, the primary file's; one that does and is
  // not such an object is `broken`, and names nothing.
  function archivedNames(scene, field) {
    var cf = scene.custom_fields || {};
    var raw = hasOwn(cf, field) && cf[field] != null && trim(cf[field]) !== '' ? String(cf[field]) : null;
    var map = {}, parsed = null;
    if (raw == null) return { raw: null, map: map };
    if (/^\s*\{/.test(raw)) {
      try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
      var ok = parsed && typeof parsed === 'object' && !(parsed instanceof Array) &&
        Object.keys(parsed).every(function (k) { return typeof parsed[k] === 'string'; });
      return ok ? { raw: raw, map: parsed } : { raw: raw, map: map, broken: true };
    }
    // COMPAT: a bare stem, the primary file's, as every value before names by file id (since
    // SceneFilenameManager 1.0.4); remove when never on its own: a value stays until Archive rewrites it.
    var f = primaryFile(scene);
    if (f) map[f.id] = raw;
    return { raw: raw, map: map, bare: true };
  }

  // `archivedNames` for a task, saying what it cannot be sure of. The field is the user's
  // to edit, so this is a trust boundary: a broken value is left as it is and the scene
  // skipped (null), never read as a name nor written over; a bare one on a scene with more
  // than one file is read as the primary file's, which it may not have been.
  function namesOf(run, scene, field) {
    var names = archivedNames(scene, field), n = filesOf(scene).length;
    if (names.broken) {
      run.msg('WARN', sceneName(scene) + ' [' + scene.id + '] is skipped: "' + field + '" opens with ' +
        '"{" but is not names by file id, so it is left for you to correct or delete.');
      return null;
    }
    if (names.bare && n > 1) {
      run.msg('WARN', sceneName(scene) + ' [' + scene.id + '] holds the older bare name "' + names.raw +
        '", read as its primary file\'s; with ' + n + ' files it may have been another\'s.');
    }
    return names;
  }

  // `map` with every file of the scene that is missing from it, under its name now.
  function withEveryFile(scene, map) {
    var out = {};
    Object.keys(map).forEach(function (k) { out[k] = map[k]; });
    filesOf(scene).forEach(function (f) { if (!hasOwn(out, f.id)) out[f.id] = stemOf(f.basename); });
    return out;
  }

  // Always by file id, so a name follows its file and never the scene's primary of the day.
  // `archivedNames` still reads the older bare stem as the primary file's.
  function archiveValue(map) { return JSON.stringify(map); }

  var RENAME_TASK = {
    name: 'Rename Files From Metadata...',
    title: 'Rename Files From Metadata',
    legend: 'One line per file that would be named differently under the rename template: ' +
      'its scene with the id in brackets, then the file\'s name now and the name Apply N Changes ' +
      'gives it, keeping its extension and folder. Only the primary file is renamed, unless ' +
      'the template has an index. A file whose name is not archived yet has it archived ' +
      'first, so Restore Original Filenames can always put it back. Undo renames the files ' +
      'back; the archived names stay.',
    verb: 'to rename',
    unit: 'file',
    query: RENAME_QUERY,
    // The settings the plan reads; the tag trees the `tag=` tokens name; from ᝯㄝₓ
    // Scene Variants, the base title and postfix of every scene in a variant set and
    // each scene's stash-ids - its rules, asked rather than copied - and from ᝯㄝₓ
    // Custom Fields Bulk Editor, whether the field may be added to.
    prepare: function (run, s) {
      run.template = templateOf(s);
      run.maxPerformers = maxPerformers(s);
      run.alphabetical = String(s.b3PerformersAlphabetical) === 'true';
      run.maxNameBytes = maxNameBytes(s);
      run.maxPath = maxPathLength(s);
      run.claimed = {};
      run.existing = {};
      run.indexSeq = {};
      var pathDone = (run.maxPath === PATH_AUTO ? autoPath() : Promise.resolve(null)).then(function (auto) {
        if (auto) run.maxPath = auto.max;
        run.msg('INFO', 'Template: "' + run.template + '". ' + plural(run.maxPerformers, 'performer') +
          ' at most, listed ' + (run.alphabetical ? 'alphabetically' : 'by scene count') + '. Names ' +
          'at most ' + run.maxNameBytes + ' bytes with their extension' + (run.maxPath ? ', and full paths at ' +
          'most ' + run.maxPath + ' characters' + (auto ? ' (Auto: ' + auto.why + ')' : '') : '') + '.');
      });
      run.nodes = parseTemplate(run.template);
      run.used = templateTokens(run.nodes);
      run.specs = {};
      var bad = [];
      run.used.forEach(function (tok) {
        var spec = tokenSpec(tok);
        if (!spec) bad.push(tok);
        else if (spec.error) throw new Error('the rename template\'s "' + tok + '" is not a token: ' + spec.error + '.');
        else run.specs[tok] = spec;
      });
      if (bad.length) {
        throw new Error('the rename template names ' + plural(bad.length, 'unknown token') + ': ' +
          bad.join(', ') + '. Known: ' + TOKENS.join(', ') + ', tag=<name>, rating<scale>, ' +
          'autoindex<start>.');
      }
      var uses = function (tok) { return run.used.indexOf(tok) !== -1; };
      run.autoTokens = run.used.filter(function (t) { return run.specs[t].kind === 'autoindex'; });
      if (run.autoTokens.length) {
        run.msg('INFO', 'The template has an index, so every file of a scene is renamed, and ' +
          'a name another file has, or is given first, takes the lowest free index.');
      }
      var api = coop().api && coop().api.SceneVariants;
      return Promise.all([
        pathDone,
        tagSetsFor(run),
        uses('basetitle') || uses('variantpostfix') ? titlePartsFor(run, api) : null,
        uses('stashid') ? stashIdsFor(run, api) : null,
      ]);
    },
    // Every file's name first, so a name any file has now is known before the first is
    // given - and only the name: holding every full scene until the plan was the whole
    // library's metadata in memory at once.
    index: {
      label: 'Reading every file\'s name, then planning scene by scene.',
      query: FILES_QUERY,
      each: function (scene, run) {
        var who = { id: scene.id };
        filesOf(scene).forEach(function (f) {
          var k = nameKey(folderOf(f), f.basename), was = run.existing[k], e = { scene: who, file: { id: f.id } };
          // Two files whose names differ only in case - a case-sensitive disk - keep the second as a
          // twin: any file then finds the other holding the name (`holderOf`). More than two need no more.
          if (was && was.file.id !== f.id) { if (!was.twin) was.twin = e; } else run.existing[k] = e;
        });
      },
    },
    plan: function (scene, field, run) {
      var files = filesOf(scene);
      if (!files.length) { run.noFile++; return null; }
      // What a job keeps of its scene: enough to name it in the log and to write it.
      var slim = { id: scene.id, title: sceneName(scene) };
      if (!run.autoTokens.length) files = files.slice(0, 1);
      var names = namesOf(run, scene, field), archive = null, jobs = [];
      if (!names) return null;
      files.forEach(function (f) {
        var who = sceneName(scene) + ' [' + scene.id + ']' +
          (filesOf(scene).length > 1 ? ', file "' + f.basename + '",' : '');
        var got = nameFor(scene, f, run, names);
        if (got.why) { run.msg('WARN', who + ' is skipped: ' + got.why + '.'); return; }
        var job = { scene: slim, file: { id: f.id }, folder: folderOf(f), from: f.basename, to: got.to,
          cut: got.cut };
        if (got.cutBy === 'path') {
          run.msg('WARN', who + ' has its new name cut to ' + got.full + ' characters: its folder\'s path ' +
            'leaves no more under the ' + run.maxPath + '-character path limit.');
        }
        if (got.to !== f.basename && !hasOwn(names.map, f.id)) {
          // Only added to, every name it holds kept (`withEveryFile`), so written whatever the lock.
          archive = archive || { scene: slim, value: archiveValue(withEveryFile(scene, names.map)),
            prev: names.raw };
          job.archive = archive;
        }
        run.claimed[nameKey(job.folder, got.to)] = { scene: slim, file: job.file };
        if (got.to !== f.basename) { jobs.push(job); return; }
        // Already named as the template says: nothing to write, but a line of its own, so
        // "why was this one left alone" has an answer the filter can find.
        run.same++;
        run.sceneLine('SAME', job, ': "' + f.basename + '" already has the name the template gives');
      });
      return jobs;
    },
    tail: function (job) {
      return ': "' + job.from + '" → "' + job.to + '"' + (job.archive ? ' (archived first)' : '');
    },
    op: 'SFMRename',
    // Before the renames: the missing archives, one per scene, so no file is renamed
    // whose original name is not kept. A file whose archive fails is not renamed.
    before: function (job) { return job.archive || null; },
    write: function (job) { return moveFile(job, job.to); },
    undo: function (job) { return moveFile(job, job.from); },
  };

  function titlePartsFor(run, api) {
    if (!api || typeof api.titleParts !== 'function') {
      run.msg('INFO', 'ᝯㄝₓ Scene Variants is not installed, so a base title is the ' +
        'scene\'s title and a variant postfix is empty.');
      return null;
    }
    run.progressEl.textContent = 'Asking ᝯㄝₓ Scene Variants for the variant sets…';
    return api.titleParts().then(function (parts) {
      run.titleParts = parts || {};
    }, function (e) {
      run.msg('WARN', 'ᝯㄝₓ Scene Variants could not read the variant sets (' +
        (e && e.message ? e.message : e) + '), so a base title is the scene\'s title and ' +
        'a variant postfix is empty.');
    });
  }

  function stashIdsFor(run, api) {
    // COMPAT: a Scene Variants older than its `stashIds` (since SceneFilenameManager 0.4.0);
    // remove when never on its own: each plugin is updated on its own.
    if (!api || typeof api.stashIds !== 'function') {
      run.msg('INFO', 'ᝯㄝₓ Scene Variants is not installed, or is older than the ' +
        'stashid token, so stashid is empty.');
      return null;
    }
    return api.stashIds().then(function (worker) {
      run.stashIdsOf = worker.of;
    }, function (e) {
      run.msg('WARN', 'ᝯㄝₓ Scene Variants could not read its settings (' +
        (e && e.message ? e.message : e) + '), so stashid is empty.');
    });
  }

  // Every tag and alias, lower-cased, to the tag; each tag's children by id.
  var TAGS_QUERY = 'query SFMTags { findTags(filter: { per_page: -1 }) ' +
    '{ tags { id name aliases children { id } } } }';

  function tagIndex() {
    return gqlRequest(TAGS_QUERY, null).then(function (data) {
      var byName = {}, byId = {};
      (((data || {}).findTags || {}).tags || []).forEach(function (t) {
        byId[t.id] = t;
        [t.name].concat(t.aliases || []).forEach(function (n) {
          if (trim(n)) byName[trim(n).toLowerCase()] = t;
        });
      });
      return { byName: byName, byId: byId };
    });
  }

  // A tag and every tag under it, by id.
  function tagTreeIds(index, tag) {
    var out = [], queue = [tag];
    while (queue.length) {
      var t = queue.shift();
      if (!t || out.indexOf(t.id) !== -1) continue;
      out.push(t.id);
      // A tag's GraphQL `children`, an Array - not a DOM collection.
      var kids = t.children || [];
      kids.forEach(function (c) { queue.push(index.byId[c.id]); });
    }
    return out;
  }

  function tagSetsFor(run) {
    run.tagSets = {};
    var toks = run.used.filter(function (t) { return run.specs[t].kind === 'tag'; });
    if (!toks.length) return null;
    return tagIndex().then(function (index) {
      var missing = [];
      toks.forEach(function (tok) {
        var tag = index.byName[run.specs[tok].arg];
        if (tag) run.tagSets[tok] = tagTreeIds(index, tag);
        else missing.push(run.specs[tok].arg);
      });
      if (missing.length) {
        throw new Error('the rename template names ' + plural(missing.length, 'tag') +
          ' with no tag or alias of that name: ' + missing.join(', ') + '.');
      }
    });
  }

  // Same folder, new basename. Stash refuses a name already taken there, which lands
  // as that scene's error line rather than an overwrite.
  function moveFile(job, basename) {
    return { field: 'moveFiles', type: 'MoveFilesInput', sel: '',
      input: { ids: [job.file.id], destination_folder_id: job.folder,
        destination_basename: basename } };
  }

  // **Many scenes per request.** Each scene carries its own value, so there is no one
  // bulk delta to send the way Custom Fields Bulk Editor's Remove can; instead up to
  // `WRITE_BATCH` single updates travel as aliases of one mutation (`m0`, `m1`, …),
  // which GraphQL runs one after another. One request per scene was the round trip
  // paid tens of thousands of times over. Answers one error string, or null, per part:
  // an alias's own error is that scene's alone, and a request-wide one is everybody's.
  var WRITE_BATCH = 100;

  function sendBatch(opName, parts) {
    var decl = [], body = [], vars = {};
    parts.forEach(function (p, i) {
      decl.push('$i' + i + ': ' + p.type + '!');
      body.push('m' + i + ': ' + p.field + '(input: $i' + i + ')' + p.sel);
      vars['i' + i] = p.input;
    });
    return fetch('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'mutation ' + opName + '(' + decl.join(', ') + ') { ' +
        body.join(' ') + ' }', variables: vars }),
    }).then(function (resp) { return resp.json(); }).then(function (json) {
      var own = {}, general = null;
      (json.errors || []).forEach(function (e) {
        var at = e && e.path && e.path[0];
        if (typeof at === 'string' && /^m\d+$/.test(at)) own[at] = e.message;
        else general = (e && e.message) || 'the request failed';
      });
      // `moveFiles` is `Boolean!`, so one alias's error nulls the whole `data` though every
      // other alias ran: with no `data` and every error an alias's own, the rest landed.
      var data = json.data || {}, nulled = json.data == null && !general && Object.keys(own).length > 0;
      return parts.map(function (p, i) {
        var k = 'm' + i;
        if (own[k]) return own[k];
        if (nulled) return null;
        if (data[k] == null || data[k] === false) return general || 'the server did not confirm it';
        return null;
      });
    });
  }

  var TASKS = [ARCHIVE_TASK, RESTORE_TASK, RENAME_TASK];
  var TASK_NAMES = TASKS.map(function (t) { return t.name; });

  // ── Carrying archived names to the scene a file moves to ──────────────────
  //
  // Stash moves a file to another scene in two saves: Reassign on a scene's File Info
  // tab (`sceneAssignFile`, never the primary file) and Merge (`sceneMerge`), which
  // deletes the source scenes, custom fields and all. So the scenes the files leave are
  // read before the save goes through, the destination after it, and where a moved file
  // had an archived name the destination has not, a dialog offers to add it there.
  // Merge's own dialog may have copied a source's value into the destination, where a
  // plain stem would read as the destination's primary file: the value is rebuilt from
  // what the destination held before.
  // A lookup by ids through Core's `readByIds`: one gone since is only missing from the answer, never the whole lookup refused
  // (the user, 2026-11-09). `q` takes them as `$ids`; null when none is left.
  function readIds(q, ids) { return C.readByIds(ids, function (some) { return gqlRequest(q, { ids: some }); }); }
  var MOVE_SCENES_QUERY = 'query SFMMoveScenes($ids: [ID!]) { findScenes(ids: $ids, ' +
    'filter: { per_page: -1 }) { scenes { id title custom_fields files { id basename ' +
    'parent_folder { id } } } } }';
  // COMPAT: a Stash whose files have no `scenes` back-reference (since
  // SceneFilenameManager 1.5.5); remove when the least Stash this supports has one.
  // A Reassign names the file, not the scene it leaves. A file on the Stash this targets
  // carries no `scenes` back-reference - Stash's development branch adds one - and no
  // filter matches a file id, so the scenes holding it are found by its path: read the
  // path, then every scene with a file at exactly that path.
  var FILE_PATH_QUERY = 'query SFMFilePath($id: ID) { findFile(id: $id) { path } }';
  var FILE_SCENES_QUERY = 'query SFMFileScenes($path: String!) { findScenes(scene_filter: ' +
    '{ path: { value: $path, modifier: EQUALS } }, filter: { per_page: -1 }) { scenes { id title ' +
    'custom_fields files { id basename parent_folder { id } } } } }';

  // The move a request makes, or null: `{ dest, sources }` for a merge, `{ dest, fileId }`
  // for a reassign.
  function fileMoveOf(init) {
    if (!init || typeof init.body !== 'string') return null;
    var body;
    try { body = JSON.parse(init.body); } catch (e) { return null; }
    var q = body && typeof body.query === 'string' ? body.query : '';
    var input = body && body.variables && body.variables.input;
    if (!input) return null;
    if (/\bsceneMerge\s*\(/.test(q) && input.destination != null) {
      return { dest: String(input.destination), sources: [].concat(input.source || []).map(String) };
    }
    if (/\bsceneAssignFile\s*\(/.test(q) && input.scene_id != null && input.file_id != null) {
      return { dest: String(input.scene_id), fileId: String(input.file_id) };
    }
    return null;
  }

  // The destination's value rebuilt from what it held before, plus the archived name of
  // every file it has now that a source scene had one for.
  function carried(move, scene, field) {
    var map = {}, added = [];
    var before = move.destBefore ? archivedNames(move.destBefore, field).map : {};
    Object.keys(before).forEach(function (k) { map[k] = before[k]; });
    filesOf(scene).forEach(function (f) {
      if (hasOwn(map, f.id)) return;
      move.sources.some(function (src) {
        var m = archivedNames(src, field).map;
        if (!hasOwn(m, f.id)) return false;
        map[f.id] = m[f.id];
        added.push({ id: f.id, name: m[f.id] });
        return true;
      });
    });
    return { map: map, added: added };
  }

  function carryTask(move) {
    return {
      title: 'Carry Archived Filenames',
      legend: 'A file moved to this scene had its name archived on the scene it came from. ' +
        'The line names the scene the file is in now, with its id in brackets, then the ' +
        'archived names Apply N Changes adds to its field, so Restore Original Filenames can still ' +
        'put them back, and what the field then holds; a reassign also takes the name off the ' +
        'scene the file left.',
      verb: 'to carry over',
      op: 'SFMCarry',
      undoRemovesField: true,
      read: function (run) {
        run.scanned = run.total = 1 + (move.sourcesAfter || []).length;
        run.planScene(move.destAfter);
        (move.sourcesAfter || []).forEach(function (sc) { run.planScene(sc); });
        return Promise.resolve();
      },
      // The destination is planned first (`read`), and says which moved files' names it will hold -
      // or holds already - and through which job: the scene a file left gives up only those, and only
      // once that job is written (`needs`, in `go`). A destination whose field cannot take them keeps
      // the names where they are, rather than in neither place.
      plan: function (scene, field, run) {
        if (String(scene.id) !== move.dest) return leftBehind(move, scene, field, run);
        var c = carried(move, scene, field), now = namesOf(run, scene, field);
        run.carry = { held: {}, job: null };
        if (!now) return null;
        var holds = function (map) {
          [].concat(move.fileId || []).map(String).forEach(function (id) { if (hasOwn(map, id)) run.carry.held[id] = true; });
        };
        if (!c.added.length) { holds(now.map); return null; }
        var value = archiveValue(c.map);
        if (value === now.raw) { holds(now.map); return null; }
        holds(c.map);
        return (run.carry.job = { scene: scene, value: value, prev: now.raw, added: c.added });
      },
      tail: function (job, field, undone) {
        return job.left ? ': ' + job.left.map(function (a) { return '"' + a.name + '" [' + a.id + ']'; }).join(', ') +
          ' taken off "' + field + '", ' + (job.left.length === 1 ? 'its file' : 'their files') + ' now in scene ' + move.dest
          : ARCHIVE_TASK.tail(job, field, undone);
      },
      write: function (job, field) {
        if (!job.remove) return ARCHIVE_TASK.write(job, field);
        return { field: 'sceneUpdate', type: 'SceneUpdateInput', sel: ' { id }',
          input: { id: job.scene.id, custom_fields: { remove: [field] } } };
      },
      undo: ARCHIVE_TASK.undo,
      closed: move.release,
    };
  }

  // Whether a scene a reassigned file left still holds its archived name.
  function leavesName(move, field) {
    var id = move.fileId ? String(move.fileId) : null;
    return !!id && (move.sourcesAfter || []).some(function (sc) {
      return hasOwn(archivedNames(sc, field).map || {}, id) && !filesOf(sc).some(function (f) { return String(f.id) === id; });
    });
  }

  // The scene a reassigned file left: its archived name goes with the file rather than stay
  // behind as a name for a file the scene no longer has. The field goes where nothing is left,
  // locked or not: a lock stops edits by hand, never this plugin's own (the user, 2026-11-22).
  function leftBehind(move, scene, field, run) {
    var now = namesOf(run, scene, field);
    if (!now || now.raw == null) return null;
    var carry = run.carry || { held: {} };
    var gone = [].concat(move.fileId || []).map(String).filter(function (id) {
      return hasOwn(now.map, id) && !filesOf(scene).some(function (f) { return String(f.id) === id; }) &&
        hasOwn(carry.held, id);
    });
    if (!gone.length) return null;
    var map = {};
    Object.keys(now.map).forEach(function (k) { if (gone.indexOf(k) === -1) map[k] = now.map[k]; });
    var left = gone.map(function (id) { return { id: id, name: now.map[id] }; });
    return Object.keys(map).length
      ? { scene: scene, value: archiveValue(map), prev: now.raw, added: [], left: left, needs: carry.job }
      : { scene: scene, remove: true, prev: now.raw, added: [], left: left, needs: carry.job };
  }

  // Reads what the move is about to take away, lets the save through, then reads where
  // the files went. Any read that fails lets the save through untouched.
  function watchMove(orig, self, args, move) {
    var field;
    move.release = settle('scene', move.dest);
    var before = settingsReady().then(function (s) {
      field = fieldName(s);
      if (move.fileId) {
        return Promise.all([
          gqlRequest(FILE_PATH_QUERY, { id: move.fileId }).then(function (d) {
            var path = (d.findFile || {}).path;
            return path ? gqlRequest(FILE_SCENES_QUERY, { path: path }) : {};
          }),
          readIds(MOVE_SCENES_QUERY, [move.dest]),
        ]).then(function (r) {
          move.sources = ((r[0].findScenes || {}).scenes || []).filter(function (sc) {
            return String(sc.id) !== move.dest;
          });
          move.destBefore = (((r[1] || {}).findScenes || {}).scenes || [])[0] || null;
        });
      }
      return readIds(MOVE_SCENES_QUERY, move.sources.concat([move.dest])).then(function (d) {
        var scenes = ((d || {}).findScenes || {}).scenes || [];
        move.destBefore = scenes.filter(function (sc) { return String(sc.id) === move.dest; })[0] || null;
        move.sources = scenes.filter(function (sc) { return String(sc.id) !== move.dest; });
      });
    });
    return before.then(function () {
      var resp = orig.apply(self, args);
      Promise.resolve(resp).then(function () {
        // What the save did is read back from the server, not out of its answer.
        return readIds(MOVE_SCENES_QUERY, [move.dest].concat(move.fileId
          ? (move.sources || []).map(function (sc) { return String(sc.id); }) : []));
        // A reassign's source scene too, as it is after the move: the name it keeps for a file
        // it no longer has is taken off it.
      }).then(function (d) {
        move.destAfter = (((d || {}).findScenes || {}).scenes || []).filter(function (sc) { return String(sc.id) === move.dest; })[0];
        move.sourcesAfter = move.fileId ? (((d || {}).findScenes || {}).scenes || []).filter(function (sc) {
          return String(sc.id) !== move.dest;
        }) : [];
        // Nothing to carry - the destination holds the name already - may still leave one behind.
        if (!move.destAfter || !carried(move, move.destAfter, field).added.length && !leavesName(move, field)) return move.release();
        if (_active) {
          sfm('[sfm] A moved file\'s archived name was not carried to scene ' + move.dest +
            ': another ' + PLUGIN_SHORT_NAME + ' dialog is open.');
          return move.release();
        }
        startRun(carryTask(move));
      }).then(null, function () { move.release(); });
      return resp;
    }, function () {
      move.release();
      return orig.apply(self, args);
    });
  }

  // Installed once per page; a second evaluation of this script replaces the handler
  // rather than wrapping `fetch` again.
  function installMoveWatch() {
    var handle = coop().sfmMoveWatch = coop().sfmMoveWatch || {};
    handle.react = function (orig, self, args) {
      var move = /\/graphql([?#]|$)/.test(String(args[0])) ? fileMoveOf(args[1]) : null;
      // A sibling's bulk merge raises no dialog. This plugin's own lease is held only while
      // one of its dialogs writes, and `watchMove` opens none while one is open.
      if (!move || foreignLease(PLUGIN_ID)) return orig.apply(self, args);
      return watchMove(orig, self, args, move);
    };
    if (handle.installed || typeof window.fetch !== 'function') return;
    handle.installed = true;
    var orig = window.fetch;
    window.fetch = function () {
      try {
        return handle.react(orig, this, arguments);
      } catch (e) {
        return orig.apply(this, arguments);
      }
    };
  }

  // ── The dialog ────────────────────────────────────────────────────────────

  var _active = null;

  function startRun(task) {
    if (_active) { _active.focus(); return; }
    _active = new Run(task);
    _active.begin();
  }

  function Run(task) {
    this.task = task;
    this.logText = [];
    this.logMeta = [];    // per kept line: { kind, id, nameLen, cut }, trimmed with logText
    this.shown = 0;       // lines in the DOM
    this.matched = 0;     // kept lines the filter lets through
    this.filter = { off: {}, cut: false, find: '' };
    this.jobs = [];       // what the scan found to do
    this.changes = [];    // what Apply N Changes wrote, newest last, for Undo
    this.scanned = 0;
    this.total = 0;
    this.noFile = 0;
    this.same = 0;        // files already named as planned, left alone
    this.written = 0;
    this.failed = this.unknown = 0;
    this.state = 'scanning';
    this.stopped = false;
    this.scanFailed = false;
    this.stale = false;
    this.build();
  }

  Run.prototype.build = function () {
    injectStyle();
    var self = this;
    this.backdrop = el('div', 'sfm-backdrop');
    this.modal = el('div', 'sfm-modal');
    this.backdrop.appendChild(this.modal);

    var head = el('div', 'sfm-head');
    var foldTitle = head.appendChild(el('div', 'sfm-title', PLUGIN_SHORT_NAME + ' - ' + this.task.title));
    this.staleEl = el('div', 'sfm-stale sfm-hidden', '');
    head.appendChild(this.staleEl);
    head.appendChild(el('div', 'sfm-warn',
      'Backing up your database before proceeding is strongly recommended. Undo only reverses what this ' +
      'dialog wrote, while it stays open, and cannot account for changes made elsewhere in the ' +
      'meantime.'));
    this.noteEl = el('div', 'sfm-note sfm-hidden', '');
    head.appendChild(this.noteEl);
    var foldPart1 = head.appendChild(el('div', 'sfm-legend', this.task.legend));
    // The description folded under the title (Core's `foldDesc`; the user, 2026-11-11: "Can you do that on all busy task dialogs?").
    C.foldDesc(foldTitle, [foldPart1], 'sfm ' + this.task.title);
    this.modal.appendChild(head);

    this.progressEl = el('div', 'sfm-progress', 'Starting…');
    this.modal.appendChild(this.progressEl);
    this.modal.appendChild(this.filterBar());
    this.logEl = el('div', 'sfm-log');
    this.modal.appendChild(this.logEl);

    var foot = el('div', 'sfm-foot');
    this.goBtn = button('Apply', 'sfm-go');
    paintButton(this.goBtn, PLUGIN_BTN_VARIANT);
    this.undoBtn = button('Undo', 'sfm-undo sfm-hidden');
    paintButton(this.undoBtn, PLUGIN_BTN_VARIANT);
    this.stopBtn = button('Stop', 'sfm-stop sfm-hidden');
    // Rename only: a template or a limit changed in the settings, or a pass written and
    // undone, is a plan worth reading again without closing the dialog and its Undo.
    this.rescanBtn = button('Rescan', 'sfm-rescan sfm-hidden');
    this.rescanBtn.title = '# Read your settings and the library again and plan afresh, on a ' +
      'cleared log\n**Undo** for what this dialog has already written is kept.';
    this.rescanBtn.addEventListener('click', function () { self.rescan(); });
    this.copyBtn = button('Copy Log', 'sfm-copy');
    this.copyBtn.title = 'Copy the counters and every line of the log as plain text.';
    this.saveLogBtn = button('Save Log', 'sfm-savelog');
    this.saveLogBtn.title = '# Download what **Copy Log** copies as a text file named by the date and time\nA long log ' +
      'may be too large to paste, and a file can be kept with the backup.';
    this.closeBtn = button('Close', 'sfm-close');
    // Apply renames files on the disk: asked whatever Core's switches say (`pressTwice`, `always`; the user, 2026-11-25: "(c) As
    // proposed (cannot be undone)"). Undo is an other write.
    this.goBtn.addEventListener('click', function () { if (C.pressTwice(self, self.goBtn, 'always', 'apply')) self.go(); });
    this.undoBtn.addEventListener('click', function () { if (C.pressTwice(self, self.undoBtn, 'write', 'undo')) self.undo(); });
    this.stopBtn.addEventListener('click', function () { self.stop(); });
    this.copyBtn.addEventListener('click', function () { self.copyLog(); });
    this.saveLogBtn.addEventListener('click', function () { saveLogFile('scene-filename-manager', self.logLines()); });
    this.closeBtn.addEventListener('click', function () { self.close(); });
    this.unselAllBtn = button('Unselect All', 'sfm-unselall sfm-hidden');
    this.selAllBtn = button('Select All', 'sfm-selall sfm-hidden');
    this.unselAllBtn.addEventListener('click', function () { if (!self.unselAllBtn.disabled) self.tickAll(false); });
    this.selAllBtn.addEventListener('click', function () { if (!self.selAllBtn.disabled) self.tickAll(true); });
    // The footer's one order (`.docs/decisions/dialog-chrome.md`; the user, 2026-11-23, the UI audit's A4): the write, the
    // way out, Stop, Undo, Rescan, Copy Log, Save Log, the dialog's own extras, then the selection pair at the right.
    [this.goBtn, this.closeBtn, this.stopBtn, this.undoBtn, this.rescanBtn, this.copyBtn, this.saveLogBtn, this.unselAllBtn, this.selAllBtn]
      .forEach(function (b) { foot.appendChild(b); });
    this.modal.appendChild(foot);

    wireEscape(this, 'sfm');
    document.body.appendChild(this.backdrop);
  };

  Run.prototype.focus = function () {
    if (this.modal && this.modal.scrollIntoView) this.modal.scrollIntoView();
  };

  Run.prototype.show = function (node, visible) {
    node.className = node.className.replace(/\s*sfm-hidden/g, '') + (visible ? '' : ' sfm-hidden');
  };

  Run.prototype.note = function (text) {
    this.noteEl.textContent = text || '';
    this.show(this.noteEl, !!text);
  };

  // Every line is kept as text with a small record beside it, so the filter can redraw
  // any of them - a scene's line with its link - from the buffer Copy Log already keeps.
  Run.prototype.appendLine = function (text, rec) {
    this.logged = (this.logged || 0) + 1;
    this.logText.push(text);
    this.logMeta.push(rec);
    // Bounded, because the copy buffer is what a library-wide run grows without limit.
    var dropped = keepLog(this.logText);
    if (dropped) this.logMeta.splice(0, dropped);
    this.logDropped = (this.logDropped || 0) + dropped;
    if (!this.passes(text, rec)) return;
    this.matched++;
    this.addNode(this.lineNode(text, rec));
    this.scrollLog();
  };

  Run.prototype.addNode = function (line) {
    if (this.spinEl) this.logEl.insertBefore(line, this.spinEl);
    else this.logEl.appendChild(line);
    // `firstChild` is always a line: the spinner sits last.
    if (++this.shown > linesDrawn() && this.logEl.firstChild) {
      this.logEl.removeChild(this.logEl.firstChild);
      this.shown--;
    }
  };

  Run.prototype.msg = function (kind, message) {
    this.appendLine('[' + kind + '] ' + message, { kind: kind });
  };

  // A line naming a scene: the scene is a link and a hover card, `logText` keeps the text.
  Run.prototype.sceneLine = function (kind, job, tail) {
    var name = sceneName(job.scene) + ' [' + job.scene.id + ']';
    this.appendLine('[' + kind + '] ' + name + tail,
      { kind: kind, id: job.scene.id, nameLen: name.length, cut: !!job.cut, job: kind === 'PLAN' ? job : null });
  };

  // A PLAN line has a box, ticked: Apply N Changes writes its scene, and leaves an unticked one alone (the user, 2026-11-12: "Do all
  // of them"). The tick is the job's (`skip`), so a line drawn again, or filtered away, keeps it; the line's words tick it too.
  Run.prototype.lineNode = function (text, rec) {
    var line = lineNode(text, rec), job = rec.job, self = this;
    if (!job) return line;
    var box = el('input', 'sfm-tick');
    box.type = 'checkbox';
    box.checked = !job.skip;
    box.title = '# Ticked, **Apply N Changes** writes this line with the others ticked\nUnticked, it is left alone.';
    box.addEventListener('change', function () { job.skip = !box.checked; self.syncFooter(); });
    line.insertBefore(box, line.firstChild);
    line._job = job;
    line._box = box;
    this.lockBox(line);
    C.tickLine(line, box, function () { box.checked = !box.checked; job.skip = !box.checked; self.syncFooter(); });
    return line;
  };
  // Live while the dialog lists, and for a scene not written yet.
  Run.prototype.lockBox = function (line) {
    var j = line._job;
    if (j) line._box.disabled = this.state !== 'listing' || !!(j.written || j.failed || j.unknown);
  };

  function lineNode(text, rec) {
    if (!rec.id) return idMarks(el('div', 'sfm-line sfm-' + rec.kind, text));
    var head = '[' + rec.kind + '] ';
    var line = el('div', 'sfm-line sfm-' + rec.kind);
    line.appendChild(el('span', null, head));
    var link = el('a', 'sfm-elink', idCut(text.substr(head.length, rec.nameLen), rec.id));   // the name ends in its own id: drawn as Core's id switch says
    link.href = '/scenes/' + rec.id;
    link.target = linkTarget();
    link.rel = 'noopener noreferrer';
    entityTip(link, 'scenes', rec.id);
    line.appendChild(link);
    line.appendChild(el('span', null, text.slice(head.length + rec.nameLen)));
    return idMarks(line);
  }

  // ── The log's filter ──────────────────────────────────────────────────────
  //
  // A library-wide rename writes tens of thousands of lines and the dialog draws the last
  // thousand, so the ones worth reading - a warning, an error, a name cut to fit - scroll
  // away under the plan. The filter picks which kept lines are drawn: by kind, names cut
  // to fit, and text found anywhere in the line. It changes what the screen shows and
  // nothing else, so it stays live through a run; Copy Log still copies every line.
  var LOG_KINDS = ['PLAN', 'SAME', 'EDIT', 'UNDO', 'INFO', 'WARN', 'ERROR'];
  var KIND_TIPS = {
    PLAN: 'The changes the scan found, before they are written.',
    SAME: 'The files that already have the name the template gives, left alone.',
    EDIT: 'The changes written.',
    RENAME: 'The files renamed.',
    UNDO: 'The changes Undo put back.',
    INFO: 'Notes on the run: what was read, what was recorded, totals.',
    WARN: 'What was skipped, and why.',
    ERROR: 'What failed to write.',
  };

  // What a written line is called: a rename renames, every other task edits a field.
  function doneKind(task) { return task === RENAME_TASK ? 'RENAME' : 'EDIT'; }

  Run.prototype.filterBar = function () {
    var self = this, bar = el('div', 'sfm-filter');
    bar.appendChild(el('span', 'sfm-filter-label', 'Show:'));
    LOG_KINDS.forEach(function (kind) {
      if (kind === 'EDIT') kind = doneKind(self.task);
      var box = el('input');
      box.type = 'checkbox';
      box.checked = true;
      box.addEventListener('change', function () {
        if (box.checked) delete self.filter.off[kind]; else self.filter.off[kind] = true;
        self.redraw();
      });
      var label = el('label', 'sfm-filter-kind sfm-' + kind);
      label.title = 'Turn off to hide these lines. ' + KIND_TIPS[kind];
      label.appendChild(box);
      label.appendChild(el('span', null, kind));
      bar.appendChild(label);
      // COMPAT: a Core with no `filterTick`, where a filter stays a tick (since GTTxCore 6.82.0); remove when the Core floor is 6.82.0.
      if (C.filterTick) C.filterTick(label, box);
    });
    if (this.task === RENAME_TASK) {
      var cut = el('input');
      cut.type = 'checkbox';
      cut.addEventListener('change', function () { self.filter.cut = !!cut.checked; self.redraw(); });
      var cutLabel = el('label', 'sfm-filter-kind gttx-opt sfm-filter-cut');
      cutLabel.title = '# Show only the names cut to fit the **Maximum Filename Length** or the **Maximum Full ' +
        'Path Length**';
      cutLabel.appendChild(cut);
      cutLabel.appendChild(el('span', null, 'Only cut names'));
      bar.appendChild(cutLabel);
      // COMPAT: a Core with no `filterTick`, where a filter stays a tick (since GTTxCore 6.82.0); remove when the Core floor is 6.82.0.
      if (C.filterTick) C.filterTick(cutLabel, cut);
    }
    var find = el('input', 'sfm-filter-find');
    find.type = 'search';
    find.placeholder = 'Find in the log';
    find.title = '# Show only the lines holding this text, in any case\nSearches every line kept, not only those on screen.';
    find.addEventListener('input', function () {
      self.filter.find = String(find.value || '').toLowerCase();
      self.redraw();
    });
    bar.appendChild(find);
    return bar;
  };

  Run.prototype.filtering = function () {
    var f = this.filter;
    return f.cut || !!f.find || Object.keys(f.off).length > 0;
  };

  Run.prototype.passes = function (text, rec) {
    var f = this.filter;
    if (f.off[rec.kind]) return false;
    if (f.cut && !rec.cut) return false;
    return !f.find || text.toLowerCase().indexOf(f.find) !== -1;
  };

  // The last `linesDrawn()` kept lines the filter lets through, oldest first.
  Run.prototype.redraw = function () {
    var keep = [], matched = 0;
    for (var i = this.logText.length - 1; i >= 0; i--) {
      if (!this.passes(this.logText[i], this.logMeta[i])) continue;
      matched++;
      if (keep.length < linesDrawn()) keep.push(i);
    }
    while (this.logEl.firstChild && this.logEl.firstChild !== this.spinEl) {
      this.logEl.removeChild(this.logEl.firstChild);
    }
    this.shown = 0;
    this.matched = matched;
    for (var k = keep.length - 1; k >= 0; k--) {
      this.addNode(this.lineNode(this.logText[keep[k]], this.logMeta[keep[k]]));
    }
    this.progress();
    this.scrollLog();
  };

  Run.prototype.scrollLog = function () {
    var self = this;
    if (this.scrollQueued) return;
    this.scrollQueued = true;
    setTimeout(function () {
      self.scrollQueued = false;
      self.logEl.scrollTop = self.logEl.scrollHeight || 0;
    }, 0);
  };

  Run.prototype.progress = function () {
    var parts = ['Scanned ' + (this.total ? this.scanned + ' of ' + plural(this.total, 'scene')
      : plural(this.scanned, 'scene'))];
    parts.push(plural(this.jobs.length, this.task.unit || 'scene') + ' ' + this.task.verb);
    if (this.noFile) parts.push(plural(this.noFile, 'scene') + ' with no file, skipped');
    if (this.same) parts.push(plural(this.same, 'file') + ' already named, left alone');
    if (this.written) parts.push(this.written + ' written');
    if (this.failed) parts.push(plural(this.failed, 'failure'));
    if (this.filtering()) {
      parts.push(plural(this.matched, 'line') + ' match the filter' +
        (this.matched > linesDrawn() ? ', showing the last ' + linesDrawn() : ''));
    } else if ((this.logged || 0) > linesDrawn()) {
      parts.push('showing the last ' + linesDrawn() + ' of ' + this.logged + ' lines');
    }
    this.progressEl.textContent = parts.join('. ') + '.';
  };

  Run.prototype.spin = function (on) {
    if (!on) {
      if (this.spinEl && this.spinEl.parentNode) this.spinEl.parentNode.removeChild(this.spinEl);
      this.spinEl = null;
      return;
    }
    if (this.spinEl) return;
    this.spinEl = this.logEl.appendChild(C.busyCursor('div', 'sfm-spin'));
  };

  // A flag on the job rather than a search of `changes`, which was a pass over every
  // write per job - quadratic, and seconds of it on a library-sized run.
  Run.prototype.pending = function () {
    return this.jobs.filter(function (j) { return !j.written && !j.failed && !j.unknown; });
  };
  Run.prototype.ticked = function () { return this.pending().filter(function (j) { return !j.skip; }); };
  // Select All and Unselect All: every scene not written yet, its line drawn or not.
  Run.prototype.tickAll = function (on) {
    if (this.state !== 'listing') return;
    this.pending().forEach(function (j) { j.skip = !on; });
    this.redraw();
    this.syncFooter();
  };

  Run.prototype.setState = function (state) {
    this.state = state;
    this.spin(state !== 'listing');
    this.syncFooter();
  };

  // The footer is the one place that says what can be pressed now, and why not.
  Run.prototype.syncFooter = function () {
    var busy = this.state !== 'listing';
    var writing = this.state === 'writing' || this.state === 'undoing';
    var left = this.pending().length, ticked = this.ticked().length, self = this;
    this.goBtn.disabled = busy || this.stale || !ticked;
    // `Apply N Changes`, the count what a press writes (the UI audit's B9, 2026-11-23).
    var caption = (ticked ? 'Apply ' + plural(ticked, 'Change') : 'Apply') + C.pressDots('always');
    if (this.goBtn.textContent !== caption) this.goBtn.textContent = caption;
    this.goBtn.title = this.stale ? '# This page is running an older script than the one ' +
      'installed\nReload it first.'
      : busy ? 'Wait for the ' + (this.state === 'scanning' ? 'scan' : 'write') + ' to finish.'
        : !left ? 'Nothing is left ' + this.task.verb + '.'
          : !ticked ? 'Nothing is ticked.'
            : 'Write the ' + plural(ticked, this.task.unit || 'scene') + ' ticked' + (ticked < left ? ' of ' + left + ' listed' : '') + '.';
    Array.prototype.slice.call(this.logEl.childNodes).forEach(function (n) { if (n._job) self.lockBox(n); });
    this.show(this.unselAllBtn, left > 0);
    this.show(this.selAllBtn, left > 0);
    this.unselAllBtn.disabled = busy || !ticked;
    this.selAllBtn.disabled = busy || ticked === left;
    this.unselAllBtn.title = !busy && !ticked ? 'No line is ticked.' : 'Untick every PLAN line not written yet, shown or not.';
    this.selAllBtn.title = !busy && ticked === left ? 'Every line is ticked already.' : 'Tick every PLAN line not written yet, shown or not.';
    this.show(this.undoBtn, this.changes.length > 0);
    this.undoBtn.textContent = 'Undo' + C.pressDots('write');
    this.undoBtn.disabled = busy;
    this.show(this.stopBtn, writing);
    this.show(this.rescanBtn, this.task === RENAME_TASK);
    this.rescanBtn.disabled = busy;
    this.closeBtn.disabled = writing;
    // Green once nothing is left to write; an error, a write with no answer, a stopped pass
    // or a stale script keeps it gray. An offered Undo does not take the green away.
    var clean = !busy && !left && !this.scanFailed && !this.failed && !this.unknown && !this.stopped &&
      !this.stale;
    paintButton(this.closeBtn, clean ? 'btn-success' : 'btn-secondary');
    // One exit, two words (the UI audit's A3; the user, 2026-11-23: "Cancel"): Cancel while a press of the write button
    // would write, Close once there is nothing to decline.
    var exitWord = this.goBtn.disabled ? 'Close' : 'Cancel';
    if (this.closeBtn.textContent !== exitWord) this.closeBtn.textContent = exitWord;
    this.closeBtn.title = exitWord === 'Cancel' ? '# Close this dialog without writing\nWhat is listed stays as it is in the library.' : 'Close this dialog.';
  };

  Run.prototype.begin = function () {
    var self = this;
    this.setState('scanning');
    this.progressEl.textContent = 'Reading your settings…';
    checkStale(this);
    // Noted, never stood down for: these runs are started by hand.
    var lease = foreignLease(PLUGIN_ID);
    if (lease) {
      this.note('Another plugin is running a bulk edit here (' + lease.label + '), so a ' +
        'scene may be read a moment behind what it holds.');
    }
    settingsReady().then(function (s) {
      self.field = fieldName(s);
      self.msg('INFO', 'Custom field: "' + self.field + '".');
      return readExtensions().then(function () { return self.task.prepare ? self.task.prepare(self, s) : null; });
    }).then(function () {
      if (self.stopped) return null;
      if (self.task.read) return self.task.read(self);
      var plan = function () {
        return self.scanPage(1, self.task.query || SCENE_QUERY, function (scene) { self.planScene(scene); });
      };
      if (!self.task.index) return plan();
      // A task that plans against the whole library reads what it needs of every scene
      // first, lightly, then plans page by page, keeping nothing of a page but its jobs.
      self.msg('INFO', self.task.index.label);
      return self.scanPage(1, self.task.index.query, function (scene) { self.task.index.each(scene, self); })
        .then(function () {
          if (self.stopped) return null;
          self.scanned = 0;
          return plan();
        });
    }).then(function () {
      if (self.stopped) return;
      if (!self.jobs.length) self.msg('INFO', 'Nothing ' + self.task.verb + '.');
      self.progress();
      self.setState('listing');
    }, function (e) {
      if (self.stopped) return;
      self.scanFailed = true;
      self.msg('ERROR', 'The scan failed: ' + (e && e.message ? e.message : e));
      self.progress();
      self.setState('listing');
    });
  };

  Run.prototype.scanPage = function (page, query, each) {
    var self = this;
    if (this.stopped) return Promise.resolve();
    return gqlRequest(query, { filter: { page: page, per_page: READ_PAGE, sort: 'id',
      direction: 'ASC' } }).then(function (data) {
      if (self.stopped) return null;
      var res = data.findScenes || {}, scenes = res.scenes || [];
      self.total = res.count || 0;
      scenes.forEach(function (scene) {
        self.scanned++;
        each(scene);
      });
      self.progress();
      if (scenes.length === READ_PAGE && self.scanned < self.total) return self.scanPage(page + 1, query, each);
      return null;
    });
  };

  // A task's plan for a scene is a job, a list of them, or nothing.
  Run.prototype.planScene = function (scene) {
    var self = this;
    [].concat(this.task.plan(scene, this.field, this) || []).forEach(function (job) {
      self.jobs.push(job);
      self.sceneLine('PLAN', job, self.task.tail(job, self.field));
    });
  };

  // One batch per request, the lease renewed before each, Stop read between them.
  Run.prototype.runJobs = function (jobs, op, label, build, done) {
    var self = this, lease = C.lease(PLUGIN_ID, label, LEASE_TTL_MS), i = 0;
    this.stopped = false;
    function next() {
      if (i >= jobs.length || self.stopped) return Promise.resolve();
      var part = jobs.slice(i, i + WRITE_BATCH);
      i += part.length;
      lease.renew();
      return sendBatch(op, part.map(build)).then(function (errs) {
        part.forEach(function (job, k) { done(job, errs[k]); });
      }, function (e) {
        // No answer to read - a dropped connection, a proxy's error page: the server may have run
        // any of the batch, so none of it is called failed, written or undoable, and none is sent
        // again (`pending`); the line says so and what tells.
        part.forEach(function (job) { job.unknown = true; });
        self.unknown = (self.unknown || 0) + part.length;
        self.msg('WARN', plural(part.length, 'change') + ' sent with no answer to read (' +
          (e && e.message ? e.message : String(e)) + '): whether ' + (part.length === 1 ? 'it was' : 'they were') +
          ' written is unknown, and Undo does not cover ' + (part.length === 1 ? 'it' : 'them') +
          '. Rescan, or open the task again, to see where they stand.');
      }).then(function () { self.progress(); }).then(next);
    }
    return next().then(function () { lease.release(); }, function (e) {
      lease.release();
      throw e;
    });
  };

  // The jobs in their order: a run of them in batches (`runJobs`), and a rename that changes only letter case alone, through
  // Core's `moveFile` - two steps through a name of its own, as Stash refuses it in one on a disk that ignores case (the user,
  // 2026-11-16: "(b) go ahead"). `back`: an Undo's, the file going to `from`. Kept in order, so a file renamed twice goes back as
  // it went.
  function caseJob(job) { return !!job.file && C.caseOnly(job.to, job.from); }
  Run.prototype.runMixed = function (jobs, op, label, build, back, done) {
    var self = this, segs = [];
    jobs.forEach(function (j) {
      var c = caseJob(j), last = segs[segs.length - 1];
      if (last && last.c === c) last.list.push(j); else segs.push({ c: c, list: [j] });
    });
    return segs.reduce(function (p, seg) {
      return p.then(function () {
        if (self.stopped) return null;
        return seg.c ? self.runCased(seg.list, op, label, back, done) : self.runJobs(seg.list, op, label, build, done);
      });
    }, Promise.resolve());
  };
  Run.prototype.runCased = function (jobs, op, label, back, done) {
    var self = this, lease = C.lease(PLUGIN_ID, label, LEASE_TTL_MS), i = 0;
    function next() {
      if (i >= jobs.length || self.stopped) return Promise.resolve();
      var job = jobs[i++];
      lease.renew();
      return C.moveFile(op + 'Case', job.file.id, job.folder, back ? job.from : job.to, back ? job.to : job.from)
        .then(function () { done(job, null); }, function (e) { done(job, e && e.message ? e.message : String(e)); })
        .then(function () { self.progress(); }).then(next);
    }
    return next().then(function () { lease.release(); }, function (e) {
      lease.release();
      throw e;
    });
  };

  // Undo History, which ᝯㄝₓ Core keeps. A job here is one of two changes: a value
  // for the custom field (Archive, the archive a rename writes first, a carried name, or the
  // name a reassigned file leaves behind taken off - the field removed where none is left), or
  // a file's new name, which goes back by moving it in its folder under the old one.
  function journalEntry(job, field, reversed) {
    // `file`: its name is the file's, the scene having no title - so Undo History marks it (the user, 2026-11-16).
    var file = (!trim(job.scene.title) && !!(primaryFile(job.scene) || {}).basename) || undefined;
    var e = job.value !== undefined || job.remove
      ? { type: 'scenes', id: String(job.scene.id), name: sceneName(job.scene), file: file, field: 'custom_fields.' + field,
        before: job.prev == null ? undefined : job.prev, after: job.remove ? undefined : job.value }
      : { type: 'scenes', id: String(job.scene.id), name: sceneName(job.scene), file: file, field: 'files.' + job.file.id,
        before: job.from, after: job.to, folder: job.folder };
    if (reversed) { var b = e.before; e.before = e.after; e.after = b; }
    return e;
  }

  function journalPass(label) {
    return coop().journal.pass({ plugin: PLUGIN_SHORT_NAME, label: label, libraryWide: true });
  }

  Run.prototype.go = function () {
    if (this.state !== 'listing' || this.stale) return;
    var self = this, task = this.task, field = this.field, jobs = this.ticked();
    if (!jobs.length) return;
    // A new pass: a Stop pressed in the last one is spent, even where no archive is left
    // to write and `runJobs` would not clear it before the renames.
    this.stopped = false;
    this.setState('writing');
    var pass = journalPass(task.title), runId = pass.id;
    this.archiveFirst(jobs).then(function (wrote) {
      // The archives this pass wrote ahead of the renames are changes of their own; one an
      // earlier pass wrote is that pass's.
      pass.entries(wrote.map(function (st) { return journalEntry(st, field, false); }));
      // Only a file whose name is archived is renamed: a step a Stop left unsent waits
      // for the next Apply N Changes.
      jobs = jobs.filter(function (j) {
        var step = task.before ? task.before(j) : null;
        return !j.failed && (!step || step.done);
      });
      if (self.stopped) return null;
      // A job that `needs` another goes in a second round, and only where that one was written.
      var later = jobs.filter(function (j) { return j.needs; });
      jobs = jobs.filter(function (j) { return !j.needs; });
      var round = function (list) {
        return self.runMixed(list, task.op, PLUGIN_SHORT_NAME + ': ' + task.title,
          function (job) { return task.write(job, field); }, false, settleJob);
      };
      return round(jobs).then(function () {
        if (self.stopped || !later.length) return null;
        var ready = later.filter(function (j) {
          if (j.needs.written) return true;
          self.sceneLine('WARN', j, ': left as it is - the scene its files moved to was not given their archived names.');
          return false;
        });
        return ready.length ? round(ready) : null;
      });
      function settleJob(job, err) {
        if (err) {
          job.failed = true;
          self.failed++;
          self.sceneLine('ERROR', job, ': ' + err);
        } else {
          job.written = true;
          self.changes.push(job);
          self.written++;
          self.sceneLine(doneKind(task), job, task.tail(job, field));
          pass.entries([journalEntry(job, field, false)]);
          job.run = runId;
        }
      }
    }).then(function () {
      if (self.stopped) self.msg('WARN', 'Stopped. ' + plural(self.pending().length, self.task.unit || 'scene') +
        ' left unwritten.');
      pass.finish().then(function (line) { if (line) self.msg('INFO', line); });
      self.setState('listing');
    });
  };

  // A task with a `before` step writes it for every job that needs one ahead of the
  // job's own write: Rename archives the names it is about to change. A job whose step
  // fails is failed, and its own write is never sent. Not undone: an archived name is
  // true whatever happens to the file.
  // Jobs of one scene share one step, written once. Resolves to the steps it wrote.
  Run.prototype.archiveFirst = function (jobs) {
    var self = this, task = this.task, field = this.field;
    if (!task.before) return Promise.resolve([]);
    var need = [];
    jobs.forEach(function (j) {
      var step = task.before(j);
      // One with no answer to read is not sent again (`runJobs`); its file waits on a Rescan.
      if (step && !step.done && !step.queued && !step.unknown) { step.queued = true; need.push(step); }
    });
    if (!need.length) return Promise.resolve([]);
    return this.runJobs(need, 'SFMArchive', PLUGIN_SHORT_NAME + ': ' + task.title,
      function (step) { return ARCHIVE_TASK.write(step, field); },
      function (step, err) {
        if (err) step.error = err;
        else step.done = true;
      }).then(function () {
      // A step a Stop left unsent is asked for again by the next Apply N Changes.
      need.forEach(function (step) { step.queued = false; });
      jobs.forEach(function (j) {
        var step = task.before(j);
        if (step && step.unknown && !j.unknown) {
          j.unknown = true;
          self.sceneLine('WARN', j, ': not renamed - whether its filename was archived is unknown.');
        }
        if (!step || !step.error) return;
        j.failed = true;
        self.failed++;
        self.sceneLine('ERROR', j, ': the filename could not be archived, so the file ' +
          'is not renamed: ' + step.error);
      });
      return need.filter(function (step) { return step.done; });
    });
  };

  // An Archive is undone by removing the field it added, or the names it added to one.
  // Locked in Custom Fields Bulk Editor, the field may be added to and never taken from by hand;
  // this Undo takes back only what this dialog added, so it goes through, saying so (the user,
  // 2026-11-09). Restore's Undo renames files and touches no field.
  Run.prototype.undo = function () {
    if (this.state !== 'listing' || !this.changes.length) return;
    if (!this.task.undoRemovesField) { this.undoWrites(); return; }
    var self = this, field = this.field;
    this.setState('undoing');
    fieldLocks().then(function (locks) {
      self.setState('listing');
      if (locks && locks.isLocked(field)) {
        self.msg('INFO', '"' + field + '" is locked in ᝯㄝₓ Custom Fields Bulk Editor\'s Locked Custom Fields setting: what this ' +
          'dialog added to it on ' + plural(self.changes.length, 'scene') + ' is taken out all the same - a lock stops edits by hand.');
      }
      self.undoWrites();
    });
  };

  Run.prototype.undoWrites = function () {
    var self = this, task = this.task, field = this.field;
    var jobs = this.changes.slice().reverse();
    var pass = journalPass(task.title + ', undone');
    this.setState('undoing');
    this.runMixed(jobs, task.op + 'Undo', PLUGIN_SHORT_NAME + ': ' + task.title + ' (undo)',
      function (job) { return task.undo(job, field); }, true,
      function (job, err) {
        if (err) {
          self.failed++;
          self.sceneLine('ERROR', job, ': the undo failed: ' + err);
          return;
        }
        // Undone newest first, so the job is at the end: `lastIndexOf` finds it at once
        // where `indexOf` walked the whole list per scene.
        self.changes.splice(self.changes.lastIndexOf(job), 1);
        job.written = false;
        self.written--;
        self.sceneLine('UNDO', job, task.tail(job, field, true));
        if (!job.run) { pass.entries([journalEntry(job, field, true)]); return; }
        // Core reverses the run's entry for what this job wrote - its file's name, or the
        // field's value - and marks it undone there; what the job did not write stays done,
        // as the archive a rename wrote first does.
        pass.reverse(job.run, 'scenes', job.scene.id, journalEntry(job, field, false).field);
      }).then(function () {
      if (self.stopped) self.msg('WARN', 'Stopped. ' + plural(self.changes.length, self.task.unit || 'scene') +
        ' still written.');
      pass.finish().then(function (line) { if (line) self.msg('INFO', line); });
      self.setState('listing');
    });
  };

  // A fresh plan on a clean log: the settings read again, so an edited template or limit
  // counts, and every line and count of the last plan cleared. What was written stays in
  // `changes`, so Undo still reverses it, newest first.
  Run.prototype.rescan = function () {
    if (this.state !== 'listing') return;
    this.jobs = [];
    this.scanned = this.total = this.noFile = this.same = this.failed = this.unknown = 0;
    this.stopped = this.scanFailed = false;
    this.logText = [];
    this.logMeta = [];
    this.logged = this.logDropped = this.matched = 0;
    this.redraw();
    _settingsAt = 0;
    this.begin();
  };

  Run.prototype.stop = function () {
    if (this.state !== 'writing' && this.state !== 'undoing') return;
    if (this.stopped) return;
    this.stopped = true;
    this.msg('WARN', 'Stopping after the request in flight…');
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

  Run.prototype.close = function () {
    // Also what ends a scan: the paging checks it before asking for the next page.
    this.stopped = true;
    unwireEscape(this);
    this.spin(false);
    if (this.backdrop.parentNode) this.backdrop.parentNode.removeChild(this.backdrop);
    _active = null;
    if (this.task.closed) this.task.closed();
  };

  // A stale script is refused the write rather than warned about: what it would write
  // is the previous release's idea of the plan.
  function checkStale(run) {
    C.installedVersion(PLUGIN_ID, 'SFMPluginVersion').then(function (installed) {
      if (!installed || installed === PLUGIN_VERSION) return;
      run.stale = true;
      run.staleEl.textContent = '⚠ This page is still running ' + PLUGIN_SHORT_NAME +
        ' ' + PLUGIN_VERSION + ', but ' + installed + ' is installed. Press Ctrl+Shift+R ' +
        '(⌘+Shift+R on a Mac) and open this again: nothing will be written until you do.';
      staleReloadButton(run.staleEl);
      run.show(run.staleEl, true);
      run.syncFooter();
    });
  }

  // ── The template editor ───────────────────────────────────────────────────
  //
  // Stash's Edit on the Rename Template row opens this instead of its one-line box: the
  // template colored as the parser reads it, every token a click away, and the name it
  // gives for test values - kept per token in this browser - with what a filename could
  // not hold. Save writes the setting; nothing else is written.
  var TEMPLATE_KEY = 'b1RenameTemplate';
  var RECENT_KEY = 'sfm-recent-values';
  var RECENT_KEPT_KEY = 'sfm-recent-kept';
  var RECENT_DEFAULT = 8;
  var RECENT_MAX = 50;

  var SAMPLE_VALUES = { title: 'Cleo Does Vegas with her Friends - Scene #3',
    basetitle: 'Cleo Does Vegas with her Friends - Scene #3', variantpostfix: ' - Promo 2',
    year: '2021', date: '2021-05-01', studio: 'BBC 4 Fun', code: 'X1007', director: 'Keen Key',
    performers: 'Ada, Bea, Cleo, +1', performercount: '4',
    filename: 'cleo, bea and ada first time with roko in sin city \uD83D\uDD1E',
    origfilename: 'cleo, bea and ada first time with roko in sin city \uD83D\uDD1E',
    ocount: '42', stashid: 'stashdb.org:9f3c1e2a-5b7d-4c1e-8a2f-0d6e3b9c4a71', organized: '1',
    fileresolution: '1920x1080', filereslabel: '1080p', fileduration: '00h21m07s' };

  // A test value never typed: the token's last one, else a sample. An index starts present,
  // since the editor is the only place its shape can be seen.
  function firstValue(tok) {
    var recent = recentValues()[tok];
    if (recent && recent.length) return { value: recent[0], missing: false };
    return sampleValue(tok);
  }

  // The value this token starts with when nothing has been typed for it.
  function sampleValue(tok) {
    var spec = tokenSpec(tok) || {};
    if (spec.kind === 'autoindex') return { value: String(spec.arg), missing: false };
    var v = spec.kind === 'tag' ? '1' : spec.kind === 'rating' ? String(Math.ceil(spec.arg * 0.8))
      : SAMPLE_VALUES[tok] || '';
    return { value: v, missing: false };
  }

  // Per browser, and a convenience: unreadable storage is an empty list.
  function recentValues() {
    try { return JSON.parse(window.localStorage.getItem(RECENT_KEY)) || {}; } catch (e) { return {}; }
  }

  // How many values each token keeps, 0 to RECENT_MAX; unset is RECENT_DEFAULT.
  function recentKept() {
    var n = NaN;
    try { n = parseInt(window.localStorage.getItem(RECENT_KEPT_KEY), 10); } catch (e) { /* default */ }
    return isNaN(n) ? RECENT_DEFAULT : Math.max(0, Math.min(RECENT_MAX, n));
  }

  // Zero keeps none, and throws away the ones already kept: that is how the lists are cleared.
  function setRecentKept(n) {
    try {
      window.localStorage.setItem(RECENT_KEPT_KEY, String(n));
      var all = recentValues();
      Object.keys(all).forEach(function (tok) {
        all[tok] = all[tok].slice(0, n);
        if (!all[tok].length) delete all[tok];
      });
      window.localStorage.setItem(RECENT_KEY, JSON.stringify(all));
    } catch (e) { /* not kept, and nothing lost */ }
  }

  // The two stores as they stand, and put back so: Cancel in the template editor discards the test values typed and
  // the number kept with everything else (the UI audit's F18; the user, 2026-11-23: "discard both on Cancel").
  function recentStore() {
    try { return [window.localStorage.getItem(RECENT_KEY), window.localStorage.getItem(RECENT_KEPT_KEY)]; } catch (e) { return null; }
  }
  function restoreRecent(was) {
    if (!was) return;
    try {
      [RECENT_KEY, RECENT_KEPT_KEY].forEach(function (k, i) {
        if (was[i] == null) window.localStorage.removeItem(k); else window.localStorage.setItem(k, was[i]);
      });
    } catch (e) { /* not kept, and nothing lost */ }
  }

  function rememberValue(tok, value) {
    var n = recentKept();
    if (!n) return;
    try {
      var all = recentValues();
      all[tok] = [value].concat((all[tok] || []).filter(function (v) { return v !== value; }))
        .slice(0, n);
      window.localStorage.setItem(RECENT_KEY, JSON.stringify(all));
    } catch (e) { /* not kept, and nothing lost */ }
  }

  // Every character's color class. Lenient where `parseTemplate` throws, so a half-typed
  // template is still colored: braces pair by nesting, and a group's token is what sits
  // between its first two `|`, or the whole of a `{token}`.
  function templateColours(s, tagOk) {
    var cls = [], stack = [], i;
    for (i = 0; i < s.length; i++) cls.push('');
    var token = function (from, to) {
      var raw = s.slice(from, to), not = /^\s*!/.test(raw);
      var spec = tokenSpec(trim(raw.replace(/^\s*!/, '')).toLowerCase());
      var ok = spec && !spec.error && (spec.kind !== 'tag' || tagOk(spec.arg));
      for (var k = from; k < to; k++) cls[k] = !ok ? 'sfm-hl-bad' : not ? 'sfm-hl-not' : 'sfm-hl-tok';
    };
    var close = function (g) {
      if (g.pipes.length >= 2) token(g.pipes[0] + 1, g.pipes[1]);
      else if (!g.pipes.length && !g.inner && g.end != null) token(g.at + 1, g.end);
    };
    for (i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (c === '{') {
        if (stack.length) stack[stack.length - 1].inner = true;
        stack.push({ at: i, pipes: [], inner: false });
      } else if (c === '|' && stack.length) stack[stack.length - 1].pipes.push(i);
      else if (c === '}' && stack.length) {
        var g = stack.pop();
        g.end = i;
        cls[g.at] = cls[i] = 'sfm-hl-pair';
        close(g);
      } else if (c === '}' || c === '|') cls[i] = 'sfm-hl-open';
    }
    stack.forEach(function (g) { cls[g.at] = 'sfm-hl-open'; close(g); });
    return cls;
  }

  // What the template is wrong about, beyond its shape: tokens that are none, bad
  // arguments, tag names no tag has.
  function templateProblems(nodes, tagOk) {
    var out = [];
    templateTokens(nodes).forEach(function (tok) {
      var spec = tokenSpec(tok);
      if (!spec) out.push('"' + tok + '" is not a token.');
      else if (spec.error) out.push('"' + tok + '" is not a token: ' + spec.error + '.');
      else if (spec.kind === 'tag' && !tagOk(spec.arg)) {
        out.push('"' + tok + '" names no tag or alias.');
      }
    });
    return out;
  }

  var _editor = null;

  function openEditor() {
    if (_editor || _active) return;
    _editor = { opening: true };
    settingsReady().then(function (s) {
      _editor = new TemplateEditor(templateOf(s), s);
    }, function (e) {
      _editor = null;
      // No dialog to say it in: Core's notice, as the other plugins' buttons say an error (the user, 2026-11-03).
      C.notice(PLUGIN_SHORT_NAME, 'The Rename Template editor did not open: ' + (e && e.message ? e.message : e) + '.');
    });
  }

  // The four limits a rename is held to, edited in the template editor beside the template
  // whose output they hold: four rows of the settings group about one thing made it read as a
  // wall. No row of their own (`version.test.js`' `DIALOG_ONLY`); stored under the same keys,
  // so nothing already set moves and config.yml still edits them. Each line carries the
  // setting's whole description on hover.
  var LIMIT_FIELDS = [
    { key: 'b2MaxPerformers', label: 'Max Performers In Filename',
      dflt: MAX_PERFORMERS_DEFAULT,
      tip: '# Max Performers In Filename\n' +
        'How many performers the performers token names: the ones with the most scenes, ties by name. The rest are counted as `+N` ' +
        'after them.\n' +
        '`3` :: ((default))\n' +
        '`0` :: names none, so the performers token writes nothing and the group around it is left out\n' +
        '---\n' +
        'The performercount token gives the number of performers on its own, whatever this is set to.' },
    { key: 'b3PerformersAlphabetical', label: 'List Performers Alphabetically',
      bool: true,
      tip: '# List Performers Alphabetically ((off by default))\n' +
        'Off :: the performers kept are listed by their number of scenes, most first\nOn :: the same ' +
        'performers, alphabetically\n\nWhich performers are kept is the same either way.' },
    { key: 'b4MaxNameBytes', label: 'Maximum Filename Length (60 to 255)',
      dflt: NAME_BYTES_DEFAULT,
      tip: '# Maximum Filename Length\n' +
        'The longest name **Rename Files From Metadata** gives a file, extension included, in bytes: an accented letter takes `2` and ' +
        'an emoji `4`. A longer name is cut before its index, never through it.\n\n' +
        '((default)) `200`, from `60` to `255`. Most filesystems allow `255` - ext4, Btrfs, ZFS, NTFS, exFAT, APFS.\n' +
        '!! An encrypted folder allows far less: a Synology encrypted shared folder or any eCryptfs folder takes about `143`, so use ' +
        '`140` there.' },
    { key: 'b5MaxPathLength', label: 'Maximum Full Path Length (Auto, 0, or 100 and up)',
      dflt: PATH_AUTO,
      tip: '# Maximum Full Path Length\n' +
        'The longest full path **Rename Files From Metadata** lets a file have - its folder\'s path, a separator and its name - ' +
        'in characters, the way Windows counts them.\n' +
        '`Auto` :: ((default)) picks by system, below\n' +
        '`100` and up :: that many characters\n' +
        '`0` :: no limit\n' +
        'A name that would pass it is cut before its index, with a warning; a folder whose own path leaves no room is skipped with ' +
        'a warning.\n\n' +
        '## What Auto picks\n' +
        'Windows :: `259` - when Stash or this browser runs on Windows: Stash renames past that, but Explorer and many Windows ' +
        'programs then cannot open or copy the file\n' +
        'macOS :: `1023`, the system\'s own limit\n' +
        'Linux :: `4095`, the system\'s own limit\n' +
        'The dialog says which it picked and why.\n' +
        '!! Type 259: what Auto cannot see - Stash on Linux (or in Docker, which reports Linux even on a Windows host) whose ' +
        'files you open from Windows through a share, while you run these tasks from a browser not on Windows. Auto picks ' +
        '`4095` there. Nor can it see how long the share\'s own path is on the Windows side (`\\\\nas\\videos\\` against ' +
        '`/data/videos/`): leave a margin if yours is longer.' },
  ];

  // What the limits say now, in one line: the template row shows it under the template.
  function limitsSummary(cfg) {
    var n = maxPerformers(cfg), bytes = maxNameBytes(cfg), path = maxPathLength(cfg);
    var alpha = String(cfg.b3PerformersAlphabetical) === 'true';
    return 'Performers: ' + (n ? 'up to ' + n + (alpha ? ', alphabetically' : ', most scenes first') : 'none') +
      '. Filenames up to ' + bytes + ' bytes. Full paths: ' +
      (path === PATH_AUTO ? 'Auto' : path ? 'up to ' + path + ' characters' : 'no limit') + '.';
  }

  function TemplateEditor(template, cfg) {
    cfg = cfg || {};
    this.nameBytes = maxNameBytes(cfg);
    var self = this;
    this.values = {};     // token → { value, missing }
    this.rows = {};       // token → its row of test inputs
    this.tags = undefined; // the tag index once read; null when it could not be
    injectStyle();
    this.backdrop = el('div', 'sfm-backdrop');
    this.modal = el('div', 'sfm-modal sfm-editor');
    this.backdrop.appendChild(this.modal);

    var head = el('div', 'sfm-head');
    head.appendChild(el('div', 'sfm-title', PLUGIN_SHORT_NAME + ' - Rename Template'));
    head.appendChild(el('div', 'sfm-legend', 'Green is a token, blue a !token, red a name ' +
      'that is not one; blue braces are paired, orange ones are not. A token below goes in ' +
      'at the cursor. The test values are kept per token in this browser; Missing gives a ' +
      'token no value.'));
    this.modal.appendChild(head);

    var body = el('div', 'sfm-edit-body');
    var wrap = el('div', 'sfm-tpl-wrap');
    this.mirror = el('div', 'sfm-tpl-mirror');
    this.input = el('textarea', 'sfm-tpl-input');
    this.input.spellcheck = false;
    this.input.value = template;
    this.input.addEventListener('input', function () { self.update(); });
    wrap.appendChild(this.mirror);
    wrap.appendChild(this.input);
    body.appendChild(wrap);
    this.errorEl = el('div', 'sfm-tpl-error sfm-hidden', '');
    body.appendChild(this.errorEl);

    var palette = el('div', 'sfm-palette');
    Object.keys(TOKEN_HELP).forEach(function (tok) {
      var b = button(tok, 'sfm-chip');
      paintButton(b, 'btn-primary');
      b.title = TOKEN_HELP[tok];
      b.addEventListener('click', function () { self.insert(tok); });
      palette.appendChild(b);
    });
    body.appendChild(palette);

    body.appendChild(el('div', 'sfm-vhead', 'Limits'));
    var limits = el('div', 'sfm-limits');
    this.limits = {};
    LIMIT_FIELDS.forEach(function (f) {
      // Each limit decides the names a rename writes to disk: Core's highlight level.
      var label = C.markLevel(el('label', 'sfm-limit'), true);
      label.title = f.tip;
      var box = el('input', f.bool ? 'sfm-limit-check' : 'sfm-limit-box');
      box.type = f.bool ? 'checkbox' : 'text';
      var v = cfg[f.key];
      if (f.bool) box.checked = String(v) === 'true';
      else box.value = v == null || trim(v) === '' ? String(f.dflt) : String(v);
      if (f.bool) { label.appendChild(box); label.appendChild(el('span', null, f.label)); }
      else { label.appendChild(el('span', null, f.label)); label.appendChild(box); }
      limits.appendChild(label);
      // The test output is cut at the length being typed, not the one stored.
      if (f.key === 'b4MaxNameBytes') {
        box.addEventListener('input', function () { self.nameBytes = maxNameBytes({ b4MaxNameBytes: box.value }); self.update(); });
      } else {
        box.addEventListener(f.bool ? 'change' : 'input', function () { self.markChanged(); });
      }
      if (f.key === 'b5MaxPathLength') {
        var auto = button('Set to Auto', 'sfm-path-auto');
        paintButton(auto, 'btn-primary');
        auto.title = '# Put Auto in the box\n`259` when Stash or this browser runs on Windows, otherwise `1023` on ' +
          'macOS and `4095` on Linux.\n---\n**Save** stores it with the template.';
        auto.addEventListener('click', function (e) {
          if (e && e.preventDefault) e.preventDefault();
          box.value = PATH_AUTO;
          self.markChanged();
        });
        label.appendChild(auto);
      }
      self.limits[f.key] = box;
    });
    body.appendChild(limits);

    var vhead = el('div', 'sfm-vhead sfm-vhead-row');
    vhead.appendChild(el('span', null, 'Test values'));
    var kept = el('label', 'sfm-kept');
    kept.appendChild(el('span', null, 'Recent values kept'));
    this.keptInput = el('input', 'sfm-num');
    this.keptInput.type = 'number';
    this.keptInput.min = '0';
    this.keptInput.max = String(RECENT_MAX);
    this.keptInput.value = String(recentKept());
    kept.title = this.keptInput.title = '# How many previous values each token offers back as ' +
      'you type\nIn this browser, 0 to ' + RECENT_MAX + '. Zero keeps none - and setting it to zero also throws away ' +
      'the ones already kept, which is how the lists are cleared.';
    this.keptInput.addEventListener('change', function () {
      var n = parseInt(trim(self.keptInput.value), 10);
      n = n > 0 ? Math.min(RECENT_MAX, n) : 0;
      self.keptInput.value = String(n);
      setRecentKept(n);
      Object.keys(self.rows).forEach(function (tok) { fillRecent(self.rows[tok], tok); });
    });
    kept.appendChild(this.keptInput);
    vhead.appendChild(kept);
    body.appendChild(vhead);
    this.valuesEl = el('div', 'sfm-values');
    body.appendChild(this.valuesEl);
    // The test has no file, so its name ends in `.mp4`: a filename's room is shared with its extension (review 2026-11-02).
    body.appendChild(el('div', 'sfm-vhead', 'Test output'));
    this.outEl = el('div', 'sfm-out', '');
    body.appendChild(this.outEl);
    this.warnEl = el('div', 'sfm-warn', '');
    body.appendChild(this.warnEl);
    this.modal.appendChild(body);

    var foot = el('div', 'sfm-foot');
    this.saveBtn = button('Save' + C.pressDots('write'), 'sfm-save');
    paintButton(this.saveBtn, PLUGIN_BTN_VARIANT);
    this.defaultBtn = button('Default Template', 'sfm-default');
    this.defaultBtn.title = '# Put the default template in the box\n`' + TEMPLATE_DEFAULT + '`';
    this.valuesBtn = button('Default Test Values', 'sfm-defvalues');
    this.valuesBtn.title = '# Put the sample value back in every test box, whatever was typed ' +
      'or kept\nThe template is left alone.';
    this.closeBtn = button('Cancel', 'sfm-close');
    this.saveBtn.addEventListener('click', function () { if (C.pressTwice(self, self.saveBtn, 'write', 'save')) self.save(); });
    this.defaultBtn.addEventListener('click', function () {
      self.input.value = TEMPLATE_DEFAULT;
      self.update();
    });
    this.valuesBtn.addEventListener('click', function () { self.resetValues(); });
    // With the template or a limit changed, the first press of Cancel - or Escape - asks before it discards (the UI audit's F17 and A3; the user, 2026-11-23: "4. yes." then "Go ahead" for a plugin's hand-built settings dialogs).
    this.guard = typeof C.leaveGuard === 'function' ? C.leaveGuard(this.closeBtn, {
      dirty: function () { return (!!self.opened && self.snapshot() !== self.opened) || String(recentStore()) !== String(self.recentWas); },
      close: function () { self.close(); },
      rest: function () { self.markChanged(); },
    }) : null;
    this.closeBtn.addEventListener('click', function () { if (self.guard) self.guard.press(); else self.close(); });
    [this.saveBtn, this.closeBtn, this.defaultBtn, this.valuesBtn]   // the footer's one order: `dialog-chrome.md`
      .forEach(function (b) { foot.appendChild(b); });
    this.modal.appendChild(foot);

    wireEscape(this, 'sfm');
    document.body.appendChild(this.backdrop);
    this.recentWas = recentStore();
    this.opened = this.snapshot();
    this.update();
    tagIndex().then(function (index) { self.tags = index; }, function () { self.tags = null; })
      .then(function () { if (_editor === self) self.update(); });
  }

  // Until the tags are read, and where they cannot be, every tag name passes.
  // Every test value back to its sample, and the rows rebuilt around them.
  TemplateEditor.prototype.resetValues = function () {
    var self = this;
    Object.keys(this.values).forEach(function (tok) { self.values[tok] = sampleValue(tok); });
    this.rows = {};
    this.rowsKey = null;
    this.update();
  };

  TemplateEditor.prototype.tagOk = function (name) {
    return !this.tags || hasOwn(this.tags.byName, String(name).toLowerCase());
  };

  TemplateEditor.prototype.insert = function (tok) {
    var ta = this.input, v = ta.value;
    var at = typeof ta.selectionStart === 'number' ? ta.selectionStart : v.length;
    var end = typeof ta.selectionEnd === 'number' ? ta.selectionEnd : at;
    var text = '{|' + tok + '|}';
    ta.value = v.slice(0, at) + text + v.slice(end);
    // After `tag=` the name is still to be typed, so the cursor waits there.
    var caret = at + text.length - (tok === 'tag=' ? 2 : 0);
    if (ta.setSelectionRange) ta.setSelectionRange(caret, caret);
    if (ta.focus) ta.focus();
    this.update();
  };

  TemplateEditor.prototype.update = function () {
    var self = this, s = this.input.value, nodes = null, err = null;
    var tagOk = function (n) { return self.tagOk(n); };
    try { nodes = parseTemplate(s); } catch (e) { err = e; }
    var cls = templateColours(s, tagOk);
    if (err && err.at != null && err.at < cls.length) cls[err.at] += ' sfm-hl-err';
    paintMirror(this.mirror, s, cls);
    var problems = err ? [err.message.replace(/^the rename template has/, 'The template has')]
      : templateProblems(nodes, tagOk);
    if (!trim(s)) problems = ['An empty template means the default.'];
    this.errorEl.textContent = problems.join(' ');
    Run.prototype.show(this.errorEl, problems.length > 0);
    this.syncRows(nodes ? templateTokens(nodes) : []);
    this.test(nodes && !problems.length ? nodes : null);
    this.saveBtn.textContent = 'Save' + C.pressDots('write');   // its dots while it asks, as Core's settings stand now
    this.saveBtn.disabled = !!err || (problems.length > 0 && !!trim(s));
    this.saveBtn.title = this.saveBtn.disabled ? 'Correct the template first.'
      : 'Save the template and the four limits.';
    this.markChanged();
  };

  // The template and the limits as their boxes hold them: what Save writes.
  TemplateEditor.prototype.snapshot = function () {
    var self = this;
    return JSON.stringify([this.input.value].concat(LIMIT_FIELDS.map(function (f) {
      var box = self.limits[f.key];
      return f.bool ? !!box.checked : box.value;
    })));
  };
  // Close until the template or a limit differs from what the editor opened with, Cancel once one does (the user, 2026-10-29).
  TemplateEditor.prototype.markChanged = function () {
    if (!this.opened || (this.guard && this.guard.armed())) return;
    var changed = this.snapshot() !== this.opened;
    this.closeBtn.textContent = changed ? 'Cancel' : 'Close';
    this.closeBtn.title = changed ? '# Close without saving\nThe template and the limits keep what is stored, so the first press asks.'
      : 'Close the editor: nothing has been changed.';
  };

  // One row per token the template names, in its order; a row's values outlive it, so
  // deleting a token and typing it back keeps what was set.
  // Rebuilt only when the list of tokens changes: a box taken out and put back loses
  // the focus, and the recent-values list with it, on every character typed.
  TemplateEditor.prototype.syncRows = function (toks) {
    var self = this;
    toks = toks.filter(function (tok) { return tokenSpec(tok) && !tokenSpec(tok).error; });
    var key = toks.join('|');
    if (key === this.rowsKey) {
      toks.forEach(function (tok) { self.paintRow(tok); });
      return;
    }
    this.rowsKey = key;
    while (this.valuesEl.firstChild) this.valuesEl.removeChild(this.valuesEl.firstChild);
    toks.forEach(function (tok, n) {
      if (!hasOwn(self.values, tok)) self.values[tok] = firstValue(tok);
      var state = self.values[tok];
      var row = self.rows[tok];
      if (!row) {
        row = self.rows[tok] = { label: el('code', 'sfm-val-name', tok) };
        row.input = el('input', 'sfm-val');
        row.input.type = 'text';
        row.input.value = state.value;
        row.list = el('datalist');
        row.list.id = 'sfm-recent-' + n + '-' + Date.now();
        row.input.setAttribute('list', row.list.id);
        // COMPAT: a Core with no `historyBox`, where the box keeps the browser's own list (since GTTxCore 6.58.0); remove when the Core floor is 6.58.0.
        if (typeof C.historyBox === 'function') C.historyBox(row.input, row.list);
        row.input.addEventListener('input', function () { state.value = row.input.value; self.update(); });
        row.input.addEventListener('change', function () {
          rememberValue(tok, row.input.value);
          fillRecent(row, tok);
        });
        row.box = el('label', 'sfm-val-missing');
        row.check = el('input');
        row.check.type = 'checkbox';
        row.check.checked = state.missing;
        row.check.addEventListener('change', function () { state.missing = !!row.check.checked; self.update(); });
        row.box.appendChild(row.check);
        row.box.appendChild(el('span', null, ' Missing'));
        fillRecent(row, tok);
      }
      self.paintRow(tok);
      [row.label, row.input, row.list, row.box].forEach(function (x) { self.valuesEl.appendChild(x); });
    });
  };

  // Green where the token has a value in the test, red where it has none.
  TemplateEditor.prototype.paintRow = function (tok) {
    var row = this.rows[tok], state = this.values[tok];
    var missing = state.missing || !trim(state.value);
    row.input.disabled = state.missing;
    row.label.className = 'sfm-val-name ' + (missing ? 'sfm-val-off' : 'sfm-val-on');
  };

  function fillRecent(row, tok) {
    while (row.list.firstChild) row.list.removeChild(row.list.firstChild);
    (recentValues()[tok] || []).forEach(function (v) {
      var o = el('option');
      o.value = v;
      row.list.appendChild(o);
    });
  }

  TemplateEditor.prototype.test = function (nodes) {
    var self = this;
    while (this.warnEl.firstChild) this.warnEl.removeChild(this.warnEl.firstChild);
    if (!nodes) { this.outEl.textContent = '-'; return; }
    var values = {};
    templateTokens(nodes).forEach(function (tok) {
      var st = self.values[tok];
      values[tok] = !st || st.missing ? '' : st.value;
    });
    var ext = '.mp4';
    var r = cleanReport(renderTemplate(nodes, values), { bytes: this.nameBytes - utf8Length(ext), units: Infinity });
    this.outEl.textContent = r.stem ? r.stem + ext : '(unnamed)';
    var warn = [];
    var quote = function (list) { return list.map(function (c) { return '"' + c + '"'; }).join(' '); };
    if (r.replaced.length) {
      warn.push('A filename cannot hold ' + quote(r.replaced) + ', so each becomes its look-alike.');
    }
    if (r.dropped.length) {
      warn.push(quote(r.dropped.map(function (c) { return c < ' ' ? 'control character' : c; })) +
        ' cannot be in a filename and ' + (r.dropped.length > 1 ? 'are' : 'is') + ' dropped.');
    }
    if (r.cut) {
      // What it would have been, not what it is: the name on screen is the cut one, and
      // "the name is over 200 bytes" read as a claim about that.
      warn.push('The name would be ' + (utf8Length(r.stem) + utf8Length(r.cut) + 4) + ' bytes with ' +
        'its extension, over ' + this.nameBytes + ', so "' + r.cut + '" is cut and \u2026 put in its place.');
    }
    if (r.reserved) {
      warn.push('"' + r.reserved + '" is a name Windows keeps for a device, so an underscore follows it.');
    }
    if (!r.stem) warn.push('The name is empty, so a scene given it is skipped.');
    warn.forEach(function (w) { self.warnEl.appendChild(el('div', null, w)); });
  };

  // `configurePlugin` replaces the whole map, so Core's write reads it fresh and sends it whole.
  TemplateEditor.prototype.save = function () {
    var self = this, patch = {};
    if (this.saveBtn.disabled) return;
    this.saveBtn.disabled = true;
    patch[TEMPLATE_KEY] = this.input.value;
    // The limits go with it, each in the shape its box stored before: a whole number as a
    // number, the path limit as text, the order as a switch.
    LIMIT_FIELDS.forEach(function (f) {
      var box = self.limits[f.key];
      patch[f.key] = f.bool ? !!box.checked
        : f.key !== 'b5MaxPathLength' && /^\s*\d+\s*$/.test(box.value) ? Number(box.value) : trim(box.value);
    });
    C.writePluginSettings(PLUGIN_ID, patch, 'SFMSaveTemplate').then(function () {
      _settingsAt = 0;
      refreshConfiguration();
      Object.keys(self.rows).forEach(function (tok) {
        if (!self.values[tok].missing) rememberValue(tok, self.values[tok].value);
      });
      self.recentWas = null;   // saved: what was typed stays
      self.close();
    }, function (e) {
      self.errorEl.textContent = 'The template could not be saved: ' + (e && e.message ? e.message : e);
      Run.prototype.show(self.errorEl, true);
      self.saveBtn.disabled = false;
    });
  };

  TemplateEditor.prototype.close = function () {
    if (this.guard) this.guard.off();
    restoreRecent(this.recentWas);
    unwireEscape(this);
    if (this.backdrop.parentNode) this.backdrop.parentNode.removeChild(this.backdrop);
    _editor = null;
  };

  function paintMirror(mirror, s, cls) {
    while (mirror.firstChild) mirror.removeChild(mirror.firstChild);
    for (var i = 0; i < s.length;) {
      var j = i + 1;
      while (j < s.length && cls[j] === cls[i]) j++;
      mirror.appendChild(el('span', cls[i] || null, s.slice(i, j)));
      i = j;
    }
    // A last empty line still has its height, as it does in the box on top.
    mirror.appendChild(el('span', null, '\n'));
  }

  // The Edit button on the Rename Template row, found by the row's own id.
  function templateEditButton(btn) {
    var row = coreSettingRow(PLUGIN_ID, TEMPLATE_KEY);
    for (var node = btn, d = 0; row && node && d < 8; d++, node = node.parentElement) {
      if (node === row) return true;
    }
    return false;
  }

  // ── The task buttons ──────────────────────────────────────────────────────
  //
  // Declared in the yml so Stash lists them, handled here: a capture-phase listener beats
  // React's own and stops the click, so no job is queued and no toast appears. Ours only
  // if the caption matches *and* the enclosing group is headed with our name (Core's
  // `ownTaskName`).
  function taskByCaption(label) {
    for (var i = 0; i < TASKS.length; i++) if (TASKS[i].name === label) return TASKS[i];
    return null;
  }

  if (document.addEventListener) {
    document.addEventListener('click', function (event) {
      var target = event.target;
      var btn = target && target.closest ? target.closest('button') : null;
      if (btn && templateEditButton(btn)) {
        if (event.preventDefault) event.preventDefault();
        if (event.stopPropagation) event.stopPropagation();
        openEditor();
        return;
      }
      var task = btn ? taskByCaption(C.ownTaskName(btn, PLUGIN_NAME, TASK_NAMES)) : null;
      if (!task) return;
      if (event.preventDefault) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
      startRun(task);
    }, true);
  }

  // ── The settings page ─────────────────────────────────────────────────────
  //
  // Core's `settingsPage`: the group found by its settings' ids, else by its heading unless
  // it holds the task buttons, which is Settings → Tasks.
  var page = C.settingsPage({ id: PLUGIN_ID, name: PLUGIN_NAME, shortName: PLUGIN_SHORT_NAME,
    version: PLUGIN_VERSION, prefix: 'sfm', keys: Object.keys(DEFAULTS), tasks: TASK_NAMES,
    readmeUrl: README_URL, readmeLabel: 'GTTx-SceneFilenameManager/README.md', injectStyle: injectStyle });

  function settingsTick() {
    C.paintTaskButtons(PLUGIN_NAME, TASK_NAMES, function () { return PLUGIN_BTN_VARIANT; });
    // Found by the row's own id, like the click that opens the editor.
    templateRowTick();
    var group = page.group();
    if (!group) return;
    page.decorate(group);
    FIELD_ROW.tick(group);
  }

  // The archive field's name: one row of the group opening a dialog of Core's (the user, 2026-11-23: "yes, as a small
  // follow-up"), so Core checks the name typed and offers the rename of what still carries an old one (`FIELD_NAMES`).
  // Restore renames the files back to what this field holds: its name in Core's highlight level.
  var FIELD_ROW = C.settingsDialog({
    id: PLUGIN_ID, shortName: PLUGIN_SHORT_NAME, prefix: 'sfm', key: 'field', title: 'Original Filename Custom Field',
    line: 'The custom field the original filename is archived in, and restored from. One setting, in a dialog.',
    fields: [{ key: 'a1FilenameField', label: 'Original Filename Custom Field', warn: true, text: true, wide: true, cf: true, dflt: FIELD_DEFAULT,
      mark: function (v) { return C.cfTipMark(v || FIELD_DEFAULT); },
      tip: '# Original Filename Custom Field\nThe custom field the original filename is archived in, and restored from: every file\'s name, by ' +
        'fingerprint, so a scene of several files restores each to its own.\n\n((default)) ((' + FIELD_DEFAULT + ')) Left empty, the default.\n---\n' +
        'Saving another name renames nothing in the library: the archive already written stays under the old name, where Restore ' +
        'no longer finds it, until it is renamed - offered beside this box, and made by ᝯㄝₓ Custom Fields Bulk Editor.' }],
    summary: function (st) { return ['Archived in ', { cf: fieldName(st) }, '.']; }, settings: settings,
    load: function () { return loadSettings(); },
    saved: function (patch) { var c = settings(); for (var k in patch) if (hasOwn(patch, k)) c[k] = patch[k]; },
  });

  // The template row: what the limits say, after the description, and a Rename
  // Template... where Stash's Edit was - both open the editor (the click listener below
  // catches any button in the row), ours says what it opens. Stash's Edit is hidden rather
  // than removed: React owns it, and the setting must stay editable if this script stops.
  var LIMITS_LINE_ID = 'sfm-limits-line', TEMPLATE_BTN_ID = 'sfm-template-button';
  function templateRowTick() {
    var row = coreSettingRow(PLUGIN_ID, TEMPLATE_KEY);
    if (!row) return;
    var line = document.getElementById(LIMITS_LINE_ID);
    if (!line) { line = el('div', 'sfm-limits-line'); line.id = LIMITS_LINE_ID; }
    var text = limitsSummary(settings());
    if (line.textContent !== text) line.textContent = text;
    C.markLevel(line, true);              // the limits are always in force
    C.afterDescription(row, line);
    var btn = document.getElementById(TEMPLATE_BTN_ID);
    if (!btn) {
      btn = C.settingButton('Rename Template...', 'sfm-template-btn', PLUGIN_ID);
      btn.id = TEMPLATE_BTN_ID;
      btn._coopOwner = PLUGIN_ID;
      btn.title = '# Open the template editor\nThe template, the name it gives for test values, and the ' +
        'four limits a rename is held to.\n---\nNothing is written until you press **Save** there.';
    }
    var edit = null, all = row.querySelectorAll ? row.querySelectorAll('button') : [];
    for (var i = 0; i < all.length && !edit; i++) if (all[i] !== btn) edit = all[i];
    var btnHost = edit ? edit.parentNode : row;
    if (btn.parentNode !== btnHost) btnHost.appendChild(btn);
    if (edit && edit.style && edit.style.display !== 'none') edit.style.display = 'none';
    C.levelRow(row, true, btn);           // the template names the files a rename writes
  }

  // ── What a sibling may ask ────────────────────────────────────────────────
  //
  // The archive is how a file gets its name back, so a sibling that renames files asks it
  // rather than parsing the field itself: which field the archive is kept in, as the
  // settings say now, and a scene's archived names by file id - `{}` where it has none, null
  // where the value is not names by file id (a value the user edited; never read as names).
  coop().api[PLUGIN_ID] = {
    version: PLUGIN_VERSION,
    archiveField: function () { return settingsReady().then(function (s) { return fieldName(s); }); },
    archivedNames: function (scene, field) {
      var names = archivedNames(scene, field);
      return names.broken ? null : names.map;
    },
  };

  // ── The field's description, filed with Custom Fields Bulk Editor ─────────
  //
  // Feature-detected and never overwriting: a description already filed under the name
  // is somebody's writing, and `describeField` itself refuses to replace it.
  var FIELD_DESCRIPTION = 'The names this scene\'s files had when they were archived, ' +
    'without the extension, by file id.\n\n' +
    'Written by ' + PLUGIN_NAME + '\'s Archive Original Filenames task on scenes that do ' +
    'not carry it yet, and never overwritten - delete it to archive the scene again under ' +
    'its current name. Restore Original Filenames renames the file back to it.';

  function describeField() {
    var api = coop().api && coop().api.CustomFieldsBulkEditor;
    if (!api || typeof api.describeField !== 'function') return;
    var name = fieldName();
    api.describeField(name, FIELD_DESCRIPTION).then(function (outcome) {
      if (outcome === 'queued') {
        sfm('[sfm] a description for "' + name + '" is waiting for ' +
          'CustomFieldsBulkEditor\'s description store - open "Manage Custom Field ' +
          'Descriptions..." and press Apply to file it.');
      }
    }, function () { /* a sentence is not worth an error */ });
  }

  // ── Wiring ────────────────────────────────────────────────────────────────
  //
  // Decoration only, so Core's shared one-second tick alone, never on page changes.
  function tick() {
    try { settingsTick(); } catch (e) { console.error('[sfm] settings tick:', e); }
  }

  coop().respecters[PLUGIN_ID] = true;
  installMoveWatch();
  if (window.addEventListener) window.addEventListener('load', tick);
  C.pageTick(tick);
  // After the first settings read, so the configured name is the one described - and
  // late enough that CustomFieldsBulkEditor, loaded after this script, has published.
  settingsReady().then(function () { setTimeout(describeField, 0); }, function () {});
  tick();
}());
