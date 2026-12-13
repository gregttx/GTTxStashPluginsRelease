// Find Entities by Text Content
//
// Requires Stash 0.31.0 or newer: `custom_fields` on the seven entity-types is one of
// the places this plugin looks.
//
// Stash can filter a Scene list on its own `details`, and a Performer list on its own
// `details`, and neither on the other's - and nothing at all on "whichever custom fields
// this entity happens to carry". So there is no way to ask it *which entities in my
// library mention this string*. This plugin answers that: one search box, a toggle per
// entity-type, and a list of what it found.
//
// **Nothing here writes until Replace or Tag is ticked.** With both off it is a read of the
// library and a list of links. Ticked, a press rewrites the text it found, or tags what it found,
// under a bulk-edit lease, with Undo while the dialog stays open and in Undo History after it.
// Its head says which of the two it is.
//
// The scan is a read of the whole library, one page of one type at a time, because no
// server-side filter can answer the question above.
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
    var NAME = 'ᝯㄝₓ Find & Replace Entities by Text Content', NO_CORE = NAME + ' cannot start: it needs ᝯㄝₓ Core 6.61.6 or newer, installed and '
      + 'enabled. Install or update it from the same source and reload the page.';
    if (window.console && console.error) console.error('[fretc] ' + NO_CORE);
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
  var button = C.button;
  var tagQuoted = C.tagQuoted;
  var caseSensitive = C.caseSensitive, fold = C.fold, coop = C.coop, fieldLocks = C.fieldLocks, plural = C.plural,
    linkTarget = C.linkTarget, copyToClipboard = C.copyToClipboard, saveLogFile = C.saveLogFile, keepLog = C.keepLog, droppedLine = C.droppedLine,
    holdWidth = C.holdWidth, entityTip = C.entityTip, staleReloadButton = C.staleReloadButton, hasOwn = C.hasOwn, hasClass = C.hasClass,
    gqlRequest = C.gqlRequest, el = C.el, paintButton = C.paintButton, displayName = C.displayName,
    matchesIn = C.occurrences, context = C.matchContext, download = C.download;

  // How many lines a dialog draws at once: Core's Lines Drawn at Once, read where it is used.
  var linesDrawn = C.linesDrawn;
  var PLUGIN_ID   = 'FindEntitiesByTextContent';
  // The name is a display string and the id is the contract: the folder, the plugin id
  // and every storage key are untouched by a rename, which is why one costs a user
  // nothing. What moves with the name is every place this plugin matches Stash's own
  // markup by heading text - Core's `settingsPage` and `ownTaskName`, handed this name -
  // so the three files change together or it stops finding its own settings group and
  // its own task button.
  var PLUGIN_NAME = 'ᝯㄝₓ Find & Replace Entities by Text Content';
  // The name the dialog head wears. `PLUGIN_NAME` is the manifest's and has to stay
  // byte-identical to the `.yml`, because Core's `settingsPage` heading match and
  // `ownTaskName` both find this plugin by it. This one is free to be short, and here it has to be:
  // the head goes on to quote what is being searched for.
  var PLUGIN_SHORT_NAME = 'ᝯㄝₓ Find & Replace';

  // The one version that proves anything. The settings page reads the manifest over
  // GraphQL and goes current the moment plugins are reloaded, while the browser can
  // still be running a script it cached before the edit.
  var PLUGIN_VERSION = '6.0.0';

  // Printed before anything else runs, so a script that loads and then throws is told
  // apart from one that never loaded at all. Through whatever the console offers rather
  // than console.info directly: this is the first statement in the file.
  function fretc(message) {
    if (typeof console !== 'undefined' && (console.info || console.log)) {
      (console.info || console.log).call(console, message);
    }
  }

  fretc('[fretc] FindEntitiesByTextContent.js ' + PLUGIN_VERSION + ' loaded. This is the running ' +
    'script\'s own version - the settings page reads the manifest instead, which can be ' +
    'newer than the script your browser has cached.');

  var README_URL = 'https://github.com/gregttx/GTTxStashPluginsRelease/blob/main/GTTx-FindEntitiesByTextContent/README.md';
  var STYLE_ID = 'fretc-style';

  // Custom Fields Bulk Editor keeps its field descriptions as JSON in a tag's text, and a
  // substring rewrite is how a JSON store stops parsing. The tag marks itself with a custom
  // field, so it is recognized whatever it is named, and skipped whole.
  // COMPAT: `cfbe_desc_store`, the marker's name before CustomFieldsBulkEditor 2.0.1 renamed it
  // (since CustomFieldsBulkEditor 2.0.1); remove when no store can still wear it - never on its
  // own: CustomFieldsBulkEditor upgrades a store only the next time its own dialog finds it.
  var CFBE_STORE_FIELDS = ['ᱜ╦╦🞮_🛂🧲_🛠🛈🖫_desc_store', 'cfbe_desc_store'];
  var CFBE_NAME = 'ᝯㄝₓ Custom Fields Bulk Editor';
  function isPluginStore(ent) {
    var cf = ent && ent.custom_fields;
    if (!cf || typeof cf !== 'object') return false;
    for (var i = 0; i < CFBE_STORE_FIELDS.length; i++) if (hasOwn(cf, CFBE_STORE_FIELDS[i])) return true;
    return false;
  }

  // **Orange (`btn-warning`), because Replace writes.** The repo's rule is that a plugin's
  // own control is orange where it writes and Stash's blue where it only reads, and the task
  // button is the way to the dialog that offers the write - exactly the shape of
  // `MergePerformerTagsToScenes`' orange task button, whose task also writes nothing until
  // a second, deliberate press. The filter toggles wear the same orange for the color's
  // other job, marking a control as ours; they are a separate constant so the two reasons
  // cannot be read as one.
  var PLUGIN_BTN_VARIANT = 'btn-warning';
  // A filter that is letting its category through, in the same orange every other control
  // these plugins draw wears. It marks the control as *ours* - the color's other job -
  // rather than saying the filter writes, which it does not. Kept in a constant of its
  // own precisely so the two reasons cannot be read as one.
  var FILTER_ON_VARIANT = 'btn-warning';

  var READ_PAGE     = 500;   // entities per page of the scan
  var HISTORY_MAX   = 50;    // the most previous searches the box will keep
  var HISTORY_DEFAULT = 10;  // what each box keeps to start with (the user, 2026-10-28: never 0 as a default)
  // Where the dialog keeps what the user asked it to remember. Under the one global this
  // repo reserves, so it cannot collide with another plugin's key.
  var STORE_KEY = '__GTTx__.fretcSearch';
  // The key this used before the acronym moved. Read when the current key holds nothing
  // and **written back under the new name on that read**, not on the next save - a user
  // who never saves anything would otherwise carry the old key for the life of the
  // browser profile, which works but leaves the migration permanently un-taken. The old
  // entry is left where it is rather than deleted: it costs a few hundred bytes in one
  // browser, and a delete is the one operation that cannot be taken back if this
  // migration is wrong.
  // COMPAT: the `__GTTx__.fetcSearch` key from before the acronym moved (since
  // FindEntitiesByTextContent 2.0.1); remove when never on its own: a browser may skip releases.
  var LEGACY_STORE_KEY = '__GTTx__.fetcSearch';

  // ── The seven entity-types ────────────────────────────────────────────────
  //
  // Core's `entityTypes`: the table (`fields` are candidates, settled against the running
  // Stash by `describeFields`), the order a search walks it in, one label per field, and
  // the `FRETC_Shapes` and `FRETC_Scan` queries.
  var TEXT = C.entityTypes('FRETC');
  var ENTITIES = TEXT.types, TYPE_ORDER = TEXT.order, FIELD_LABEL = TEXT.fieldLabel;
  var describeFields = TEXT.describeFields, pageQuery = TEXT.pageQuery;
  var CF_NAME_LABEL  = 'Custom field name';
  var CF_VALUE_LABEL = 'Custom field value';
  // The names of a scene's, image's or gallery's files and a gallery's folder: found by a search
  // and exported, never rewritten - renaming a file on disk is Scene Filename Manager's.
  var FILE_LABEL = 'File names';

  // ── No settings ───────────────────────────────────────────────────────────
  //
  // This plugin declares none, and that is a decision rather than an oversight. Every
  // choice it offers - what to look for, which types to read, what to remember - is made
  // inside the dialog, where the user already is, and answered on the spot. A console
  // switch was the one setting it had; it duplicated Copy Log, which hands over the same
  // lines plus every result, and reached the console of a page the user only opens to
  // read a list on screen. Where the Case-sensitive box starts is ᝯㄝₓ Core's setting,
  // shared by every plugin with such a box.
  //
  // Two consequences worth knowing, because both are load-bearing:
  //
  //   - **Stash still renders a group, a heading and a description for it**, which is the
  //     first thing anyone reads before installing. So the description half of the shared
  //     settings design still applies here in full; only the per-*setting* tooltip does
  //     not, because there is no setting row for one to open from.
  //   - **There is no `plugin-<id>-<key>` id to anchor on**, so Core's `settingsPage`,
  //     handed no keys, finds the group by the heading alone - exactly, never by prefix -
  //     and passes over the Settings → Tasks group by its task caption.

  // **This plugin is on the bulk side of the lease protocol and on neither other side.**
  // It reacts to nothing, so it registers no `respecters` entry; it performs no relationship
  // copy, so any path id in `declares` would be a lie; it draws no button into an entity's
  // action row, so it takes no `order` priority. Replace, Add Tag and their Undo rewrite many
  // entities on purpose, which is a bulk run by any measure, so each takes a lease for the
  // duration. A plugin's list of absences is a set of separate claims, not one claim about
  // the plugin.
  //
  // `coop()` creates all four fields, for shape-consistency with its siblings.
  //
  // It does note a foreign lease in its log, which is not standing down: a bulk run in
  // another dialog is rewriting the very entities this search is reading, so a result may
  // be a moment out of date. Saying so costs a line; refusing to search would be absurd.
  //
  // The lease is Core's `lease`, renewed per batch rather than taken once for the whole
  // write, because a replacement across a large library can outlast any sane fixed
  // expiry, and released in every outcome - success, failure, the dialog being closed - so a reactive sibling is never
  // left standing down. The expiry is the backstop for the one outcome neither can catch:
  // the tab going away mid-run.
  var LEASE_TTL_MS = 60000;

  // ── What the dialog remembers ─────────────────────────────────────────────
  //
  // In `localStorage`, so it is this browser's rather than the server's, and so that a
  // search never writes to the library or to the plugin configuration. Both halves are
  // opt-in from inside the dialog: the types are only kept while "Remember Choices" is
  // ticked, and a search only joins the history while the history is set to hold more
  // than nothing.
  //
  // Every read and write is wrapped: a browser with storage disabled, or a private
  // window, throws on the accessor itself rather than returning null.
  function readStore() {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      var legacy = false;
      // COMPAT: the pre-2.0.1 key, taken over on this read (since FindEntitiesByTextContent
      // 2.0.1); remove when never on its own: a browser may skip releases.
      if (!raw) {
        raw = window.localStorage.getItem(LEGACY_STORE_KEY);
        legacy = !!raw;
      }
      var v = raw ? JSON.parse(raw) : null;
      if (!v || typeof v !== 'object') return {};
      // Taken over on the read that found it. After this the new key answers, so the
      // fallback above never fires again and this costs one write per browser.
      if (legacy) writeStore(v);
      return v;
    } catch (e) {
      return {};
    }
  }

  function writeStore(v) {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(v));
    } catch (e) { /* a browser that will not store is not a reason to refuse a search */ }
  }

  // ── Styles ────────────────────────────────────────────────────────────────

  var CSS =
    // Kept literally identical to the sibling plugins' stylesheets wherever the dialogs
    // overlap, down to the hex values. They are separate strings because the plugins
    // share no module, not because they are meant to look different - and two of them
    // did drift, from #202b33 to #30404d, because nothing compared them.
    // `.tests/style.test.js` pins the overlap. #202b33 is Blueprint's dark-gray2, the
    // step Stash's own page uses; every dim gray in these dialogs was chosen against it.
    '.fretc-backdrop{position:fixed;inset:0;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.6);' +
    'z-index:1600;display:flex;align-items:center;justify-content:center;}' +
    '.fretc-modal{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:4px;' +
    'width:min(100rem,94vw);max-height:88vh;display:flex;flex-direction:column;}' +
    '.fretc-head{padding:.75rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);}' +
    '.fretc-title{font-size:var(--gttx-fs-title,1.1rem);font-weight:600;}' +
    '.fretc-warn{color:var(--gttx-highlight,#ffc107);margin-top:.35rem;}' +
    '.fretc-note{color:var(--gttx-muted,#a7b6c2);margin-top:.35rem;}' +
    '.fretc-legend{color:var(--gttx-dim,#a0b0bc);margin-top:.35rem;font-size:var(--gttx-fs-body,.8rem);}' +
    '.fretc-progress{padding:.5rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);color:var(--gttx-muted,#a7b6c2);' +
    'white-space:pre-wrap;}' +
    '.fretc-log{flex:1 1 auto;overflow:auto;padding:.5rem 1rem;font-family:monospace;font-size:var(--gttx-fs-body,.8rem);' +
    'line-height:1.35;min-height:14rem;}' +
    '.fretc-line{white-space:pre-wrap;word-break:break-word;}' +
    '.fretc-stale{margin:.5rem 0;padding:.6rem .75rem;border-left:4px solid var(--gttx-error,#ff7373);' +
    'background:rgba(255,115,115,.14);color:var(--gttx-error,#ff7373);font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;' +
    'font-weight:600;}' +
    '.fretc-ERROR{color:var(--gttx-error,#ff7373);} .fretc-WARN{color:var(--gttx-highlight,#ffc107);} .fretc-INFO{color:var(--gttx-muted,#a7b6c2);}' +
    // The green the siblings give a line that says something landed in the library.
    '.fretc-EDIT{color:var(--gttx-good,#84d68a);}' +
    '.fretc-foot{padding:.75rem 1rem;border-top:1px solid var(--gttx-border,#394b59);display:flex;gap:.5rem;' +
    'flex-wrap:wrap;align-items:center;}' +
    '.fretc-foot button{margin-right:.5rem;}' +
    // **`!important`, because a hidden utility that loses a cascade is not one.** Every
    // one of these rules is a single class, so the last one written wins - and this one
    // is written before the strips and rows that set their own `display`. A `-hidden` on
    // one of those did nothing at all, which is how Find & Replace shipped a row that
    // stayed on screen with the checkbox that reveals it switched off.
    '.fretc-hidden{display:none !important;}' +
    '.fretc-search{padding:.5rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);position:relative;' +
    'display:flex;gap:.5rem;align-items:center;}' +
    '.fretc-label{color:var(--gttx-muted,#a7b6c2);font-size:var(--gttx-fs-strong,.85rem);white-space:nowrap;}' +
    '.fretc-textbox{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:3px;' +
    'padding:.25rem .5rem;flex:1 1 12rem;min-width:8rem;}' +
    // The × that empties the box, inside it. `NormalizeParentTags` got here first and
    // these two rules are its, byte-identical with the prefix swapped - a class two
    // plugins share has to mean the same thing in both, and this one does. The right
    // padding above is what keeps the text clear of the icon.
    '.fretc-inputwrap{position:relative;display:flex;align-items:center;flex:1 1 0;}' +
    '.fretc-clear{position:absolute;right:.35rem;top:50%;transform:translateY(-50%);' +
    'background:none;border:0;color:var(--gttx-muted,#a7b6c2);font-size:var(--gttx-fs-title,1.1rem);line-height:1;cursor:pointer;' +
    'padding:0 .35rem;}' +
    '.fretc-clear:hover{color:var(--gttx-fg,#f5f8fa);}' +
    // The right padding that keeps the typed text clear of the icon, as a modifier
    // beside the pinned `.textbox` rule rather than an edit to it - `EntityNameMaintainer`
    // shares that rule and its box has no ×.
    '.fretc-searchbox{padding-right:1.9rem;}' +
    // A fixed height rather than the shared `max-height` alone: rows arrive while the
    // user is reading, and a content-sized modal would grow under the pointer with every
    // page of results. The modifier pattern `CustomFieldsBulkEditor` established - a
    // class beside the pinned rule, never an edit to what the other plugins share.
    '.fretc-modal.fretc-tall{height:88vh;}' +
    // In a short window, with every row above the log open, the log gives way further: at 14rem the footer ran out
    // below the dialog's frame.
    '.fretc-tall>.fretc-log{min-height:8rem;}' +
    '.fretc-search-wrap{flex-wrap:wrap;}' +
    // ── This dialog's own ───────────────────────────────────────────────────
    //
    // The filter strip, byte-identical to `EntityNameMaintainer`'s: same control, same
    // meaning, one row of small toggles under the head.
    // The rows on the left, and on the right the buttons that act on them all - beside what they change
    // rather than in the footer, wrapping under the rows where the dialog is narrow.
    '.fretc-filters{padding:.4rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);display:flex;' +
    'flex-wrap:wrap;align-items:flex-start;gap:.35rem 1rem;}' +
    '.fretc-filterrows{flex:1 1 20rem;min-width:0;display:flex;flex-direction:column;gap:.35rem;}' +
    '.fretc-filterall{display:flex;gap:.35rem;flex-wrap:wrap;margin-left:auto;}' +
    '.fretc-filterrow{display:flex;gap:.35rem;align-items:center;flex-wrap:wrap;}' +
    '.fretc-filterbtn{font-size:var(--gttx-fs-body,.8rem);padding:.05rem .4rem;}' +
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
    '.fretc-ent{text-decoration:none;}' +
    '.fretc-ent:hover{text-decoration:underline;}' +
    '.fretc-attr{color:var(--gttx-muted,#a7b6c2);}' +
    // The highlight: the one thing on a result line that asks for a second look before Replace.
    '.fretc-casediff{color:var(--gttx-highlight,#ffc107);white-space:nowrap;}' +
    '.fretc-ctx{overflow-wrap:anywhere;word-break:break-word;}' +
    '.fretc-mark{background:var(--gttx-match-bg,#3f6b46);border-radius:2px;padding:0 .1rem;}' +
    // old → new on ink, as SBS's and SVR's differences: the match red, the arrow orange, what it becomes green.
    '.fretc-was,.fretc-now{background:#000;color:#f5f8fa;}' +
    '.fretc-mark.fretc-old{background:#000;color:var(--gttx-bad,#ff7b72);border-radius:0;padding:0;}' +
    '.fretc-arrow{color:var(--gttx-highlight,#ffc107);}' +
    '.fretc-new{color:var(--gttx-good,#84d68a);}' +
    '.fretc-deleted{color:var(--gttx-dim,#a0b0bc);font-style:italic;}' +
    '.fretc-leftalone .fretc-arrow,.fretc-leftalone .fretc-now{display:none;}' +
    '.fretc-leftalone .fretc-was{background:none;color:inherit;}' +
    '.fretc-leftalone .fretc-mark.fretc-old{background:var(--gttx-match-bg,#3f6b46);color:inherit;border-radius:2px;padding:0 .1rem;}' +
    '.fretc-spacer{flex:1 1 auto;}' +
    // One entity per line. Not `.fretc-hitrow`: `EntityNameMaintainer`'s row is a decision
    // with a checkbox in it, and this one is a link - a class two plugins share has to
    // mean the same thing in both.
    // Text that flows, not flex columns: as columns a long name ran over the attributes
    // beside it. A hanging indent sets every wrapped line in from the first.
    '.fretc-pager{position:sticky;top:-.5rem;z-index:2;background:var(--gttx-bg,#202b33);margin:0;padding:.25rem 0;}' +
    '.fretc-result{padding:.1rem .25rem .1rem 1.25rem;text-indent:-1rem;overflow-wrap:anywhere;}' +
    '.fretc-pickbox{margin:0 .4rem 0 0;vertical-align:-2px;}' +
    '.fretc-underpart{display:inline-flex;align-items:center;gap:.35rem;margin-right:1rem;}' +
    '.fretc-underbox{width:16rem;}' +
    '.fretc-undermiss{color:var(--gttx-error,#ff7373);font-weight:bold;cursor:help;}' +
    '.fretc-result>*{margin-right:.5rem;}' +
    '.fretc-result:hover{background:var(--gttx-raised,#3c4f5d);}' +
    // The two remembering controls, grouped so that they line up with each other and
    // sit a clear step away from the search box rather than at the row's own gap.
    '.fretc-opts{display:flex;align-items:center;gap:1.25rem;flex-wrap:wrap;' +
    'margin-left:.5rem;}' +
    '.fretc-num{direction:rtl;text-align:right;background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:3px;' +
    'padding:.25rem .35rem;width:4rem;}' +
    // As wide as its longest format, not the number boxes' 4rem.
    'select.fretc-format{width:auto;}' +
    '.fretc-check{display:flex;align-items:center;gap:.35rem;color:var(--gttx-muted,#a7b6c2);font-size:var(--gttx-fs-strong,.85rem);' +
    'white-space:nowrap;cursor:pointer;margin:0;}' +
    // A checkbox carries browser margins that put it off the row's center line.
    '.fretc-check input{margin:0;}' +
    // The sentence beside the replacement box. The log's own dim gray, and allowed to
    // wrap onto its own line on a narrow window - the row is already `flex-wrap`.
    '.fretc-hint{color:var(--gttx-dim,#a0b0bc);font-size:var(--gttx-fs-body,.8rem);}' +
    '.fretc-readme{font-size:var(--gttx-fs-body,.8rem);margin-top:.35rem;display:inline-block;}' +
    // ── The settings page ───────────────────────────────────────────────────
    //
    // Stash renders the description as one text node in a `.sub-heading` that is
    // `white-space: normal`, and a description cannot carry markup - it is passed to
    // React as a child, so any tag in it is escaped. So the blank lines are made visible
    // by the class, and then rebuilt as divs.
    //
    // Scoped to our own group, never applied to `.sub-heading` at large - another
    // plugin's description is not ours to reflow.
    '.fretc-own-group .sub-heading{white-space:pre-wrap;}' +
    '.fretc-own-group .sub-heading .fretc-p{margin:0 0 .35em;}' +
    '.fretc-own-group .sub-heading .fretc-p:last-child{margin-bottom:0;}' +
    '.fretc-desc-collapsed .fretc-p:not(:first-child){display:none;}' +
    '.fretc-desc-toggle{display:block;margin-top:.25rem;padding:0;border:0;' +
    'background:none;color:var(--gttx-accent,#7cc4ff);font-size:var(--gttx-fs-body,.8rem);cursor:pointer;' +
    // **No per-setting hover box and no color-coded toggle**, because this plugin
    // declares no settings: both would style rows Stash never renders for it.
    'text-decoration:underline;}';

  function injectStyle() { C.styleOnce(STYLE_ID, CSS); }

  // A `<datalist>` renders nothing of its own, so there is no empty state to draw and
  // nothing to hide when the history is switched off - an empty list is simply a box that
  // suggests nothing, which is exactly right. Two boxes have one, which is why this
  // is a function rather than a loop in one method.
  function fillDatalist(list, items) {
    if (!list) return;
    while (list.firstChild) list.removeChild(list.firstChild);
    items.forEach(function (t) {
      var o = el('option');
      o.value = t;
      list.appendChild(o);
    });
  }

  // ── What the running Stash actually stores ────────────────────────────────
  //
  // Core's `describeFields` settles which text fields the object types have. **The write
  // half of the same question is a different question.** A field can
  // exist on the object type and not on the update input, or be spelled differently
  // there, and a mutation naming one Stash does not have fails outright - taking the
  // whole entity's replacement with it. So the inputs are introspected too, once per
  // page, and a field the input does not carry is dropped with a line saying so rather
  // than being sent hopefully.
  //
  // `inputFields`, not `fields`: an input object type has no `fields` at all, and asking
  // for the wrong one returns null for every type - which would read as "this Stash has
  // no update inputs" and skip every write in silence.
  var _inputs = null;

  function describeInputs() {
    if (_inputs) return Promise.resolve(_inputs);
    return TEXT.introspect('input', 'inputFields', 'FRETC_Inputs')
      .then(function (out) { _inputs = out; return out; });
  }

  // ── Finding the text ──────────────────────────────────────────────────────

  // **`cased` is passed rather than read from anywhere**, because the two callers get it
  // from different places: the scan reads what the search was *started* with, and a
  // replacement reads the same captured value rather than what the checkbox says now.
  // A default of false keeps every existing call site meaning what it meant.
  //
  // Core's `occurrences` refuses a field whose fold changes length rather than search it
  // at offsets that would not point into the original; this counts each refusal, for the
  // line that says how many fields a search or a Replace could not read.
  var _foldSkips = 0;

  // **`whole` keeps a match only where it is a whole word**: no letter or digit (Core's `wordChars`)
  // runs on into it from either side. A needle that starts or ends on a space or a hyphen is
  // bounded by that character itself, as Whole word means anywhere else.
  var WORD_CHAR = new RegExp('[' + C.wordChars + ']');
  function occurrences(text, needle, cased, whole) {
    var out = matchesIn(text, needle, cased);
    if (out.refused) _foldSkips++;
    if (!whole || !out.length) return out;
    var s = String(text), n = String(needle).length, w = function (i) { return WORD_CHAR.test(s.charAt(i)); };
    // A candidate that is no whole word is passed by one character, not its length: a whole match can start inside it
    // ("ab ab" in "xab ab ab", review 2026-11-02 #52). The text searched as Core searched it, its fold already checked.
    var hay = cased ? s : fold(s), k = cased ? String(needle) : fold(needle), kept = [];
    for (var at = out[0]; at !== -1;) {
      if (!(at > 0 && w(at - 1) && w(at)) && !(w(at + n - 1) && w(at + n))) { kept.push(at); at = hay.indexOf(k, at + n); }
      else at = hay.indexOf(k, at + 1);
    }
    return kept;
  }

  // Whether any text in an update input - a field, a custom field's value, a URL - holds the searched text.
  function holdsText(v, needle, cased, whole) {
    if (typeof v === 'string') return occurrences(v, needle, cased, whole).length > 0;
    if (!v || typeof v !== 'object') return false;
    return Object.keys(v).some(function (k) { return holdsText(v[k], needle, cased, whole); });
  }

  // Every occurrence replaced, matched the way the search matched them - a plain
  // case-insensitive substring. **The replacement goes in exactly as typed**, whatever
  // case the text it displaces was in: guessing that a capitalized match wanted a
  // capitalized replacement is a rule nobody asked for, and a wrong guess is a wrong
  // word in the library. Written from `indexOf` rather than a RegExp because the needle
  // is the user's literal text - `.` and `(` in a box are characters, not syntax.
  //
  // The offsets are `occurrences`', so its refusal of a field whose fold changes length
  // holds here too: a field the scan refused yields none and is returned untouched,
  // never rewritten from offsets nothing computed.
  function replaceAllIn(text, needle, to, cased, whole) {
    var str = String(text);
    var len = (cased ? String(needle) : fold(needle)).length;
    var out = '';
    var i = 0;
    occurrences(str, needle, cased, whole).forEach(function (at) { out += str.slice(i, at) + to; i = at + len; });
    return out + str.slice(i);
  }

  // How many entities the chosen types hold, in one query before the first page. The
  // scan already receives a `count` with every page, and accumulating those was the
  // cheaper option and the wrong one: a denominator that grows as each new type is reached
  // reads as the target moving - "500 of 500", then "500 of 1700". One round trip buys a
  // number that means the same thing from the first page to the last.
  //
  // `per_page: 1` rather than 0, which is not a size any of these queries promises to
  // honor; one row per type is not worth avoiding.
  function countOf(types) {
    if (!types.length) return Promise.resolve({ total: 0, per: {} });
    var parts = types.map(function (k) {
      return k + ': ' + ENTITIES[k].find + '(filter: { per_page: 1 }) { count }';
    });
    return gqlRequest('query FRETC_Counts { ' + parts.join(' ') + ' }', null)
      .then(function (data) {
        var out = { total: 0, per: {} };
        types.forEach(function (k) {
          out.per[k] = ((data[k] || {}).count) || 0;
          out.total += out.per[k];
        });
        return out;
      });
  }

  // Every text value of an entity, as `each(label, text)`: a field's string, each string of a list,
  // and each custom field's name and its value where that is a string. A custom field can hold a
  // number or an object, and neither is text a search or an export has any business claiming.
  // The custom-field map's key is one string and its value another, under two labels, because
  // they are two different things to have found. The file names come last. `on(label)`, where
  // given, is the attributes turned on: the rest are not read.
  function eachText(shapes, ent, each, on) {
    var take = function (label, text) { if (!on || on(label)) each(label, text); };
    shapes.forEach(function (f) {
      var v = ent[f.name];
      var label = FIELD_LABEL[f.name] || f.name;
      if (f.kind === 'string') {
        if (typeof v === 'string') take(label, v);
        return;
      }
      if (f.kind === 'list') {
        if (v && v.length) v.forEach(function (str) { if (typeof str === 'string') take(label, str); });
        return;
      }
      if (!v || typeof v !== 'object') return;
      Object.keys(v).forEach(function (key) {
        take(CF_NAME_LABEL, key);
        if (typeof v[key] === 'string') take(CF_VALUE_LABEL, v[key]);
      });
    });
    fileNames(ent).forEach(function (n) { take(FILE_LABEL, n); });
  }

  // The attributes a type has, as the Attributes row names them: a field's label, the custom
  // fields' two, and File names where the type's query reads them.
  function attrsOf(spec, fields) {
    var out = [];
    var add = function (label) { if (out.indexOf(label) === -1) out.push(label); };
    (fields || []).forEach(function (f) {
      if (f.kind === 'map') { add(CF_NAME_LABEL); add(CF_VALUE_LABEL); } else add(FIELD_LABEL[f.name] || f.name);
    });
    if (/basename/.test(spec.extra || '')) add(FILE_LABEL);
    return out;
  }

  // The fields with an attribute turned on - what JSON and YAML carry. A read still asks for
  // every field: a title or a name is also what a result is shown by.
  function readFields(fields, on) {
    return (fields || []).filter(function (f) {
      return f.kind === 'map' ? on(CF_NAME_LABEL) || on(CF_VALUE_LABEL) : on(FIELD_LABEL[f.name] || f.name);
    });
  }

  // Whether a type leaves anything to read once the attributes turned off are left out.
  function readsAny(spec, fields, on) {
    return attrsOf(spec, fields).some(on);
  }

  // One result per *entity*, not per occurrence: the question this plugin answers is
  // which entities mention the text, and a scene whose details say it nine times is one
  // scene. The attributes it matched in, with a count each, are on the line; the first
  // match's surroundings are what the line shows.
  function scanEntity(spec, shapes, ent, needle, cased, on, whole) {
    var attrs = [];
    var index = {};
    // One context per *attribute*, rather than one for the whole result. The line shows
    // the surroundings of the first match in the first attribute still showing, so a
    // filter that hides Title cannot leave a line quoting the title it just hid.
    // `differs` counts the matches written in another case than the text searched for -
    // "Beach" for "beach" - which a line marks, since a replacement rewrites them too.
    function add(label, source, pos) {
      if (!hasOwn(index, label)) {
        index[label] = { label: label, count: 0, differs: 0, ctx: context(source, pos, needle.length) };
        attrs.push(index[label]);
      }
      index[label].count++;
      if (!cased && String(source).substr(pos, needle.length) !== String(needle)) {
        index[label].differs++;
      }
    }
    // The text after a line's match up to the window's end, as stored, and the matches the whole field holds in it: what
    // the right side of a Replace preview rewrites (review 2026-11-02 S23: the window searched alone took a match cut at
    // its edge for a whole word). The match shown is the field's first, so nothing before it is rewritten.
    function tail(ctx, text, found) {
      var s = String(text), start = found[0] + needle.length, len = (cased ? String(needle) : fold(needle)).length;
      ctx.rest = s.slice(start, ctx.to);
      ctx.later = found.slice(1).filter(function (p) { return p + len <= ctx.to; }).map(function (p) { return p - start; });
      ctx.more = ctx.to < s.length;
    }
    eachText(shapes, ent, function (label, text) {
      var found = occurrences(text, needle, cased, whole), fresh = !hasOwn(index, label);
      found.forEach(function (p) { add(label, text, p); });
      if (fresh && found.length) tail(index[label].ctx, text, found);
    }, on);
    if (!attrs.length) return null;
    return {
      typeKey: spec.key, id: String(ent.id), name: displayName(ent) || '',
      // No title: `name` is its file's, said "Untitled Scene beach.mp4" (Core's `entityText`; the user, 2026-11-20: "Every plugin, through Core").
      file: !(ent.title || ent.name) || undefined,
      attrs: attrs,
    };
  }

  // ── Export ────────────────────────────────────────────────────────────────
  //
  // Every text value of every type turned on, read as a search reads it, saved as one file
  // through the browser's download - no search text needed. The format is chosen in the
  // dialog, not in a setting, while the formats are still settling. Text is the values
  // alone; JSON and YAML keep which entity each came from; Term counts is a table of the
  // words and phrases the text uses most, for finding what De-Spicer's Explicit Terms
  // should carry next. File and folder names are text in the library too, and De-Spicer
  // rewrites them, so an export carries them where the page already reads them.
  var MIN_COUNT_DEFAULT = 2;
  var MAX_PHRASE = 3;   // words in the longest phrase Term counts lists
  var EXPORT_FORMATS = [
    { key: 'text', label: 'Text', ext: 'txt', type: 'text/plain',
      tip: 'Every value on a line of its own - a field, a custom field\'s name and value, a file name - with nothing ' +
        'saying which entity it came from.' },
    { key: 'json', label: 'JSON', ext: 'json', type: 'application/json',
      tip: 'One array, one entity a line: its type, its id and every text field holding something.' },
    { key: 'yaml', label: 'YAML', ext: 'yaml', type: 'text/yaml',
      tip: 'What JSON holds, as YAML: an item per entity, its fields beneath it.' },
    { key: 'terms', label: 'Term counts (CSV)', ext: 'csv', type: 'text/csv',
      tip: 'A table of every word, and every phrase of up to ' + MAX_PHRASE + ' words, used at least Min count times, most ' +
        'used first: its length, how often it occurs in all, how often outside a longer phrase listed, and whether ' +
        'De-Spicer\'s Explicit Terms already carry it, with what it becomes.' },
  ];

  function formatOf(key) {
    return EXPORT_FORMATS.filter(function (f) { return f.key === key; })[0] || EXPORT_FORMATS[0];
  }

  // The names of an entity's files and folder, where the scan's query reads them.
  function fileNames(ent) {
    var out = [];
    [ent.files, ent.visual_files].forEach(function (list) {
      (list || []).forEach(function (f) { if (f && typeof f.basename === 'string' && f.basename) out.push(f.basename); });
    });
    if (ent.folder && typeof ent.folder.basename === 'string' && ent.folder.basename) out.push(ent.folder.basename);
    return out;
  }

  // An entity as JSON and YAML give it: the fields holding something, by the names Stash
  // gives them, and its file names. The custom fields go whole where either of their two
  // attributes is on.
  function exportItem(spec, shapes, ent, on) {
    var fields = {};
    readFields(shapes, on).forEach(function (f) {
      var v = ent[f.name];
      if (f.kind === 'string') { if (typeof v === 'string' && v) fields[f.name] = v; return; }
      if (f.kind === 'list') {
        var list = (v || []).filter(function (x) { return typeof x === 'string' && x; });
        if (list.length) fields[f.name] = list;
        return;
      }
      if (v && typeof v === 'object' && Object.keys(v).length) fields[f.name] = v;
    });
    var files = on(FILE_LABEL) ? fileNames(ent) : [];
    if (files.length) fields.file_names = files;
    return { type: spec.gqlType, id: String(ent.id), fields: fields };
  }

  // A YAML double-quoted scalar: JSON's string is one, once the characters YAML will not take
  // raw - DEL, the C1 controls, the byte order mark and the two Unicode line breaks - are
  // escaped too. A number, a boolean or null from a custom field is written as JSON writes it,
  // which YAML reads the same; an object as a JSON flow mapping, which it reads as well.
  function yq(v) {
    return JSON.stringify(v).replace(/[\u007f-\u009f\u2028\u2029\ufeff]/g, function (c) {
      return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4);
    });
  }

  function yamlItem(item) {
    var out = '- type: ' + yq(item.type) + '\n  id: ' + yq(item.id) + '\n  fields:' +
      (Object.keys(item.fields).length ? '\n' : ' {}\n');
    Object.keys(item.fields).forEach(function (k) {
      var v = item.fields[k];
      if (typeof v === 'string') { out += '    ' + k + ': ' + yq(v) + '\n'; return; }
      out += '    ' + k + ':\n';
      if (Object.prototype.toString.call(v) === '[object Array]') {
        v.forEach(function (x) { out += '      - ' + yq(x) + '\n'; });
      } else {
        Object.keys(v).forEach(function (key) { out += '      ' + yq(key) + ': ' + yq(v[key]) + '\n'; });
      }
    });
    return out;
  }

  // The words of a text, lowered, in the runs a phrase may cross: words joined only by spaces,
  // dashes, underscores or dots, which is what De-Spicer finds a term of several words across.
  // Anything else between two words - a comma, a bracket, a quote - ends the run. A word is
  // Core's `wordChars`, De-Spicer's own, so a phrase counted is one a term can name; an
  // apostrophe inside a word keeps it whole ("don't").
  var WORD_RE = new RegExp('[' + C.wordChars + ']+(?:[\'\u2019][' + C.wordChars + ']+)*', 'g');
  var JOIN_RE = /^[\s_.\-]+$/;
  function wordRuns(text, each) {
    var run = [], last = -1, m;
    WORD_RE.lastIndex = 0;
    while ((m = WORD_RE.exec(text)) !== null) {
      if (last !== -1 && !JOIN_RE.test(text.slice(last, m.index))) { each(run); run = []; }
      run.push(m[0].toLowerCase());
      last = m.index + m[0].length;
    }
    if (run.length) each(run);
  }

  // Every word and phrase of up to MAX_PHRASE words found at least `min` times across `texts`,
  // the longest phrases first, then the most used, then the most often in a longer phrase:
  // `{ term, words, total, inside, spellings }`. A row is every spelling with
  // the same words run together - "blow job", "blow-job" and "blowjob" are one, as De-Spicer finds
  // one term in all three - shown as its most used spelling, `spellings` listing them all where
  // there is more than one. `inside` is the occurrences that sit inside an occurrence of a longer
  // phrase also listed - `total - inside` is how often it stands on its own. A phrase is counted
  // only where both shorter phrases in it were kept, since it cannot occur more often than either;
  // that keeps the phrases nobody repeats - most of them - from ever being held. A phrase left out
  // that way is still added to a row another spelling of it started.
  // ponytail: whole passes on the main thread, every text held until the end; a worker, or
  // counting page by page and pruning, if a large library freezes the tab or runs it out of memory.
  // ponytail: a row only some spelling of which was counted; one whose every spelling is a phrase
  // left out ("big blackcock" and "big black cock", "big" rare) can fall short of Min count.
  function termCounts(texts, min) {
    var kept = Object.create(null), spelled = Object.create(null), joins = Object.create(null);
    var key = function (w, i, n) { return w.slice(i, i + n).join(' '); };
    var joined = function (w, i, n) { return w.slice(i, i + n).join(''); };
    var count = function (n, counts) {
      return function (w) {
        for (var i = 0; i + n <= w.length; i++) {
          if (n > 1 && !(kept[key(w, i, n - 1)] && kept[key(w, i + 1, n - 1)])) continue;
          var k = key(w, i, n);
          counts[k] = (counts[k] || 0) + 1;
        }
      };
    };
    var n, k;
    for (n = 1; n <= MAX_PHRASE; n++) {
      var counts = Object.create(null), each = count(n, counts);
      texts.forEach(function (t) { wordRuns(t, each); });
      for (k in counts) {
        spelled[k] = counts[k];
        joins[k.replace(/ /g, '')] = true;
        if (counts[k] >= min) kept[k] = true;
      }
    }
    var late = Object.create(null);
    texts.forEach(function (t) {
      wordRuns(t, function (w) {
        for (var m = 2; m <= MAX_PHRASE; m++) {
          for (var i = 0; i + m <= w.length; i++) {
            var p = key(w, i, m);
            if (!(p in spelled) && joins[joined(w, i, m)]) late[p] = (late[p] || 0) + 1;
          }
        }
      });
    });
    for (k in late) spelled[k] = late[k];
    var groups = Object.create(null), rows = [], listed = Object.create(null);
    for (k in spelled) (groups[k.replace(/ /g, '')] = groups[k.replace(/ /g, '')] || []).push(k);
    Object.keys(groups).forEach(function (g) {
      var list = groups[g], total = 0;
      list.forEach(function (sp) { total += spelled[sp]; });
      if (total < min) return;
      list.sort(function (a, b) { return spelled[b] - spelled[a] || (a < b ? -1 : a > b ? 1 : 0); });
      rows.push(listed[g] = { term: list[0], words: list[0].split(' ').length, total: total, inside: 0,
        spellings: list.length > 1 ? list.map(function (sp) { return sp + ' (' + spelled[sp] + ')'; }) : [] });
    });
    var covered = function (w, i, n) {
      for (var m = n + 1; m <= MAX_PHRASE; m++) {
        for (var j = Math.max(0, i + n - m); j <= i && j + m <= w.length; j++) if (listed[joined(w, j, m)]) return true;
      }
      return false;
    };
    texts.forEach(function (t) {
      wordRuns(t, function (w) {
        for (var n = 1; n < MAX_PHRASE; n++) {
          for (var i = 0; i + n <= w.length; i++) {
            var e = listed[joined(w, i, n)];
            if (e && covered(w, i, n)) e.inside++;
          }
        }
      });
    });
    return rows.sort(function (a, b) {
      return b.words - a.words || b.total - a.total || b.inside - a.inside || (a.term < b.term ? -1 : a.term > b.term ? 1 : 0);
    });
  }

  // A CSV cell, quoted where it has to be (RFC 4180).
  function csvCell(v) {
    var str = String(v);
    return /[",\r\n]|^\s|\s$/.test(str) ? '"' + str.replace(/"/g, '""') + '"' : str;
  }

  // De-Spicer's answer to "is this phrase an Explicit Term, and what does it become?", by its
  // own matching rules (`coop().api.DeSpicer.terms`). Null where it is not here; false where
  // it is and could not answer.
  function deSpicerTerms() {
    var api = (coop().api || {}).DeSpicer;
    if (!api || typeof api.terms !== 'function') return Promise.resolve(null);
    return Promise.resolve().then(function () { return api.terms(); })
      .then(function (w) { return w && typeof w.lookup === 'function' ? w : false; },
        function () { return false; });
  }

  // The file's name: what made it, and when, to the minute, in the browser's own time.
  function exportName(fmt) {
    var d = new Date(), two = function (n) { return (n < 10 ? '0' : '') + n; };
    return 'fretc-export-' + d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + '-' +
      two(d.getHours()) + two(d.getMinutes()) + '.' + fmt.ext;
  }

  // ── The task ──────────────────────────────────────────────────────────────
  //
  // Declared in the yml so Stash renders a button for it in Settings → Tasks, and
  // handled entirely here: the click never reaches the server, because there is no
  // `exec` behind it and nothing server-side to run. A capture-phase listener on
  // `document` runs before React's own handler and stops the propagation, which is what
  // keeps PluginTasks' "added job to queue" toast from appearing over a dialog that is
  // already open.
  var TASK_NAME = 'Find & Replace Entities by Text Content...';

  // Ours only if the label matches *and* the enclosing SettingGroup is headed with our
  // name - another plugin may declare a task called the same thing. Core's `ownTaskName`
  // answers that, and `paintTaskButtons` re-paints ours every tick, since React hands back
  // a button with Stash's own classes on every re-render.
  var TASKS = [TASK_NAME];

  if (document.addEventListener) {
    document.addEventListener('click', function (event) {
      var target = event.target;
      var btn = target && target.closest ? target.closest('button') : null;
      if (!btn || !C.ownTaskName(btn, PLUGIN_NAME, TASKS)) return;
      if (event.preventDefault) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
      startRun();
    }, true);
  }

  // ── The dialog ────────────────────────────────────────────────────────────

  var _active = null;

  // Opens once Core's Case-Sensitive Matching is read, fresh, so flipping it and pressing
  // the button in one page session does what it says. Unreadable, it is off: a search is
  // worth more than the one box's starting place.
  var _opening = false;
  function startRun() {
    if (_active) { _active.focus(); return; }
    if (_opening) return;
    _opening = true;
    caseSensitive().then(null, function () { return false; }).then(function (cs) {
      _opening = false;
      _active = new Run(cs);
      _active.begin();
    });
  }

  function Run(matchCase) {
    var stored = readStore();
    // Off by default, as asked: a search that covered everything the first time it was
    // opened would read the whole library before the user had chosen anything.
    this.typeOn = {};
    var remembered = stored.persist && stored.types ? stored.types : null;
    TYPE_ORDER.forEach(function (k) { this.typeOn[k] = !!(remembered && remembered[k]); }, this);
    this.persist = !!stored.persist;
    // COMPAT: one `historyMax` for both lists, stored on every save and 0 by default (since FindEntitiesByTextContent
    // 0.0.1, until 5.4.0) - a positive one is the user's and seeds both, a 0 reads as the default; remove when 6.0.0 ships.
    var oldMax = parseInt(stored.historyMax, 10) > 0 ? parseInt(stored.historyMax, 10) : null;
    var kept = function (v) {
      var n = parseInt(v, 10);
      return Math.max(0, Math.min(HISTORY_MAX, v != null && !isNaN(n) ? n : oldMax != null ? oldMax : HISTORY_DEFAULT));
    };
    this.historyMax = kept(stored.searchKept);
    this.replaceMax = kept(stored.replaceKept);
    this.history = (stored.history || []).slice(0, this.historyMax);
    // **Two buffers, each its own size** (the user, 2026-10-28: "with its own LRU stack size setting"): the last thing
    // searched for and the last thing replaced with are different lists, and offering one in the other's box would
    // suggest a value that has never been typed there.
    this.replaceHistory = (stored.replaceHistory || []).slice(0, this.replaceMax);
    // **Remembered with Remember Choices** (the user, 2026-10-28: "persist the Contains and Replace by boxes, as well as
    // the replace tick box"): the two boxes and the tick come back as left. What keeps a
    // remembered tick from writing anything is that the list - the plan - is empty until a new search runs.
    this.replacing = !!(stored.persist && stored.replacing);
    this.keptText = stored.persist && typeof stored.text === 'string' ? stored.text : '';
    this.keptTo = stored.persist && typeof stored.replaceTo === 'string' ? stored.replaceTo : '';
    this.tagging = false;
    this.tagFound = null;     // { text, tag: { id, name } or null, failed } for the Tag box, once asked
    // **As ᝯㄝₓ Core's Case-Sensitive Matching setting says**, off unless it is on:
    // somebody who wants case-sensitive matching usually wants it every time, and one
    // setting says so once, for every plugin with this box. The box then decides for
    // this dialog. `matchCase` below is what a run actually uses - see `start`.
    this.caseSensitive = !!matchCase;
    // Whole word has no setting of its own in Core, so this browser remembers the box.
    this.wholeWord = !!stored.wholeWord;
    // Leave out what De-Spicer would remove, from a search and an export; this browser remembers it.
    this.skipRemoved = !!stored.skipRemoved;
    // The De-Spicer view in use when the dialog last closed, kept by "Remember Choices" and asked of De-Spicer
    // again once the field shapes are in (`shapesIn`); kept while De-Spicer cannot answer, so it comes back with it.
    this.dspWanted = stored.persist && (stored.dspMode === 'fields' || stored.dspMode === 'kept') ? stored.dspMode : null;
    // What a Replace wrote, newest last: `{typeKey, id, input}` where `input` holds the
    // values each entity carried *before* it. That is what Undo sends back, which makes
    // it an exact inverse per field rather than a restore of the whole record.
    this.changes = [];
    // Every entity that matched, in scan order. The rendered rows are a window on this;
    // Copy Log takes all of it.
    this.results = [];
    // The lines unticked while Replace or Tag is on, by type and id: left out of both writes.
    this.leftAlone = {};
    // Searched under one of their own (`UNDER_TYPES`): each box's text and what it found; remembered with the types.
    var keptUnder = stored.persist && stored.under ? stored.under : {};
    this.under = {};
    UNDER_TYPES.forEach(function (k) { this.under[k] = { text: typeof keptUnder[k] === 'string' ? keptUnder[k] : '' }; }, this);
    this.underDirect = !!(stored.persist && stored.underDirect);
    // The attributes turned on, by label: what a search and an export read, and what the
    // list on screen shows. On unless turned off; "Remember Choices" keeps the ones turned off.
    this.attrOn = {};
    if (stored.persist && stored.attrsOff) {
      stored.attrsOff.forEach(function (label) { this.attrOn[label] = false; }, this);
    }
    // Where the page on screen starts among the results the attribute filters leave, and how
    // many those are. Previous and Next move it; a filter redraws from it.
    this.pageAt = 0;
    this.shownCount = 0;
    this.rendered = 0;
    this.scanned = 0;
    // `matched` counts entities, `occurs` the matches in them - every occurrence in every attribute read.
    this.matched = 0;
    this.occurs = 0;
    this.occursPer = {};
    // How many entities the chosen types hold, read once before the first page. Null
    // until it lands, and stays null if that one query fails - the counters then say how
    // far it has got without saying how far there is to go, which is what they said
    // before this existed.
    this.total = null;
    // Per type, so the counters say *where* the wait is rather than only how far one
    // number has got. `scannedPer` is what has been read of each, `totals` what there is;
    // a type nobody turned on appears in neither.
    this.scannedPer = {};
    this.totals = {};
    this.searching = [];
    this.needle = '';
    this.loadingWhat = '';
    this.stale = false;
    this.searchFailed = false;
    // 'idle' before a search, 'running', 'paused' (by hand),
    // 'done'. One word decides the button caption, the cursor and what the counters say.
    this.state = 'idle';
    // Bumped on every Search and Rescan, so a page that was already in flight when the
    // user restarted cannot append to the new listing.
    this.epoch = 0;
    // Set by Stop, read at the top of every write batch. A replacement is the one thing
    // here the epoch cannot reach: it works from a list captured at the press rather
    // than from a page in flight.
    this.stopping = false;
    // Where the fold-skip counter stood when this phase began, so a warning names what
    // *this* run refused rather than everything the page ever has.
    this.foldMark = 0;
    this.logText = [];
    // The export's format and Term counts' threshold, remembered in this browser like the
    // history; `xEpoch` moves on Stop Export and on close, so a page in flight saves nothing.
    this.exportFormat = formatOf(stored.exportFormat).key;
    this.minCount = parseInt(stored.minCount, 10) >= 1 ? parseInt(stored.minCount, 10) : MIN_COUNT_DEFAULT;
    this.exporting = false;
    this.xEpoch = 0;
    this.build();
  }

  Run.prototype.build = function () {
    injectStyle();
    var self = this;

    this.backdrop = el('div', 'fretc-backdrop');
    this.modal = el('div', 'fretc-modal fretc-tall');
    this.backdrop.appendChild(this.modal);

    var head = el('div', 'fretc-head');
    // A plain block, so a title too long for one line wraps rather than being clipped.
    this.titleEl = el('div', 'fretc-title', PLUGIN_NAME);
    head.appendChild(this.titleEl);
    this.staleEl = el('div', 'fretc-stale fretc-hidden', '');
    head.appendChild(this.staleEl);
    // **The head says which of the two dialogs this is right now, and the sentence
    // switches with the checkbox.** With Replace off, no path here issues a mutation and
    // telling anyone to back up first would be false - the same reasoning
    // `TagBundleClipboard`'s head follows. With Replace on, one press rewrites text
    // across the library, and the backup sentence is the first line of every head in this
    // repo that can. Neither wording is decoration: each is true only in its own state,
    // which is why this is not one standing sentence with a warning bolted on.
    this.noteFixedEl = el('div', 'fretc-note', '');
    head.appendChild(this.noteFixedEl);
    var foldPart1 = head.appendChild(el('div', 'fretc-legend',
      'One line per entity that matched, reading: the entity with its id in brackets, ' +
      'then which attributes matched and how many times each, then the text around the ' +
      'first match. Click an entity to open it. Turn on the types you want ' +
      'searched - they all start off. A long list is shown a page at a time, Previous and Next ' +
      'moving through it while the search goes on reading; Copy Log and Replace cover every ' +
      'result, not only the page. Export saves the text of every type turned on as one file, whatever the box says.'));
    // The run's own warnings go in the highlighted slot every writing dialog gives the backup
    // sentence, which this head does not have - the same swap `TagBundleClipboard` makes,
    // and for the same reason: the standing sentence above is a fact about the dialog and
    // these are facts about this run.
    this.noteEl = el('div', 'fretc-warn', '');
    head.appendChild(this.noteEl);
    // The description folded under the title (Core's `foldDesc`; the user, 2026-11-11: "Can you do that on all busy task dialogs?").
    C.foldDesc(this.titleEl, [foldPart1], 'fretc');
    this.modal.appendChild(head);

    this.progressEl = el('div', 'fretc-progress', 'Type something to look for, turn on a type, and press Search.');
    this.modal.appendChild(this.progressEl);

    var bar = el('div', 'fretc-search fretc-search-wrap');
    // The box's tooltip, on its caption: on the box itself it would stand over the options while the box is typed in.
    bar.appendChild(el('span', 'fretc-label', 'Contains:')).title = '# The text to look for\nIn every attribute turned on, of every entity-type turned on. ' +
      '**Enter** searches. A press on the box lists your recent searches.';
    this.textInput = el('input', 'fretc-textbox fretc-searchbox');
    this.textInput.type = 'text';
    this.textInput.value = this.keptText;
    this.textInput.addEventListener('input', function () { self.save(); self.syncFooter(); });
    // The × that empties it, in a wrapper it positions against - the shape
    // `NormalizeParentTags`' `clearableInput` settled on. Hidden while the box is empty,
    // so the row never shows a press that would do nothing.
    var wrap = el('div', 'fretc-inputwrap');
    this.clearBtn = el('button', 'fretc-clear fretc-hidden', '\u00d7');
    this.clearBtn.type = 'button';
    this.clearBtn.title = 'Empty the box.';
    this.clearBtn.setAttribute('aria-label', 'Empty the search box');   // a × alone names nothing to a screen reader
    this.clearBtn.addEventListener('click', function () {
      self.textInput.value = '';
      if (self.textInput.focus) self.textInput.focus();
      self.syncFooter();
    });
    wrap.appendChild(this.textInput);
    wrap.appendChild(this.clearBtn);
    bar.appendChild(wrap);

    // The recent searches are the box's own autocomplete, through a `<datalist>` - the
    // shape the three siblings' filter boxes settled on. It replaced a `<select>` beside
    // the box, which was a second control to explain, a second thing to line up in the
    // row, and a list you had to leave the box to look at.
    this.recentEl = el('datalist');
    this.recentEl.id = 'fretc-recent-searches';
    this.textInput.setAttribute('list', this.recentEl.id);
    // COMPAT: a Core with no `historyBox`, where the box keeps the browser's own list (since GTTxCore 6.58.0); remove when the Core floor is 6.58.0.
    if (typeof C.historyBox === 'function') C.historyBox(this.textInput, this.recentEl, true);
    wrap.appendChild(this.recentEl);

    // The two remembering controls in one group of their own: they were direct children
    // of a wrapping row, so what lined them up was wherever the wrap happened to put
    // them, and the gap between them was the row's own - the same as the gap to the
    // search box. One flex group with a gap of its own fixes both.
    var opts = el('div', 'fretc-opts');
    var keep = el('label', 'fretc-check gttx-opt');
    this.persistBox = el('input');
    this.persistBox.type = 'checkbox';
    this.persistBox.checked = this.persist;
    this.persistBox.addEventListener('change', function () {
      self.persist = !!self.persistBox.checked;
      self.save();
    });
    keep.appendChild(this.persistBox);
    keep.appendChild(el('span', null, 'Remember Choices'));
    keep.title = '# Keep this dialog as you leave it\nThe entity-types turned on, the attributes turned off, the **under:** boxes, ' +
      'the **Contains** and **Replace by** boxes, the **Replace** tick and a De-Spicer view.\n---\nIn this browser, for the next ' +
      'time this dialog is opened. Nothing is written to your library or to the plugin settings.';
    opts.appendChild(keep);

    var kept = el('label', 'fretc-check');
    kept.appendChild(el('span', null, 'Recent searches kept'));
    this.historyInput = el('input', 'fretc-num');
    this.historyInput.type = 'number';
    this.historyInput.min = '0';
    this.historyInput.max = String(HISTORY_MAX);
    this.historyInput.value = String(this.historyMax);
    kept.title = this.historyInput.title = '# How many previous searches the box offers back ' +
      'as you type\nIn this browser, 0 to ' + HISTORY_MAX + '. Zero keeps none - and setting it to zero also throws ' +
      'away the ones already kept, which is how the list is cleared.';
    // Left, the box shows what is kept: 107 typed is 50 held, and says so (the UI audit's F19).
    this.historyInput.addEventListener('change', function () { self.setHistoryMax(); self.historyInput.value = String(self.historyMax); });
    this.historyInput.addEventListener('input', function () { self.setHistoryMax(); });
    kept.appendChild(this.historyInput);
    opts.appendChild(kept);

    // **One of the two controls that turn this dialog into something that writes.** Its tick
    // is kept by "Remember Choices" - see the constructor. Ticking it does
    // nothing on its own: it reveals the box and the button, and the write still needs a
    // deliberate press with the results already listed on screen.
    var repl = el('label', 'fretc-check gttx-opt');
    this.replaceBox = el('input');
    this.replaceBox.type = 'checkbox';
    this.replaceBox.checked = this.replacing;
    this.replaceBox.addEventListener('change', function () {
      self.replacing = !!self.replaceBox.checked;
      self.save();
      self.redraw();
      self.syncFooter();
    });
    repl.appendChild(this.replaceBox);
    repl.appendChild(el('span', null, 'Replace'));
    // The title says which of the two states it is in, so it is written in `syncReplace`
    // beside everything else that answers for this control.
    this.replaceLabel = repl;
    opts.appendChild(repl);
    // The other write: a tag on every entity the search found. Off every time the dialog opens: its tick is never kept.
    var tg = el('label', 'fretc-check gttx-opt');
    this.tagBox = el('input');
    this.tagBox.type = 'checkbox';
    this.tagBox.checked = false;
    this.tagBox.addEventListener('change', function () {
      self.tagging = !!self.tagBox.checked;
      self.redraw();
      self.syncFooter();
    });
    tg.appendChild(this.tagBox);
    tg.appendChild(el('span', null, 'Tag'));
    tg.title = '# Offer to put a tag on every entity this search found\nA tag kept for a temporary collection, ' +
      'say.\nOff :: this dialog writes no tag';
    this.tagLabel = tg;
    opts.appendChild(tg);

    // Beside Replace rather than beside the box, because it belongs with the other two
    // things that decide how a run behaves rather than with the text itself.
    var cs = el('label', 'fretc-check gttx-opt');
    this.caseBox = el('input');
    this.caseBox.type = 'checkbox';
    this.caseBox.checked = this.caseSensitive;
    this.caseBox.addEventListener('change', function () {
      self.caseSensitive = !!self.caseBox.checked;
      self.syncFooter();
    });
    cs.appendChild(this.caseBox);
    cs.appendChild(el('span', null, 'Case-sensitive'));
    cs.title = '# Match the text exactly as typed, capitals included\n' +
      'Off: `beach` also finds `Beach`.\n' +
      '- It applies to a replacement as well, which finds what the search found.\n' +
      '- Changing it takes effect on the next search.\n' +
      '---\n' +
      'It starts as ᝯㄝₓ Core\'s **Case-Sensitive Matching** setting says; changing it here lasts for this dialog and leaves ' +
      'the setting as it is.';
    opts.appendChild(cs);
    var ww = el('label', 'fretc-check gttx-opt');
    this.wholeBox = el('input');
    this.wholeBox.type = 'checkbox';
    this.wholeBox.checked = this.wholeWord;
    this.wholeBox.addEventListener('change', function () {
      self.wholeWord = !!self.wholeBox.checked;
      self.save();
      self.syncFooter();
    });
    ww.appendChild(this.wholeBox);
    ww.appendChild(el('span', null, 'Whole word'));
    ww.title = '# Find the text only as a word of its own\n' +
      '`beach` finds `the beach.` but not `beaches`. A letter or a digit next to it makes it part of another word.\n' +
      '- It applies to a replacement as well, which finds what the search found.\n' +
      '- Changing it takes effect on the next search.\n' +
      '---\n' +
      'Remembered in this browser.';
    opts.appendChild(ww);
    var sk = el('label', 'fretc-check gttx-opt');
    this.skipBox = el('input');
    this.skipBox.type = 'checkbox';
    this.skipBox.checked = this.skipRemoved;
    this.skipBox.addEventListener('change', function () {
      self.skipRemoved = !!self.skipBox.checked;
      self.save();
      self.syncFooter();
    });
    sk.appendChild(this.skipBox);
    sk.appendChild(el('span', null, 'Skip what De-Spicer removes'));
    this.skipLabel = sk;
    opts.appendChild(sk);
    bar.appendChild(opts);
    this.modal.appendChild(bar);

    // The second line, revealed by the checkbox. Same shape as the search box above it -
    // the same clearable wrapper, the same `<datalist>` autocomplete - because it is the
    // same kind of thing and a second design for it would only be a second thing to learn.
    var rbar = el('div', 'fretc-search fretc-search-wrap fretc-hidden');
    this.replaceBar = rbar;
    rbar.appendChild(el('span', 'fretc-label', 'Replace by:'));
    this.replaceInput = el('input', 'fretc-textbox fretc-searchbox');
    this.replaceInput.type = 'text';
    this.replaceInput.value = this.keptTo;
    this.replaceInput.addEventListener('input', function () { self.save(); self.paintNew(); self.syncFooter(); });
    var rwrap = el('div', 'fretc-inputwrap');
    this.replaceClearBtn = el('button', 'fretc-clear fretc-hidden', '\u00d7');
    this.replaceClearBtn.type = 'button';
    this.replaceClearBtn.title = 'Empty the box.';
    this.replaceClearBtn.setAttribute('aria-label', 'Empty the replacement box');
    this.replaceClearBtn.addEventListener('click', function () {
      self.replaceInput.value = '';
      if (self.replaceInput.focus) self.replaceInput.focus();
      self.syncFooter();
    });
    rwrap.appendChild(this.replaceInput);
    rwrap.appendChild(this.replaceClearBtn);
    rbar.appendChild(rwrap);
    this.replaceRecentEl = el('datalist');
    this.replaceRecentEl.id = 'fretc-recent-replacements';
    this.replaceInput.setAttribute('list', this.replaceRecentEl.id);
    // COMPAT: a Core with no `historyBox`, where the box keeps the browser's own list (since GTTxCore 6.58.0); remove when the Core floor is 6.58.0.
    if (typeof C.historyBox === 'function') C.historyBox(this.replaceInput, this.replaceRecentEl, true);
    rwrap.appendChild(this.replaceRecentEl);
    var rkept = el('label', 'fretc-check');
    rkept.appendChild(el('span', null, 'Recent replacements kept'));
    this.replaceKeptInput = el('input', 'fretc-num');
    this.replaceKeptInput.type = 'number';
    this.replaceKeptInput.min = '0';
    this.replaceKeptInput.max = String(HISTORY_MAX);
    this.replaceKeptInput.value = String(this.replaceMax);
    rkept.title = this.replaceKeptInput.title = '# How many previous replacements the **Replace by** box offers back as you type\n' +
      'In this browser, 0 to ' + HISTORY_MAX + ' - each one joins the list when **Replace** is pressed.\n' +
      '!! Zero keeps none, and setting it to zero also throws away the ones already kept.';
    this.replaceKeptInput.addEventListener('change', function () { self.setReplaceMax(); self.replaceKeptInput.value = String(self.replaceMax); });
    this.replaceKeptInput.addEventListener('input', function () { self.setReplaceMax(); });
    rkept.appendChild(this.replaceKeptInput);
    rbar.appendChild(rkept);
    // Said beside the box rather than in the head: it is a fact about this control, and
    // the head is where facts about the whole dialog go.
    rbar.appendChild(el('span', 'fretc-hint',
      'An empty box deletes the text it finds. Matching follows Case-sensitive, as the ' +
      'search did; the replacement goes in exactly as typed.'));
    this.modal.appendChild(rbar);

    // The Tag line, revealed by its checkbox: the tag by its name or an alias, its mark beside
    // the box (Core's `tagMark`), asked once typing pauses.
    var tbar = el('div', 'fretc-search fretc-search-wrap fretc-hidden');
    this.tagBar = tbar;
    tbar.appendChild(el('span', 'fretc-label', 'Tag with:'));
    this.tagInput = el('input', 'fretc-textbox fretc-searchbox');
    this.tagInput.type = 'text';
    // The library's tags by name or alias, listed under the box as you type (Core's `tagSuggest`).
    C.tagSuggest(this.tagInput);
    this.tagInput.value = '';
    this.tagInput.title = '# The tag to add, by its name or an alias\nOnly a tag that exists is added; none is made.';
    var tagTimer = null;
    this.tagInput.addEventListener('input', function () {
      clearTimeout(tagTimer);
      self.syncFooter();
      tagTimer = setTimeout(function () { self.findTag(); }, TAG_LOOKUP_MS);
    });
    tbar.appendChild(this.tagInput);
    this.tagMarkEl = tbar.appendChild(el('span', 'fretc-tagmark'));
    tbar.appendChild(el('span', 'fretc-hint',
      'Added to every entity on this list, in the types switched on and the attributes shown, that does not carry it yet. ' +
      'A tag found is left out: a tag cannot carry a tag.'));
    this.modal.appendChild(tbar);

    // Under: a type with a hierarchy searched under one of its own and every level below it, that one included (the
    // user, 2026-10-28: "only search children of that entity"; "with including the entity itself"). Each box shows
    // while its type is on, its find beside it once typing pauses.
    var ubar = el('div', 'fretc-search fretc-search-wrap fretc-under fretc-hidden');
    this.underBar = ubar;
    this.underEls = {};
    UNDER_TYPES.forEach(function (k) {
      var lab = ubar.appendChild(el('span', 'fretc-underpart fretc-hidden'));
      lab.appendChild(el('span', 'fretc-label', ENTITIES[k].plural + ' under:'));
      var uwrap = lab.appendChild(el('div', 'fretc-inputwrap'));
      var box = uwrap.appendChild(el('input', 'fretc-textbox fretc-underbox'));
      var clear = uwrap.appendChild(el('button', 'fretc-clear fretc-hidden', '\u00d7'));
      clear.type = 'button';
      clear.title = 'Empty the box: every ' + ENTITIES[k].label.toLowerCase() + ' is searched again.';
      clear.setAttribute('aria-label', 'Empty the "' + ENTITIES[k].plural + ' under" box');
      clear.addEventListener('click', function () {
        box.value = '';
        onInput();
        if (box.focus) box.focus();
      });
      box.type = 'text';
      box.value = self.under[k].text;
      box.title = '# Search ' + ENTITIES[k].plural.toLowerCase() + ' only under this ' + ENTITIES[k].label.toLowerCase() + ', by its name' +
        (k === 'studios' || k === 'tags' ? ' or an alias' : '') + '\nIt and every level below it.\n---\nEmpty: every ' + ENTITIES[k].label.toLowerCase() + '.';
      if (k === 'tags') C.tagSuggest(box);
      var findEl = lab.appendChild(el('span', 'fretc-undermark'));
      var timer = null;
      var onInput = function () {
        clearTimeout(timer);
        self.under[k] = { text: box.value.trim(), pending: !!box.value.trim() };
        self.drawUnder(k);
        self.save();
        self.syncFooter();
        timer = setTimeout(function () { self.findUnder(k); }, TAG_LOOKUP_MS);
      };
      box.addEventListener('input', onInput);
      self.underEls[k] = { part: lab, box: box, mark: findEl, clear: clear };
    });
    var direct = ubar.appendChild(el('label', 'fretc-check gttx-opt fretc-hidden'));
    this.underDirectBox = direct.appendChild(el('input'));
    this.underDirectBox.type = 'checkbox';
    this.underDirectBox.checked = this.underDirect;
    direct.appendChild(el('span', null, 'Direct children only'));
    direct.title = '# Ticked: only the one each box names and its own children\nOff :: every level below it';
    this.underDirectBox.addEventListener('change', function () { self.underDirect = !!self.underDirectBox.checked; self.save(); self.syncFooter(); });
    this.underDirectEl = direct;
    this.modal.appendChild(ubar);
    // A remembered box is looked up again as the dialog opens: what it named may have been renamed since.
    UNDER_TYPES.forEach(function (k) { if (self.under[k].text) { self.under[k].pending = true; self.findUnder(k); } });

    this.filtersEl = el('div', 'fretc-filters');
    var filterRows = this.filtersEl.appendChild(el('div', 'fretc-filterrows'));
    this.typeRow = el('div', 'fretc-filterrow');
    this.typeRow.appendChild(el('span', 'fretc-label', 'Entity-types'));
    TYPE_ORDER.forEach(function (k) {
      self.typeRow.appendChild(self.toggle(ENTITIES[k].plural, self.typeOn, k));
    });
    filterRows.appendChild(this.typeRow);
    // **Two rows, two scopes.** A type decides which entities are read; an attribute which of
    // their fields, for every type turned on - the row offers what those types have, filled
    // from the server's field shapes as the dialog opens. An attribute acts twice: on the next
    // search or export, which does not read it, and on the list on screen, which hides what
    // was found only there. Same shape, same color, same All On / All Off.
    this.attrRow = el('div', 'fretc-filterrow fretc-hidden');
    var attrLabel = this.attrRow.appendChild(el('span', 'fretc-label', 'Attributes'));
    attrLabel.title = '# Which fields of the types turned on are read\nOff :: the next search and export do not read it, ' +
      '**Replace** does not rewrite it, and a result found only there is hidden now';
    filterRows.appendChild(this.attrRow);
    this.filterAllEl = this.filtersEl.appendChild(el('div', 'fretc-filterall'));
    this.modal.appendChild(this.filtersEl);

    this.logEl = el('div', 'fretc-log');
    this.modal.appendChild(this.logEl);

    var foot = el('div', 'fretc-foot');
    // One button for the whole search, which is what the caption slash in the brief says:
    // Search when there is nothing running, Pause while there is, Resume after a pause by
    // hand.
    this.goBtn = button('Search', 'fretc-go');
    this.refreshBtn = button('Rescan', 'fretc-refresh fretc-hidden');
    this.refreshBtn.title = '# Throw away what this search has found and start it again from ' +
      'the beginning\nWith whatever the box now says. **Search** carries the current one on; ' +
      'this one replaces it.';
    // Orange: it writes, as Add Tag and Undo beside it do. See "one color for a plugin wrote this".
    this.replaceBtn = button('Apply', 'fretc-replace fretc-hidden');
    this.replaceBtn.className =
      this.replaceBtn.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
    this.tagBtn = button('Add Tag', 'fretc-tagbtn fretc-hidden');
    this.tagBtn.className = this.tagBtn.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
    this.undoBtn = button('Undo', 'fretc-undo fretc-hidden');
    this.undoBtn.className = this.undoBtn.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
    this.undoBtn.title = '# Put back what every **Replace** and **Add Tag** since the last **Undo** changed\n' +
      'Newest first, field by field, as the entities carried it a moment before.\n' +
      '!! Only what this dialog wrote, and only while it stays open.';
    this.cancelBtn = button('Cancel', 'fretc-cancel');
    // Only ever visible while a replacement or an undo is writing, and the only way out
    // of one: Cancel and Escape are both unavailable there, because abandoning the
    // dialog would leave the mutations running headless and take the undo records with
    // it. Gray - it stops a write, it does not make one.
    this.stopBtn = button('Stop', 'fretc-stop fretc-hidden');
    this.copyBtn = button('Copy Log', 'fretc-copy');
    this.copyBtn.title = '# Copy the counters, the messages and every result as plain text\n' +
      'Including the ones the on-screen list no longer shows.';
    this.saveLogBtn = button('Save Log', 'fretc-savelog');
    this.saveLogBtn.title = '# Download what **Copy Log** copies as a text file named by the date and time\nA long log ' +
      'may be too large to paste, and a file can be kept with the backup.';
    // Export, its format, and - for Term counts alone - how often a phrase must occur to be listed.
    this.exportBtn = button('Export', 'fretc-export');
    this.formatSel = C.dropdown('fretc-num fretc-format');
    EXPORT_FORMATS.forEach(function (f) {
      var o = el('option', null, f.label);
      o.value = f.key;
      self.formatSel.appendChild(o);
    });
    this.formatSel.value = this.exportFormat;
    this.formatSel.addEventListener('change', function () {
      self.exportFormat = formatOf(self.formatSel.value).key;
      self.save();
      self.syncFooter();
    });
    this.minLabel = el('label', 'fretc-check');
    this.minLabel.appendChild(el('span', null, 'Min count'));
    this.minInput = el('input', 'fretc-num');
    this.minInput.type = 'number';
    this.minInput.min = '1';
    this.minInput.value = String(this.minCount);
    this.minLabel.title = this.minInput.title = '# How many times a word or phrase must occur to be listed\n' +
      'Lower lists more, and takes longer and more memory to count; `1` lists every phrase there is.';
    var setMin = function () {
      var n = parseInt(String(self.minInput.value).trim(), 10);
      self.minCount = n >= 1 ? n : MIN_COUNT_DEFAULT;
      self.save();
      self.syncFooter();
    };
    // Left, the box says the number in use - a 0 or a blank typed there counts as the default.
    this.minInput.addEventListener('change', function () { setMin(); self.minInput.value = String(self.minCount); });
    this.minInput.addEventListener('input', setMin);
    this.minLabel.appendChild(this.minInput);
    this.allOnBtn = button('All On', 'fretc-allon fretc-filterbtn');
    this.allOffBtn = button('All Off', 'fretc-alloff fretc-filterbtn');
    [this.allOnBtn, this.allOffBtn].forEach(function (b) {
      paintButton(b, FILTER_ON_VARIANT);
      // Both rows, which is what "the filters" means to someone looking at one block of
      // buttons - and the attribute half decides what a Replace covers, so the caption
      // saying only "entity-type" was hiding the half that writes.
      b.title = '# Turn every filter in this strip on or off\nEntity-types and attributes ' +
        'alike. The attribute half also decides what a **Replace** covers.';
    });

    this.goBtn.addEventListener('click', function () { self.go(); });
    // Other writes (Core's `pressTwice`): where those ask, each asks first.
    this.replaceBtn.addEventListener('click', function () { if (C.pressTwice(self, self.replaceBtn, 'write', 'apply')) self.replaceAll(); });
    this.tagBtn.addEventListener('click', function () { if (C.pressTwice(self, self.tagBtn, 'write', 'add the tag')) self.tagAll(); });
    this.undoBtn.addEventListener('click', function () { if (C.pressTwice(self, self.undoBtn, 'write', 'undo')) self.undo(); });
    this.refreshBtn.addEventListener('click', function () { self.refresh(); });
    this.cancelBtn.addEventListener('click', function () { self.close(); });
    this.stopBtn.addEventListener('click', function () {
      if (!self.writing || self.stopping) return;
      self.stopping = true;
      self.syncFooter();
      self.msg('INFO', 'Stopping after the batch already in flight. What has been written ' +
        'so far stays written, and Undo still reaches it.');
    });
    this.copyBtn.addEventListener('click', function () { self.copyLog(); });
    this.saveLogBtn.addEventListener('click', function () { saveLogFile('find-and-replace', self.logLines()); });
    this.exportBtn.addEventListener('click', function () { self.exportAll(); });
    // De-Spicer's types and the attributes its goals and rules would change, for this dialog only.
    this.dspBtn = button('De-Spicer Changes', 'fretc-dspscope');
    this.dspBtn.addEventListener('click', function () { self.useDeSpicer('fields'); });
    this.dspLeftBtn = button('De-Spicer Leaves', 'fretc-dspleft');
    this.dspLeftBtn.addEventListener('click', function () { self.useDeSpicer('kept'); });
    this.allOnBtn.addEventListener('click', function () { self.setAll(true); });
    this.allOffBtn.addEventListener('click', function () { self.setAll(false); });

    // The footer's one order (`.docs/decisions/dialog-chrome.md`; the user, 2026-11-23, the UI audit's A4): the write, the
    // way out, Stop, Undo, Rescan, Copy Log, Save Log, the dialog's own extras, then the selection pair at the right.
    // Search stands where a sibling's Rescan does. Export and its options stand alone in the middle, between two spacers,
    // well apart from Copy Log. The filters' own buttons are beside the filters, not here.
    [this.replaceBtn, this.tagBtn, this.cancelBtn, this.stopBtn, this.undoBtn, this.goBtn, this.refreshBtn,
      this.copyBtn, this.saveLogBtn].forEach(function (b) { foot.appendChild(b); });
    foot.appendChild(el('div', 'fretc-spacer'));
    [this.exportBtn, this.formatSel, this.minLabel].forEach(function (b) { foot.appendChild(b); });
    foot.appendChild(el('div', 'fretc-spacer'));
    // The selection pair, off with its reason until the lines have boxes (`syncPicks`).
    this.pickNoneBtn = foot.appendChild(button('Unselect All', 'fretc-picknone'));
    this.pickAllBtn = foot.appendChild(button('Select All', 'fretc-pickall'));
    [[this.pickNoneBtn, false], [this.pickAllBtn, true]].forEach(function (p) {
      p[0].addEventListener('click', function () {
        self.results.forEach(function (hit) { if (self.shownAttrs(hit).length) self.setTick(hit, p[1]); });
        self.redraw();
        self.syncFooter();
      });
    });
    this.modal.appendChild(foot);
    // De-Spicer's scope first: it sets both rows to something particular, the pair after it to all or none.
    [this.dspBtn, this.dspLeftBtn, this.allOnBtn, this.allOffBtn].forEach(function (b) { self.filterAllEl.appendChild(b); });

    this.syncRecent();
    this.syncFooter();
    // The field shapes, asked once and kept by Core, so the Attributes row can offer them
    // before anything is read. Failing, the row waits for the first search, which asks again.
    describeFields().then(function (shapes) { self.shapesIn(shapes); }, function (e) {
      self.msg('WARN', 'Could not read which fields this Stash has (' + (e && e.message ? e.message : String(e)) +
        '), so the Attributes row is not shown yet: the first search or export asks again.');
    });
    C.wireEscape(this, 'fretc');
    document.body.appendChild(this.backdrop);
  };

  Run.prototype.focus = function () {
    if (this.modal && this.modal.scrollIntoView) this.modal.scrollIntoView();
  };

  Run.prototype.show = function (node, visible) {
    node.className = node.className.replace(/\s*fretc-hidden/g, '') + (visible ? '' : ' fretc-hidden');
  };

  Run.prototype.showStale = function (msg) {
    this.staleEl.textContent = msg || '';
    if (msg) staleReloadButton(this.staleEl);
    this.show(this.staleEl, !!msg);
  };

  Run.prototype.toggle = function (label, bag, key) {
    var self = this;
    var b = button(label, 'fretc-filterbtn');
    b._bag = bag;
    b._key = key;
    paintButton(b, bag[key] ? FILTER_ON_VARIANT : 'btn-secondary');
    b.addEventListener('click', function () {
      bag[key] = !bag[key];
      paintButton(b, bag[key] ? FILTER_ON_VARIANT : 'btn-secondary');
      // Both rows are standing choices about what to read, remembered by "Remember Choices";
      // the types decide which attributes are on offer, the attributes what is on screen too.
      self.save();
      if (bag === self.typeOn) self.syncAttrs();
      if (bag === self.attrOn) self.redraw();
      self.syncFooter();
    });
    return b;
  };

  // Every filter toggle in the strip, both rows. `All On` and `All Off` act on all of
  // them, which is what "the filters" means to someone looking at one block of buttons.
  Run.prototype.toggles = function () {
    var out = [];
    [this.typeRow, this.attrRow].forEach(function (row) {
      for (var i = 0; i < row.childNodes.length; i++) {
        if (row.childNodes[i]._bag) out.push(row.childNodes[i]);
      }
    });
    return out;
  };

  Run.prototype.setAll = function (on) {
    this.toggles().forEach(function (b) {
      b._bag[b._key] = on;
      paintButton(b, on ? FILTER_ON_VARIANT : 'btn-secondary');
    });
    // The attributes no type turned on offers now as well, or All On after All Off would bring
    // the row back with every one still off.
    for (var a in this.attrOn) if (hasOwn(this.attrOn, a)) this.attrOn[a] = on;
    this.save();
    this.syncAttrs();
    this.redraw();
    this.syncFooter();
  };

  // The Attributes row, redrawn for the types turned on: every attribute one of them has, on
  // unless turned off. Empty, with no type on or no field shapes yet, it is hidden.
  // **De-Spicer's view**, two ways (`coop().api.DeSpicer.scope`): what its goals and rules
  // would change (`fields`), or where the original words survive them (`kept`) - what is left to find by hand.
  // Both set the types its run reads and the attributes the answer names, over both rows; `mine` keeps the
  // user's own choice, which `save` goes on storing - with the view itself as `dspMode` under "Remember
  // filters" - and the button in use reads Back to mine. The other one
  // switches straight across, `mine` kept. A toggle clicked meanwhile is part of the borrowed choice.
  Run.prototype.useDeSpicer = function (mode) {
    var self = this;
    var copy = function (from, to) {
      Object.keys(to).forEach(function (k) { delete to[k]; });
      for (var k in from) if (hasOwn(from, k)) to[k] = from[k];
    };
    var done = function () {
      self.toggles().forEach(function (b) { paintButton(b, b._bag[b._key] ? FILTER_ON_VARIANT : 'btn-secondary'); });
      self.syncAttrs();
      self.redraw();
      self.syncFooter();
    };
    if (this.mine && this.dspMode === mode) {
      copy(this.mine.types, this.typeOn);
      copy(this.mine.attrs, this.attrOn);
      this.mine = null;
      this.dspMode = null;
      this.dspWanted = null;
      this.save();
      this.msg('INFO', 'Back to your own types and attributes.');
      done();
      return;
    }
    var api = (coop().api || {}).DeSpicer;
    Promise.resolve().then(function () { return api.scope(); }).then(function (sc) {
      // COMPAT: a De-Spicer before 0.29.0 answers what it changes only, with no `kept` (since De-Spicer 0.29.0);
      // remove when no install can still pair this plugin with one.
      if (!sc[mode]) { self.msg('WARN', 'This De-Spicer is too old to say what it leaves: update it.'); return; }
      if (!self.mine) {
        var mine = { types: {}, attrs: {} };
        copy(self.typeOn, mine.types);
        copy(self.attrOn, mine.attrs);
        self.mine = mine;
      }
      self.dspMode = mode;
      self.dspWanted = mode;
      self.save();
      TYPE_ORDER.forEach(function (k) { self.typeOn[k] = sc.types.indexOf(k) !== -1; });
      var want = (sc[mode] || []).map(function (n) {
        return n === 'custom_fields.value' ? CF_VALUE_LABEL : n === 'custom_fields.name' ? CF_NAME_LABEL
          : n === 'files' ? FILE_LABEL : FIELD_LABEL[n] || n;
      });
      self.syncAttrs();            // the row the borrowed types offer, then each attribute on as De-Spicer says
      for (var a in self.attrOn) if (hasOwn(self.attrOn, a)) self.attrOn[a] = want.indexOf(a) !== -1;
      var types = self.chosen(), on = Object.keys(self.attrOn).filter(function (l) { return self.attrOn[l]; });
      var aside = sc.types.filter(function (k) { return !hasOwn(ENTITIES, k); })
        .map(function (k) { return k === 'markers' ? 'scene markers' : k === 'filters' ? 'saved filters' : k; });
      var unread = TYPE_ORDER.filter(function (k) { return sc.types.indexOf(k) === -1; });
      self.msg('INFO', (mode === 'kept' ? 'Left by De-Spicer' : 'Changed by De-Spicer') + ', for this dialog: ' +
        (types.length ? types.map(function (k) { return ENTITIES[k].plural; }).join(', ') : 'no type') + '; ' +
        (on.length ? on.join(', ') : 'no attribute') + '. Back to mine puts your own choice back' +
        (mode === 'kept' && unread.length ? '; De-Spicer does not read ' +
          unread.map(function (k) { return ENTITIES[k].plural; }).join(', ') + ' at all, so all their text is left too' : '') +
        (aside.length ? '; De-Spicer also reads ' + aside.join(' and ') + ', which this dialog does not search.' : '.'));
      done();
    }, function (e) {
      self.msg('WARN', 'De-Spicer could not say what it covers: ' + (e && e.message ? e.message : String(e)) + '.');
    });
  };

  // The field shapes, first in: the Attributes row they offer, then a remembered De-Spicer view on it - before
  // them its attributes have no row to be set in, and every one would come on.
  Run.prototype.shapesIn = function (shapes) {
    this.shapes = shapes;
    this.syncAttrs();
    if (!this.dspWanted) return;
    var dsp = (coop().api || {}).DeSpicer;
    if (dsp && typeof dsp.scope === 'function') this.useDeSpicer(this.dspWanted);
    else this.msg('INFO', 'De-Spicer is not installed or enabled, so your own types and attributes are on, ' +
      'not the De-Spicer view remembered; it comes back with De-Spicer.');
  };

  Run.prototype.syncAttrs = function () {
    var self = this, labels = [];
    if (this.shapes) {
      this.chosen().forEach(function (k) {
        attrsOf(ENTITIES[k], self.shapes[k]).forEach(function (l) { if (labels.indexOf(l) === -1) labels.push(l); });
      });
    }
    // A `while` over the live collection: `childNodes` is a NodeList (see `start`).
    while (this.attrRow.childNodes.length > 1) {
      this.attrRow.removeChild(this.attrRow.childNodes[this.attrRow.childNodes.length - 1]);
    }
    labels.forEach(function (l) {
      if (self.attrOn[l] !== false) self.attrOn[l] = true;
      var b = self.attrRow.appendChild(self.toggle(l, self.attrOn, l));
      b.title = (l === FILE_LABEL
        ? '# The names of files and folders\n' +
          'On :: searched and exported, never rewritten by **Replace** - renaming a file is ᝯㄝₓ Scene Filename Manager\'s\n'
        : '# ' + l + '\nOn :: read by **Search** and **Export**, and rewritten by **Replace**\n') +
        'Off :: not read, and a result found only there is hidden now';
    });
    this.show(this.attrRow, labels.length > 0);
    this.syncFooter();
  };

  // Whether every attribute on offer is turned off, which leaves a search nothing to read.
  Run.prototype.noAttrs = function () {
    var self = this, b = this.toggles().filter(function (t) { return t._bag === self.attrOn; });
    return b.length > 0 && b.every(function (t) { return !self.attrOn[t._key]; });
  };

  // The attributes as they stand now, for a read to keep to whatever is clicked while it runs.
  Run.prototype.readOn = function () {
    var on = {};
    for (var a in this.attrOn) if (hasOwn(this.attrOn, a)) on[a] = this.attrOn[a];
    return function (label) { return on[label] !== false; };
  };

  // What a search is run with, to tell whether pressing Search again could find anything else.
  Run.prototype.searchKey = function () {
    var self = this;
    return JSON.stringify([this.textInput.value, !!this.caseSensitive, !!this.wholeWord, !!this.skipRemoved, this.chosen(),
      Object.keys(this.attrOn).filter(function (k) { return self.attrOn[k] === false; }).sort(),
      UNDER_TYPES.map(function (k) { return self.typeOn[k] ? self.under[k].text : ''; }), !!this.underDirect]);
  };

  // The Under line: a box for each type with a hierarchy that is on; locked while a search or an export reads.
  Run.prototype.syncUnder = function (busy) {
    if (!this.underBar) return;
    var self = this, any = false;
    UNDER_TYPES.forEach(function (k) {
      var on = !!self.typeOn[k];
      any = any || on;
      self.show(self.underEls[k].part, on);
      self.underEls[k].box.disabled = !!busy || !!self.exporting;
      self.show(self.underEls[k].clear, !!self.underEls[k].box.value && !busy && !self.exporting);
    });
    this.show(this.underBar, any);
    this.show(this.underDirectEl, any);
    this.underDirectBox.disabled = !!busy || !!this.exporting;
  };
  // Why Search waits on a box: one naming nothing found, more than one, or still being looked up. Empty: every one.
  Run.prototype.underWhy = function () {
    for (var i = 0; i < UNDER_TYPES.length; i++) {
      var k = UNDER_TYPES[i], u = this.under[k], what = ENTITIES[k].label.toLowerCase();
      if (!this.typeOn[k] || !u.text) continue;
      if (u.pending) return '# Looking for the ' + what + ' "' + C.tipEsc(u.text) + '"…';
      if (u.failed) return '# The ' + what + ' "' + C.tipEsc(u.text) + '" could not be looked up\nEdit the box to try again.';
      if (u.many) return '# More than one ' + what + ' is named "' + C.tipEsc(u.text) + '"\n' + ENTITIES[k].plural + ' under: needs one.';
      if (!u.found) return '# No ' + what + ' is named "' + C.tipEsc(u.text) + '"\n' + ENTITIES[k].plural + ' under: names none.';
    }
    return '';
  };
  // What a box found, beside it: a link to it, or a red ? for none.
  Run.prototype.drawUnder = function (k) {
    var u = this.under[k], m = this.underEls[k].mark;
    while (m.firstChild) m.removeChild(m.firstChild);
    if (!u.text || u.pending) return;
    if (u.found) {
      var a = m.appendChild(el('a', 'fretc-ent', u.found.name + idTag(u.found.id, u.found.name)));
      a.href = ENTITIES[k].route + u.found.id;
      a.target = linkTarget();
      a.rel = 'noopener noreferrer';
      entityTip(a, k, u.found.id);
      return;
    }
    var q = m.appendChild(el('span', 'fretc-undermiss', '?'));
    q.title = this.underWhy() || 'Not found.';
  };
  // The box's entity, by its name (a tag or a studio by an alias too), as Stash's EQUALS reads it.
  Run.prototype.findUnder = function (k) {
    var self = this, text = this.under[k].text;
    if (!text) return Promise.resolve();
    return underLookup(k, text).then(function (r) {
      if (self.under[k].text !== text) return;
      self.under[k] = { text: text, found: r.found, many: r.many };
      self.drawUnder(k);
      self.syncFooter();
    }, function (e) {
      if (self.under[k].text !== text) return;
      self.under[k] = { text: text, failed: true };
      self.msg('ERROR', 'The ' + ENTITIES[k].label.toLowerCase() + ' "' + text + '" could not be looked up: ' + (e && e.message ? e.message : String(e)));
      self.drawUnder(k);
      self.syncFooter();
    });
  };
  // The ids each type on is searched under, read at the press - a search's and an export's - each said in the log.
  Run.prototype.resolveUnder = function (types) {
    var self = this, out = {}, direct = !!this.underDirect;
    return Promise.all(UNDER_TYPES.filter(function (k) {
      return types.indexOf(k) !== -1 && self.under[k].text && self.under[k].found;
    }).map(function (k) {
      var root = self.under[k].found;
      return underIds(k, root.id, direct).then(function (ids) {
        out[k] = ids;
        self.msg('INFO', ENTITIES[k].plural + ': only "' + root.name + '" [' + root.id + '] and the ' + plural(ids.length - 1,
          ENTITIES[k].label.toLowerCase(), ENTITIES[k].plural.toLowerCase()) + ' under it' + (direct ? ', its own children.' : ', at every level.'));
      });
    })).then(function () { return out; });
  };

  Run.prototype.chosen = function () {
    var self = this;
    return TYPE_ORDER.filter(function (k) { return self.typeOn[k]; });
  };

  // Zero is not merely "keep none": it is also how the list already kept is cleared,
  // which is the one thing a number box can be asked to do that is not about the future.
  Run.prototype.setHistoryMax = function () {
    var n = parseInt(this.historyInput.value.trim(), 10);
    if (!(n > 0)) n = 0;
    this.historyMax = Math.min(HISTORY_MAX, n);
    this.history = this.historyMax ? this.history.slice(0, this.historyMax) : [];
    this.syncRecent();
    this.save();
  };
  // The Replace by box's own number, read the same way.
  Run.prototype.setReplaceMax = function () {
    var n = parseInt(this.replaceKeptInput.value.trim(), 10);
    this.replaceMax = Math.min(HISTORY_MAX, n > 0 ? n : 0);
    this.replaceHistory = this.replaceMax ? this.replaceHistory.slice(0, this.replaceMax) : [];
    this.syncRecent();
    this.save();
  };

  // `text` to the front of `this[listProp]` - `history` for the search box, on Search;
  // `replaceHistory` for the replacement box, on the press that *uses* the value rather
  // than as it is typed, since a half-typed replacement is not something to offer back.
  Run.prototype.remember = function (listProp, text) {
    var max = listProp === 'replaceHistory' ? this.replaceMax : this.historyMax;
    if (!max || !text) return;
    this[listProp] = [text].concat(this[listProp].filter(function (t) { return t !== text; }))
      .slice(0, max);
    this.syncRecent();
    this.save();
  };

  // A `<datalist>` renders nothing of its own, so there is no empty state to draw and
  // nothing to hide when the history is switched off - an empty list is simply a box that
  // suggests nothing, which is exactly right.
  Run.prototype.syncRecent = function () {
    fillDatalist(this.recentEl, this.history);
    fillDatalist(this.replaceRecentEl, this.replaceHistory);
  };

  Run.prototype.save = function () {
    var types = {};
    // While De-Spicer's view is borrowed, what is stored is still the user's own choice.
    var typeOn = this.mine ? this.mine.types : this.typeOn, attrOn = this.mine ? this.mine.attrs : this.attrOn;
    TYPE_ORDER.forEach(function (k) { if (typeOn[k]) types[k] = true; });
    writeStore({
      persist: this.persist,
      types: this.persist ? types : null,
      // Kept only once it differs from the default, as minCount is, so a later default reaches this browser too.
      searchKept: this.historyMax !== HISTORY_DEFAULT ? this.historyMax : undefined,
      replaceKept: this.replaceMax !== HISTORY_DEFAULT ? this.replaceMax : undefined,
      history: this.history,
      replaceHistory: this.replaceHistory,
      attrsOff: this.persist ? Object.keys(attrOn).filter(function (k) { return attrOn[k] === false; }) : null,
      exportFormat: this.exportFormat,
      text: this.persist && this.textInput && this.textInput.value ? this.textInput.value : undefined,
      replaceTo: this.persist && this.replaceInput && this.replaceInput.value ? this.replaceInput.value : undefined,
      replacing: this.persist && this.replacing ? true : undefined,
      under: this.persist ? (function (u) { var o = {}; UNDER_TYPES.forEach(function (k) { if (u[k].text) o[k] = u[k].text; }); return o; })(this.under) : null,
      underDirect: this.persist && this.underDirect ? true : undefined,
      wholeWord: this.wholeWord || undefined,
      skipRemoved: this.skipRemoved || undefined,
      // The De-Spicer view in use, or one remembered that De-Spicer could not answer yet; your own choice stays above.
      dspMode: this.persist && this.dspWanted ? this.dspWanted : undefined,
      // Kept only once it differs from the default, so a later default reaches this browser too.
      minCount: this.minCount !== MIN_COUNT_DEFAULT ? this.minCount : undefined,
    });
  };

  // Search / Pause / Resume, and the reason the button is disabled said out
  // loud rather than left to be guessed at.
  Run.prototype.syncFooter = function () {
    var caption = this.state === 'running' ? 'Pause'
      : this.state === 'paused' ? 'Resume' : 'Search';
    this.goBtn.textContent = caption;
    paintButton(this.goBtn, 'btn-secondary');
    var text = this.textInput.value.trim();
    var types = this.chosen().length;
    var why = this.state !== 'idle' && this.state !== 'done' ? ''
      : !text ? 'Type what to look for.'
        : !types ? 'Turn on at least one entity-type.'
          : this.noAttrs() ? 'Turn on at least one attribute.' : this.underWhy();
    var exporting = !!this.exporting;
    if (exporting && !why) why = 'Not while an export is running - stop it, or let it finish.';
    // **Off once a search has run, until something it was run with changes** - the text, a box,
    // a type or an attribute - or Replace or Undo writes. Rescan shows meanwhile, for a change
    // made elsewhere, and wears Core's stale mark when another tab writes.
    var unchanged = this.state === 'done' && !this.searchFailed && this.searchedKey === this.searchKey();
    if (unchanged && !why) why = '# Nothing has changed since this search\nChange the text, a box, a type or an ' +
      'attribute to search again, or press **Rescan** to read the library again as it is.';
    this.goBtn.disabled = !!why;
    this.goBtn.title = why || (caption === 'Pause' ? 'Stop after the page being read.'
      : caption === 'Resume' ? 'Carry on from where it stopped.'
          : 'Read every ' + plural(types, 'chosen type') + ' looking for this text.');
    // **Rescan is hidden wherever the button beside it already says Search**, which is
    // every state where the two would do the same thing - idle, and finished. It is for
    // the states where the primary button has become Pause or Resume and there
    // is no other way to say *start over*. It works mid-run: `start` moves the epoch, so
    // the page in flight is discarded rather than raced.
    var second = caption === 'Search' && !unchanged;
    var writing = !!this.writing;
    this.show(this.refreshBtn, !second);
    // Core's stale mark - another tab changed the library since this listing was read - goes on
    // whichever of the two is showing: Search wears the class Core marks by while Rescan is hidden,
    // and a mark already made moves across (`start` clears both).
    this.goBtn.className = this.goBtn.className.replace(/\s*fretc-rescan/g, '') + (second ? ' fretc-rescan' : '');
    if (hasClass(this.goBtn, 'gttx-stale-rescan') || hasClass(this.refreshBtn, 'gttx-stale-rescan')) {
      C.clearStale(second ? this.refreshBtn : this.goBtn);
      C.markStale(second ? this.goBtn : this.refreshBtn);
    }
    this.refreshBtn.disabled = !text || !types || this.noAttrs() || writing || exporting;
    this.textInput.disabled = this.state === 'running' || writing;
    this.historyInput.disabled = this.state === 'running' || writing;
    // **Both exits are shut mid-write, and Stop is the only way out** - the rule every
    // writing dialog here follows. `close()` cannot reach the write loop: it works from
    // a list captured at the press, so leaving would carry on mutating with no progress
    // shown and the undo records gone with the dialog. Escape goes through this button,
    // so disabling it is what makes the key inert too.
    this.cancelBtn.disabled = writing;
    this.cancelBtn.title = writing
      ? '# Not while a write is running\nPress **Stop**, and this comes back.' : (C.exitTip || '');
    this.show(this.stopBtn, writing);
    this.stopBtn.disabled = !writing || !!this.stopping;
    this.stopBtn.title = this.stopping
      ? 'Stopping after the batch already in flight.'
      : '# Stop after the batch already in flight\nWhat has been written stays written.';
    if (writing) {
      this.goBtn.disabled = true;
      this.goBtn.title = '# Not while a write is running\nIt changes the very ' +
        'entities on this list. Let it finish, or stop it.';
    }
    this.show(this.clearBtn, !!text && this.state !== 'running');
    // Disabled where pressing would change nothing: every filter in the strip already on,
    // or every one already off. The types start all-off, so All Off is dead on open and
    // says so.
    var toggles = this.toggles();
    var busy = this.state === 'running' || exporting;
    // The **type** toggles are what `start()` copied the queue from, so switching one
    // while the search is going changes nothing about it - results go on arriving for a
    // type the strip now shows as off, and the breakdown goes on naming it. A control
    // that looks like it steers the run and does not is worse than one that is plainly
    // unavailable, so it is disabled with the reason on it and live again the moment the
    // search pauses or ends. **The attribute toggles are the opposite case and stay
    // live**: they filter what is shown out of what has been found, which goes on being
    // true as more arrives - the distinction is whether the control decides what the run
    // *does* or what the screen *shows*.
    var self = this;
    toggles.forEach(function (b) {
      if (b._bag !== self.typeOn) return;
      b.disabled = busy;
      b.title = !busy ? '# ' + b.textContent + '\nOn :: read by **Search** and **Export**\nOff :: not read, and what a search found there is hidden now'
        : exporting ? '# Not while an export is running\nIt covers the types it started with. Stop it, ' +
          'or let it finish, and this comes back.'
          : '# Not while a search is running\nIt covers the types it started with. Pause it, ' +
            'or let it finish, and this comes back.';
    });
    var dsp = (coop().api || {}).DeSpicer, self2 = this;
    [[this.dspBtn, 'fields', 'De-Spicer Changes', 'what De-Spicer would change now', 'The entity-types its run reads, ' +
      'and the attributes its goals and rules rewrite.'],
    [this.dspLeftBtn, 'kept', 'De-Spicer Leaves', 'what De-Spicer leaves as it is', 'The entity-types its run reads, and the ' +
      'attributes where your original words survive its goals and rules - kept, or a pseudonym in free text, which keeps ' +
      'every word but the names - for finding by hand what it will not clean.']].forEach(function (d) {
      var b = d[0], inUse = !!self2.mine && self2.dspMode === d[1];
      b.textContent = inUse ? 'Back to mine' : d[2];
      paintButton(b, inUse ? FILTER_ON_VARIANT : 'btn-secondary');
      var can = dsp && typeof dsp.scope === 'function';
      b.disabled = busy || (!inUse && !can);
      b.title = busy ? '# Not while a search or an export is running\nIt covers the types it started with.'
        : inUse ? '# Put back your own entity-types and attributes, as they were before'
          : !can ? '# ᝯㄝₓ De-Spicer is not installed or enabled, or too old to say what it covers'
            : '# Set both rows to ' + d[3] + '\n' + d[4] + '\n\n' +
              'Your own choice is kept, and **Back to mine** puts it back.\n' +
              '---\n' +
              '**Remember Choices** keeps the view for the next time the dialog opens, asked of De-Spicer again then.';
    });
    this.allOnBtn.disabled = busy || !toggles.length ||
      toggles.every(function (b) { return b._bag[b._key]; });
    this.allOffBtn.disabled = busy || !toggles.length ||
      toggles.every(function (b) { return !b._bag[b._key]; });
    this.syncReplace(busy);
    // Cancel while there is something to abandon - a search running or paused (before one, nothing is: the user,
    // 2026-11-23, "Change it"), or a write a press of Apply N Changes or of
    // Add Tag would make (the UI audit's A3; the user, 2026-11-23: "Cancel") - and Close once there is neither: the
    // same button, saying which of the two pressing it now means. After the two syncs above, which say what is live.
    // Close as well once this dialog has written since its search (`searchedKey` null): the list is from before the
    // write, and what a second press would cover is no plan left to decline.
    var waits = function (b) { return !b.disabled && !hasClass(b, 'fretc-hidden'); };
    var exitCaption = this.state === 'running' || this.state === 'paused' || (this.searchedKey !== null && (waits(this.replaceBtn) || waits(this.tagBtn)))
      ? 'Cancel' : 'Close';
    if (this.cancelBtn.textContent !== exitCaption) this.cancelBtn.textContent = exitCaption;
    this.syncExport(types);
    this.syncPicks();
    this.syncUnder(busy);
    // Green when nothing is left to write: the search has run out and left nothing on
    // the list to replace. Undo does not take the green away - it is an offer, not
    // something waiting on the user. A failed search and a stale script stay gray:
    // those say "something is wrong", not "nothing to do". Only ever while the
    // button reads Close - a green Cancel would promise the wrong thing.
    paintButton(this.cancelBtn, this.state === 'done' && exitCaption === 'Close' && !this.writing && !this.stale &&
      !this.searchFailed && !this.replaceScope().length ? 'btn-success' : 'btn-secondary');
    this.spin(this.state === 'running' || this.writing || exporting);
  };

  // The export half of the footer. Export turns into Stop Export while it reads; the format and
  // the threshold it started with are locked until it ends, as the types are.
  Run.prototype.syncExport = function (types) {
    var exporting = !!this.exporting;
    var fmt = formatOf(this.exportFormat);
    this.exportBtn.textContent = exporting ? 'Stop Export' : 'Export';
    var why = exporting ? ''
      : this.writing ? 'Not while a write is running.'
        : this.state === 'running' ? 'Not while a search is running - pause it, or let it finish.'
          : !types ? 'Turn on at least one entity-type.'
            : this.noAttrs() ? 'Turn on at least one attribute.' : this.underWhy();
    this.exportBtn.disabled = !!why;
    this.exportBtn.title = why || (exporting ? 'Stop reading. Nothing is saved.'
      : '# Read every ' + plural(types, 'type') + ' turned on and save its text as one ' + fmt.label + ' file\n' +
        'No search text needed.\n\n' + fmt.tip);
    this.formatSel.disabled = exporting;
    this.formatSel.title = exporting ? 'Not while an export is running.'
      // Every format here, where Core draws it: a tooltip on an option is the browser's own, plain at any length.
      : '# What the export saves\n' + EXPORT_FORMATS.map(function (f) { return f.label + ' :: ' + f.tip; }).join('\n');
    this.minInput.disabled = exporting;
    this.show(this.minLabel, fmt.key === 'terms');
  };

  // The Replace half of the footer, and the head sentence that goes with it.
  //
  // **Every reason the button is off is said on the button**, the same way the search
  // button says why it is: a write that is quietly unavailable is a user re-reading the
  // dialog looking for what they have missed.
  Run.prototype.syncReplace = function (busy) {
    var writing = !!this.writing;
    // The box as typed: a space at either end is part of what is searched and replaced (review 2026-11-02).
    var text = this.textInput.value, has = !!text.trim();
    // **Nothing to replace until there is something to replace.** The button already said
    // so and stayed on screen saying it, under a row offering a replacement for a search
    // nobody had asked for. With the box above empty the whole row is a control for a
    // write that cannot even be described, so it is unavailable rather than
    // disabled-with-a-reason - and the tick is kept, so typing the search back brings the
    // row straight back with it.
    var on = !!this.replacing && has;
    var tagOn = this.syncTag(busy);
    this.show(this.replaceBar, on);
    // **Highlighted in the one state that earns it.** The backup sentence is the first line of
    // every head in this repo that can write, and it is highlighted in all of them; the other
    // wording is a fact about a dialog that writes nothing, which is the gray note slot.
    // One element with the class swapped rather than two, so the sentence stays in the
    // place the siblings put it whichever of the two it is showing.
    this.noteFixedEl.className = on || tagOn ? 'fretc-warn' : 'fretc-note';
    this.noteFixedEl.textContent = on || tagOn
      ? 'Backing up your database before proceeding is strongly recommended. ' +
        (on ? 'Replace rewrites the text in your library' : 'Add Tag puts a tag on what this search found') +
        '; Undo only reverses what this dialog wrote, while it stays ' +
        'open, and cannot account for changes made elsewhere in the meantime.'
      : 'Nothing here is written to your library: this is a read and a list of links.';
    this.show(this.replaceBtn, on);
    this.show(this.undoBtn, (on || tagOn) && this.changes.length > 0);
    this.undoBtn.textContent = 'Undo' + C.pressDots('write');
    // Locked while the run it steers is running, and while a replacement is writing -
    // the search captured it at `start` and a replacement reads that capture, so a
    // control left live there would look like it steers something it cannot reach.
    var rm = (coop().api || {}).DeSpicer;
    var canSkip = !!rm && typeof rm.removals === 'function';
    this.skipBox.disabled = busy || writing || !canSkip;
    this.skipLabel.title = !canSkip ? '# ᝯㄝₓ De-Spicer is not installed or enabled, or too old to say what it removes'
      : '# Leave out of a search and an export everything De-Spicer would remove\n' +
        'What carries its **Remove Everything Tagged** tag or a tag under it, in the types it reads, less what **Leave Alone** ' +
        'protects.\n' +
        '---\n' +
        'Asked of De-Spicer at the press. Remembered in this browser.';
    this.caseBox.disabled = this.wholeBox.disabled = busy || writing;
    this.caseBox.title = this.wholeBox.title = busy || writing
      ? '# Not while this is running\nThe search covers what it started with. Let it ' +
        'finish, or pause it, and this comes back.'
      : '';
    this.replaceInput.disabled = busy || writing;
    this.show(this.replaceClearBtn, on && !!this.replaceInput.value.trim() && !busy && !writing);
    this.replaceBox.disabled = busy || writing || !has;
    this.replaceBox.title = busy || writing ? '# Not while this is running\nLet it finish, or pause it, and this comes back.'
      : !has ? '# Nothing to replace yet\nThe box above has to say what to look for first.' : '';
    this.replaceLabel.title = has
      ? '# Offer to replace the text you searched for, everywhere this search found it\n' +
        'Off :: this dialog replaces nothing'
      : '# Nothing to replace yet\nA replacement replaces what a search found, so the box ' +
        'above has to say what to look for first.';
    this.undoBtn.disabled = writing;
    if (!on) return;
    var to = this.replaceInput.value;
    // Counted rather than merely tested, because the count is what the button promises
    // and it is the attribute filters' answer, not the raw result list: a filter is a
    // choice about what is being looked at, and a write must not reach past it.
    var all = this.replaceScope(true), scope = this.replaceScope(), unticked = all.length - scope.length;
    var why = writing ? 'A replacement is running.'
      : this.state === 'running' ? '# Not while the search is running\nPause it, or let it finish.'
        : this.exporting ? 'Not while an export is running - stop it, or let it finish.'
        : this.stale ? '# This page is running an older script than Stash has installed\nReload first.'
          : !scope.length
            ? (all.length ? '# Every line on this list is unticked\nTick the ones to rewrite, or press **Select All**.'
              : '# Nothing on this list to replace\nSearch first, or turn an attribute back on.')
            // The list - and so the write - is what the search found; a box edited since says
            // something else, and the button would read as the edit.
            : this.needle != null && text !== this.needle
              ? '# The box says "' + C.tipEsc(text) + '", but the list shows what "' + C.tipEsc(this.needle) + '" found\nSearch again first.'
            : to === text
              ? '# The replacement is the text being searched for, so it would change nothing'
            // After a write the list is from before it: where what was written holds the searched text again - a
            // replacement holding it ("Inc" to "Inc." became "Inc..", review 2026-11-02), or one rebuilding it with its
            // neighbors ("--" to "-" in "a---b", review 2026-11-03) - the next press would replace that too.
            : this.searchedKey === null && (this.rebuilt || occurrences(to, this.needle, this.matchCase, this.matchWhole).length)
              ? '# What was written holds "' + C.tipEsc(this.needle) + '" again, so pressing again would replace it again\nSearch again first.'
              // After a replacement the button stays, off, as every dialog's write button does (the UI audit's A5; the
              // user, 2026-11-23: "Yes, go ahead"): the list is from before the write. A search, or Undo, brings it back.
              : this.replaced ? '# Written\nThe list is from before it. **Search** or **Rescan** reads the library again; **Undo** puts back what it held.'
              : '';
    this.replaceBtn.disabled = !!why;
    // `Apply N Changes`, the count the entities a press rewrites (the UI audit's B9; the user, 2026-11-23: "use Apply N
    // Changes consistently everywhere"). Add Tag keeps its own words: it is the dialog's second write, not its plan's.
    var caption = (!why && scope.length ? 'Apply ' + plural(scope.length, 'Change') : 'Apply') + C.pressDots('write');
    if (this.replaceBtn.textContent !== caption) this.replaceBtn.textContent = caption;
    this.replaceBtn.title = why || ('# Replace "' + C.tipEsc(text) + '" with ' +
      (to ? '"' + C.tipEsc(to) + '"' : 'nothing') + ' in ' + plural(scope.length, 'entity', 'entities') +
      ' on this list\nIn the attributes still shown' + (unticked ? ', leaving alone ' + plural(unticked, 'entity', 'entities') +
      ' unticked' : '') + '. Nothing else is touched.');
  };

  // The Tag line and Add Tag, synced with the rest of the footer; answers whether the line is on.
  Run.prototype.syncTag = function (busy) {
    var writing = !!this.writing;
    var on = !!this.tagging;
    this.show(this.tagBar, on);
    this.show(this.tagBtn, on);
    this.tagBox.disabled = this.tagInput.disabled = busy || writing;
    if (!on) return false;
    var text = this.tagInput.value.trim();
    var found = this.tagFound && this.tagFound.text === text ? this.tagFound : null;
    var all = this.tagScope(true), scope = this.tagScope(), unticked = all.length - scope.length;
    var left = this.results.filter(function (hit) { return hit.typeKey === 'tags'; }).length;
    var why = writing ? 'A write is running.'
      : this.state === 'running' ? '# Not while the search is running\nPause it, or let it finish.'
        : this.exporting ? 'Not while an export is running - stop it, or let it finish.'
        : this.stale ? '# This page is running an older script than Stash has installed\nReload first.'
          : !text ? 'Type the tag to add, by its name or an alias.'
            : !found ? '# Looking for the tag "' + C.tipEsc(text) + '"…'
              : found.failed ? '# The tag "' + C.tipEsc(text) + '" could not be looked up\nEdit the box to try again.'
              : !found.tag ? '# No tag is named "' + C.tipEsc(text) + '", by its name or an alias\nNone is made here.'
                : !scope.length ? (all.length ? '# Every line on this list is unticked\nTick the ones to tag, or press **Select All**.'
                  : '# Nothing on this list to tag\nSearch first, or turn a type or an attribute back on' +
                  (left ? ' - a tag cannot carry a tag.' : '.'))
                  : '';
    this.tagBtn.disabled = !!why;
    this.tagBtn.title = why || ('# Add the tag ' + C.tipEsc(tagQuoted(found.tag.name, found.tag.id)) + ' to every one of ' +
      plural(scope.length, 'entity', 'entities') + ' on this list that does not carry it yet\n' +
      (left ? '- leaving out ' + plural(left, 'tag') + ': a tag cannot carry a tag\n' : '') +
      (unticked ? '- leaving alone ' + plural(unticked, 'entity', 'entities') + ' unticked\n' : '') +
      '---\n' +
      'Recorded in Undo History; **Undo** here takes it off again.');
    return true;
  };

  // What Add Tag covers: the results of the types switched on that the attribute filters leave,
  // file names included, but never a tag - a tag carries parents, not tags.
  // `anyTick`: the unticked lines too, to count what a press leaves alone.
  Run.prototype.tagScope = function (anyTick) {
    var self = this;
    return this.results.filter(function (hit) {
      return hit.typeKey !== 'tags' && self.typeOn[hit.typeKey] && self.shownAttrs(hit).length > 0 && (anyTick || self.ticked(hit));
    });
  };

  // The tag the box names, by its name or an alias, any case, as Stash's EQUALS reads it -
  // and its mark beside the box. A newer answer replaces an older one; one for text the box
  // no longer holds is dropped.
  Run.prototype.findTag = function () {
    var self = this, text = this.tagInput.value.trim();
    this.tagMarkEl.textContent = '';
    if (!text) { this.tagFound = null; this.syncFooter(); return Promise.resolve(); }
    // One read: the mark beside the box shares the lookup (`tagNamed`).
    return Promise.all([C.tagNamed(text), C.tagMark(text, true)]).then(function (both) {
      if (self.tagInput.value.trim() !== text) return;
      self.tagFound = { text: text, tag: both[0] };
      if (both[1]) self.tagMarkEl.appendChild(both[1]);
      self.syncFooter();
    }, function (e) {
      if (self.tagInput.value.trim() !== text) return;
      self.tagFound = { text: text, tag: null, failed: true };
      self.msg('ERROR', 'The tag "' + text + '" could not be looked up: ' + (e && e.message ? e.message : String(e)));
      self.syncFooter();
    });
  };

  // What a press would cover: the results the attribute filters leave, each carrying only
  // the attributes still shown. The same rule `copyLog` follows, for the same reason - the
  // filters are the user's statement of what they are looking at.
  // File names are found, never rewritten: an entity matched only there is not Replace's. A type switched off after the
  // search is left out, as Add Tag leaves it (review 2026-11-02).
  Run.prototype.replaceScope = function (anyTick) {
    var self = this;
    return this.results.filter(function (hit) {
      return self.typeOn[hit.typeKey] && self.shownAttrs(hit).some(function (a) { return a.label !== FILE_LABEL; }) && (anyTick || self.ticked(hit));
    });
  };

  // The ticks (the user, 2026-10-28: "tickboxes preset in the case of replace, so the user can untick whatever needs to
  // be left alone"): with Replace or Tag on, every line has a box, ticked to start; an unticked one is left out of Replace
  // and Add Tag alike. Kept by type and id, so a page drawn again keeps them; a new search ticks every line again.
  Run.prototype.picking = function () { return !!this.replacing || !!this.tagging; };
  Run.prototype.ticked = function (hit) { return !this.leftAlone[hit.typeKey + ':' + hit.id]; };
  Run.prototype.setTick = function (hit, on) {
    if (on) delete this.leftAlone[hit.typeKey + ':' + hit.id]; else this.leftAlone[hit.typeKey + ':' + hit.id] = true;
  };
  // The count above the list and the footer's selection pair, over every line the filters leave, on every page.
  Run.prototype.syncPicks = function () {
    var self = this, shown = this.results.filter(function (hit) { return self.shownAttrs(hit).length; });
    // A write covers the ticks as they were at its press: a box left live would say a line is left alone while it is written.
    var locked = !!this.writing, lockWhy = 'Not while a write is running.';
    (this.pickBoxes || []).forEach(function (b) { b.disabled = locked; b.title = locked ? lockWhy : b._tip; });
    var on = this.picking() && shown.length > 0;
    if (this.picksEl) this.show(this.picksEl, on);
    var n = shown.filter(function (hit) { return self.ticked(hit); }).length;
    // Applies here but not now: the pair stays in the footer, off, and says why.
    var why = locked ? lockWhy : !this.picking() ? '# No boxes to tick\nA line has a box only while **Replace** or **Tag** is ticked.' :
      !shown.length ? 'No line on this list yet.' : '';
    if (this.picksEl && on) this.picksLabel.textContent = 'Ticked: ' + n + ' of ' + shown.length + ' - an unticked line is left alone.';
    this.pickAllBtn.disabled = !!why || n === shown.length;
    this.pickNoneBtn.disabled = !!why || n === 0;
    this.pickAllBtn.title = why || '# Tick every line on this list, on every page\n**Replace** and **Add Tag** cover them all.';
    this.pickNoneBtn.title = why || '# Untick every line on this list, on every page\nTo tick back only the ones to write.';
  };

  // A cursor cycling under the last line of the log for as long as work is in flight,
  // and gone the moment it is not. It carries no `-line` class, since it is not a message
  // and must not be read back as one.
  Run.prototype.spin = function (on) {
    if (!on) {
      if (this.spinEl && this.spinEl.parentNode) this.spinEl.parentNode.removeChild(this.spinEl);
      this.spinEl = null;
      return;
    }
    if (!this.spinEl) this.spinEl = C.busyCursor('div', 'fretc-spin');
    this.logEl.appendChild(this.spinEl);
  };

  Run.prototype.msg = function (kind, message) {
    var line = el('div', 'fretc-line fretc-' + kind);
    line.textContent = '[' + kind + '] ' + message;
    idMarks(line);
    this.logEl.appendChild(line);
    this.logText.push('[' + kind + '] ' + message);
    // Bounded, because the copy buffer is what a library-wide search grows without limit.
    this.logDropped = (this.logDropped || 0) + keepLog(this.logText);
    if (this.spinEl) this.logEl.appendChild(this.spinEl);   // back to the end
    this.scrollLog();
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

  // One entry per type in scope, `Plural read/there`, in the order they are read. The
  // aggregate above says how far the whole search has got; this says *where* it is, which
  // on a library whose Images outnumber everything else is the difference between a number
  // that has stopped moving and one that is moving through the biggest type.
  //
  // Only the types that were turned on: an entry for a type nobody asked to read would be
  // a zero that never changes.
  Run.prototype.perTypeText = function () {
    var self = this;
    if (!this.searching || !this.searching.length) return '';
    return this.searching.map(function (k) {
      var there = self.totals[k];
      return ENTITIES[k].plural + ' ' + (self.scannedPer[k] || 0) +
        (there == null ? '' : '/' + there) +
        (self.occursPer[k] ? ' (' + plural(self.occursPer[k], 'match', 'matches') + ')' : '');
    }).join('  ·  ');
  };

  Run.prototype.progress = function () {
    // Before any search, the last export's outcome where there is one.
    if (this.state === 'idle' && !this.scanned) {
      this.progressEl.textContent = this.exported ||
        'Type something to look for, turn on a type, and press Search.';
      return;
    }
    // The noun agrees with the total where there is one, since that is the number it is
    // counting toward.
    var head = 'Scanned ' + (this.total == null
      ? plural(this.scanned, 'entity', 'entities')
      : this.scanned + ' of ' + plural(this.total, 'entity', 'entities')) +
      (this.loadingWhat && this.state === 'running' ? ' (' + this.loadingWhat + ')' : '') +
      '  ·  ' + plural(this.occurs, 'match', 'matches') + ' in ' + plural(this.matched, 'entity', 'entities') +
      '  ·  ' + this.rendered + ' on screen' +
      (this.state === 'paused' ? '  ·  paused' : this.state === 'done' ? '  ·  finished' : '');
    var per = this.perTypeText();
    // `.fretc-progress` is `white-space: pre-wrap` - one of the rules pinned across the
    // plugins - so the second line is a newline rather than a second element.
    this.progressEl.textContent = per ? head + '\n' + per : head;
  };

  Run.prototype.begin = function () {
    this.checkVersion();
    var other = C.foreignLease(PLUGIN_ID);
    if (other) {
      // Not a stand-down: this plugin has nothing to suppress. A bulk run is rewriting
      // the entities being read, so a result may be a moment out of date, and saying so
      // costs a line.
      this.note('Another plugin is applying bulk changes right now (' + other.owner + ' - ' +
        other.label + '), so what this search finds may be a moment behind.');
    }
    this.progress();
  };

  Run.prototype.checkVersion = function () {
    var self = this;
    C.installedVersion(PLUGIN_ID, 'FRETCPluginVersion').then(function (installed) {
      if (!installed || installed === PLUGIN_VERSION) { self.showStale(''); return; }
      self.stale = true;
      var msg = '⚠ This page is running ' + PLUGIN_SHORT_NAME + ' ' + PLUGIN_VERSION +
        ', but Stash has ' + installed + ' installed. Reload the page (F5); if this warning ' +
        'comes back, hard-refresh with Ctrl+Shift+R (⌘+Shift+R on a Mac).';
      self.msg('WARN', msg);
      self.showStale(msg);
    });
  };

  // ── Searching ─────────────────────────────────────────────────────────────

  Run.prototype.go = function () {
    if (this.goBtn.disabled) return;
    if (this.state === 'running') { this.state = 'paused'; this.syncFooter(); this.progress(); return; }
    if (this.state === 'paused') { this.resume(); return; }
    this.start();
  };

  Run.prototype.refresh = function () {
    this.msg('INFO', 'Searching again from the beginning.');
    this.start();
  };

  Run.prototype.start = function () {
    var self = this;
    var text = this.textInput.value;
    if (!text.trim()) return;                // an empty box does nothing, as asked
    C.clearStale(this.goBtn);                // read afresh: neither button is stale any more
    C.clearStale(this.refreshBtn);
    var epoch = ++this.epoch;
    this.needle = text;
    this.searchedKey = this.searchKey();
    this.replaced = false;
    this.rebuilt = false;
    this.foldMark = _foldSkips;
    // Captured with the needle, and read by the scan *and* by a replacement. Toggling the
    // box after a search would otherwise let Replace match on terms the list on screen was
    // not found by - and the list is the plan.
    this.matchCase = this.caseSensitive;
    this.matchWhole = this.wholeWord;
    this.results = [];
    this.leftAlone = {};
    this.scanned = 0;
    this.matched = 0;
    this.occurs = 0;
    this.occursPer = {};
    this.skipped = 0;
    this.skip = null;
    this.searchFailed = false;
    this.total = null;
    this.scannedPer = {};
    this.totals = {};
    // The attributes read are the ones on at the press, as the types are: a toggle clicked
    // while it runs filters the screen, not the read. (`childNodes` is walked with a `while`
    // elsewhere, never `slice`: in a real browser it is a **NodeList**, which has none of
    // Array's methods; `.tests/style.test.js` fails on any array method reached through it.)
    this.readsOn = this.readOn();
    this.pageAt = 0;
    this.shownCount = 0;
    this.remember('history', text);
    this.titleEl.textContent = PLUGIN_NAME + ' - "' + text + '"';
    this.queue = this.chosen().slice();
    // The queue is consumed as the search goes; this stays, so the breakdown goes on
    // naming every type the search covers rather than only the ones it has left.
    this.searching = this.queue.slice();
    this.page = 1;
    this.state = 'running';
    this.syncFooter();
    this.msg('INFO', 'Looking for "' + text + '" in ' +
      this.queue.map(function (k) { return ENTITIES[k].plural; }).join(', ') + '.');
    this.clearRows();                        // after the message, so it reads in order
    var types = this.queue.slice();
    // Held as a page in flight while the reads before the first page run: a Pause and Resume
    // in them leaves the chain to this one, which starts when they are in, rather than starting
    // a second.
    this.inFlight = epoch;
    this.underIds = {};
    describeFields().then(function (shapes) {
      if (!self.shapes) self.shapesIn(shapes);
      return self.resolveUnder(types);
    }).then(function (u) {
      if (self.epoch !== epoch) return;
      self.underIds = u;
      // The count is the one failure here that is survivable, so it is the only one
      // caught - and it is caught *inside* the chain rather than beside it, or a failed
      // introspection would land in the same handler and the scan would run with no
      // field shapes at all.
      return countOf(types).then(function (counts) {
        if (self.epoch !== epoch) return;
        Object.keys(self.underIds).forEach(function (k) { counts.total += self.underIds[k].length - (counts.per[k] || 0); counts.per[k] = self.underIds[k].length; });
        self.total = counts.total;
        self.totals = counts.per;
        self.progress();
      }, function () { /* no denominator is not a reason not to search */ });
    }).then(function () {
      return self.removedSet();
    }).then(function (skip) {
      if (self.inFlight === epoch) self.inFlight = null;
      if (self.epoch !== epoch) return;
      self.skip = skip;
      return self.step(epoch);
    }).then(null, function (e) {
      if (self.inFlight === epoch) self.inFlight = null;
      if (self.state !== 'running') return;
      self.searchFailed = true;
      self.msg('ERROR', 'The search failed: ' + (e && e.message ? e.message : String(e)));
      self.finish();
    });
  };

  Run.prototype.resume = function () {
    var self = this;
    if (this.state === 'done' || !this.queue) return;
    this.state = 'running';
    this.syncFooter();
    // Paused and resumed while a page was still in flight (a double-click on Pause): that
    // page's chain carries on when it lands, so a second chain would read every page twice.
    if (this.inFlight === this.epoch) return;
    this.step(this.epoch).then(null, function (e) {
      if (self.state !== 'running') return;
      self.searchFailed = true;
      self.msg('ERROR', 'The search failed: ' + (e && e.message ? e.message : String(e)));
      self.finish();
    });
  };

  // One page of one type per turn, so Pause has somewhere to stand and the buffer can
  // stop the search rather than the search having to know about the buffer. `epoch` is
  // what stops a page that was already in flight from appending to a listing the user
  // has since restarted.
  Run.prototype.step = function (epoch) {
    var self = this;
    if (epoch !== this.epoch || this.state !== 'running') return Promise.resolve();
    if (!this.queue.length) { this.finish(); return Promise.resolve(); }
    var spec = ENTITIES[this.queue[0]];
    var fields = this.shapes[spec.key] || [], on = this.readsOn;
    if (!fields.length || !readsAny(spec, fields, on)) {
      this.msg('WARN', !fields.length ? 'This Stash has none of the text fields this plugin looks for on ' +
        spec.plural + '; that type is skipped.' : 'Every attribute ' + spec.plural + ' have is turned off; ' +
        'that type is skipped.');
      // Out of the breakdown too, or it would sit there as a zero that never moves and
      // read as a type still to come. The message above is what says it was skipped.
      var at = this.searching.indexOf(spec.key);
      if (at !== -1) this.searching.splice(at, 1);
      // And out of the total, or a finished search would never reach it.
      if (this.total != null && this.totals[spec.key] != null) {
        this.total -= this.totals[spec.key];
        delete this.totals[spec.key];
      }
      this.queue.shift();
      this.page = 1;
      return this.step(epoch);
    }
    this.loadingWhat = spec.plural;
    this.inFlight = epoch;
    return gqlRequest(scanQuery(spec, fields, this.underIds[spec.key]),
      { f: { page: this.page, per_page: READ_PAGE, sort: 'id', direction: 'ASC' }, ids: this.underIds[spec.key] })
      .then(function (data) {
        if (self.inFlight === epoch) self.inFlight = null;
        if (epoch !== self.epoch) return;
        var block = data[spec.find] || {};
        var list = block[spec.list] || [];
        self.scannedPer[spec.key] = (self.scannedPer[spec.key] || 0) + list.length;
        list.forEach(function (ent) {
          self.scanned++;
          if (removed(self.skip, spec.key, ent)) { self.skipped++; return; }
          var hit = scanEntity(spec, fields, ent, self.needle, self.matchCase, on, self.matchWhole);
          if (!hit) return;
          self.matched++;
          var n = hit.attrs.reduce(function (t, a) { return t + a.count; }, 0);
          self.occurs += n;
          self.occursPer[spec.key] = (self.occursPer[spec.key] || 0) + n;
          self.results.push(hit);
          if (!self.shownAttrs(hit).length) return;
          // Drawn only when it lands on the page on screen, so the page being read stays put. Never
          // before it: the pager only reaches lines already found.
          if (self.shownCount++ < self.pageAt + linesDrawn()) self.addRow(hit);
        });
        // With `ids` Stash ignores the page and answers all of them, every time (seen live, both servers, 2026-10-31).
        if (self.underIds[spec.key] || list.length < READ_PAGE) { self.queue.shift(); self.page = 1; } else self.page++;
        self.syncPager();
        self.progress();
        // ponytail: every hit is kept until the dialog closes (a few hundred bytes each, ~50 MB at
        // 100k); Pause is the brake. A cap that pauses by itself, if a library ever needs one.
        return self.step(epoch);
      }, function (e) {
        if (self.inFlight === epoch) self.inFlight = null;
        throw e;
      });
  };

  // One line per phase, and only where a field was actually refused. Silence would put
  // this in the same position as a wrong field name: "nothing found" and "not searched"
  // reading identically.
  Run.prototype.noteFolds = function (mark) {
    var n = _foldSkips - mark;
    if (n <= 0) return;
    this.msg('WARN', plural(n, 'field') + ' could not be matched case-insensitively: the ' +
      'text holds a character whose lower case is longer than itself, so a position in it ' +
      'would not point at the same character. Tick Case-sensitive to search those exactly ' +
      'as typed.');
  };

  Run.prototype.finish = function () {
    this.state = 'done';
    this.loadingWhat = '';
    this.syncFooter();
    this.syncPager();
    this.progress();
    this.noteFolds(this.foldMark);
    if (this.skipped) this.msg('INFO', this.skippedLine(this.skipped));
    this.msg('INFO', this.matched
      ? 'Finished: ' + plural(this.matched, 'entity', 'entities') + ' mention "' +
        this.needle + '" (' + plural(this.occurs, 'match', 'matches') + '), out of ' + plural(this.scanned, 'entity', 'entities') + ' read.'
      : 'Finished: nothing in the ' + plural(this.scanned, 'entity', 'entities') +
        ' read mentions "' + this.needle + '".');
    var differ = this.results.filter(function (hit) {
      return hit.attrs.some(function (a) { return a.differs; });
    }).length;
    if (differ) {
      this.msg('INFO', plural(differ, 'entity', 'entities') + (differ === 1 ? ' holds' : ' hold') +
        ' a match written in another case than "' + this.needle + '", marked case differs. ' +
        'Replace rewrites those too; tick Case-sensitive and search again to leave them out.');
    }
  };

  // What De-Spicer would remove, as `{ type: { id: true } }`, while Skip what De-Spicer removes is ticked; null
  // otherwise, or where De-Spicer cannot say - which the log says, since then nothing is left out.
  Run.prototype.removedSet = function () {
    var self = this, api = (coop().api || {}).DeSpicer;
    if (!this.skipRemoved) return Promise.resolve(null);
    if (!api || typeof api.removals !== 'function') {
      this.msg('WARN', 'De-Spicer is not installed or enabled, or too old to say what it removes, so nothing is skipped.');
      return Promise.resolve(null);
    }
    return Promise.resolve().then(function () { return api.removals(); }).then(function (r) {
      if (!r || !r.tag) { self.msg('INFO', 'De-Spicer has no Remove Everything Tagged tag set, so nothing is skipped.'); return null; }
      (r.notes || []).forEach(function (n) { self.msg('INFO', 'De-Spicer: ' + n); });
      var set = {};
      Object.keys(r.ids || {}).forEach(function (k) {
        set[k] = {};
        r.ids[k].forEach(function (id) { set[k][String(id)] = true; });
      });
      self.removedTag = r.tag;
      return set;
    }, function (e) {
      self.msg('WARN', 'De-Spicer could not say what it removes (' + (e && e.message ? e.message : String(e)) + '), so nothing is skipped.');
      return null;
    });
  };
  function removed(skip, typeKey, ent) { return !!(skip && skip[typeKey] && skip[typeKey][String(ent.id)]); }
  Run.prototype.skippedLine = function (n) {
    return 'Left out ' + plural(n, 'entity', 'entities') + ' De-Spicer removes: carrying "' + this.removedTag + '" or a tag under it.';
  };

  // ── Exporting ─────────────────────────────────────────────────────────────
  //
  // Its own read, apart from the search: one page of one type at a time, as a search reads,
  // into the file's pieces as it goes, so nothing but the file is kept - but Term counts, which
  // counts over every text at the end. Stop Export and Close end it, and save nothing.
  Run.prototype.exportAll = function () {
    var self = this;
    if (this.exporting) {
      this.xEpoch++;
      this.exporting = false;
      this.msg('INFO', 'Export stopped. Nothing was saved.');
      this.syncFooter();
      this.progress();
      return Promise.resolve();
    }
    if (this.exportBtn.disabled) return Promise.resolve();
    var xEpoch = ++this.xEpoch;
    var live = function () { return self.xEpoch === xEpoch; };
    var queue = this.chosen().slice();
    var fmt = formatOf(this.exportFormat);
    var min = this.minCount, on = this.readOn();
    var parts = [], texts = [], read = 0, entities = 0, stores = 0, page = 1, termRows = 0, skip = null, skipped = 0;
    this.exporting = true;
    this.syncFooter();
    this.msg('INFO', 'Exporting the text of ' + queue.map(function (k) { return ENTITIES[k].plural; }).join(', ') +
      ' as ' + fmt.label + (fmt.key === 'terms' ? ', listing what occurs at least ' + plural(min, 'time') : '') + '.');
    function collect(spec, shapes, ent) {
      if (fmt.key === 'json' || fmt.key === 'yaml') {
        var item = exportItem(spec, shapes, ent, on);
        parts.push(fmt.key === 'json' ? (entities ? ',\n' : '[\n') + JSON.stringify(item) : yamlItem(item));
      } else {
        var into = fmt.key === 'text' ? function (t) { parts.push(t + '\n'); } : function (t) { texts.push(t); };
        eachText(shapes, ent, function (label, t) { if (t) into(t); }, on);
      }
      entities++;
    }
    function next(shapes) {
      if (!live()) return null;
      if (!queue.length) return true;
      var spec = ENTITIES[queue[0]], fields = shapes[spec.key] || [];
      if (!fields.length || !readsAny(spec, fields, on)) {
        self.msg('WARN', !fields.length ? 'This Stash has none of the text fields this plugin looks for on ' + spec.plural +
          '; that type is left out.' : 'Every attribute ' + spec.plural + ' have is turned off; that type is left out.');
        queue.shift();
        page = 1;
        return next(shapes);
      }
      self.progressEl.textContent = 'Exporting: ' + plural(read, 'entity', 'entities') + ' read (' + spec.plural + ')';
      return gqlRequest(scanQuery(spec, fields, underX[spec.key]), { f: { page: page, per_page: READ_PAGE, sort: 'id', direction: 'ASC' }, ids: underX[spec.key] })
        .then(function (data) {
          if (!live()) return null;
          var list = (data[spec.find] || {})[spec.list] || [];
          list.forEach(function (ent) {
            read++;
            // Custom Fields Bulk Editor's description store is that plugin's JSON, not the library's text.
            if (isPluginStore(ent)) { stores++; return; }
            if (removed(skip, spec.key, ent)) { skipped++; return; }
            collect(spec, fields, ent);
          });
          if (underX[spec.key] || list.length < READ_PAGE) { queue.shift(); page = 1; } else page++;
          return next(shapes);
        });
    }
    var underX = {};
    return this.removedSet().then(function (s) { skip = s; return self.resolveUnder(queue); })
      .then(function (u) { underX = u; return describeFields(); }).then(next).then(function (done) {
      if (!done || !live()) return false;
      if (skipped) self.msg('INFO', self.skippedLine(skipped));
      if (stores) self.msg('INFO', 'Left out ' + CFBE_NAME + '\'s description store: its text is that plugin\'s, not the library\'s.');
      if (fmt.key === 'json') parts.push(entities ? '\n]\n' : '[]\n');
      if (fmt.key !== 'terms') return true;
      self.progressEl.textContent = 'Exporting: counting the words of ' + plural(entities, 'entity', 'entities') + '…';
      return deSpicerTerms().then(function (dsp) {
        if (!live()) return false;
        if (dsp === null) {
          self.msg('INFO', 'De-Spicer is not installed or not enabled, so the two De-Spicer columns are empty.');
        } else if (dsp === false) {
          self.msg('WARN', 'De-Spicer could not read its Explicit Terms, so the two De-Spicer columns are empty.');
        }
        var rows = termCounts(texts, min);
        texts = null;
        parts.push('\ufeffTerm,Words,Length,Total,Independent,In combo,In De-Spicer,De-Spicer replacement,Spellings\n');
        rows.forEach(function (r) {
          // A term of De-Spicer's is "yes"; a phrase holding one is "subset", with what De-Spicer's
          // own replacement makes of it ("standing blowjob" becomes "standing mouth massage").
          var to = dsp ? dsp.lookup(r.term) : null, mark = to == null ? '' : 'yes';
          if (to == null && dsp && typeof dsp.replace === 'function') {
            var out = dsp.replace(r.term);
            if (out !== r.term) { mark = 'subset'; to = out; }
          }
          parts.push([r.term, r.words, r.term.length, r.total, r.total - r.inside, r.inside,
            mark, to == null ? '' : to, r.spellings.join('; ')].map(csvCell).join(',') + '\n');
        });
        termRows = rows.length;
        return true;
      });
    }).then(function (done) {
      if (!done || !live()) return;
      var name = exportName(fmt);
      var what = fmt.key === 'terms'
        ? plural(termRows, 'term') + ' used at least ' + plural(min, 'time') + ', from ' + plural(entities, 'entity', 'entities')
        : plural(entities, 'entity', 'entities');
      if (download(name, parts, fmt.type + ';charset=utf-8')) {
        // The browser never tells a page where it put a download, so the folder is named as the browser's.
        self.msg('INFO', 'Saved to your browser\'s downloads as ' + name + ': ' + what + '.');
        self.exported = 'Exported ' + plural(read, 'entity', 'entities') + ' read: saved to your browser\'s downloads as ' + name + '.';
      } else {
        self.msg('ERROR', 'This page cannot save a file, so nothing was saved (' + what + ' read).');
      }
    }, function (e) {
      if (!live()) return;
      self.msg('ERROR', 'The export failed: ' + (e && e.message ? e.message : String(e)) + '. Nothing was saved.');
    }).then(function () {
      if (!live()) return;
      self.exporting = false;
      self.syncFooter();
      self.progress();
    });
  };

  // ── Replacing ─────────────────────────────────────────────────────────────
  //
  // **The plan is already on screen.** The repo's standing rule is that no deliberate
  // write happens without a plan in front of the user; here the result list *is* that
  // plan and it was drawn before this button became pressable - one line per entity,
  // naming it, which attributes matched, how many times each, and the text around the
  // first match. The attribute filters narrow it, and a press covers exactly what the
  // list shows. So there is no second review dialog: putting one in front of a list that
  // already enumerates every entity would be a plan of a plan.
  //
  // Three things this does that a first cut would not:
  //
  //   - **It re-reads every entity before rewriting it.** The scan's values are as old as
  //     the scan, which on a large library is minutes, and the repo has already paid for
  //     trusting a stale read once. One aliased read per chunk, then one mutation per
  //     entity - there is no bulk mutation that can give each entity different text.
  //   - **It sends only fields the update input actually has.** `describeInputs` answers
  //     that; a field the input does not carry is dropped with a line saying so, because
  //     a mutation naming one fails outright and would take the whole entity with it.
  //   - **It keeps the previous values**, which is what makes Undo an exact per-field
  //     inverse rather than a restore of a whole record.
  var WRITE_CHUNK = 50;   // entities re-read per query before their mutations go out

  // ── Under ─────────────────────────────────────────────────────────────────
  //
  // The types with a hierarchy, searched under one of their own. Stash's own filter reads a tag's or a group's subtree -
  // depth 0 its children, -1 every level (measured on 9998, 2026-10-28) - and a studio's, which has no depth, a level at a time.
  var UNDER_TYPES = ['tags', 'studios', 'groups'];
  var UNDER_TREE = { tags: ['findTags', 'tag_filter', 'parents', 'tags'], groups: ['findGroups', 'group_filter', 'containing_groups', 'groups'] };
  function underLookup(k, text) {
    if (k === 'tags') return C.tagNamed(text).then(function (t) { return { found: t ? { id: String(t.id), name: t.name } : null, many: false }; });
    var find = k === 'studios' ? 'findStudios' : 'findGroups', filt = k === 'studios' ? 'studio_filter' : 'group_filter', list = k;
    var q = 'query FRETC_Under($n: String!) { byName: ' + find + '(' + filt + ': { name: { value: $n, modifier: EQUALS } }, filter: { per_page: 2 }) { ' + list + ' { id name } }' +
      (k === 'studios' ? ' byAlias: findStudios(studio_filter: { aliases: { value: $n, modifier: EQUALS } }, filter: { per_page: 2 }) { studios { id name } }' : '') + ' }';
    return gqlRequest(q, { n: text }).then(function (d) {
      var named = ((d.byName || {})[list] || []), hits = named.length ? named : ((d.byAlias || {})[list] || []);
      return { found: hits.length === 1 ? { id: String(hits[0].id), name: hits[0].name } : null, many: hits.length > 1 };
    });
  }
  // The root and its subtree, as ids, the root first.
  function underIds(k, root, direct) {
    var t = UNDER_TREE[k];
    if (t) {
      return gqlRequest('query FRETC_UnderTree($v: [ID!], $d: Int) { ' + t[0] + '(' + t[1] + ': { ' + t[2] + ': { value: $v, modifier: INCLUDES, depth: $d } }, ' +
        'filter: { per_page: -1 }) { ' + t[3] + ' { id } } }', { v: [root], d: direct ? 0 : -1 })
        .then(function (d) { return [root].concat(((d[t[0]] || {})[t[3]] || []).map(function (e) { return String(e.id); }).filter(function (id) { return id !== root; })); });
    }
    var seen = {}, all = [root];
    seen[root] = true;
    function level(ids, depth) {
      return gqlRequest('query FRETC_UnderStudios($v: [ID!]) { findStudios(studio_filter: { parents: { value: $v, modifier: INCLUDES } }, filter: { per_page: -1 }) { studios { id } } }', { v: ids })
        .then(function (d) {
          var next = ((d.findStudios || {}).studios || []).map(function (e) { return String(e.id); }).filter(function (id) { return !seen[id]; });
          next.forEach(function (id) { seen[id] = true; all.push(id); });
          return next.length && !direct && depth < 50 ? level(next, depth + 1) : all;
        });
    }
    return level([root], 1);
  }
  // A type searched under one of its own reads those ids alone: Core's page query, Stash's `ids` beside the page. Refused
  // rather than read whole if Core's query ever stops having the shape this edits.
  function scanQuery(spec, fields, ids) {
    var q = pageQuery(spec, fields);
    if (!ids) return q;
    var out = q.replace('($f: FindFilterType)', '($f: FindFilterType, $ids: [ID!])').replace('(filter: $f)', '(filter: $f, ids: $ids)');
    if (out.indexOf('ids: $ids') === -1 || out.indexOf('$ids: [ID!]') === -1) throw new Error('the scan query could not be limited to the ids under the entity');
    return out;
  }
  var TAG_LOOKUP_MS = 400;   // the Tag box asks for its tag once typing pauses this long, as Core's marks do

  Run.prototype.replaceAll = function () {
    if (this.replaceBtn.disabled) return;
    var self = this;
    // The text searched, which is what the listing shows matches of - not the box as it reads now,
    // which may have been edited since without searching again.
    var needle = this.needle;
    var to = this.replaceInput.value;
    var scope = this.replaceScope();
    // The attributes as they were at the press: a toggle clicked during the write changes the
    // listing, not what this pass writes.
    var on = {};
    for (var a in this.attrOn) if (hasOwn(this.attrOn, a)) on[a] = this.attrOn[a];
    this.remember('replaceHistory', to);
    // Added to what an earlier press left for Undo, never in place of it: one Undo takes back every
    // press since the last, newest first.
    var unticked = this.replaceScope(true).length - scope.length;
    this.msg('INFO', 'Replacing "' + needle + '" with ' + (to ? '"' + to + '"' : 'nothing') +
      ' in ' + plural(scope.length, 'entity', 'entities') + ' on this list.' +
      (unticked ? ' Left alone, unticked: ' + plural(unticked, 'entity', 'entities') + '.' : ''));
    if (this.results.some(function (hit) {
      return self.shownAttrs(hit).some(function (a) { return a.label === FILE_LABEL; });
    })) {
      this.msg('INFO', 'File names are found, never rewritten here: renaming a file is ᝯㄝₓ Scene Filename Manager\'s.');
    }
    this.searchedKey = null;                 // the library changed: Search is worth pressing again
    this.replaced = true;
    // Locked for the round trip, so a second press cannot start a second pass.
    this.writing = true;
    this.syncFooter();
    Promise.all([fieldLocks(), C.pluginConfig().then(function (d) { return ((d || {}).configuration || {}).plugins; },
      function () { return null; })]).then(function (both) {
      var locks = both[0];
      self.locks = locks;
      self.isOwned = C.ownedFields(both[1]);
      if (locks === null) {
        self.msg('INFO', 'ᝯㄝₓ Custom Fields Bulk Editor is not installed, or too old to ' +
          'publish its Locked Custom Fields list, so no custom field is locked for this ' +
          'replacement.');
      } else if (locks === false) {
        self.msg('WARN', 'ᝯㄝₓ Custom Fields Bulk Editor could not say which custom fields ' +
          'are locked, so this replacement changes no custom field at all.');
      } else if (locks.names.length) {
        self.msg('INFO', 'Locked custom ' + (locks.names.length === 1 ? 'field' : 'fields') +
          ', left alone: ' + locks.names.map(function (n) { return '"' + n + '"'; }).join(', ') + '.');
      }
      self.runWrites(scope, 'Replace', function (hit, ent, shapes, inputFields) {
        return self.replacementFor(hit, ent, shapes, inputFields, needle, to, self.matchCase, on, self.matchWhole);
      });
    });
  };

  // Add Tag: each batch re-read for the tags it carries now, then one bulk ADD per type for the
  // entities still without it - an entity that has it already is left alone, so Undo, here and
  // in Undo History, takes the tag only off entities this press put it on.
  Run.prototype.tagAll = function () {
    if (this.tagBtn.disabled || !this.tagFound || !this.tagFound.tag) return;
    var self = this, tag = this.tagFound.tag;
    var scope = this.tagScope(), unticked = this.tagScope(true).length - scope.length;
    var left = this.results.filter(function (hit) { return hit.typeKey === 'tags'; }).length;
    this.msg('INFO', 'Adding the tag ' + tagQuoted(tag.name, tag.id) + ' to ' + plural(scope.length, 'entity', 'entities') +
      ' on this list.' + (left ? ' Left out: ' + plural(left, 'tag') + ' - a tag cannot carry a tag.' : '') +
      (unticked ? ' Left alone, unticked: ' + plural(unticked, 'entity', 'entities') + '.' : ''));
    this.searchedKey = null;
    this.writing = true;
    this.syncFooter();
    var lease = C.lease(PLUGIN_ID, 'Find & Replace (tag)', LEASE_TTL_MS);
    var pass = journalPass('Add Tag "' + tag.name + '"');
    var at = 0, added = 0, had = 0, gone = 0, failed = 0;
    function chunk() {
      var stopped = self.stopping && at < scope.length;
      if (at >= scope.length || self.stopping) {
        lease.release();
        self.writing = false;
        self.stopping = false;
        self.syncFooter();
        pass.finish().then(function (line) { if (line) self.msg('INFO', line); });
        self.msg('INFO', 'Add Tag ' + (stopped ? 'stopped: ' : 'finished: ') + plural(added, 'entity', 'entities') +
          ' tagged' + (had ? ', ' + had + ' carrying it already' : '') + (gone ? ', ' + gone + ' no longer there' : '') +
          (stopped ? ', ' + (scope.length - at) + ' not reached' : '') + (failed ? ', ' + plural(failed, 'failure') : '') + '.');
        return;
      }
      lease.renew();
      var part = scope.slice(at, at + WRITE_CHUNK);
      at += part.length;
      gqlRequest('query FRETC_TagsNow { ' + part.map(function (hit, i) {
        return 'r' + i + ': ' + ENTITIES[hit.typeKey].one + '(id: ' + JSON.stringify(String(hit.id)) + ') { id tags { id } }';
      }).join(' ') + ' }', null).then(function (d) {
        var byType = {};
        part.forEach(function (hit, i) {
          var ent = (d || {})['r' + i];
          if (!ent) { gone++; return; }
          if ((ent.tags || []).some(function (t) { return String(t.id) === tag.id; })) { had++; return; }
          (byType[hit.typeKey] = byType[hit.typeKey] || []).push(hit);
        });
        return TYPE_ORDER.filter(function (k) { return byType[k]; }).reduce(function (p, k) {
          return p.then(function () {
            var hits = byType[k];
            lease.renew();
            return self.sendBulk(k, { ids: hits.map(function (hit) { return String(hit.id); }),
              tag_ids: { ids: [tag.id], mode: 'ADD' } }).then(function () {
              hits.forEach(function (hit) {
                added++;
                var one = function (mode) { return { ids: [String(hit.id)], tag_ids: { ids: [tag.id], mode: mode } }; };
                self.changes.push({ typeKey: k, id: hit.id, input: one('REMOVE'), bulk: true, run: pass.id });
                pass.add(k, hit.id, hit.name, one('ADD'), one('REMOVE'), { file: hit.file });
                self.msg('EDIT', C.entityText(ENTITIES[k].label, hit.file ? '' : hit.name, hit.file ? hit.name : '') + ' [' + hit.id + ']: tagged ' +
                  tagQuoted(tag.name, tag.id));
              });
            }, function (e) {
              failed += hits.length;
              self.msg('ERROR', plural(hits.length, ENTITIES[k].label.toLowerCase(), ENTITIES[k].plural.toLowerCase()) +
                ' could not be tagged: ' + (e && e.message ? e.message : String(e)));
            // A slip in one type's bookkeeping is that type's: the next type is still tagged (review 2026-11-03).
            }).then(null, function (e) {
              self.msg('ERROR', ENTITIES[k].plural + ': tagged, then went wrong: ' + (e && e.message ? e.message : String(e)));
            });
          });
        }, Promise.resolve());
      }, function (e) {
        failed += part.length;
        self.msg('ERROR', 'Reading a batch\'s tags failed, so none of it was tagged: ' +
          (e && e.message ? e.message : String(e)));
      // A slip in the handlers above is said and the loop goes on, so Cancel never stays shut.
      }).then(chunk, function (e) {
        self.msg('ERROR', 'A batch went wrong after its write: ' + (e && e.message ? e.message : String(e)));
        chunk();
      });
    }
    chunk();
  };

  Run.prototype.undo = function () {
    if (this.undoBtn.disabled || !this.changes.length) return;
    var self = this;
    var back = this.changes.slice().reverse();
    this.changes = [];
    this.msg('INFO', 'Undoing: putting back ' + plural(back.length, 'entity', 'entities') + '.');
    // Straight from what was recorded, with no re-read: an Undo is the inverse of a write
    // this dialog made, and re-reading would only let a change made elsewhere in between
    // decide what "before" meant.
    this.replaced = false;
    this.searchedKey = null;
    this.writing = true;
    this.syncFooter();
    var lease = C.lease(PLUGIN_ID, 'Find & Replace (undo)', LEASE_TTL_MS);
    var pass = journalPass('Find & Replace, undone');
    var i = 0;
    var ok = 0;
    var failed = 0;
    var retry = [];
    function next() {
      if (i >= back.length || self.stopping) {
        var left = retry.concat(back.slice(i));
        lease.release();
        self.writing = false;
        self.stopping = false;
        // What Stop did not reach, and what failed, is still this dialog's to put back, so it
        // goes back on the pile rather than being dropped: pressing Undo again carries on.
        if (left.length) self.changes = left.slice().reverse().concat(self.changes);
        self.syncFooter();
        pass.finish().then(function (line) { if (line) self.msg('INFO', line); });
        self.msg('INFO', 'Undo ' + (i < back.length ? 'stopped' : 'finished') + ': ' +
          plural(ok, 'entity', 'entities') + ' put back' +
          (failed ? ', ' + plural(failed, 'failure') : '') +
          (left.length ? ', ' + plural(left.length, 'entity', 'entities') + ' left for Undo' : '') +
          '. The list on screen still describes what was found before either write - ' +
          'press Rescan to search again.');
        return;
      }
      lease.renew();
      var c = back[i++];
      (c.bulk ? self.sendBulk(c.typeKey, c.input) : self.sendUpdate(c.typeKey, c.id, c.input)).then(function () {
        ok++;
        // Recorded from the Replace's own run in the history, reversed - nothing is kept here.
        pass.reverse(c.run, c.typeKey, c.id);
      }, function (e) {
        failed++;
        retry.push(c);
        self.msg('ERROR', ENTITIES[c.typeKey].label + ' [' + c.id + '] could not be put back: ' +
          (e && e.message ? e.message : String(e)));
      }).then(next, function (e) {
        self.msg('ERROR', ENTITIES[c.typeKey].label + ' [' + c.id + '] went wrong after its write: ' +
          (e && e.message ? e.message : String(e)));
        next();
      });
    }
    next();
  };

  // Undo History, which ᝯㄝₓ Core keeps: a pass collects what it wrote and records it
  // when it ends, so it can be undone after this dialog has closed.
  function journalPass(label) {
    return coop().journal.pass({ plugin: PLUGIN_SHORT_NAME, label: label, libraryWide: true });
  }

  // One mutation, named from the table rather than assembled at each call site.
  Run.prototype.sendUpdate = function (typeKey, id, input) {
    var spec = ENTITIES[typeKey];
    var vars = { input: {} };
    var k;
    for (k in input) if (hasOwn(input, k)) vars.input[k] = input[k];
    vars.input.id = String(id);
    return gqlRequest('mutation FRETC_Update($input: ' + spec.input + '!) { ' +
      spec.mutation + '(input: $input) { id } }', vars);
  };

  // A bulk update of one type - Add Tag's, and its Undo's - named from the type's GraphQL name.
  Run.prototype.sendBulk = function (typeKey, input) {
    var t = ENTITIES[typeKey].gqlType;
    return gqlRequest('mutation FRETC_Bulk($input: Bulk' + t + 'UpdateInput!) { bulk' + t + 'Update(input: $input) { id } }',
      { input: input });
  };

  // The chunked read-then-write loop Replace runs. `build` is handed the fresh entity and answers `{input, undo, lines}` or null
  // for an entity nothing in scope still matches - which is not a failure: it is an
  // entity something else changed between the search and the press.
  Run.prototype.runWrites = function (scope, label, build) {
    var self = this;
    this.writing = true;
    this.syncFooter();
    var lease = C.lease(PLUGIN_ID, 'Find & Replace', LEASE_TTL_MS);
    var pass = journalPass(label);
    var foldMark = _foldSkips;
    var written = 0;
    var skipped = 0;
    var failed = 0;
    var at = 0;
    var dropped = {};
    var lockedHits = {};    // locked field name -> entities it was left alone on
    var ownedHits = {};     // another plugin's own field -> entities it was left alone on
    var lockedOnly = 0;     // entities whose every match was in a locked field
    var ownedOnly = 0;      // entities whose every match was in another plugin's own field
    var storeSkipped = 0;   // entities carrying a sibling plugin's store, never rewritten

    function chunk() {
      var stopped = self.stopping && at < scope.length;
      if (at >= scope.length || self.stopping) {
        lease.release();
        self.writing = false;
        self.stopping = false;
        self.syncFooter();
        pass.finish().then(function (line) { if (line) self.msg('INFO', line); });
        var missing = Object.keys(dropped);
        if (missing.length) {
          self.msg('WARN', 'This Stash has no ' + missing.join(', ') + ' on the update ' +
            'inputs for those types, so ' + (missing.length === 1 ? 'that field was' :
              'those fields were') + ' left alone.');
        }
        self.noteFolds(foldMark);
        if (storeSkipped) {
          self.msg('WARN', 'Left alone: ' + plural(storeSkipped, 'entity', 'entities') + ' carrying ' + CFBE_NAME +
            '\'s custom field descriptions, kept as JSON - rewriting it by text would break it.');
        }
        var ownedNames = Object.keys(ownedHits).sort();
        if (ownedNames.length) {
          self.msg('INFO', 'Left alone, as fields another ᝯㄝₓ plugin keeps for itself: ' + ownedNames.map(function (n) {
            return '"' + n + '" on ' + plural(ownedHits[n], 'entity', 'entities');
          }).join(', ') + '. Rewriting one would break its owner.');
        }
        var lockedNames = Object.keys(lockedHits);
        if (lockedNames.length) {
          self.msg('WARN', 'Left alone because the field is locked: ' +
            lockedNames.map(function (n) {
              return n === '' ? 'every custom field on ' + plural(lockedHits[n], 'entity', 'entities') +
                ' (the locks could not be read)'
                : '"' + n + '" on ' + plural(lockedHits[n], 'entity', 'entities');
            }).join(', ') + '.');
        }
        self.msg('INFO', label + (stopped ? ' stopped: ' : ' finished: ') +
          plural(written, 'entity', 'entities') +
          ' rewritten' + (skipped ? ', ' + skipped + ' no longer matching' : '') +
          (lockedOnly ? ', ' + lockedOnly + ' matching only in a locked field' : '') +
          (ownedOnly ? ', ' + ownedOnly + ' matching only in another plugin\'s own field' : '') +
          (stopped ? ', ' + (scope.length - at) + ' not reached' : '') +
          (failed ? ', ' + plural(failed, 'failure') : '') + '. The list on screen still ' +
          'describes what was found before it - press Rescan to search again.');
        return;
      }
      lease.renew();
      var part = scope.slice(at, at + WRITE_CHUNK);
      at += part.length;
      self.reread(part).then(function (fresh) {
        var seq = Promise.resolve();
        part.forEach(function (hit, i) {
          var wrote = false;
          seq = seq.then(function () {
            var ent = fresh[i];
            if (!ent) {
              skipped++;
              self.msg('WARN', ENTITIES[hit.typeKey].label + ' [' + hit.id +
                '] no longer exists; nothing was written to it.');
              return null;
            }
            if (isPluginStore(ent)) { storeSkipped++; return null; }
            var plan = build(hit, ent, self.shapes[hit.typeKey] || [],
              (self.inputs || {})[hit.typeKey] || {});
            (plan && plan.dropped ? plan.dropped : []).forEach(function (f) { dropped[f] = true; });
            (plan && plan.owned ? plan.owned : []).forEach(function (f) {
              ownedHits[f] = (ownedHits[f] || 0) + 1;
            });
            (plan && plan.locked ? plan.locked : []).forEach(function (f) {
              lockedHits[f] = (lockedHits[f] || 0) + 1;
            });
            if (plan && plan.clashed && plan.clashed.length) {
              self.msg('WARN', ENTITIES[hit.typeKey].label + ' [' + hit.id + ']: no custom field renamed onto ' +
                plan.clashed.map(function (k) { return '"' + k + '"'; }).join(', ') +
                ', which it already has - that value is kept.');
            }
            if (plan && !plan.count && plan.locked && plan.locked.length) { lockedOnly++; return null; }
            if (plan && !plan.count && plan.owned && plan.owned.length) { ownedOnly++; return null; }
            if (!plan || !plan.count) { skipped++; return null; }
            lease.renew();
            return self.sendUpdate(hit.typeKey, hit.id, plan.input).then(function () {
              wrote = true;
              written++;
              if (!self.rebuilt && holdsText(plan.input, self.needle, self.matchCase, self.matchWhole)) self.rebuilt = true;
              self.changes.push({ typeKey: hit.typeKey, id: hit.id, input: plan.undo,
                run: pass.id });
              pass.add(hit.typeKey, hit.id, hit.name, plan.input, plan.undo, { file: hit.file });
              // **`EDIT`, not `INFO`.** Every other line this dialog writes is about the
              // run - what it is looking for, how far it got, what it could not do. These
              // are the only ones that say an entity in the library was changed, and a log
              // where a write reads like a status line is one where the writes cannot be
              // found. The siblings' `TAG` / `ADD` / `REMOVE` kinds are the same idea.
              self.msg('EDIT', C.entityText(ENTITIES[hit.typeKey].label, hit.file ? '' : hit.name, hit.file ? hit.name : '') + ' [' + hit.id + ']: ' + plan.summary);
            }, function (e) {
              failed++;
              self.msg('ERROR', ENTITIES[hit.typeKey].label + ' [' + hit.id + '] failed: ' +
                (e && e.message ? e.message : String(e)));
            });
          // A slip in this entity's step is its own: said, and the rest of the chunk goes on (review 2026-11-03).
          }).then(null, function (e) {
            if (!wrote) failed++;
            self.msg('ERROR', ENTITIES[hit.typeKey].label + ' [' + hit.id + ']' + (wrote ? ' was written, then went wrong: ' : ' went wrong: ') +
              (e && e.message ? e.message : String(e)));
          });
        });
        return seq;
      }, function (e) {
        failed += part.length;
        self.msg('ERROR', 'Re-reading a batch failed, so none of it was written: ' +
          (e && e.message ? e.message : String(e)));
      // As Add Tag's: a slip in the handlers above is said and the loop goes on, so Cancel never stays shut (review S24).
      }).then(chunk, function (e) {
        self.msg('ERROR', 'A batch went wrong after its write: ' + (e && e.message ? e.message : String(e)));
        chunk();
      });
    }

    // The input shapes are asked for once and only when something is about to be
    // written - a dialog that never replaces never issues this query.
    // Without them nothing says which fields the mutation may name, so nothing is written - and the
    // run ends as a Stop would, every entity counted as not reached. A press after asks again.
    describeInputs().then(function (inputs) { self.inputs = inputs; }, function (e) {
      self.stopping = true;
      self.msg('ERROR', 'The update inputs could not be read, so nothing was written: ' +
        (e && e.message ? e.message : String(e)) + '. Press ' + label + ' again to try once more.');
    }).then(chunk);
  };

  // One aliased query per chunk, grouped nowhere: `r0: findScene(id: "1") {...}` beside
  // `r1: findTag(id: "9") {...}` is legal and saves splitting a mixed list by type.
  Run.prototype.reread = function (hits) {
    var self = this;
    var parts = hits.map(function (hit, i) {
      var spec = ENTITIES[hit.typeKey];
      var sel = ['id'];
      (self.shapes[hit.typeKey] || []).forEach(function (f) { sel.push(f.name); });
      return 'r' + i + ': ' + spec.one + '(id: ' + JSON.stringify(String(hit.id)) + ') { ' +
        sel.join(' ') + ' }';
    });
    return gqlRequest('query FRETC_Reread { ' + parts.join(' ') + ' }', null)
      .then(function (data) {
        return hits.map(function (hit, i) { return (data && data['r' + i]) || null; });
      });
  };

  // What one entity's update carries, its inverse, and the line the log gets. Null where
  // the fresh values no longer hold the text - an entity something else changed in
  // between, which is worth skipping quietly rather than rewriting from a stale idea of
  // what it said.
  Run.prototype.replacementFor = function (hit, ent, shapes, inputFields, needle, to, cased, on, whole) {
    var shown = {};
    hit.attrs.forEach(function (a) { if ((on || this.attrOn)[a.label] !== false) shown[a.label] = true; }, this);
    var input = {};
    var undo = {};
    var parts = [];
    var dropped = [];
    var locked = [];
    var clashed = [];
    var owned = [];
    var count = 0;
    var locks = this.locks;
    var isOwned = this.isOwned;

    shapes.forEach(function (f) {
      var label = f.name === 'custom_fields' ? null : (FIELD_LABEL[f.name] || f.name);
      var v = ent[f.name];
      if (f.kind === 'string') {
        if (!shown[label] || typeof v !== 'string' || !occurrences(v, needle, cased, whole).length) return;
        if (!hasOwn(inputFields, f.name)) { dropped.push(f.name); return; }
        input[f.name] = replaceAllIn(v, needle, to, cased, whole);
        undo[f.name] = v;
        count++;
        parts.push(label + ' ' + beforeAfter(v, input[f.name]));
        return;
      }
      if (f.kind === 'list') {
        if (!shown[label] || !v || !v.length) return;
        var hits = v.filter(function (str) {
          return typeof str === 'string' && occurrences(str, needle, cased, whole).length;
        });
        if (!hits.length) return;
        if (!hasOwn(inputFields, f.name)) { dropped.push(f.name); return; }
        input[f.name] = v.map(function (str) {
          return typeof str === 'string' ? replaceAllIn(str, needle, to, cased, whole) : str;
        });
        undo[f.name] = v.slice();
        count++;
        parts.push(label + ' ' + v.map(function (str, i) { return str !== input[f.name][i] ? beforeAfter(str, input[f.name][i]) : null; })
          .filter(Boolean).join(', '));
        return;
      }
      // The custom-field map. A **key** that matches is a rename - the old key is removed
      // and the new one set - and a **value** that matches is a plain update. The undo is
      // per field too: the old value put back, a renamed key's new name removed. A rename
      // onto a key the entity already has is refused, so that inverse stays exact and no
      // value is overwritten.
      if (!v || typeof v !== 'object') return;
      var partial = {};
      var remove = [];
      var undoPartial = {};
      var undoRemove = [];
      var touched = 0, cfSaid = [];
      Object.keys(v).forEach(function (key) {
        var newKey = shown[CF_NAME_LABEL] && occurrences(key, needle, cased, whole).length
          ? replaceAllIn(key, needle, to, cased, whole) : key;
        var val = v[key];
        var newVal = shown[CF_VALUE_LABEL] && typeof val === 'string' &&
          occurrences(val, needle, cased, whole).length ? replaceAllIn(val, needle, to, cased, whole) : val;
        if (newKey === key && newVal === val) return;
        // A field another ᝯㄝₓ plugin keeps (Core's `ownedFields`) is found by a search and never
        // rewritten by one, nor a key renamed onto its name.
        if (isOwned && (isOwned(key) || isOwned(newKey))) {
          var mine = isOwned(key) ? key : newKey;
          if (owned.indexOf(mine) === -1) owned.push(mine);
          return;
        }
        // A locked field keeps its name and its value, and no key is renamed onto one.
        // Locks that could not be read (`false`) lock every field; '' records that.
        if (locks === false) { if (locked.indexOf('') === -1) locked.push(''); return; }
        if (locks && (locks.isLocked(key) || locks.isLocked(newKey))) {
          var which = locks.isLocked(key) ? key : newKey;
          if (locked.indexOf(which) === -1) locked.push(which);
          return;
        }
        if (newKey !== key && (hasOwn(v, newKey) || hasOwn(partial, newKey))) {
          if (clashed.indexOf(newKey) === -1) clashed.push(newKey);
          return;
        }
        touched++;
        if (newKey !== key) cfSaid.push('custom field "' + key + '" \u2192 "' + newKey + '"');
        if (newVal !== val) cfSaid.push('custom field "' + newKey + '": ' + beforeAfter(val, newVal));
        if (newKey !== key) { remove.push(key); undoRemove.push(newKey); }
        partial[newKey] = newVal;
        undoPartial[key] = val;
      });
      if (!touched) return;
      if (!hasOwn(inputFields, 'custom_fields')) { dropped.push('custom_fields'); return; }
      input.custom_fields = { partial: partial };
      if (remove.length) input.custom_fields.remove = remove;
      undo.custom_fields = { partial: undoPartial };
      if (undoRemove.length) undo.custom_fields.remove = undoRemove;
      count++;
      parts.push(cfSaid.join('; '));
    });

    return { input: input, undo: undo, count: count, dropped: dropped, locked: locked, clashed: clashed, owned: owned,
      summary: parts.join('; ') };
    // A value before → after, each cut around its first change as the list's lines are (the user, 2026-10-28: the log
    // said `Name ⇒ "👫🌐⚪"` for a name that became "👫🌐⚪Ukrainian").
    function beforeAfter(was, now) {
      var at = occurrences(was, needle, cased, whole)[0] || 0, len = (cased ? String(needle) : fold(needle)).length;
      var a = context(was, at, len), b = context(now, at, to.length);
      return '"' + a.pre + a.hit + a.post + '" \u2192 "' + b.pre + b.hit + b.post + '"';
    }
  };

  // ── The listing ───────────────────────────────────────────────────────────

  // **Appended, not inserted at the top.** The listing and the messages share one box and
  // one scrollbar, so the box has to read in the order things happened: the line saying
  // what is being looked for, then the results under it, then whatever the run had to say
  // afterwards. Putting the list first pushed every message below it, so the first thing
  // written ended up last on the page - which is what a reader takes for the newest.
  //
  // A fresh block each time rather than emptying the old one, so a Rescan
  // starts its results *after* the message that explains why they start again.
  //
  // The pager bar is built here, once per list, and only relabeled as results arrive: rebuilt on
  // every page read, its buttons were replaced between a press and its release, and a click whose
  // two halves land on different elements is no click - Next did nothing until the search ended.
  Run.prototype.clearRows = function () {
    var self = this;
    if (this.pageEl && this.pageEl.parentNode) this.pageEl.parentNode.removeChild(this.pageEl);
    this.pageEl = el('div', 'fretc-page');
    this.pagerEl = el('div', 'fretc-search fretc-search-wrap fretc-pager fretc-hidden');
    this.pagerLabel = this.pagerEl.appendChild(el('span', 'fretc-label', ''));
    var page = function (by) {
      return function () {
        self.pageAt = Math.max(0, self.pageAt + by * linesDrawn());
        self.redraw();
        self.jump(true);
      };
    };
    this.prevBtn = this.pagerEl.appendChild(button('Previous', 'fretc-prevpage'));
    this.nextBtn = this.pagerEl.appendChild(button('Next', 'fretc-nextpage'));
    this.topBtn = this.pagerEl.appendChild(button('\u2912 Top', 'fretc-toppage'));
    this.bottomBtn = this.pagerEl.appendChild(button('\u2913 Bottom', 'fretc-bottompage'));
    this.prevBtn.addEventListener('click', page(-1));
    this.nextBtn.addEventListener('click', page(1));
    this.topBtn.addEventListener('click', function () { self.jump(true); });
    this.bottomBtn.addEventListener('click', function () { self.jump(false); });
    this.topBtn.title = 'Scroll to the first line of this page.';
    this.bottomBtn.title = 'Scroll to the last line of this page.';
    this.picksEl = el('div', 'fretc-search fretc-search-wrap fretc-picks fretc-hidden');
    this.picksLabel = this.picksEl.appendChild(el('span', 'fretc-label', ''));
    this.listEl = el('div', 'fretc-results');
    this.pickBoxes = [];
    this.newEls = [];
    this.pageEl.appendChild(this.pagerEl);
    this.pageEl.appendChild(this.picksEl);
    this.pageEl.appendChild(this.listEl);
    this.logEl.appendChild(this.pageEl);
    if (this.spinEl) this.logEl.appendChild(this.spinEl);   // the cursor stays last
    this.rendered = 0;
  };

  // The page's first line, or its last, brought into view.
  Run.prototype.jump = function (top) {
    var to = top ? this.pageEl : this.listEl.lastChild;
    if (to && to.scrollIntoView) to.scrollIntoView({ block: top ? 'start' : 'end' });
  };

  // The attributes of one result that are still showing. An entity that matched in Title
  // and in Details, with Details turned off, is still a Title match and stays - carrying
  // only the chip that is still true.
  Run.prototype.shownAttrs = function (hit) {
    var self = this;
    return hit.attrs.filter(function (a) { return self.attrOn[a.label] !== false; });
  };

  // Redraw the page on screen. Cheap enough to run on every filter click: the filter walks the
  // results, but only one page of Core's Lines Drawn at Once is drawn.
  Run.prototype.redraw = function () {
    if (!this.listEl) return;
    var self = this, size = linesDrawn();
    var shown = this.results.filter(function (hit) { return self.shownAttrs(hit).length; });
    this.shownCount = shown.length;
    // A filter that leaves fewer lines than the page started at lands on the last page there is.
    if (this.pageAt >= shown.length) this.pageAt = Math.max(0, Math.floor((shown.length - 1) / size) * size);
    this.clearRows();
    shown.slice(this.pageAt, this.pageAt + size).forEach(function (hit) { self.addRow(hit); });
    this.syncPager();
    this.syncPicks();
    this.paintNew();
    this.progress();
  };

  // What each line's match becomes, as the Replace by box reads now (the user, 2026-10-28: "Show both old -> new"):
  // painted in place as it is typed, so a keystroke redraws no line.
  // `only`: the one right side just drawn; none, every one on the page. Another match in the window is replaced on the
  // right too, as Replace will, plain - the line's own match alone is colored.
  Run.prototype.paintNew = function (only) {
    var to = this.replaceInput ? this.replaceInput.value : '';
    var len = (this.matchCase ? String(this.needle) : fold(this.needle)).length;
    // The window's later matches, as the whole field holds them (`tail`).
    var after = function (c) {
      var out = '', i = 0;
      c.later.forEach(function (p) { out += c.rest.slice(i, p) + to; i = p + len; });
      return (out + c.rest.slice(i)).replace(/\s+/g, ' ') + (c.more ? '…' : '');
    };
    (only ? [only] : this.newEls || []).forEach(function (n) {
      var pre = n._ctx.pre, post = after(n._ctx);
      while (n.firstChild) n.removeChild(n.firstChild);
      if (!pre && !to && !post) { n.appendChild(el('span', 'fretc-deleted', '(empty)')); return; }
      n.appendChild(el('span', null, pre));
      if (to) n.appendChild(el('span', 'fretc-new', to));
      n.appendChild(el('span', null, post));
    });
  };

  // Lines a to b of n, and the pages either side - De-Spicer's pager, drawn while the search
  // still reads: Next turns on as soon as there is a line past this page. Pinned above the list
  // (`position: sticky`), so it is in reach wherever the page is scrolled to.
  Run.prototype.syncPager = function () {
    var size = linesDrawn(), total = this.shownCount;
    if (!this.pagerEl) return;
    this.show(this.pagerEl, total > size);
    if (total <= size) return;
    var end = Math.min(total, this.pageAt + size);
    this.pagerLabel.textContent = 'Lines ' + (this.pageAt + 1) + '-' + end + ' of ' + total +
      (this.state === 'running' || this.state === 'paused' ? ' found so far' : '') +
      (this.picking() ? ' - Copy Log covers every one; Replace and Add Tag, every one ticked.' : ' - Copy Log and Replace cover every one.');
    this.prevBtn.textContent = 'Previous ' + size;
    this.nextBtn.textContent = 'Next ' + Math.min(size, total - end);
    this.prevBtn.disabled = this.pageAt === 0;
    this.nextBtn.disabled = end >= total;
    this.prevBtn.title = 'Show the ' + size + ' lines before these, from the first.';
    this.nextBtn.title = '# Show the lines after these, from the first' +
      (this.state === 'running' ? '\nThe search goes on reading meanwhile.' : '');
  };

  Run.prototype.addRow = function (hit) {
    if (!this.listEl) this.clearRows();
    var self = this, shown = this.shownAttrs(hit);
    var row = el('div', 'fretc-result');
    if (this.picking()) {
      var box = row.appendChild(el('input', 'fretc-pickbox'));
      box.type = 'checkbox';
      box.checked = this.ticked(hit);
      box._tip = '# Ticked: **Replace** and **Add Tag** cover this ' + ENTITIES[hit.typeKey].label.toLowerCase() + '\nUntick it to leave it ' +
        'alone.\n---\nShift-click ticks or unticks every line between this one and the last one clicked.';
      box.title = box._tip;
      this.pickBoxes.push(box);
      box.addEventListener('change', function () {
        self.setTick(hit, box.checked);
        row.className = 'fretc-result' + (box.checked ? '' : ' fretc-leftalone');
        self.syncFooter();
      });
      if (!box.checked) row.className += ' fretc-leftalone';
    }
    var link = el('a', 'fretc-ent' + (hit.file && hit.name ? ' gttx-file' : ''), (hit.name || C.entityText(ENTITIES[hit.typeKey].label, '', '')) + idTag(hit.id, hit.name));
    link.href = ENTITIES[hit.typeKey].route + hit.id;
    link.target = linkTarget();
    link.rel = 'noopener noreferrer';
    // Hovering the name says which entity this is, which is most of what a search result
    // is read for - the matched text says why it is here and nothing else does.
    entityTip(link, hit.typeKey, hit.id);
    if (hit.file && hit.name) C.fileLink(link, hit.typeKey, hit.id, hit.name);   // two of one file name: each its path
    row.appendChild(link);
    row.appendChild(el('span', 'fretc-attr', ENTITIES[hit.typeKey].label + ' · ' +
      shown.map(function (a) {
        return a.label + (a.count > 1 ? ' x' + a.count : '');
      }).join(', ')));
    var differs = caseDiffers(shown);
    if (differs) {
      var diff = el('span', 'fretc-casediff', 'case differs');
      diff.title = '# ' + plural(differs, 'match', 'matches') + ' here ' + (differs === 1 ? 'is' : 'are') +
        ' written in another case than "' + C.tipEsc(this.needle) + '"\n**Replace** rewrites ' +
        (differs === 1 ? 'it' : 'them') + ' too; tick **Case-sensitive** and search again to ' +
        'leave ' + (differs === 1 ? 'it' : 'them') + ' out.';
      row.appendChild(diff);
    }
    if (shown.length) {
      var c = shown[0].ctx, ctx = el('span', 'fretc-ctx');
      // With Replace on, the text as found → the text after (the user, 2026-10-28: "👫🔵Norwegian → 👫🌐⚪Norwegian"): the
      // same window both sides, the match red, what replaces it green, on ink; an unticked line keeps the left alone.
      var swap = !!this.replacing && !!this.textInput.value.trim() && shown[0].label !== FILE_LABEL;
      var was = swap ? ctx.appendChild(el('span', 'fretc-was')) : ctx;
      was.appendChild(el('span', null, c.pre));
      was.appendChild(el('span', 'fretc-mark' + (swap ? ' fretc-old' : ''), c.hit));
      was.appendChild(el('span', null, c.post));
      if (c.whole != null) was.setAttribute('data-gttx-whole', c.whole);   // a copy takes the field whole (Core's `copyWhole`)
      if (swap) {
        ctx.appendChild(el('span', 'fretc-arrow', ' \u2192 '));
        var now = ctx.appendChild(el('span', 'fretc-now'));
        now._ctx = c;
        this.newEls.push(now);
        this.paintNew(now);   // filled as it is drawn: a line drawn while the search reads has its right side too
      }
      row.appendChild(ctx);
    }
    this.listEl.appendChild(row);
    this.rendered++;
    return row;
  };

  // How many of the shown attributes' matches are written in another case.
  function caseDiffers(shown) {
    return shown.reduce(function (t, a) { return t + (a.differs || 0); }, 0);
  }

  Run.prototype.resultText = function (hit) {
    var shown = this.shownAttrs(hit);
    // `Scene "Beach Day" [12]`, as an [EDIT] line names it; a tag in its marks.
    return (hit.typeKey === 'tags' && hit.name ? ENTITIES.tags.label + ' ' + tagQuoted(hit.name, hit.id)
      : C.entityText(ENTITIES[hit.typeKey].label, hit.file ? '' : hit.name, hit.file ? hit.name : '')) + ' [' + hit.id +
      '] · ' + shown.map(function (a) {
        return a.label + (a.count > 1 ? ' x' + a.count : '');
      }).join(', ') + (caseDiffers(shown) ? ' (case differs)' : '') +
      (shown.length ? ': ' + shown[0].ctx.pre + shown[0].ctx.hit + shown[0].ctx.post : '');
  };

  Run.prototype.logLines = function () {
    var self = this;
    var lines = [this.progressEl.textContent, ''];
    // Every result the attribute filters leave, on every page and not only the one on screen. A filter
    // is a choice about what is being looked at, so it is honored here; the page is not a choice, so it
    // is not.
    this.results.forEach(function (hit) {
      if (self.shownAttrs(hit).length) lines.push(self.resultText(hit));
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

  // Escape acts through the footer's own exit - Core's `wireEscape` presses `cancelBtn`
  // while it is shown and enabled - rather than by calling `close()` itself, so the key
  // can never reach a button that is hidden or disabled.
  Run.prototype.close = function () {
    // The epochs move, so a page still in flight cannot append to a dialog that has gone, nor an
    // export save a file after it.
    this.epoch++;
    this.xEpoch++;
    this.state = 'done';
    C.unwireEscape(this);
    this.spin(false);
    if (this.backdrop && this.backdrop.parentNode) {
      this.backdrop.parentNode.removeChild(this.backdrop);
    }
    _active = null;
  };

  // ── The settings page ─────────────────────────────────────────────────────
  //
  // The group gets the siblings' description treatment - a one-line summary, the rest
  // behind **Show more**, the stale-script banner and a labeled link to the README -
  // from Core's `settingsPage`. No `keys`: this plugin declares no settings, so there is
  // no `plugin-<id>-<key>` id to anchor on and the group is found by its heading alone,
  // compared *exactly*; the Settings → Tasks group, headed the same, is passed over by
  // its task caption.
  var PAGE = C.settingsPage({
    id: PLUGIN_ID, name: PLUGIN_NAME, shortName: PLUGIN_SHORT_NAME, version: PLUGIN_VERSION,
    prefix: 'fretc', keys: [], tasks: TASKS,
    readmeUrl: README_URL, readmeLabel: 'GTTx-FindEntitiesByTextContent/README.md', injectStyle: injectStyle,
  });

  // ── Ticking ───────────────────────────────────────────────────────────────
  //
  // The settings page and the task button are decoration in a panel, not something that
  // has to land before the user can click it, so a timer plus the navigation hooks is
  // enough - there is no MutationObserver here and so nothing to subscribe to the shared
  // bus.
  function tick() {
    try { PAGE.decorate(PAGE.group()); } catch (e) { console.error('[fretc] settings tick failed', e); }
    try {
      C.paintTaskButtons(PLUGIN_NAME, TASKS, function () { return PLUGIN_BTN_VARIANT; });
    } catch (e) { console.error('[fretc] task paint failed', e); }
  }

  if (window.addEventListener) {
    window.addEventListener('load', function () { tick(); });
    window.addEventListener('popstate', function () { setTimeout(tick, 300); });
  }
  C.pageTick(tick);
  tick();

  // The shared object is brought into its full shape at load even though this plugin
  // registers nothing in it: every sibling does so as a side effect of the entry it
  // *does* make, and a plugin that loads first and leaves `leases` undefined is one the
  // next plugin's `coop()` has to repair. One call, and the invariant holds whoever
  // loads first.
  coop();
  window.__GTTx__.fretc = {
    occurrences: occurrences,
    replaceAllIn: replaceAllIn,
    context: context,
    scanEntity: scanEntity,
    wordRuns: wordRuns,
    termCounts: termCounts,
    csvCell: csvCell,
    open: startRun,
    dialog: function () { return _active; },
  };
}());
