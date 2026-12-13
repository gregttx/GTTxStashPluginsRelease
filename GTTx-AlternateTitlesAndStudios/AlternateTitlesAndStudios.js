// Alternate Titles & Studios
//
// Requires Stash 0.31.0 or newer, the floor ᝯㄝₓ Core sets.
//
// The titles and studios a scene is also known by, in two custom fields: `ᱜ╦╦🞮_Alternate_Titles` (one title a line) and
// `ᱜ╦╦🞮_Alternate_Studios` (one "Name [id]" a line). A list under Title and one under Studio in the scene's Edit tab, saved
// with Stash's own Save; a box listing them when the title or the studio is hovered; a studio page's link to the scenes naming it;
// and two tasks that collect them - Collect Alternate Titles and Collect Alternate Studios.
//
// They were ᝯㄝₓ Scene Variants' until 2026-11-09 (the user: "1. b - Name: Alternative Titles & Studios (ATS)"): none of it needs a
// variant. Scene Variants still carries both lists between variants, and lends this plugin its postfix stripping and its variant
// sets through its API (`baseTitler`, `variantSets`); without it, a title is kept as written and no variant's studio is offered.
//
// The task dialog is Scene Variants', the parts its variant tasks alone used taken out. The rules this file follows are in
// AGENTS.md next to it; the reasoning behind the parts that look arbitrary is in NOTES.md.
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
    var NAME = 'ᝯㄝₓ Alternate Titles & Studios', NO_CORE = NAME + ' cannot start: it needs ᝯㄝₓ Core 6.61.6 or newer, installed and '
      + 'enabled. Install or update it from the same source and reload the page.';
    if (window.console && console.error) console.error('[ats] ' + NO_CORE);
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
  // The custom fields' names are settings (ᝯㄝₓ Core's Custom Field Names): this plugin starts once Core has read them and
  // keeps them for the page - Core says so across the page where one changes, until it is reloaded.
  var NAMES = C.fieldNamesNow();
  if (!NAMES) { if (!gttxNamed) C.whenFieldNames(function () { gttxStart(true); }); return; }
  // Shared with every ᝯㄝₓ plugin, from Core.
  var trim = C.trim, akaOf = C.akaOf;
  // COMPAT: a Core with no `akaName`, where the heading is always "Also Known As" (since GTTxCore 6.78.0); remove when the Core floor is 6.78.0.
  var akaName = C.akaName || function () { return 'Also Known As'; };
  var coop = C.coop, fieldLocks = C.fieldLocks, plural = C.plural, linkTarget = C.linkTarget,
    copyToClipboard = C.copyToClipboard, saveLogFile = C.saveLogFile, keepLog = C.keepLog, droppedLine = C.droppedLine, holdWidth = C.holdWidth,
    mutationSucceeded = C.mutationSucceeded,
    entityTip = C.entityTip, entityTipName = C.entityTipName, entityText = C.entityText, entityFile = C.entityFile, nameLead = C.nameLead,
    logsToConsole = C.logsToConsole,
    staleReloadButton = C.staleReloadButton, tipText = C.tipText,
    hasOwn = C.hasOwn, el = C.el,
    foreignLease = C.foreignLease, paintButton = C.paintButton,
    wireEscape = C.wireEscape, unwireEscape = C.unwireEscape;

  // How many lines a dialog draws at once: Core's Lines Drawn at Once, read where it is used.
  var linesDrawn = C.linesDrawn;
  var PLUGIN_ID   = 'AlternateTitlesAndStudios';
  var PLUGIN_NAME = 'ᝯㄝₓ Alternate Titles & Studios';
  // The name a head wears. `PLUGIN_NAME` is the manifest's and has to stay
  // byte-identical to the `.yml`, because Core's `settingsPage` falls back to finding
  // this plugin's block on the settings page by that heading, and `ownTaskName` finds
  // its task buttons by it. This one is free to be short; here it already fits.
  var PLUGIN_SHORT_NAME = 'ᝯㄝₓ Alternate Titles & Studios';

  // The one version that proves anything. The settings page reads the manifest over
  // GraphQL and goes current the moment plugins are reloaded, while the browser can
  // still be running a script it cached before the edit - so a heading reading one
  // version over the previous one's behaviour is the normal look of a stale script,
  // not a contradiction.
  //
  // The number the .yml and the manifest carry; a dialog compares it with what Stash
  // reports installed and refuses to write from a script that is not the one installed.
  var PLUGIN_VERSION = '1.0.0';

  // Printed before anything else runs, so a script that loads and then throws is told
  // apart from one that never loaded at all.
  console.info('[ats] AlternateTitlesAndStudios.js ' + PLUGIN_VERSION + ' loaded. This is the running ' +
    'script\'s own version - the settings page reads the manifest instead, which can be ' +
    'newer than the script your browser has cached.');

  var README_URL = 'https://github.com/gregttx/GTTxStashPluginsRelease/blob/main/GTTx-AlternateTitlesAndStudios/README.md';
  var STYLE_ID       = 'ats-style';

  // ᝯㄝₓ Scene Variants, whose API lends the postfix stripping and the variant sets (`baseTitler`, `variantSets`); `SVR_API_MIN` names
  // the release that has both, for the log line.
  var SVR_ID = 'SceneVariants', SVR_NAME = 'ᝯㄝₓ Scene Variants', SVR_API_MIN = '4.9.0';

  // The tasks write, so they take a lease for the duration - see the repo-root AGENTS.md. Renewed per batch rather than taken
  // once for all of it.
  var LEASE_TTL_MS = 120000;
  var WRITE_CHUNK = 10;          // scenes written in parallel

  // Stash's own button variant for a control that writes, and the one every plugin here
  // paints its task button with.
  var PLUGIN_BTN_VARIANT = 'btn-warning';

  // What a listing calls a scene: its title, else its file's name the way Stash's own
  // lists do - a long one cut to the start of its stem and its extension - else Core's
  // "Untitled Scene". Only a query that asks for `files { basename }` can answer with the file.
  var STEM_MAX = 32;
  // The file a scene with no title goes by, whole: '' for one with a title, or with no file read.
  function fileOf(sc) { return sc.title ? '' : entityFile(sc); }
  // The name a job's write is recorded under in Undo History: its file or its own title, never the placeholder words - Core draws
  // those itself, unquoted, where an entry has no name.
  function histName(job) { return job.file || (job.title === entityText('Scene', '', '') ? '' : job.title) || ''; }
  function sceneName(sc, whole) {
    var name = entityTipName(sc);
    if (!name) return entityText('Scene', '', '');
    if (whole || sc.title || name.length <= STEM_MAX + 8) return name;
    var dot = name.lastIndexOf('.');
    var ext = dot > 0 && name.length - dot <= 6 ? name.slice(dot + 1) : '';
    return (ext ? name.slice(0, dot) : name).slice(0, STEM_MAX) + '…' + (ext ? '.' + ext : '');
  }

  // ── The fields ─────────────────────────────────────
  //
  // ᝯㄝₓ Stash-Box Sync's recorded entry per stash-box (Record Official Entry): a title there that is not the scene's is one it
  // was known by, and a studio there is one it was released by.
  var SBS_ENTRY_FIELD = NAMES.officialEntry;
  // The two lists, one per line - read by strings built at load further up than their sections.
  var ALT_FIELD = NAMES.altTitles;
  var ALTS_FIELD = NAMES.altStudios;
  // The titles kept off a scene: excluded in Collect Alternate Titles, never offered there again (the user, 2026-11-22: "I would like
  // to be able exclude some erroneous altenate titles. Same mechanism as PAT and others"). One a line, as the titles; its reason an
  // optional note in Core's notes field, keyed `-alttitle:"Title"`. Stash-Box Sync and Scene Variants read it too.
  var ALT_OFF_FIELD = NAMES.altTitlesOff;

  // Two shared mechanisms are taken: the tasks rewrite many scenes on purpose, which is exactly what a **lease** announces; and
  // `respecters`, since the save watch makes the plugin reactive - it stands down while another plugin's bulk run holds a lease
  // (`foreignLease`). Advisory, always expiring, per tab - see the repo-root AGENTS.md.

  // ── GraphQL ───────────────────────────────────────────────────────────────

  function gqlRequest(query, variables) {
    // `__ats` marks the request as this plugin's own, so the save watch lets it
    // straight through - on a live page the bare `fetch` here *is* the wrapper.
    // `fetch` ignores a property it does not know.
    return fetch('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: query, variables: variables }),
      __ats: true,
    }).then(C.gqlAnswer);
  }


  // ── Locks ─────────────────────────────────────────────────────────────────
  //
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
    'mutation ATS_Write($input: SceneUpdateInput!) { sceneUpdate(input: $input) { id } }';

  // ── The dialog ────────────────────────────────────────────────────────────
  //
  // The shared chrome every plugin here puts up, and the first one in this plugin: a
  // head with the backup sentence and a legend, a monospace log, and a footer whose
  // write button leads. Nothing is written until Apply N Changes, which is the standing rule -
  // the scan is a read, and what it found is on screen before anything moves.
  var _active = null;

  // One dialog at a time: a second press focuses the open one.
  function startRun(task) {
    if (_active) { _active.focus(); return; }
    _active = new Run(task);
    _active.begin();
  }

  // One dialog, two tasks. The chrome, the log, the counters, the write batching and the undo bookkeeping are the same
  // machinery; what differs per task - the title, the legend, the scan, the input builders, the verbs - lives on a task object.
  function Run(task) {
    this.task = task;
    this.logText = [];      // every line as plain text, for Copy Log and for the count
    this.jobs = [];         // what the scan found to do
    this.changes = [];      // what Apply N Changes wrote, newest last, for Undo
    this.scanned = 0;
    this.total = 0;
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

    this.backdrop = el('div', 'ats-backdrop');
    // Tall, as its siblings' run dialogs are: the log takes the height the listing leaves,
    // rather than the dialog shrinking to what has been written so far.
    this.modal = el('div', 'ats-modal ats-tall');
    this.backdrop.appendChild(this.modal);

    var head = el('div', 'ats-head');
    // A plain block, so a title too long for one line wraps rather than being clipped.
    var foldTitle = head.appendChild(el('div', 'ats-title', PLUGIN_SHORT_NAME + ' - ' + this.task.title));
    this.staleEl = el('div', 'ats-stale ats-hidden', '');
    head.appendChild(this.staleEl);
    head.appendChild(el('div', 'ats-warn',
      'Backing up your database before proceeding is strongly recommended. Undo only reverses what this ' +
      'dialog wrote, while it stays open, and cannot account for changes made elsewhere in the ' +
      'meantime.'));
    this.noteEl = el('div', 'ats-note ats-hidden', '');
    head.appendChild(this.noteEl);
    var foldPart1 = head.appendChild(el('div', 'ats-legend', this.task.legend));
    // The description folded under the title (Core's `foldDesc`; the user, 2026-11-11: "Can you do that on all busy task dialogs?").
    C.foldDesc(foldTitle, [foldPart1], 'ats ' + this.task.title);
    this.modal.appendChild(head);

    this.progressEl = el('div', 'ats-progress', 'Starting…');
    this.modal.appendChild(this.progressEl);

    // Show: one box per kind of line a task lists (`task.kinds`), with its count - unticked, its lines are hidden
    // and left out of Apply N Changes (the user, 2026-10-18).
    this.kindsEl = this.modal.appendChild(el('div', 'ats-kinds ats-hidden'));
    this.kindOff = {};
    this.kindCount = {};
    this.kindLabels = {};
    this.logEl = el('div', 'ats-log');
    this.modal.appendChild(this.logEl);

    var foot = el('div', 'ats-foot');
    // Two buttons, as every sibling's footer has: one that writes and one that takes
    // it back. They were one button on the reasoning that the two never overlap -
    // after a write, the listing describes a library this dialog has already changed.
    // **Rescan is what makes that false**: it reads the library again and produces a
    // fresh plan while what the last pass wrote is still undoable, and a single button
    // can only offer one of them. Live, that was an Apply N Changes nobody could find.
    this.goBtn = button('Apply', 'ats-go', PLUGIN_BTN_VARIANT);
    this.goBtn.disabled = true;
    this.undoBtn = button('Undo', 'ats-undo ats-hidden', PLUGIN_BTN_VARIANT);
    // Offered while a write runs and never during the scan, which is the split the
    // siblings make too. A scan is a read: Close abandons it outright, so a second
    // control that ends it slowly - after the page in flight, which is hundreds of
    // scenes - would be the worse of the two exits and the one nearer the pointer.
    this.stopBtn = button('Stop', 'ats-stop ats-hidden');
    this.closeBtn = button('Close', 'ats-close');
    this.copyBtn = button('Copy Log', 'ats-copy');
    // Gray: it reads the library again and writes nothing. Hidden while anything is
    // in flight, like Stop's mirror image - a second scan started over a running one
    // would have two passes writing into one listing.
    this.rescanBtn = button('Rescan', 'ats-rescan ats-hidden');
    this.rescanBtn.title = '# Scan the library again and replace the plan with whatever ' +
      'is left to do\nThe log starts afresh; what **Undo** can still reverse is kept.';
    this.copyBtn.title = '# Copy the counters, the messages and every line of the listing as ' +
      'plain text';
    this.saveLogBtn = button('Save Log', 'ats-savelog');
    this.saveLogBtn.title = '# Download what **Copy Log** copies as a text file named by the date and time\nA long log ' +
      'may be too large to paste, and a file can be kept with the backup.';
    // Other writes (Core's `pressTwice`): where those ask, each asks first.
    this.goBtn.addEventListener('click', function () { if (C.pressTwice(self, self.goBtn, 'write', 'apply')) self.go(); });
    this.undoBtn.addEventListener('click', function () { if (C.pressTwice(self, self.undoBtn, 'write', 'undo')) self.undo(); });
    this.stopBtn.addEventListener('click', function () { self.stop(); });
    this.closeBtn.addEventListener('click', function () { self.close(); });
    this.copyBtn.addEventListener('click', function () { self.copyLog(); });
    this.saveLogBtn.addEventListener('click', function () { saveLogFile('alternate-titles-and-studios', self.logLines()); });
    this.rescanBtn.addEventListener('click', function () { self.rescan(); });
    // Gray, at the row's right end: they write nothing, and Apply N Changes reads the boxes only when pressed (the user, 2026-11-09:
    // "No select all unselect all buttons").
    this.selAllBtn = button('Select All', 'ats-selall ats-hidden');
    this.unselAllBtn = button('Unselect All', 'ats-unselall ats-hidden');
    this.selAllBtn.title = 'Tick every line still open, of the kinds Show has on.';
    this.unselAllBtn.title = 'Untick every line still open, of the kinds Show has on.';
    this.selAllBtn.addEventListener('click', function () { self.tickAll(true); });
    this.unselAllBtn.addEventListener('click', function () { self.tickAll(false); });
    // A task may caption Apply N Changes with what it writes.
    if (this.task.goLabel) foot.appendChild(el('span', 'ats-foot-label', this.task.goLabel));
    // The footer's one order (`.docs/decisions/dialog-chrome.md`; the user, 2026-11-23, the UI audit's A4): the write, the
    // way out, Stop, Undo, Rescan, Copy Log, Save Log, the dialog's own extras, then the selection pair at the right.
    [this.goBtn, this.closeBtn, this.stopBtn, this.undoBtn, this.rescanBtn, this.copyBtn, this.saveLogBtn, this.unselAllBtn, this.selAllBtn]
      .forEach(function (b) { foot.appendChild(b); });
    this.modal.appendChild(foot);

    wireEscape(this, 'ats');
    document.body.appendChild(this.backdrop);
  };

  Run.prototype.focus = function () {
    if (this.modal && this.modal.scrollIntoView) this.modal.scrollIntoView();
  };

  Run.prototype.show = function (node, visible) {
    node.className = node.className.replace(/\s*ats-hidden/g, '') + (visible ? '' : ' ats-hidden');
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
  // Whether a scene's write counts line `j` beside the line being written (`job`): that line itself; one written already - by its own
  // button too, its box unticked, or the next write of its scene put back what it took off; and one ticked, of a kind Show has on
  // (`off`, the run's `kindOff`) - a kind switched off there is left alone.
  function lineOn(j, job, off) { return !!j && (j === job || !!j.inChanges || (isTicked(j) && !(off && j.show && off[j.show]))); }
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
    var busy = this.state !== 'listing', self = this;
    // Jobs with a checkbox lock while anything is in flight - the selection is read at
    // press time, so a live box mid-write would steer nothing - and stay settled once
    // written, until an Undo takes them back out of `changes`.
    // `open`, the lines Select All and Unselect All can reach: boxed, not settled, of a kind Show has on.
    var open = 0, selected = 0;
    this.jobs.forEach(function (j) {
      var lock = busy || !!j.inChanges;
      if (hasBox(j)) lockBox(j, lock);
      if (j.now) j.now.disabled = lock || !!self.stale || !!(j.idle && j.idle());
      if (j.reason) j.reason.disabled = lock;
      // A line ticked by hand alone (`byHand`: Keep Off, a review's drop) is none Select All can reach: counted only once ticked.
      if (hasBox(j) && !j.inChanges && !(j.show && self.kindOff[j.show]) && !(j.byHand && !isTicked(j))) {
        open++;
        if (isTicked(j)) selected++;
      }
      // The individual item boxes steer the write exactly like the line's own box, so
      // they lock with it. The expander stays live: opening a list changes only what
      // the screen shows.
      if (j.items) j.items.forEach(function (it) { if (hasBox(it)) lockBox(it, lock); });
    });
    this.show(this.selAllBtn, open > 0);
    this.show(this.unselAllBtn, open > 0);
    this.selAllBtn.disabled = busy || selected === open;
    this.unselAllBtn.disabled = busy || !selected;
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
    // Green when nothing is left to write: every listed job written or none listed. Undo does not take the green away - it is an
    // offer, not something waiting on the user. A failed scan and a stale script stay
    // gray: those say "something is wrong", not "nothing to do".
    var left = 0;
    this.jobs.forEach(function (j) { if (!j.inChanges) left++; });
    paintButton(this.closeBtn, !busy && !this.stale && !this.scanFailed && !left
      ? 'btn-success' : 'btn-secondary');
    // One exit, two words (the UI audit's A3; the user, 2026-11-23: "Cancel"): Cancel while a press of the write button
    // would write, Close once there is nothing to decline.
    var exitWord = this.goBtn.disabled ? 'Close' : 'Cancel';
    if (this.closeBtn.textContent !== exitWord) this.closeBtn.textContent = exitWord;
    this.closeBtn.title = exitWord === 'Cancel' ? '# Close this dialog without writing\nWhat is listed stays as it is in the library.' : 'Close this dialog.';
  };

  // Every open line's box ticked or unticked - a line no longer drawn too - of the kinds Show has on.
  Run.prototype.tickAll = function (on) {
    var self = this;
    this.jobs.forEach(function (j) {
      if (!hasBox(j) || isLocked(j) || j.inChanges || (j.show && self.kindOff[j.show]) || (on && j.byHand)) return;
      tickBox(j, on);
      if (j.repaint) j.repaint();
    });
    this.syncFooter();
  };

  // A name in a line's parts (`Run.msg`, `confirmDialog`): drawn by `entityLink`, or by `boxLink`'s url where `url` is set.
  // `file`: the name is the file a scene with no title goes by, drawn in italics (Core's `gttx-file`).
  function ref(type, id, text, url, file) {
    return { type: type, id: String(id), text: text, url: url, file: file };
  }
  // A job's scene in a message, as Core names one: `Scene "Title" [12]`, the title the link; with no title "Untitled Scene " the
  // line's own words and the file the link, or `Untitled Scene [12]` alone where no file is read either.
  function sceneParts(job) {
    var id = ' [' + job.id + ']';
    if (job.file) return [nameLead('Scene', ''), ref('scenes', job.id, job.title + id, null, job.file)];
    if (job.title === entityText('Scene', '', '')) return [ref('scenes', job.id, job.title + id)];
    return [nameLead('Scene', job.title), ref('scenes', job.id, '"' + job.title + '"' + id)];
  }

  // A line's parts as nodes: a string as text, a name as its link.
  function partNodes(node, parts) {
    parts.forEach(function (p) {
      var n = node.appendChild(typeof p === 'string' ? el('span', null, p) : p.cls ? el('span', p.cls, p.text) : p.url ? boxAnchor(p.url, p.text) : entityLink(p.type, p.id, p.text, p.file));
      if (p.whole != null && p.whole !== p.text) n.setAttribute('data-gttx-whole', p.whole);   // a copy takes it whole (Core's `copyWhole`)
    });
    return node;
  }

  // A stash-box page, as the field's own links open it.
  function boxAnchor(url, text) {
    var a = el('a', 'ats-elink', text);
    a.href = url;
    a.target = linkTarget();
    a.rel = 'noopener noreferrer';
    a.title = 'Open ' + url + (linkTarget() ? ' in a new tab' : '');
    return a;
  }

  function msgText(parts) {
    return [].concat(parts).map(function (p) { return typeof p === 'string' ? p : p.text; }).join('');
  }

  // A name linking to its entity's page, with the hover card every name in these dialogs
  // carries.
  // The ` [id]` a text ends with is drawn as Core's switch says (`idCut`); the text a log keeps is the caller's, whole.
  function entityLink(type, id, text, file) {
    var a = el('a', 'ats-elink' + (file ? ' gttx-file' : ''), idCut(text, id));
    a.href = '/' + type + '/' + id;
    a.target = linkTarget();
    a.rel = 'noopener noreferrer';
    entityTip(a, type, id);
    return a;
  }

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
    var line = idMarks(partNodes(el('div', 'ats-line ats-' + kind), ['[' + kind + '] '].concat(message)));
    this.appendLine(line, '[' + kind + '] ' + text);
    if (logsToConsole(PLUGIN_ID)) console.info('[ats] ' + kind + ': ' + text);
  };

  // A folded list in the log: its heading, then a folded group per `{ head, rows }`, each row parts, as `msg` takes them. Copy Log
  // keeps every group and row, open or not.
  Run.prototype.foldList = function (head, groups) {
    var fold = function (h, tip) { var d = el('details', 'ats-fold'); d.appendChild(el('summary', 'gttx-fold', h)).title = tip; return d; };
    var box = fold(head, 'Click to open or fold the list.'), text = head;
    groups.forEach(function (g) {
      var sub = box.appendChild(fold(g.head, 'Click to open or fold this group.'));
      g.rows.forEach(function (r) { sub.appendChild(partNodes(el('div', 'ats-fold-row'), r)); });
      text += '\n  ' + g.head + g.rows.map(function (r) { return '\n      ' + msgText(r); }).join('');
    });
    this.appendLine(box, text);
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
    var line = el('div', 'ats-line ats-job ' + p.cls), self = this;
    // A task with an action per line (`nowLabel`): its box - Apply N Changes writes the ticked ones - and a button
    // writing this one line alone, now; the same write either way.
    if (this.task.nowLabel) {
      var box = el('input', 'ats-cand-box');
      box.type = 'checkbox';
      box.checked = true;
      box.title = '# Ticked, **Apply N Changes** writes this line with the others ticked\nUnticked, it is left alone.';
      box.addEventListener('click', function () { self.syncFooter(); });
      job.box = box;
      line._shed = job;
      line.appendChild(box);
      job.now = button(this.task.nowLabel(job) + C.pressDots('tick'), 'ats-now', PLUGIN_BTN_VARIANT);   // it asks twice: the squared sign
      job.now.title = this.task.nowTip(job);
      // A line's own button, beside its tick: asked as Core's Ask Twice: Buttons Beside Ticks says (`pressTwice`).
      job.now.addEventListener('click', function () { if (C.pressTwice(self, job.now, 'tick')) self.writeOne(job); });
      line.appendChild(job.now);
    }
    line.appendChild(el('span', null, p.head));
    line.appendChild(entityLink('scenes', job.id, name, job.file));
    tailParts.forEach(function (part) {
      line.appendChild(el('span', part.cls || null, part.text));
    });
    if (this.task.lineExtra) this.task.lineExtra(job, line, this);   // a task's own control on a line: a Reason box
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
      if (!this.kindsEl.firstChild) this.kindsEl.appendChild(el('span', 'ats-kinds-label', 'Show:'));
      var lab = el('label', 'ats-kind'), b = el('input');
      b.type = 'checkbox';
      b.checked = !this.kindOff[k];
      b.addEventListener('change', function () {
        if (b.checked) delete self.kindOff[k]; else self.kindOff[k] = true;
        self.jobs.forEach(function (j) { if (j.show === k && j.line) j.line.style.display = b.checked ? '' : 'none'; });
        self.syncFooter();
      });
      lab.title = K.tip + '\n---\nTurn off to hide these: **Apply N Changes** and **Select All** then leave them alone.';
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
      return refreshLocks(self).then(function () { return task.prepare ? task.prepare(self) : null; });
    }, [job], task.writeInput, task.verb, task.leaseLabel, function () {
      self.msg('INFO', self.failed > failed0 ? 'Not written: the line above says why.'
        : ['Done: '].concat(sceneParts(job), [' ' + task.verb + '.']));
    });
  };

  // The oldest rendered lines are dropped past the cap, as in every sibling dialog: a
  // task plans one line per scene, and a library-sized one is exactly the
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
    parts.push(plural(this.jobs.length, this.task.planUnit || 'scene') + ' ' + this.task.planNoun);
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
    this.spinEl = this.logEl.appendChild(C.busyCursor('div', 'ats-spin'));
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


  Run.prototype.stop = function () {
    if (this.state !== 'writing' && this.state !== 'undoing') return;
    if (this.stopped) return;
    this.stopped = true;
    this.msg('WARN', 'Stopping after the request in flight…');
  };

  // A rescan starts a *pass*, not a session: `changes` is what Undo can still reverse -
  // converging on an empty plan must not cost it. Everything a pass builds goes: the
  // jobs, the counters, and the log, which starts afresh as the siblings' do. The old
  // plan's boxes are locked first.
  Run.prototype.rescan = function () {
    if (this.state !== 'listing') return;
    this.jobs.forEach(function (j) {
      if (hasBox(j)) lockBox(j, true);
      if (j.items) j.items.forEach(function (it) { if (hasBox(it)) lockBox(it, true); });
    });
    this.jobs = [];
    // The Show strip counted again from the new lines; what is switched off stays off.
    this.kindCount = {};
    this.kindLabels = {};
    while (this.kindsEl.firstChild) this.kindsEl.removeChild(this.kindsEl.firstChild);
    this.show(this.kindsEl, false);
    this.scanned = 0;
    this.total = 0;
    this.written = 0;
    this.failed = 0;
    this.scanFailed = false;
    // A rescan starts a fresh log, as the siblings' do: what it lists is all that holds.
    while (this.logEl.firstChild) this.logEl.removeChild(this.logEl.firstChild);
    this.logText = [];
    this.logged = this.logDropped = 0;
    this.begin();
  };

  Run.prototype.close = function () {
    // What ends a scan: the paging checks this before asking for the next page, so a
    // closed dialog stops reading rather than filling a log nobody can see.
    this.stopped = true;
    unwireEscape(this);
    this.spin(false);
    if (this.backdrop && this.backdrop.parentNode) {
      this.backdrop.parentNode.removeChild(this.backdrop);
    }
    _active = null;
  };

  // Escape (Core's `wireEscape`) acts through Close when it is showing and enabled, never
  // by calling `close()` itself. The footer is the dialog's own statement of what it will
  // let you do right now, so the key can never reach a button that is hidden or disabled -
  // and in particular does nothing mid-write. One press closes one dialog: the topmost
  // `.ats-backdrop`, which a hidden run (a save's, still deciding) is not.

  // ── The scan ──────────────────────────────────────────────────────────────

  // The shared half of every scan: the stale check, the foreign-lease note, and the
  // transition back to a listing whatever the task's own `begin` did. A task's `begin`
  // resolves to an optional progress override for the runs that never scanned anything.
  Run.prototype.begin = function () {
    var self = this;
    this.setState('scanning');
    this.stopped = false;
    this.progress('Reading…');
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
      return refreshLocks(self).then(function () { return task.prepare ? task.prepare(self) : null; });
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

    // One request a scene in a batch: two lines of one scene sent together land in either order, and an Undo putting back two
    // snapshots of it has to put the older one back last. A scene's next line waits (`held`) for the batch after, its order kept.
    function batch(i, held) {
      if ((i >= jobs.length && !held.length) || self.stopped) return Promise.resolve();
      lease.renew();
      var slice = [], rest = [], ids = {};
      var take = function (job) {
        if (slice.length >= WRITE_CHUNK || hasOwn(ids, job.id)) { rest.push(job); return; }
        ids[job.id] = true;
        slice.push(job);
      };
      held.forEach(take);
      while (i < jobs.length && slice.length < WRITE_CHUNK) take(jobs[i++]);
      return Promise.all(slice.map(function (job) {
        // The builder runs inside the promise so a throw in it is this job's failure,
        // logged like a refused write, rather than an exception out of the click.
        var req = null;
        return Promise.resolve().then(function () {
          // Its request, now or once it resolves: a KEEP OFF line reads its scene again first.
          return Promise.resolve(build(job, self)).then(function (r) { req = r; return gqlRequest(r.query, r.variables); });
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
            self.journalRun.add('scenes', job.id, histName(job), sent, back || {}, job.file ? { file: true } : undefined);
          }
          // `inChanges` says it is in `changes` without searching it: the footer asked once per line, per click
          // (review 2026-11-02: seconds a click at 100,000 lines).
          if (forward) { self.changes.push(job); job.inChanges = true; } else {
            delete job.newer;
            var ix = self.changes.indexOf(job);
            if (ix >= 0) self.changes.splice(ix, 1);
            job.inChanges = false;
          }
          self.msg('INFO', sceneParts(job).concat([': ' + verb + '.']));
        }, function (e) {
          self.failed++;
          self.msg('ERROR', sceneParts(job).concat([': ' +
            (e && e.message ? e.message : String(e))]));
        });
      })).then(function () {
        self.progress(self.progressText());
        return batch(i, rest);
      });
    }

    return batch(0, []);
  };

  // ── Is this script the one Stash has installed? ───────────────────────────
  //
  // Stash serves plugin JS with caching on, so "Reload plugins" cannot replace a script
  // this page already executed. The settings page has this in its heading; a dialog does
  // not, so it asks - and a stale script is refused the write rather than merely warned
  // about, because what it would write is last release's idea of the plan.
  function checkStale(run) {
    C.installedVersion(PLUGIN_ID, 'ATSPluginVersion')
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
    return m[1] && m[2] ? [[m[1], cls], [m[2], 'ats-diffval']] : [[text, cls]];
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
        parts.push([text.replace(/\s+$/, ''), 'ats-del ats-diffrun ats-diffval']);
        parts.push([' \u2192 ', 'ats-arrow ats-diffval']);
        return;
      }
      if (o[0] === 0) parts.push([text, 'ats-mod ats-diffval']);
      else runParts(text, o[0] < 0 ? 'ats-del ats-diffrun ats-diffval' : 'ats-add ats-diffrun ats-diffval').forEach(function (x) { parts.push(x); });
    });
    return parts;
  }

  // ── The save ──────────────────────────────────────────────────────────────

  // The single-scene save mutation's input, or null for anything else - our own
  // requests (`__ats`), bulk updates, and everything that is not a scene save.
  function sceneSaveOf(init) {
    if (!init || init.__ats || typeof init.body !== 'string') return null;
    var body;
    try { body = JSON.parse(init.body); } catch (e) { return null; }
    var q = body && body.query;
    if (!q || typeof q !== 'string') return null;
    if (!/\bsceneUpdate\s*\(/.test(q) || q.indexOf('bulkSceneUpdate') !== -1) return null;
    var input = body.variables && body.variables.input;
    if (!input || input.id == null) return null;
    return input;
  }

  // One question, two answers. Built from the same chrome as `Run` so the two dialogs
  // read as one plugin; Escape is Cancel, through the footer like everywhere else.
  // `info` makes it a message box: one Close, and no backup line, since it writes nothing.
  // `labels` ({ ok, cancel }): a question named by its answers - no backup warning, as it writes nothing on its own.
  function confirmDialog(title, lines, info, labels) {
    injectStyle();
    return new Promise(function (resolve) {
      var backdrop = el('div', 'ats-backdrop'), modal = el('div', 'ats-modal ats-confirm');
      backdrop.appendChild(modal);
      var head = el('div', 'ats-head');
      head.appendChild(el('div', 'ats-title', PLUGIN_SHORT_NAME + ' - ' + title));
      if (!info && !labels) {
        head.appendChild(el('div', 'ats-warn', 'Backing up your database before proceeding is strongly recommended.'));
      }
      modal.appendChild(head);
      var body = el('div', 'ats-confirm-body');
      lines.forEach(function (t) { body.appendChild(partNodes(el('div', 'ats-line'), [].concat(t))); });
      modal.appendChild(body);
      var foot = el('div', 'ats-foot');
      var ok = button(labels ? labels.ok : 'Apply', null, PLUGIN_BTN_VARIANT), cancel = button(labels ? labels.cancel : info ? 'Close' : 'Cancel');
      if (info) ok.className += ' ats-hidden';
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
      wireEscape(stub, 'ats');
      var first = info ? cancel : ok;
      if (first.focus) first.focus();
    });
  }

  // Stash's own save of a scene (`ownSave`): the title's question asked where it changes, then both lists folded into the save -
  // one write, Stash's. A list that cannot go out is said in the console, and the save goes through as posted.
  var SAVE_SNAPSHOT_QUERY = 'query ATSSaveSnapshot($id: ID!) { findScene(id: $id) { id title custom_fields } }';
  function watchSave(orig, self, args, input) {
    args = Array.prototype.slice.call(args);
    var base = null;
    return baseTitler().then(function (b) {
      base = b;
      return gqlRequest(SAVE_SNAPSHOT_QUERY, { id: String(input.id) }).then(function (d) {
        return (d || {}).findScene || null;
      }, function () { return null; });   // a lost snapshot must not lose the save
    }).then(function (before) {
      return altBeforeSave(before, input, args, base).then(null, function (err) {
        console.warn('[ats] the alternate titles of scene ' + input.id + ' did not go with this save: ' + (err && err.message));
        return null;
      }).then(function (t) {
        if (t) input = t.input;
        return altsBeforeSave(before, input, args).then(null, function (err) {
          console.warn('[ats] the alternate studios of scene ' + input.id + ' did not go with this save: ' + (err && err.message));
          return null;
        }).then(function (u) { return { alt: t, alts: u }; });
      });
    }).then(function (held) {
      var resp = orig.apply(self, args);
      // A side listener, never a link in the save's own chain: nothing this plugin
      // does can delay or fail the response Stash is waiting for.
      mutationSucceeded(resp).then(function (ok) {
        if (held.alt) altAfterSave(held.alt, ok);
        if (held.alts) altsAfterSave(held.alts, ok);
        // The studio list leaves out the scene's studio as saved, not the one it had when the tab opened.
        if (ok && _alts && _alts.id === String(input.id) && hasOwn(input, 'studio_id')) _alts.own = input.studio_id == null ? '' : String(input.studio_id);
      }, function () {});
      return resp;
    }, function () { return orig.apply(self, args); });
  }

  function installSaveWatch() {
    if (typeof window.fetch !== 'function') return;
    var orig = window.fetch;
    window.fetch = function (url) {
      try {
        if (!/\/graphql([?#]|$)/.test(String(url))) return orig.apply(this, arguments);
        var input = sceneSaveOf(arguments[1]);
        if (!input || !ownSave(arguments[1])) return orig.apply(this, arguments);
        if (foreignLease(PLUGIN_ID)) return orig.apply(this, arguments);
        return watchSave(orig, this, arguments, input);
      } catch (e) {
        return orig.apply(this, arguments);
      }
    };
  }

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
    '.ats-backdrop{position:fixed;inset:0;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.6);' +
    'z-index:1600;display:flex;align-items:center;justify-content:center;}' +
    '.ats-modal{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:4px;' +
    'width:min(100rem,94vw);max-height:88vh;display:flex;flex-direction:column;}' +
    '.ats-head{padding:.75rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);}' +
    '.ats-title{font-size:var(--gttx-fs-title,1.1rem);font-weight:600;}' +
    '.ats-warn{color:var(--gttx-highlight,#ffc107);margin-top:.35rem;}' +
    '.ats-note{color:var(--gttx-muted,#a7b6c2);margin-top:.35rem;}' +
    '.ats-legend{color:var(--gttx-dim,#a0b0bc);margin-top:.35rem;font-size:var(--gttx-fs-body,.8rem);}' +
    '.ats-progress{padding:.5rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);color:var(--gttx-muted,#a7b6c2);' +
    'white-space:pre-wrap;}' +
    '.ats-log{flex:1 1 auto;overflow:auto;padding:.5rem 1rem;font-family:monospace;font-size:var(--gttx-fs-body,.8rem);' +
    'line-height:1.35;min-height:14rem;}' +
    // This dialog's log holds a checkbox per line, and a box drawn at a fractional offset
    // snaps a pixel taller: 1.35 of .8rem is 17.28px, so the lines here are a whole 18.
    '.ats-modal .ats-log{line-height:18px;}' +
    '.ats-line{white-space:pre-wrap;word-break:break-word;}' +
    // An entity named in the log is a link to it. The same blue the siblings' result
    // lines use, underlined only on hover so a log full of them does not read as a
    // page of underlines.
    '.ats-elink{text-decoration:none;}' +
    '.ats-elink:hover{text-decoration:underline;}' +
    '.ats-foot{padding:.75rem 1rem;border-top:1px solid var(--gttx-border,#394b59);display:flex;gap:.5rem;' +
    'flex-wrap:wrap;align-items:center;}' +
    '.ats-foot button{margin-right:.5rem;}' +
    '.ats-unselall{margin-left:auto;}' +
    '.ats-foot-label{color:var(--gttx-dim,#a0b0bc);}' +
    // **`!important`, because a hidden utility that loses a cascade is not one.** Every
    // one of these rules is a single class, so the last one written wins - and this one
    // is written before the strips and rows that set their own `display`. A `-hidden` on
    // one of those did nothing at all, which is how Find & Replace shipped a row that
    // stayed on screen with the checkbox that reveals it switched off.
    '.ats-hidden{display:none !important;}' +
    // The stash-id question: the same chrome, narrower, with a plain list for a body.
    '.ats-confirm{width:min(60rem,94vw);}' +
    // The Edit tab's list of alternate titles.
    '.ats-alt-row{display:flex;align-items:center;gap:.35rem;margin-bottom:.25rem;}' +
    '.ats-alt-text{flex:1 1 auto;overflow-wrap:anywhere;}' +
    '.ats-alt-swap,.ats-alt-bin{flex:0 0 auto;}' +
    '.ats-alt-add .ats-alt-input{flex:1 1 auto;}' +
    '.ats-alt-note{color:var(--gttx-highlight,#ffc107);font-size:.85em;}' +
    '.ats-alts-gone{color:var(--gttx-bad,#ff7b72);font-style:italic;}' +
    '.ats-alt-num{color:var(--gttx-highlight,#ffc107);}' +
    '.ats-fold .ats-fold,.ats-fold-row{padding-left:1.5rem;}' +
    '.ats-listed{color:var(--gttx-muted,#a7b6c2);}' +
    '.ats-confirm-body{padding:.75rem 1rem;line-height:1.5;}' +
    // ── This dialog's own ───────────────────────────────────────────────────
    //
    // A planned scene is not a message, so it does not wear one of the three message
    // colors; it wears the row color the tab already gives that value, which is what
    // makes a listing of two hundred lines scannable by role.
    '.ats-job{margin-left:.5rem;}' +
    '.ats-cand-box{width:13px;height:13px;margin:3px 8px 2px 0;vertical-align:top;}' +
    // A line's own action, beside its box: the same write as Apply N Changes, for that line alone.
    '.ats-now{padding:0 6px;margin:0 8px 0 0;font-size:var(--gttx-fs-small,.75rem);line-height:16px;vertical-align:top;white-space:nowrap;}' +
    // A KEEP OFF line's Reason box, as Performer Auto-Tag's and Stash-Box Sync's: a line high, the ground of every box in the dialog, the reason in Core's highlight.
    '.ats-line input.ats-reason{width:auto;min-width:22em;max-width:100%;height:18px;box-sizing:border-box;field-sizing:content;font-size:var(--gttx-fs-small,.75rem);line-height:16px;padding:0 4px;margin-left:8px;vertical-align:top;}' +
    'input.ats-reason.text-input,input.ats-reason.text-input:focus{background-color:var(--gttx-bg,#202b33);color:var(--gttx-highlight,#ffc107);}' +
    '.ats-reason:disabled{opacity:.3;cursor:not-allowed;}' +
    // Show: a box per kind of line, with its count.
    '.ats-kinds{padding:.35rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);display:flex;gap:1rem;flex-wrap:wrap;' +
    'align-items:center;font-size:var(--gttx-fs-body,.8rem);}' +
    '.ats-kinds-label{color:var(--gttx-muted,#a7b6c2);}' +
    '.ats-kind{display:inline-flex;gap:.25rem;align-items:center;margin:0;cursor:pointer;}' +
    '.ats-del{color:var(--gttx-bad,#ff7b72);}' +
    '.ats-add{color:var(--gttx-good,#84d68a);}' +
    '.ats-mod{color:var(--gttx-accent,#7cc4ff);}' +
    // The arrow of `old → new`, in the Highlighted Text Color (the user, 2026-10-24: "Make the arrow orange").
    '.ats-arrow{color:var(--gttx-highlight,#ffc107);}' +
    // A word diff: the value on a black ground (`diffval`), its changed runs in ink - red what went, green what arrives -
    // never struck through nor on a tinted ground (the user, 2026-10-24: "bringing the colors on the ink ... make the
    // background black on the entire diff'ed string"). A whole name or URL keeps its plain red or green.
    '.ats-diffrun{border-radius:2px;}' +
    '.ats-diffval{background:#000;}' +
    // Plain text on that fixed ground keeps fixed ink, whatever a light theme makes the dialog's text.
    '.ats-diffval:not(.ats-del):not(.ats-add):not(.ats-mod):not(.ats-arrow){color:#f5f8fa;}' +
    '.ats-modal.ats-tall{height:88vh;}' +
    // A box that is settled by a write, or locked while one runs, is dimmed well past the
    // browser's own disabled gray, which on this dark modal reads almost as live.
    '.ats-modal input:disabled{opacity:.3;}' +
    // Stash's own .sub-heading is white-space: normal, so this plugin's description
    // would collapse into one paragraph. Scoped to the group we marked, never to
    // .sub-heading at large: another plugin's description is not ours to reflow.
    '.ats-own-group .sub-heading{white-space:pre-wrap;}' +
    '.ats-own-group .sub-heading .ats-p{margin:0 0 .35em;}' +
    '.ats-own-group .sub-heading .ats-p:last-child{margin-bottom:0;}' +
    // The group description sits in the group header, outside the <Collapse>, so it is
    // on screen at whatever size whether the group is expanded or not. Hiding all but
    // the first paragraph is the only thing that shortens it.
    '.ats-desc-collapsed .ats-p:not(:first-child){display:none;}' +
    '.ats-desc-toggle{display:block;margin-top:.25rem;padding:0;border:0;' +
    'background:none;color:var(--gttx-accent,#7cc4ff);font-size:var(--gttx-fs-body,.8rem);cursor:pointer;' +
    'text-decoration:underline;}' +
    '.ats-stale{margin:.5rem 0;padding:.6rem .75rem;border-left:4px solid var(--gttx-error,#ff7373);' +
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
    // A studio page's link, on the rating's line after the o-count.
    '#studio-page .studio-head .quality-group + .ats-alts-link{margin-left:.75rem;vertical-align:middle;}';

  function injectStyle() { C.styleOnce(STYLE_ID, CSS); }

  // Gray unless `variant` names another of Bootstrap's: orange for one that writes.
  function button(label, className, variant) {
    var b = el('button', 'btn ' + (variant || 'btn-secondary') + ' btn-sm' + (className ? ' ' + className : ''), label);
    b.type = 'button';
    return b;
  }

  // ── The settings page ─────────────────────────────────────────────────────
  //
  // Core's `settingsPage`: the group found from any of this plugin's setting ids - Stash
  // builds them from the plugin id and the key, so they are ours by construction - with
  // the heading only as the fallback, and never Settings → Tasks' group of the same name;
  // the description split into paragraphs with the rest behind Show more; each
  // multi-paragraph setting reduced to its summary with the rest behind ⓘ; the
  // stale-script banner; and the README link. This plugin has no setting: the group holds its description and its two tasks.
  var PAGE = C.settingsPage({
    id: PLUGIN_ID, name: PLUGIN_NAME, shortName: PLUGIN_SHORT_NAME, version: PLUGIN_VERSION,
    prefix: 'ats', keys: [], tasks: TASKS,
    readmeUrl: README_URL, readmeLabel: 'GTTx-AlternateTitlesAndStudios/README.md', injectStyle: injectStyle,
  });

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

  // ── Collect Alternate Titles ──────────────────────────────────────────────
  //
  // The titles a scene was given before the field: the "Also Known As:" blocks in its details (the user's own, and GRO's RETITLE
  // until it wrote the field), and a stash-box's title in ᝯㄝₓ Stash-Box Sync's recorded entry where it is not the scene's (the
  // user, 2026-11-08). Per scene an ADD line, ticked, putting the ones the field lacks in it - a line ending in a bare number kept as
  // written and listed under its own filter, Ends in a Number, for review ("keep the line as written. But need to find a way to
  // find those easily for review too") - and a DETAILS line, unticked, taking the block out of the details once its titles are in
  // the field, in the same write ("Offer to Remove the 'Also Known As...' from details once the alternative titles are duplicated in
  // the new CF. It can happen at the same turn. Just make sure to show the difference in the details too. Text after and before the
  // block stays either way").
  var ALT_TASK_NAME = 'Collect Alternate Titles...';
  // A title ending in a bare number - "Night Train 2" - kept as written, and listed apart for review.
  var BARE_NUMBER = /\s\d+$/;
  // A title's "Scene" part at its end - " - Scene 4", ", Scene #04", " Scene A?" - taken off: what the release, not the scene, is called.
  var SCENE_PART = /^(.*?\S)\s*(?:[-–—:,|]\s*)?scene\s*#?\s*[0-9A-Za-z]{1,4}\??\s*$/i;
  function sceneless(title) { var m = SCENE_PART.exec(trim(String(title == null ? '' : title))); return m ? trim(m[1]) : ''; }
  // The field's lines that say nothing (the user, 2026-11-09: "offer to remove (ticked) any alt-titles that has the same string as
  // another alt-title or the title with a 'scene'"): a repeat of a line above it, in any letter case; the scene's own title; or its
  // title without the "Scene" part. `{ kept, gone: [{ t, why, cause, of }] }`, `cause` a key of ALT_CAUSES, `of` a repeat's first spelling.
  function altRedundant(sc, s) {
    var raw = String(((sc.custom_fields || {})[ALT_FIELD]) == null ? '' : sc.custom_fields[ALT_FIELD]).split('\n').map(trim).filter(Boolean);
    var own = trim(String(sc.title || '')).toLowerCase(), base = altBase(sc.title, s).toLowerCase(), partT = sceneless(altBase(sc.title, s));
    var part = partT.toLowerCase(), partFold = altFold(partT);
    var kept = [], seen = {}, gone = [];
    raw.forEach(function (t) {
      var k = t.toLowerCase();
      // Nearly its title without the "Scene" part too - "Strap Some Boyz #03" for "Strap Some Boyz 3 - Scene 1": the release's name, the
      // scene missing (the user, 2026-11-10: "The actual problem is the missing scene").
      var nearPart = !!part && k !== part && !!partFold && altFold(t) === partFold;
      var cause = hasOwn(seen, k) ? 'repeat' : k === own || k === base ? 'own' : part && (k === part || nearPart) ? 'part' : '';
      if (cause) {
        gone.push({ t: t, cause: cause, of: cause === 'repeat' ? seen[k] : undefined,
          why: cause === 'repeat' ? 'a repeat of "' + seen[k] + '"' : cause === 'own' ? 'the scene\'s own title'
            : nearPart ? 'nearly its title without the "Scene" part, "' + partT + '"' : 'its title without the "Scene" part' });
        return;
      }
      seen[k] = t;
      kept.push(t);
    });
    return { kept: kept, gone: gone };
  }
  // A REMOVE line per cause, each its own Show filter (the user, 2026-11-09: "Allow filtering by Redundant cause"); the "Scene" part's
  // ticked to start ("Keep the ' (its title without the "Scene" part)' ticked"), a repeat's and the own title's unticked ("Untick by
  // default the '(a repeat of "...")'"; 2026-11-10, of the own title: "untick").
  var ALT_CAUSES = [
    { key: 'own', tick: false, one: 'own title', many: 'own titles', label: 'Redundant: Own Title',
      tip: '# Titles to take off: the scene\'s own title, in any letter case\nOffered unticked.' },
    { key: 'part', tick: true, one: 'title without its "Scene" part', many: 'titles without their "Scene" part', label: 'Redundant: Without "Scene"',
      tip: '# Titles to take off: the scene\'s title without its "Scene" part' },
    { key: 'repeat', tick: false, one: 'repeat', many: 'repeats', label: 'Redundant: Repeat',
      tip: '# Titles to take off: a repeat of another listed above it, in any letter case\nOffered unticked.' }];
  // Two titles nearly the same: equal but for letter case, spacing, punctuation - a hyphen inside a word, "#" - or a number's leading
  // zeros ("Black She-Male Idol: The Auditions 3" and "Black Shemale Idol - The Auditions #03"), their numbers still the same: 3 is not
  // 30, "1 2" not "12". The key they share; empty for a title of punctuation alone, which is nearly nothing.
  function altFold(t) {
    return String(t == null ? '' : t).toLowerCase().replace(/\d+/g, function (d) { return '\u0001' + d.replace(/^0+(?=\d)/, '') + '\u0001'; })
      .replace(/[\s!-\/:-@\[-`{-~\u2010-\u2015\u2018-\u201f\u2026]+/g, '');
  }
  // The reasons a title is not offered, in the order the log's folded list groups them (the user, 2026-11-09: "group the non-action
  // list by reasons (the scene's own title, ...)? Each with its own expansion").
  var LEFT_WHY = [['own', 'The scene\'s own title'], ['part', 'Its title without the "Scene" part'], ['case', 'One listed already, in another letter case'], ['off', 'Kept off this scene']];
  function altPlanOf(sc, s) {
    var cf = sc.custom_fields || {}, have = altTitlesOf(cf[ALT_FIELD]), base = altBase(sc.title, s), aka = akaOf(sc.details);
    var map = {};
    try { map = JSON.parse(cf[SBS_ENTRY_FIELD] || '{}') || {}; } catch (e) { map = {}; }
    // Kept off this scene (`ALT_OFF_FIELD`): never offered, in any letter case.
    var offs = altTitlesOf(cf[ALT_OFF_FIELD]), offLow = {}, offFrom = {};
    offs.forEach(function (o) { offLow[o.toLowerCase()] = true; });
    // Never offered: what a REMOVE line would take off again - the scene's own title, its title without the "Scene" part, a title
    // listed already, in any letter case. Nearly one of those (`altFold`): on an ADD line of its own, unticked, `like` naming which
    // (the user, 2026-11-09: "(b) offered on an ADD line, unticked").
    var low = {}, fold = {}, isNear = {}, own = base.toLowerCase(), partT = sceneless(base), part = partT.toLowerCase(), partFold = altFold(partT);
    var know = function (t) { var k = t.toLowerCase(); if (!hasOwn(low, k)) low[k] = t; var f = altFold(t); if (f && !hasOwn(fold, f)) fold[f] = t; };
    [base, sceneless(base)].concat(have).forEach(function (t) { if (t) know(t); });
    var add = [], near = [], like = {}, entry = [], akaPut = [], akaNear = 0, left = [];
    // `box`: the stash-box whose recorded title it is; none, the details' block. `left`: each title not offered, where it came from and
    // why (the user, 2026-11-09: "an expandable list of the omitted due to missing Scene" - "(b) all the 'why wasn't it offered?'
    // answers in one place"); a title listed already, as written, is offered once and says nothing here.
    var put = function (raw, box) {
      var fromAka = !box, t = altBase(raw, s), k = t.toLowerCase(), f = altFold(t);
      if (!t) return '';
      if (hasOwn(offLow, k)) { offFrom[k] = box || 'the details'; left.push({ t: trim(String(raw)), box: box || '', why: 'off' }); return ''; }
      if (hasOwn(low, k)) {
        if (fromAka && isNear[k]) akaNear++;
        // `why`: a key of LEFT_WHY; `like`, the listed title one in another letter case is the same as.
        var why = k === own ? 'own' : part && k === part ? 'part' : low[k] !== t ? 'case' : '';
        if (why) left.push(why === 'case' ? { t: trim(String(raw)), box: box || '', why: why, like: low[k] } : { t: trim(String(raw)), box: box || '', why: why });
        return '';
      }
      // Nearly its title without the "Scene" part: the release's name, the scene missing - never offered, as that title itself is not (the
      // user, 2026-11-10: "The actual problem is the missing scene"), said with the title it nearly is.
      if (part && f && f === partFold) { left.push({ t: trim(String(raw)), box: box || '', why: 'part', near: partT }); return ''; }
      if (f && hasOwn(fold, f)) { near.push(t); like[t] = fold[f]; isNear[k] = true; if (fromAka) akaNear++; } else add.push(t);
      if (fromAka) akaPut.push(t);
      know(t);
      return t;
    };
    aka.titles.forEach(function (t) { put(t, ''); });
    Object.keys(map).forEach(function (b) {
      var r = map[b], t = r && typeof r === 'object' ? trim(String(r.title || '')) : '', got = t ? put(t, b) : '';
      if (got) entry.push({ box: b, title: got });
    });
    // `akaNear`: the block holds a title on the unticked line, so its DETAILS line starts unticked too (the user, 2026-11-09: "DETAILS
    // lines start ticked, only if those titles are Alt-Titles already, or ticked to be added as Alt-Titles at the same time").
    return { have: have, add: add, near: near, like: like, list: have.concat(add), aka: aka, akaList: have.concat(akaPut), akaNear: akaNear,
      entry: entry, left: left, clean: altRedundant(sc, s),
      // `off`: each title kept off - `from`, what offers it now; `stale`, in the scene's titles all the same ('listed') or its own title now ('own').
      off: offs.map(function (o) {
        var ok = o.toLowerCase();
        return { t: o, from: offFrom[ok] || '', stale: ok === own ? 'own' : have.some(function (x) { return x.toLowerCase() === ok; }) ? 'listed' : '' };
      }) };
  }
  // The list a scene's write leaves, from what its lines have ticked now - so the ADD, DETAILS and REMOVE writes of one scene agree.
  function altListOf(grp, job, off) {
    var on = function (j) { return lineOn(j, job, off); };
    // A ticked REMOVE line's titles off by their exact text - a repeat spelled as its first is one line in `have` already, so it stays.
    var drop = {};
    (grp.cleans || []).forEach(function (j) { if (on(j)) j.gone.forEach(function (g) { if (g.t !== g.of) drop[g.t] = true; }); });
    // A ticked KEEP OFF line's title goes in by no line, and comes off where it is listed (H1).
    var offNow = {};
    (grp.offs || []).forEach(function (j) { if (on(j)) offNow[j.off.toLowerCase()] = true; });
    var out = grp.have.filter(function (t) { return !hasOwn(drop, t) && !hasOwn(offNow, t.toLowerCase()); }), low = out.map(function (t) { return t.toLowerCase(); });
    var push = function (t) { var k = t.toLowerCase(); if (low.indexOf(k) === -1 && !hasOwn(offNow, k)) { out.push(t); low.push(k); } };
    // A DETAILS line keeps every title of its block, an unticked one's too: the block leaves the details, its titles never.
    [[grp.add, grp.adds], [grp.near, grp.nears], [grp.det, grp.akaAdds]].forEach(function (p) { if (on(p[0])) (p[1] || []).forEach(push); });
    return out;
  }
  var ALT_SCAN_QUERY = 'query ATSAltScan($v: String!, $f: String!, $a: String!, $o: String!) { offs: findScenes(scene_filter: { custom_fields: [{ field: $o, ' +
    'modifier: NOT_NULL }] }, filter: { per_page: -1 }) { scenes { id title files { basename } details custom_fields } } alts: findScenes(scene_filter: { custom_fields: [{ field: $a, ' +
    'modifier: NOT_NULL }] }, filter: { per_page: -1 }) { scenes { id title files { basename } details custom_fields } } ' +
    'aka: findScenes(scene_filter: { details: { value: $v, modifier: INCLUDES } }, ' +
    'filter: { per_page: -1 }) { scenes { id title files { basename } details custom_fields } } entry: findScenes(scene_filter: { custom_fields: [{ field: $f, ' +
    'modifier: NOT_NULL }] }, filter: { per_page: -1 }) { scenes { id title files { basename } details custom_fields } } }';
  function altBegin(run) {
    // The titles' colors, first, each word in its own (the user, 2026-11-09: "add an [INFO] line at the top to describe the orange vs
    // green title colors"): the orange is the Highlighted Text Color, whatever it is set to.
    run.msg('INFO', ['Title colors: ', { text: 'green', cls: 'ats-add' }, ' goes in the field; ', { text: 'orange', cls: 'ats-alt-num' },
      ' goes in too, as written - it ends in a bare number, a year or a part, so review it (the Ends in a Number filter lists those); ',
      { text: 'red', cls: 'ats-del' }, ' comes off, or is not offered.']);
    return Promise.all([baseTitler(), fieldLocks()]).then(function (both) {
      var s = both[0];
      run.locks = both[1];
      run.msg('INFO', 'Looking for every scene whose details hold an "' + akaName() + ':" block, or whose recorded stash-box entry has another ' +
        'title, for "' + ALT_FIELD + '".');
      // Without the colon: Core's `akaOf` reads the heading either way, and decides what a block is.
      return gqlRequest(ALT_SCAN_QUERY, { v: akaName(), f: SBS_ENTRY_FIELD, a: ALT_FIELD, o: ALT_OFF_FIELD }).then(function (d) {
        var seen = {}, scenes = [];
        [((d || {}).aka || {}).scenes || [], ((d || {}).entry || {}).scenes || [], ((d || {}).alts || {}).scenes || [], ((d || {}).offs || {}).scenes || []].forEach(function (l) {
          l.forEach(function (sc) { if (!hasOwn(seen, String(sc.id))) { seen[String(sc.id)] = true; scenes.push(sc); } });
        });
        scenes.sort(function (a, b) { return Number(a.id) - Number(b.id); });
        var n = { add: 0, titles: 0, number: 0, entry: 0, details: 0, detOff: 0, near: 0, nearTitles: 0, clean: 0, gone: 0, cause: {}, leftOn: 0, kept: 0, stale: 0 }, left = {}, leftN = 0;
        // Reviewed is hidden until ticked, as Performer Auto-Tag's: set once a dialog, so a Rescan keeps what the box says.
        if (!run.altOnce) { run.altOnce = true; run.kindOff.reviewed = true; }
        run.altReasonMarks = {};
        run.altKeepMarks = {};
        scenes.forEach(function (sc) {
          var plan = altPlanOf(sc, s), name = sceneName(sc), had = (sc.custom_fields || {})[ALT_FIELD];
          var addJob = null;
          var grp = { have: plan.have, cleans: [], adds: plan.add, nears: plan.near,
            akaAdds: plan.akaList.filter(function (t) { return plan.have.indexOf(t) === -1; }) };
          var onAdd = function (e) { return plan.add.indexOf(e.title) !== -1; };
          if (plan.left.length) n.leftOn++;
          plan.left.forEach(function (l) {
            var g = left[l.why] = left[l.why] || { rows: [], scenes: {} };
            g.scenes[sc.id] = true;
            leftN++;
            // The title in red, as rejected (the user, 2026-11-09: "Make them red since they are rejected"); the listed one it matches in
            // gray ("Also display in gray the <listedtitle> in ' - listed as "<listedtitle>"").
            g.rows.push([{ type: 'scenes', id: String(sc.id), text: name + ' [' + sc.id + ']', whole: sceneName(sc, true) + ' [' + sc.id + ']' }, '  ', { text: '"' + l.t + '"', cls: 'ats-del' },
              ' (' + (l.box ? l.box + '\'s recorded title' : 'in the details') + ')'].concat(l.like ? [' - listed as ', { text: '"' + l.like + '"', cls: 'ats-listed' }] : [])
              .concat(l.near ? [' - nearly ', { text: '"' + l.near + '"', cls: 'ats-listed' }] : []));
          });
          if (plan.clean.gone.length) { n.clean++; n.gone += plan.clean.gone.length; }
          ALT_CAUSES.forEach(function (c) {
            var gone = plan.clean.gone.filter(function (g) { return g.cause === c.key; });
            if (!gone.length) return;
            var cj = { id: String(sc.id), title: name, file: fileOf(sc), kind: 'alt_' + c.key, clean: true, cause: c.key, gone: gone, grp: grp, had: had == null ? null : had };
            grp.cleans.push(cj);
            run.jobs.push(cj);
            run.jobLine(cj);
            if (!c.tick) tickBox(cj, false);
            n.cause[c.key] = (n.cause[c.key] || 0) + gone.length;
          });
          if (plan.add.length) {
            // Its own kind, apart from the DETAILS line's: Undo keeps one put-back per scene, kind and field.
            addJob = { id: String(sc.id), title: name, file: fileOf(sc), kind: 'alt_add', add: plan.add, value: plan.list.join('\n'), had: had == null ? null : had,
              number: plan.add.filter(function (t) { return BARE_NUMBER.test(t); }), entry: plan.entry.filter(onAdd), grp: grp };
            grp.add = addJob;
            run.jobs.push(addJob);
            run.jobLine(addJob);
            n.add++; n.titles += plan.add.length; n.number += addJob.number.length; n.entry += addJob.entry.length;
          }
          if (plan.near.length) {
            var nearJob = { id: String(sc.id), title: name, file: fileOf(sc), kind: 'alt_near', near: true, add: plan.near, like: plan.like, value: plan.have.concat(plan.near).join('\n'),
              had: had == null ? null : had, number: [], entry: plan.entry.filter(function (e) { return !onAdd(e); }), grp: grp };
            grp.near = nearJob;
            run.jobs.push(nearJob);
            run.jobLine(nearJob);
            tickBox(nearJob, false);
            n.near++; n.nearTitles += plan.near.length;
          }
          if (plan.aka.found) {
            var dj = { id: String(sc.id), title: name, file: fileOf(sc), kind: 'alt_details', details: true, old: sc.details, rest: plan.aka.rest, value: plan.akaList.join('\n'),
              had: had == null ? null : had, pair: addJob, grp: grp };
            grp.det = dj;
            run.jobs.push(dj);
            run.jobLine(dj);
            if (plan.akaNear) { tickBox(dj, false); n.detOff++; }
            n.details++;
          }
          // A KEEP OFF line per title offered, unticked; a line per title kept off already - Reviewed, or stale and ticked, as Stash-Box
          // Sync's Drop Stale Review. `noteWas`: the title's own note as read, shown on its line; `titleNote`: the one on the scene's Title.
          var notesRead = C.notesOf((sc.custom_fields || {})[NAMES.notes]).list;
          var noteAt = function (key) { var x = notesRead.filter(function (y) { return y.key === key; })[0]; return x ? x.note : ''; };
          var boxOf = {};
          plan.entry.forEach(function (e) { if (!hasOwn(boxOf, e.title)) boxOf[e.title] = e.box; });
          plan.add.concat(plan.near).forEach(function (t) {
            var oj = { id: String(sc.id), title: name, file: fileOf(sc), kind: 'alt_off', byHand: true, off: t, from: boxOf[t] || '', grp: grp, noteWas: noteAt(C.noteKey('-alttitle', t)), titleNote: noteAt('title') };
            (grp.offs = grp.offs || []).push(oj);
            run.jobs.push(oj);
            run.jobLine(oj);
            tickBox(oj, false);
          });
          plan.off.forEach(function (o) {
            var rj = { id: String(sc.id), title: name, file: fileOf(sc), kind: 'alt_drop', byHand: true, off: o.t, from: o.from, stale: o.stale, grp: grp, noteWas: noteAt(C.noteKey('-alttitle', o.t)) };
            (grp.drops = grp.drops || []).push(rj);
            run.jobs.push(rj);
            run.jobLine(rj);
            tickBox(rj, !!o.stale);
            if (o.stale) n.stale++; else n.kept++;
            // While it holds, its reason to change on a line of its own (the user, 2026-11-22, asked whether to add Update Review: "Sure").
            if (!o.stale) {
              var uj = { id: String(sc.id), title: name, file: fileOf(sc), kind: 'alt_update', byHand: true, off: o.t, grp: grp, noteWas: rj.noteWas, titleNote: noteAt('title') };
              (grp.updates = grp.updates || []).push(uj);
              run.jobs.push(uj);
              run.jobLine(uj);
              tickBox(uj, false);
            }
          });
        });
        run.syncFooter();
        run.msg('INFO', plural(n.titles, 'title') + ' to add on ' + plural(n.add, 'scene') + (n.entry ? ', ' + plural(n.entry, 'of them', 'of them') +
          ' a stash-box\'s recorded title' : '') + '; ' + (n.near ? plural(n.nearTitles, 'title') + ' nearly the same as the scene\'s title or ' +
          'another on ' + plural(n.near, 'scene') + ', unticked; ' : '') + plural(n.details, 'details block') + ' to take out, ' +
          (n.detOff ? (n.details - n.detOff) + ' ticked - ' + n.detOff + ' unticked, holding a title nearly the same as another. ' : 'ticked. ') +
          (n.number ? plural(n.number, 'title ends', 'titles end') + ' in a bare number, kept as written: the Ends in a Number filter lists them for review. ' : '') +
          (n.clean ? plural(n.gone, 'redundant title') + ' to take off ' + plural(n.clean, 'scene') + ': ' + [true, false].map(function (t) {
            var l = ALT_CAUSES.filter(function (c) { return c.tick === t && n.cause[c.key]; }).map(function (c) { return plural(n.cause[c.key], c.one, c.many); });
            return l.length ? l.join(' and ') + (t ? ', ticked' : ', unticked') : '';
          }).filter(Boolean).join('; ') + '.' : ''));
        if (n.kept || n.stale) {
          run.msg('INFO', plural(n.kept + n.stale, 'title') + ' kept off: ' + n.kept + ' under Reviewed, in Show' + (run.kindOff.reviewed ? ', hidden to start' : '') +
            (n.stale ? '; ' + plural(n.stale, 'stale review') + ' to drop, ticked - the title is in the scene\'s titles all the same, or is its own title now' : '') + '.');
        }
        if (leftN) {
          run.foldList(plural(leftN, 'title') + ' not offered, on ' + plural(n.leftOn, 'scene') + ' - by why', LEFT_WHY.filter(function (w) { return left[w[0]]; }).map(function (w) {
            var g = left[w[0]];
            return { head: w[1] + ': ' + plural(g.rows.length, 'title') + ' on ' + plural(Object.keys(g.scenes).length, 'scene'), rows: g.rows };
          }));
        }
        return null;
      });
    });
  }
  // The day a note is written, as Stash-Box Sync and Performer Auto-Tag date theirs: this computer's.
  function altToday() {
    var d = new Date(), two = function (x) { return (x < 10 ? '0' : '') + x; };
    return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  }
  var OFF_READ = 'query ATSOffRead($id: ID!) { findScene(id: $id) { id custom_fields } }';
  // A KEEP OFF or a DROP line's write, on the scene read again now, so another writer's note is never lost (H2): the titles kept
  // off as every such line of the scene ticked leaves them, each reason set on its own key, and a title now kept off taken out of
  // the titles where it is listed - one write, and the same from each of the scene's lines, so they agree in any order (H3).
  function offWrite(job, run) {
    return gqlRequest(OFF_READ, { id: job.id }).then(function (d) {
      var sc = (d || {}).findScene;
      if (!sc) throw new Error('the scene is gone');
      var cf = sc.custom_fields || {}, grp = job.grp || {}, on = function (j) { return lineOn(j, job, run.kindOff); };
      var list = altTitlesOf(cf[ALT_OFF_FIELD]), parsed = C.notesOf(cf[NAMES.notes]), notes = parsed.list, touched = false, offNow = {};
      var noteOn = function (key) { return notes.filter(function (x) { return x.key === key; })[0]; };
      // A note is overwritten or taken off only as its line showed it (H4): one written since is left, and said.
      var asShown = function (j, cur) {
        if (cur && cur.note !== (j.noteWas || '')) throw new Error('the annotation on "' + j.off + '" is now "' + cur.note + '", written since this list was read - Rescan to see it first');
      };
      (grp.offs || []).forEach(function (j) {
        if (!on(j)) return;
        var k = j.off.toLowerCase(), key = C.noteKey('-alttitle', j.off), cur = noteOn(key), t = j.reason ? trim(j.reason.value).replace(/\s+/g, ' ') : '';
        if (!list.some(function (x) { return x.toLowerCase() === k; })) list.push(j.off);
        offNow[k] = true;
        if (t && (!cur || cur.note !== t)) { asShown(j, cur); notes = C.noteSet(notes, key, t, altToday()); touched = true; (run.altReasons = run.altReasons || {})[t] = true; }
      });
      // An Update Review line: the note becomes its box's text, taken off where the box is emptied.
      (grp.updates || []).forEach(function (j) {
        if (!on(j)) return;
        var key = C.noteKey('-alttitle', j.off), cur = noteOn(key), t = j.reason ? trim(j.reason.value).replace(/\s+/g, ' ') : '';
        if (t === (cur ? cur.note : '')) return;
        asShown(j, cur);
        notes = C.noteSet(notes, key, t, altToday());
        touched = true;
        if (t) (run.altReasons = run.altReasons || {})[t] = true;
      });
      (grp.drops || []).forEach(function (j) {
        if (!on(j)) return;
        var k = j.off.toLowerCase(), key = C.noteKey('-alttitle', j.off), cur = noteOn(key);
        list = list.filter(function (x) { return x.toLowerCase() !== k; });
        if (cur) { asShown(j, cur); notes = C.noteSet(notes, key, ''); touched = true; }
      });
      var input = { id: job.id }, alts = altTitlesOf(cf[ALT_FIELD]), kept = alts.filter(function (t) { return !hasOwn(offNow, t.toLowerCase()); });
      altInto(input, list, ALT_OFF_FIELD);
      if (kept.length !== alts.length) altInto(input, kept);
      if (touched) {
        var text = C.notesText(notes, parsed.rest);
        if (text) (input.custom_fields.partial = input.custom_fields.partial || {})[NAMES.notes] = text;
        else if (hasOwn(cf, NAMES.notes)) (input.custom_fields.remove = input.custom_fields.remove || []).push(NAMES.notes);
      }
      // What the scene held, for Undo (H5): the field; the notes and the titles only where this write touched them.
      job.before = { off: hasOwn(cf, ALT_OFF_FIELD) ? cf[ALT_OFF_FIELD] : null, notes: touched ? (hasOwn(cf, NAMES.notes) ? cf[NAMES.notes] : null) : undefined,
        alts: kept.length !== alts.length ? cf[ALT_FIELD] : undefined };
      return { query: SCENE_UPDATE, variables: { input: input } };
    });
  }
  function offUndo(job, run, record) {
    var b = job.before || {}, input = { id: job.id };
    if (!record) lockedUndo(run, job, ALT_OFF_FIELD);
    altInto(input, altTitlesOf(b.off), ALT_OFF_FIELD);
    if (b.alts !== undefined) altInto(input, altTitlesOf(b.alts));
    if (b.notes === null) (input.custom_fields.remove = input.custom_fields.remove || []).push(NAMES.notes);
    else if (b.notes !== undefined) (input.custom_fields.partial = input.custom_fields.partial || {})[NAMES.notes] = b.notes;
    return { query: SCENE_UPDATE, variables: { input: input } };
  }
  // Shift on the press that put a reason in its box - a pick from its list, or Enter in it - as Stash-Box Sync notes it.
  var altReasonShift = { on: false, at: 0 };
  function altNoteShift(e) {
    var t = e.target, pick = e.type === 'mousedown' && !!(t && t.closest && t.closest('.gttx-suggest-row'));
    var enter = e.type === 'keydown' && e.key === 'Enter' && !!(t && t.classList && t.classList.contains('ats-reason'));
    if (pick || enter) altReasonShift = { on: !!e.shiftKey, at: Date.now() };
  }
  if (document.addEventListener) { document.addEventListener('mousedown', altNoteShift, true); document.addEventListener('keydown', altNoteShift, true); }
  // A KEEP OFF line ticked: an ADD line left with nothing to add - every title of it kept off - is unticked.
  function altOffTicked(job) {
    var grp = job.grp || {}, offNow = {};
    (grp.offs || []).forEach(function (j) { if (isTicked(j)) offNow[j.off.toLowerCase()] = true; });
    [grp.add, grp.near].forEach(function (a) {
      if (a && !a.inChanges && isTicked(a) && a.add.every(function (t) { return hasOwn(offNow, t.toLowerCase()); })) tickBox(a, false);
    });
  }
  // A reason entered: its line ticked where it is not; then, with Shift, the same reason entered in another KEEP OFF line's box
  // gives every such line shown between them it too - as Performer Auto-Tag's and Stash-Box Sync's Reason boxes.
  function altReasonPicked(job, run) {
    var marks = run.altReasonMarks = run.altReasonMarks || {};
    var shift = altReasonShift.on && Date.now() - altReasonShift.at < 1000, v = trim(job.reason.value), from = marks[job.kind], changed = false;
    altReasonShift = { on: false, at: 0 };
    var open = function (j) { return !!j.reason && !j.inChanges && !j.reason.disabled && !(j.show && run.kindOff[j.show]); };
    // An Update Review line is ticked only where its box differs from the reason the title has.
    var give = function (j) { if (v && !isTicked(j) && !(j.kind === 'alt_update' && v === (j.noteWas || ''))) { tickBox(j, true); if (j.kind === 'alt_off') altOffTicked(j); } changed = true; };
    if (v && open(job) && !isTicked(job)) give(job);
    marks[job.kind] = job;
    if (shift && from && from !== job && from.reason && trim(from.reason.value) === v) {
      var all = run.jobs.filter(function (j) { return j.kind === job.kind; }), a = all.indexOf(from), b = all.indexOf(job);
      if (a >= 0 && b >= 0) all.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(function (j) { if (!open(j)) return; j.reason.value = v; give(j); });
    }
    if (changed) run.syncFooter();
  }
  // The other way, as Stash-Box Sync's `keepClick`: a Shift-click range of these lines' ticks - ᝯㄝₓ Core's, over the boxes of one class -
  // carries the first line's reason to every line it leaves ticked. Core's own clicks along the range come after this one: no anchor.
  function altKeepClick(job, ev, run) {
    if (run.altKeepRanging) return;
    var marks = run.altKeepMarks = run.altKeepMarks || {}, from = marks[job.kind], why = from && from.reason ? trim(from.reason.value) : '';
    marks[job.kind] = job;
    if (!ev || !ev.shiftKey || !from || from === job || !why) return;
    run.altKeepRanging = true;
    setTimeout(function () {
      run.altKeepRanging = false;
      var all = run.jobs.filter(function (j) { return j.kind === job.kind; }), a = all.indexOf(from), b = all.indexOf(job);
      if (a < 0 || b < 0) return;
      all.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(function (j) { if (j !== from && j.reason && isTicked(j) && !j.inChanges) j.reason.value = why; });
      run.syncFooter();
    }, 0);
  }
  // A KEEP OFF line's Reason box, and an Update Review line's. It starts on the note the title has already, else on the note on the scene's Title - most often
  // why a stash-box's title is wrong (the user, 2026-11-22: "the reason would be the same as the one used in the title, so offer that
  // by default if it exist").
  function altReasonBox(job, line, run) {
    var box = line.appendChild(el('input', 'ats-reason text-input')), all = run.altReasons = run.altReasons || {};
    box.type = 'text';
    box.placeholder = 'Reason (optional)';
    box.setAttribute('maxlength', String(C.NOTE_MAX));
    box.value = job.noteWas || job.titleNote || '';
    job.reason = box;
    [job.noteWas, job.titleNote].forEach(function (r) { if (r) all[r] = true; });
    var act = job.kind === 'alt_update' ? '**Update Review**' : '**Keep Off**';
    box.title = '# Why this title is kept off this scene\nWritten with ' + act + ' as an annotation on the scene, in `' + NAMES.notes + '`, where ᝯㄝₓ Annotator shows it. ' +
      'Optional: left empty, the title is kept off all the same.' + (job.noteWas ? '\n\nIts annotation now: "' + C.tipEsc(job.noteWas) + '".'
        : job.titleNote ? '\n\nIt starts on the annotation on this scene\'s Title: "' + C.tipEsc(job.titleNote) + '".' : '') +
      '\n\nA reason entered ticks this line. The same reason entered in another Reason box with Shift held - Shift and a pick from its list, or `Shift+Enter` - ' +
      'gives every one between them it too, each line ticked; emptied at both ends, the reasons between are cleared. The other way too: a Shift-click range of these lines\' ticks ' +
      'gives each line it ticks the first line\'s reason.' +
      '\n---\nThe list under the box: the reasons on the scenes read, and those entered here.';
    // An Update Review line's own button is off while its box holds the reason the title has: nothing to write.
    if (job.kind === 'alt_update') {
      job.idle = function () { return trim(box.value).replace(/\s+/g, ' ') === (job.noteWas || ''); };
      box.addEventListener('input', function () { if (job.now && !job.inChanges) job.now.disabled = job.idle(); });
    }
    box.addEventListener('change', function () { altReasonPicked(job, run); });
    if (job.box) job.box.addEventListener('click', function (ev) { if (job.kind === 'alt_off' && job.box.checked) altOffTicked(job); altKeepClick(job, ev, run); });
    C.suggestBox(box, function (text) {
      var t = trim(text).toLowerCase();
      return Object.keys(all).filter(function (r) { return !t || r.toLowerCase().indexOf(t) !== -1; }).map(function (r) { return { value: r }; });
    }, true, null, null, 50);
  }
  var ALT_TASK = {
    title: 'Collect Alternate Titles',
    goLabel: '[Add]/[Details]/[Remove]: ',
    legend: 'Per scene, an ADD line puts in "' + ALT_FIELD + '" the titles it lacks: those under the alternate titles heading in its details - "Also Known As:" unless ᝯㄝₓ Core\'s setting names another - and a ' +
      'stash-box\'s title in Stash-Box Sync\'s recorded entry where it is not the scene\'s - each without Scene Variants\' postfix, a line ' +
      'ending in a bare number kept as written (the Ends in a Number filter lists them, in the highlight color). A title nearly the ' +
      'same as the scene\'s title or another - but for letter case, spacing, punctuation or a number\'s leading zeros - is on an ADD line ' +
      'of its own, unticked, saying which; one nearly its title without the "Scene" part - the release\'s name, the scene missing - is not offered. A DETAILS line takes the block out of the details - the text before and after it stays - and ' +
      'puts its titles in the field in the same write, ticked unless one of them is on an unticked line; red is what leaves the details. ' +
      'The titles not offered are in the log, folded, each with why. A REMOVE line takes off a title that says nothing, a line per why: ' +
      'its title without the "Scene" part - never added, as the scene\'s own title is not - ticked; the scene\'s own title and a repeat ' +
      'of another, in any letter case, unticked. A KEEP OFF line, unticked, keeps one offered title off the scene for good - written to "' + ALT_OFF_FIELD +
      '", its reason an annotation where one is entered - and takes it out of the titles where it is listed; Reviewed, in Show, lists the titles kept off, to drop. Apply N Changes writes the ' +
      'ticked lines; Undo puts the details and the titles back, the field locked or not.',
    nothing: 'No title to collect: no details block, no recorded stash-box title the field lacks, and no redundant title.',
    scanNoun: 'scene',
    planNoun: 'to change',
    leaseLabel: 'Alternate titles',
    undoTip: '# Put back the details and the alternate titles of every scene this dialog wrote\nThe field locked or not.\n\n' +
      'Only what it wrote, and only while it stays open.',
    verb: 'updated',
    begin: altBegin,
    prepare: function () { return null; },
    nowLabel: function (job) { return job.kind === 'alt_off' ? 'Keep Off' : job.kind === 'alt_update' ? 'Update Review' : job.kind === 'alt_drop' ? (job.stale ? 'Drop Stale Review' : 'Drop Review') : job.details ? 'Take Out' : job.clean ? 'Remove' : 'Add'; },
    lineExtra: function (job, line, run) {
      // A by-hand line's box in a class of its own: ᝯㄝₓ Core's Shift-click range ticks the boxes of one class, so a range of ADD lines
      // never ticks a KEEP OFF line between them, and a range of KEEP OFF lines only those.
      if (job.byHand && job.box) job.box.className = 'ats-cand-box ats-cand-' + job.kind.slice(4);
      if (job.kind === 'alt_off' || job.kind === 'alt_update') altReasonBox(job, line, run);
    },
    nowTip: function (job) {
      if (job.kind === 'alt_off') {
        return '# Keep this title off this scene, now\nIt goes into `' + ALT_OFF_FIELD + '`, with the reason in its box as an annotation where one is entered: Collect Alternate ' +
          'Titles never offers it here again, and Stash-Box Sync and Scene Variants never add it. Where it is in the scene\'s titles, it comes off them.\nThe same as **Apply N Changes**, for this line alone.';
      }
      if (job.kind === 'alt_update') {
        return '# Write the Reason box as the reason this title is kept off, now\nThe annotation in `' + NAMES.notes + '` becomes the box\'s text, dated today; emptied, the annotation is taken off and the title stays kept off. ' +
          'Off while the box holds the reason it has.\nThe same as **Apply N Changes**, for this line alone.';
      }
      if (job.kind === 'alt_drop') {
        return '# Take this title off `' + ALT_OFF_FIELD + '`, now\n' + (job.stale ? 'It is ' + (job.stale === 'own' ? 'the scene\'s own title now' : 'in the scene\'s titles all the same') + ', so there is nothing left to keep off.'
          : 'It is offered again at the next scan, to decide afresh.') + (job.noteWas ? ' Its reason, "' + C.tipEsc(job.noteWas) + '", goes with it; Undo History keeps it.' : '') +
          '\nThe same as **Apply N Changes**, for this line alone.';
      }
      return (job.details ? '# Take the block out of this scene\'s details now, its titles put in the field' : job.clean ? '# Take these titles off now' :
        '# Put these titles in the field now') +
        '\nThe same as **Apply N Changes**, for this line alone.';
    },
    kinds: [{ key: 'add', label: 'Add', tip: '# Titles to put in the field' },
      { key: 'number', label: 'Ends in a Number', tip: '# Titles to put in the field, one ending in a bare number\nKept as written; review it.' },
      { key: 'entry', label: 'From a Stash-Box', tip: '# Titles to put in the field, one a stash-box\'s recorded title' },
      { key: 'near', label: 'Nearly the Same', tip: '# Titles nearly the same as the scene\'s title or another\nBut for letter case, spacing, ' +
        'punctuation or a number\'s leading zeros - offered unticked.' },
      // The titles kept off: by hand alone - Select All never ticks one.
      { key: 'off', label: 'Keep Off', tip: '# A title offered, to keep off its scene for good\nOffered unticked, with a Reason box.' },
      { key: 'stale', label: 'Stale Reviews', tip: '# Titles kept off with nothing left to keep off\nIn the scene\'s titles all the same, or its own title now. **Drop Stale Review** is ticked to start.' },
      { key: 'reviewed', label: 'Reviewed', tip: '# Titles kept off their scenes\nEach on two lines: **Drop Review** to have it offered again, and **Update Review** with its reason to change. Unticked to start.' },
      { key: 'details', label: 'Details', tip: '# An alternate titles block to take out of the details\nThe heading ᝯㄝₓ Core\'s Alternate Titles Heading in Details names - "Also Known As:" unless changed - and the titles under it, which are put in the field.' }]
      .concat(ALT_CAUSES.map(function (c) { return { key: c.key, label: c.label, tip: c.tip }; })),
    kindOf: function (job) { return job.kind === 'alt_off' ? 'off' : job.kind === 'alt_update' ? 'reviewed' : job.kind === 'alt_drop' ? (job.stale ? 'stale' : 'reviewed') : job.details ? 'details' : job.clean ? job.cause : job.near ? 'near' : job.number.length ? 'number' : job.entry.length ? 'entry' : 'add'; },
    jobParts: function (job) {
      if (job.kind === 'alt_off') {
        var op = [{ text: '  ' }, { text: '"' + job.off + '"', cls: 'ats-del' }, { text: job.from ? ' (' + job.from + '\'s recorded title)' : ' (in the details)' }];
        return { head: '[OFF]     ', cls: 'ats-op-del', tail: op.map(function (p) { return p.text; }).join(''), tailParts: op };
      }
      if (job.kind === 'alt_update') {
        var up = [{ text: '  Reviewed - ' }, { text: '"' + job.off + '"', cls: 'ats-del' }, { text: ' kept off, its reason:' }];
        return { head: '[UPDATE]  ', cls: 'ats-op-set', tail: up.map(function (p) { return p.text; }).join(''), tailParts: up };
      }
      if (job.kind === 'alt_drop') {
        var dp = [{ text: '  ' + (job.stale ? 'Stale review - ' : 'Reviewed - ') }, { text: '"' + job.off + '"', cls: 'ats-del' },
          { text: ' kept off' + (job.stale === 'own' ? ', and the scene\'s own title now' : job.stale ? ', and in its titles all the same'
            : job.from ? ', from ' + (job.from === 'the details' ? job.from : job.from + '\'s recorded title') : '; nothing offers it now') + (job.noteWas ? ' - Reason: "' + job.noteWas + '"' : '') }];
        return { head: '[DROP]    ', cls: 'ats-op-set', tail: dp.map(function (p) { return p.text; }).join(''), tailParts: dp };
      }
      if (job.details) {
        // No diff where nothing is left to compare (the details were the block alone) or past its cap: what leaves in red, then
        // what stays (the user, 2026-11-09: "'[DETAILS] ... Details: ' the rest is missing").
        var ops = job.rest ? valueDiffOps(job.old, job.rest) : null;
        var whole = [[job.old, 'ats-del']].concat(job.rest ? [['  ->  ', null], [job.rest, 'ats-add']] : [[' - nothing else in the details', null]]);
        return { head: '[DETAILS] ', cls: 'ats-op-set', tail: '  ' + job.old + ' -> ' + (job.rest || '(empty)'),
          tailParts: [{ text: '  Details: ' }].concat((ops ? valueDiffParts(ops) : whole).map(function (p) { return { text: p[0], cls: p[1] }; })) };
      }
      var parts = [{ text: '  ' }];
      if (job.clean) {
        job.gone.forEach(function (g, i) {
          if (i) parts.push({ text: ', ' });
          parts.push({ text: '"' + g.t + '"', cls: 'ats-del' });
          parts.push({ text: ' (' + g.why + ')' });
        });
        return { head: '[REMOVE]  ', cls: 'ats-op-del', tail: parts.map(function (p) { return p.text; }).join(''), tailParts: parts };
      }
      // Each title once, where it came from beside it (the user, 2026-11-09: "Why the alt-title is repeated twice on a [Add] line?").
      var from = {};
      job.entry.forEach(function (e) { if (!hasOwn(from, e.title)) from[e.title] = e.box; });
      job.add.forEach(function (t, i) {
        if (i) parts.push({ text: ', ' });
        parts.push({ text: '"' + t + '"', cls: BARE_NUMBER.test(t) ? 'ats-alt-num' : 'ats-add' });
        if (hasOwn(from, t)) parts.push({ text: ' (' + from[t] + '\'s recorded title)' });
        if (job.like && hasOwn(job.like, t)) parts.push({ text: ' (nearly "' + job.like[t] + '")' });
      });
      return { head: '[ADD]     ', cls: 'ats-op-add', tail: parts.map(function (p) { return p.text; }).join(''), tailParts: parts };
    },
    writeInput: function (job, run) {
      if (job.kind === 'alt_off' || job.kind === 'alt_drop' || job.kind === 'alt_update') return offWrite(job, run);
      var input = { id: job.id };
      // The list from what the scene's lines have ticked (`altListOf`), so its ADD, DETAILS and REMOVE writes agree.
      altInto(input, job.grp ? altListOf(job.grp, job, run && run.kindOff) : altTitlesOf(job.value));
      if (job.details) input.details = job.rest;
      return { query: SCENE_UPDATE, variables: { input: input } };
    },
    // `record`: the inverse Undo History keeps, built at Apply N Changes - no undo yet, so nothing to say.
    undoInput: function (job, run, record) {
      if (job.kind === 'alt_off' || job.kind === 'alt_drop' || job.kind === 'alt_update') return offUndo(job, run, record);
      var input = { id: job.id };
      if (!record) lockedUndo(run, job, ALT_FIELD);
      if (job.details) input.details = job.old;
      altInto(input, altTitlesOf(job.had));
      return { query: SCENE_UPDATE, variables: { input: input } };
    },
  };
  // Defined after the task list was made: added to it, the one array its readers hold.
  TASK_BY_NAME[ALT_TASK_NAME] = ALT_TASK;
  TASKS.push(ALT_TASK_NAME);

  // ── Alternate studios ─────────────────────────────────────────────────────
  //
  // The studios a scene was also released by (the user, 2026-11-08: "studios gobble up others, some titles are sold to other
  // studios, republished ... useful to keep track of multiple alternate studio"; 2026-11-09: "Go ahead with phase 1"): one per
  // line, `Name [id]` - the id names the studio, the name keeps the line readable in Stash; Stash's own filter finds a studio's
  // scenes by INCLUDES "[12]", the bracket keeping 12 from 123. Stash's studio stays the scene's own. A line with no id, typed by
  // hand, is kept as written and never followed. Edited, saved and passed through a lock as the alternate titles are.
  var ALTS_TASK_NAME = 'Collect Alternate Studios...';
  var ALTS_DESCRIPTION = 'Other studios this scene was also released by - one that took over, bought or republished it - one per ' +
    'line as "Name [id]": the id names the studio, the name keeps the line readable. The scene\'s own studio stays Stash\'s.\n\n' +
    'Written by ' + PLUGIN_NAME + ' (ATS): its list under Studio in the Edit tab, saved with Save, and its Collect Alternate Studios ' +
    'task. Shown in a box when you hover the studio on a scene\'s page. ᝯㄝₓ Scene Variants\' Synchronize and Propagate carry it ' +
    'between variants. Find a studio\'s scenes with this field including "[id]".';
  function altsId(line) { var m = /\[(\d+)\]$/.exec(trim(line)); return m ? m[1] : ''; }
  function altsName(line) { return trim(String(line).replace(/\s*\[\d+\]$/, '')); }
  function altsLine(name, id) { return trim(name) + ' [' + id + ']'; }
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
  // Stash's scene list filtered to the scenes holding studio `id` as an alternate, as Stash writes such an address
  // (`getEncodedParams`, as Stash-Box Sync's Tagger link): the criterion's braces as brackets, none inside its strings.
  function altsStudioUrl(id) {
    var c = JSON.stringify({ type: 'custom_fields', value: [{ field: ALTS_FIELD, modifier: 'INCLUDES', value: ['[' + id + ']'] }] })
      .replace(/[{}]/g, function (b) { return b === '{' ? '(' : ')'; });
    return '/scenes?c=' + encodeURI(c).replace(/[?#&;=+]/g, function (x) { return encodeURIComponent(x); });
  }

  // What a scene offers: `{ have, add, why, gone }` - the studios it lacks, each with where it was found, and the lines whose id no
  // studio has now. `siblings`: its variants; `byId`, `byKey`: this library's studios by id and by lowercased name or alias. A
  // stash-box's recorded studio counts only where it names one studio here: by the box studio's own id where the record keeps it
  // (`studioSid`, which Stash-Box Sync writes with a record) and one studio here links to it (`bySid`), else by name or alias.
  function altsPlanOf(sc, siblings, byId, byKey, bySid) {
    var cf = sc.custom_fields || {}, have = altsOf(cf[ALTS_FIELD]), own = sc.studio ? String(sc.studio.id) : '', add = [], why = [];
    var offer = function (st, from) {
      var line = altsLine(st.name, st.id);
      if (String(st.id) === own || altsHas(have, line) || altsHas(add, line)) return;
      add.push(line);
      why.push(from);
    };
    (siblings || []).forEach(function (o) {
      if (o.studio) offer(byId[String(o.studio.id)] || o.studio, 'its variant ' + (o.title ? '"' + o.title + '"' : entityText('Scene', '', entityFile(o))) + ' [' + o.id + ']');
    });
    var map = {};
    try { map = JSON.parse(cf[SBS_ENTRY_FIELD] || '{}') || {}; } catch (e) { map = {}; }
    Object.keys(map).forEach(function (b) {
      var r = map[b] && typeof map[b] === 'object' ? map[b] : {}, n = trim(String(r.studio || '')), sid = trim(String(r.studioSid || '')).toLowerCase();
      var hits = sid && (bySid || {})[sid] ? bySid[sid] : n ? byKey[n.toLowerCase()] || [] : [];
      if (hits.length === 1) offer(hits[0], b + '\'s recorded studio "' + n + '"');
    });
    var gone = have.filter(function (l) { var i = altsId(l); return i && !hasOwn(byId, i); });
    return { have: have, add: add, why: why, gone: gone };
  }
  var ALTS_SCAN_QUERY = 'query ATSAltStudiosScan($f: String!, $e: String!) { alts: findScenes(scene_filter: { custom_fields: [{ field: $f, value: [], ' +
    'modifier: NOT_NULL }] }, filter: { per_page: -1 }) { scenes { id title files { basename } studio { id name } custom_fields } } entry: findScenes(scene_filter: ' +
    '{ custom_fields: [{ field: $e, value: [], modifier: NOT_NULL }] }, filter: { per_page: -1 }) { scenes { id title files { basename } studio { id name } custom_fields } } ' +
    'studios: findStudios(filter: { per_page: -1 }) { studios { id name aliases stash_ids { stash_id } } } }';
  function altsBegin(run) {
    return fieldLocks().then(function (locks) {
      run.locks = locks;
      run.msg('INFO', 'Reading every variant set, the scenes holding "' + ALTS_FIELD + '" or a recorded stash-box entry, and the studios, ' +
        'for the studios each scene lacks.');
      return Promise.all([variantSets(run), gqlRequest(ALTS_SCAN_QUERY, { f: ALTS_FIELD, e: SBS_ENTRY_FIELD })]).then(function (r) {
        var sets = r[0], d = r[1] || {}, byId = {}, byKey = {}, bySid = {}, scenes = {}, siblings = {}, members = [];
        if (!sets) run.msg('INFO', SVR_NAME + ' is not on this page, or older than ' + SVR_API_MIN + ': a variant\'s studio is not offered.');
        (((d.studios || {}).studios) || []).forEach(function (st) {
          byId[String(st.id)] = st;
          (st.stash_ids || []).forEach(function (x) { var k = String(x.stash_id || '').toLowerCase(); if (k && (bySid[k] = bySid[k] || []).indexOf(st) === -1) bySid[k].push(st); });
          [st.name].concat(st.aliases || []).forEach(function (n) {
            var k = trim(String(n == null ? '' : n)).toLowerCase();
            if (k && (byKey[k] = byKey[k] || []).indexOf(st) === -1) byKey[k].push(st);
          });
        });
        (sets || []).forEach(function (set) {
          set.forEach(function (sc) { members.push(sc); siblings[String(sc.id)] = set.filter(function (o) { return o !== sc; }); });
        });
        members.concat(((d.alts || {}).scenes) || [], ((d.entry || {}).scenes) || []).forEach(function (sc) {
          if (!hasOwn(scenes, String(sc.id))) scenes[String(sc.id)] = sc;
        });
        var n = { add: 0, studios: 0, gone: 0 };
        Object.keys(scenes).sort(function (a, b) { return Number(a) - Number(b); }).forEach(function (id) {
          var sc = scenes[id], plan = altsPlanOf(sc, siblings[id], byId, byKey, bySid), name = sceneName(sc), had = (sc.custom_fields || {})[ALTS_FIELD];
          var addJob = null;
          if (plan.add.length) {
            addJob = { id: id, title: name, file: fileOf(sc), kind: 'alts_add', have: plan.have, add: plan.add, why: plan.why, had: had == null ? null : had };
            run.jobs.push(addJob);
            run.jobLine(addJob);
            n.add++; n.studios += plan.add.length;
          }
          if (plan.gone.length) {
            var gj = { id: id, title: name, file: fileOf(sc), kind: 'alts_gone', have: plan.have, gone: plan.gone, had: had == null ? null : had, pair: addJob };
            if (addJob) addJob.pair = gj;
            run.jobs.push(gj);
            run.jobLine(gj);
            tickBox(gj, false);
            n.gone++;
          }
        });
        run.syncFooter();
        run.msg('INFO', plural(n.studios, 'studio') + ' to add on ' + plural(n.add, 'scene') + '; ' + plural(n.gone, 'scene') +
          ' holding a studio no longer here, its REMOVE line unticked.');
        return null;
      });
    });
  }
  // The field as this line leaves it: its own change, and its pair's where that line counts (`lineOn`: written already, or ticked
  // and shown), so the two writes agree - a pair past the lines drawn read by its kept tick (`isTicked`), never as unticked (review
  // 2026-11-10).
  function altsAfter(job, off) {
    var add = job.kind === 'alts_add' ? job : job.pair, rm = job.kind === 'alts_gone' ? job : job.pair;
    var useAdd = lineOn(add, job, off), useRm = lineOn(rm, job, off);
    return job.have.filter(function (l) { return !(useRm && rm.gone.indexOf(l) !== -1); }).concat(useAdd ? add.add : []);
  }
  var ALTS_TASK = {
    title: 'Collect Alternate Studios',
    goLabel: '[Add]/[Remove]: ',
    legend: 'Per scene, an ADD line puts in "' + ALTS_FIELD + '" the studios it lacks: each of its variants\' studios, and a stash-box\'s ' +
      'studio in Stash-Box Sync\'s recorded entry where it names one studio here, by its name or an alias - never the scene\'s own. A ' +
      'REMOVE line, unticked, takes off a line whose studio is no longer here - deleted or merged since. Apply N Changes writes the ticked lines; ' +
      'Undo puts the field back, locked or not.',
    nothing: 'No studio to collect: no variant released by another studio, no recorded stash-box studio the field lacks, and no line ' +
      'naming a studio no longer here.',
    scanNoun: 'scene',
    planNoun: 'to change',
    leaseLabel: 'Alternate studios',
    undoTip: '# Put back the alternate studios of every scene this dialog wrote\nOnly what it wrote, and only while it stays open.',
    verb: 'updated',
    begin: altsBegin,
    prepare: function () { return null; },
    nowLabel: function (job) { return job.kind === 'alts_gone' ? 'Remove' : 'Add'; },
    nowTip: function (job) {
      return (job.kind === 'alts_gone' ? '# Take these lines off the field now' : '# Put these studios in the field now') + '\nThe same as **Apply N Changes**, for this line alone.';
    },
    kinds: [{ key: 'add', label: 'Add', tip: '# Studios to put in the field' },
      { key: 'gone', label: 'No Longer Here', tip: '# Lines naming a studio deleted or merged since, to take off' }],
    kindOf: function (job) { return job.kind === 'alts_gone' ? 'gone' : 'add'; },
    jobParts: function (job) {
      var parts = [{ text: '  ' }];
      if (job.kind === 'alts_gone') {
        job.gone.forEach(function (l, i) { if (i) parts.push({ text: ', ' }); parts.push({ text: '"' + l + '"', cls: 'ats-del' }); });
        parts.push({ text: ' - no studio has ' + (job.gone.length === 1 ? 'this id' : 'these ids') + ' now' });
        return { head: '[REMOVE]  ', cls: 'ats-op-del', tail: parts.map(function (p) { return p.text; }).join(''), tailParts: parts };
      }
      job.add.forEach(function (l, i) {
        if (i) parts.push({ text: ', ' });
        parts.push({ text: '"' + l + '"', cls: 'ats-add' });
        parts.push({ text: ' (' + job.why[i] + ')' });
      });
      return { head: '[ADD]     ', cls: 'ats-op-add', tail: parts.map(function (p) { return p.text; }).join(''), tailParts: parts };
    },
    writeInput: function (job, run) { return { query: SCENE_UPDATE, variables: { input: altInto({ id: job.id }, altsAfter(job, run && run.kindOff), ALTS_FIELD) } }; },
    undoInput: function (job, run, record) {
      if (!record) lockedUndo(run, job, ALTS_FIELD);
      return { query: SCENE_UPDATE, variables: { input: altInto({ id: job.id }, altsOf(job.had), ALTS_FIELD) } };
    },
  };
  TASK_BY_NAME[ALTS_TASK_NAME] = ALTS_TASK;
  TASKS.push(ALTS_TASK_NAME);

  // The list under Studio in the Edit tab of the scene open: `{ id, loaded, list, gone, note }`, as the titles' list - a line whose
  // studio is no longer here in the Bad Result color, saying so, never followed.
  var _alts = null;
  function altsDiffers(a) { return !!a && !!a.list && (a.list.join('\n') !== a.loaded.join('\n') || !!trim(a.pending || '')); }
  // The studio a box's text names - a line picked ("Name [id]") by its id, a name typed whole by an exact match: resolves `{ line, note }`,
  // its line as the studio is named now, or why it cannot go on the list.
  function altsFind(a, t) {
    var sid = altsId(t);
    var q = sid ? gqlRequest('query ATSAltStudioId($id: ID!) { findStudio(id: $id) { id name } }', { id: sid }).then(function (d) {
      return { findStudios: { studios: d && d.findStudio ? [d.findStudio] : [] } };
    })
      : gqlRequest('query ATSAltStudioName($n: String!) { findStudios(studio_filter: { name: { value: $n, modifier: EQUALS } }, filter: { per_page: 2 }) ' +
        '{ studios { id name } } }', { n: t });
    return q.then(function (d) {
      var hits = ((((d || {}).findStudios) || {}).studios) || [];
      if (hits.length !== 1) {
        return { line: '', note: sid ? 'No studio has the id ' + sid + '.' : hits.length ? 'More than one studio is named "' + t + '": pick one from the list as you type.'
          : 'No studio here is named "' + t + '": pick one from the list as you type.' };
      }
      var line = altsLine(hits[0].name, hits[0].id);
      return { line: line, note: String(hits[0].id) === a.own ? '"' + line + '" is the scene\'s studio: a studio is never on its own list.'
        : altsHas(a.list, line) ? '"' + line + '" is on the list already.' : '' };
    });
  }
  function altsEditorTick() {
    var at = /^\/scenes\/(\d+)(?:\/|$)/.exec(window.location.pathname);
    var form = at && document.getElementById('scene-edit-details');
    var anchor = form && form.querySelector('.form-group[data-field="studio_id"]');
    if (!anchor) { if (_alts && (!at || _alts.id !== at[1])) _alts = null; return; }
    var id = at[1];
    if (!_alts || _alts.id !== id) {
      // A queue's next scene keeps Stash's form, and ours in it (`ScenePage` is not keyed by the scene): the last scene's list goes now.
      if (_alts && _alts.node && _alts.node.parentNode) _alts.node.parentNode.removeChild(_alts.node);
      _alts = { id: id, loaded: null, list: null, gone: {}, note: '', own: '' };
      var mine = _alts;
      sceneRead(id).then(function (sc) {
        var cf = sc.cf;
        mine.own = sc.studioId;
        var list = altsOf(cf[ALTS_FIELD]), ids = list.map(altsId).filter(Boolean);
        // Each id asked apart: Stash refuses a whole `findStudios(ids:)` when one of them has no studio (`pkg/sqlite/studio.go`, FindMany,
        // "studio with id N not found" - seen live 2026-11-09), while `findStudio(id:)` answers null for it.
        return (ids.length ? gqlRequest('query ATSAltStudiosHere { ' + ids.map(function (x, i) { return 's' + i + ': findStudio(id: "' + x + '") { id }'; }).join(' ') + ' }', null)
          : Promise.resolve(null)).then(function (d) {
          if (_alts !== mine) return;
          var here = {};
          Object.keys(d || {}).forEach(function (k) { if (d[k] && d[k].id != null) here[String(d[k].id)] = true; });
          ids.forEach(function (x) { if (!here[x]) mine.gone[x] = true; });
          mine.loaded = list.slice();
          mine.list = list.slice();
          altsDraw(mine);
        });
      }).then(null, function (e) { console.error('[ats] could not read the alternate studios of scene ' + id, e); });
      return;
    }
    if (!_alts.list) return;
    if (!_alts.node || !_alts.node.isConnected) altsDraw(_alts);
    hideRawField(form, ALTS_FIELD);
    saveTick(form);
  }
  // The rows of the studio box's list: every studio by name with the box empty, the ones Stash's studio search finds as you type - as
  // many as Stash's own Studio box shows, its "max options shown" (`configuration.ui.maxOptionsShown`, 200 unless set:
  // `ui/v2.5/src/components/Studios/StudioSelect.tsx`). The scene's own studio and those listed already are left out.
  var _altsShown = null;
  function altsShown() {
    if (!_altsShown) {
      _altsShown = gqlRequest('query ATSShown { configuration { ui } }', null).then(function (d) {
        var n = Number(((((d || {}).configuration) || {}).ui || {}).maxOptionsShown);
        return n > 0 ? n : 200;
      }, function () { _altsShown = null; return 200; });
    }
    return _altsShown;
  }
  function altsRows(text, a) {
    return altsShown().then(function (n) {
      return gqlRequest('query ATSAltStudiosFind($q: String!, $n: Int!) { findStudios(filter: { q: $q, per_page: $n, sort: "name", direction: ASC }) ' +
        '{ studios { id name } } }', { q: text, n: n });
    }).then(function (d) {
      var listed = {};
      a.list.forEach(function (l) { var x = altsId(l); if (x) listed[x] = true; });
      return ((((d || {}).findStudios) || {}).studios || []).filter(function (st) { var x = String(st.id); return x !== a.own && !listed[x]; })
        .map(function (st) { return { value: altsLine(st.name, st.id), tip: 'Add "' + st.name + '" to the list - written when you press Save.' }; });
    });
  }
  // Stash's Studio box on a scene's Edit tab, read as it renders through PluginApi: its own `onSelect` - what the form keeps the
  // studio by - and the studio it shows, as Performer Auto-Tag reads the Tags box. Installed at load: a patch reaches only the
  // renders after it.
  var _studioBox = null;
  function installStudioPatch() {
    var api = window.PluginApi;
    if (!api || !api.patch || typeof api.patch.before !== 'function') return false;
    try {
      api.patch.before('StudioSelect', function (props) {
        var at = /^\/scenes\/(\d+)(?:\/|$)/.exec(window.location.pathname);
        if (at && props && !props.isMulti && typeof props.onSelect === 'function') _studioBox = { sceneId: at[1], props: props };
        return [props];
      });
      return true;
    } catch (e) {
      console.warn('[ats] Stash\'s Studio box could not be read, so a studio row\'s swap cannot set it:', e);
      return false;
    }
  }
  if (!installStudioPatch() && window.addEventListener) window.addEventListener('load', function () { installStudioPatch(); });
  // ⇆ on a studio row (the user, 2026-11-09: "Add the swap to the studio rows too"): the alternate studio set in Stash's Studio box
  // through the box's own `onSelect`, as picking it there would, and the scene's studio, as "Name [id]", put in its place on the
  // list - or the row taken off where the scene had none or the list holds it already. Nothing is written until Save, whose fold
  // then takes nothing off: the studio set is no longer listed. Resolves to whether it swapped.
  function altsSwap(a, i) {
    var line = a.list[i], sid = altsId(line), box = _studioBox;
    if (!sid || a.gone[sid]) return Promise.resolve(false);
    if (!box || box.sceneId !== String(a.id)) {
      a.note = 'Stash\'s Studio box was not reached, so the studio cannot be swapped: reload the page and try again.';
      altsDraw(a);
      return Promise.resolve(false);
    }
    return gqlRequest('query ATSAltStudioSwap($id: ID!) { findStudio(id: $id) { id name aliases image_path } }', { id: sid }).then(function (d) {
      var st = d && d.findStudio;
      if (a.list[i] !== line) return false;   // the list moved on while the studio was read
      if (!st) { a.gone[sid] = true; altsDraw(a); return false; }
      var cur = ((box.props.values || [])[0]) || null, back = cur && cur.id != null ? altsLine(cur.name, cur.id) : '';
      var held = !!back && a.list.some(function (x, j) { return j !== i && altsId(x) === String(cur.id); });
      if (back && !held) a.list[i] = back; else a.list.splice(i, 1);
      a.note = '';
      box.props.onSelect([st]);
      altsDraw(a);
      var field = document.querySelector('#scene-edit-details .form-group[data-field="studio_id"]');
      var ctl = field && (field.querySelector('.react-select__control') || field);
      if (ctl) C.updated(ctl);
      var rows = a.node ? a.node.querySelectorAll('.ats-alt-text') : [];
      if (back && !held && rows[i]) C.updated(rows[i]);
      return true;
    }, function (e) { a.note = 'The studio could not be read: ' + (e && e.message ? e.message : e); altsDraw(a); return false; });
  }
  function altsDraw(a) {
    var form = document.getElementById('scene-edit-details');
    var anchor = form && form.querySelector('.form-group[data-field="studio_id"]');
    if (!anchor) return;
    injectStyle();
    if (a.node && a.node.parentNode) a.node.parentNode.removeChild(a.node);
    // One list in the form, whatever drew another (review 2026-11-10).
    Array.prototype.forEach.call(form.querySelectorAll('[data-field="ats-alternate-studios"]'), function (n) { n.parentNode.removeChild(n); });
    var group = el('div', anchor.className + ' ats-alt');
    group.setAttribute('data-field', 'ats-alternate-studios');
    var tl = anchor.firstElementChild, tv = anchor.lastElementChild;
    var label = group.appendChild(el(tl && tl.tagName === 'LABEL' ? 'label' : 'div', tl ? tl.className : '', 'Alternate Studios'));
    label.title = '# Other studios this scene was also released by - one that took over, bought or republished it\n' +
      'Kept in `' + ALTS_FIELD + '`. Each change is written when you press **Save**; leaving the tab or page without saving drops it, ' +
      'as the form\'s own edits.';
    var col = group.appendChild(el('div', tv && tv !== tl ? tv.className : ''));
    a.list.forEach(function (line, i) {
      var row = col.appendChild(el('div', 'ats-alt-row')), sid = altsId(line), gone = !!(sid && a.gone[sid]);
      var name = row.appendChild(el(sid && !gone ? 'a' : 'span', 'ats-alt-text' + (gone ? ' ats-alts-gone' : ''), line + (gone ? ' - no longer here' : '')));
      // Where Core's link setting opens a link, as every name in these dialogs (the user, 2026-11-10: "When selecting an Alt-Studio, it
      // opens in the same tab").
      if (sid && !gone) { name.href = '/studios/' + sid; name.target = linkTarget(); name.rel = 'noopener noreferrer'; }
      name.title = gone ? '# No studio has the id `' + sid + '` now\nDeleted or merged since. Take it off with the bin, or keep it as a note.'
        : sid ? 'Open this studio.' : '# A line with no id, typed by hand\nKept as written, never followed.';
      var swap = row.appendChild(button('\u21C6', 'ats-alt-swap'));
      swap.disabled = !sid || gone;
      swap.title = !sid ? '# A line with no id names no studio to set, so there is nothing to swap with'
        : gone ? '# No studio has the id `' + sid + '` now, so there is nothing to swap with'
          : '# Swap with the studio\n"' + C.tipEsc(altsName(line)) + '" becomes the scene\'s studio in the **Studio** box, and the studio it has takes its ' +
            'place on this list.\n---\nWritten when you press **Save**.';
      swap.setAttribute('aria-label', 'Make "' + altsName(line) + '" the studio');
      swap.addEventListener('click', function (ev) { ev.preventDefault(); if (!swap.disabled) altsSwap(a, i); });
      var bin = row.appendChild(binButton());
      bin.title = '# Take "' + C.tipEsc(line) + '" off the list\n---\nWritten when you press **Save**.';
      bin.setAttribute('aria-label', 'Remove "' + line + '"');
      bin.addEventListener('click', function (ev) { ev.preventDefault(); a.list.splice(i, 1); a.note = ''; altsDraw(a); });
    });
    var add = col.appendChild(el('div', 'ats-alt-row ats-alt-add'));
    var box = add.appendChild(el('input', 'form-control text-input ats-alt-input'));
    box.type = 'text';
    box.placeholder = 'A studio\'s name - pick it from the list';
    box.setAttribute('aria-label', 'Add an alternate studio');
    box.value = a.pending || '';
    box.title = '# Another studio of this scene\nPicked from the list, it joins this one; a name typed whole joins it with Enter or **Save**.\n---\nWritten when you press **Save**.';
    // Typed and not yet on the list: an edit all the same (`altsDiffers`), so Save turns on and takes it (`altsBeforeSave`). No button
    // adds it, as none adds a title (the user, 2026-11-20: "the [+] could be removed").
    box.addEventListener('input', function () { a.pending = box.value; var f = document.getElementById('scene-edit-details'); if (f) saveTick(f); });
    // The list under the box (the user, 2026-11-09: "Why don't we get a pulldown with all the studios when nothing entered yet"):
    // bound before this box's own Enter, so a row picked with Enter is the list's key, not a second add.
    C.suggestBox(box, function (text) { return altsRows(text, a); }, true, null, null, Infinity);   // as many rows as `altsRows` gives
    // A line picked ("Name [id]") is checked by its id, a name typed whole by an exact match; the studio's name as it is now goes in.
    var put = function (ev) {
      if (ev) ev.preventDefault();
      var t = trim(box.value);
      if (!t) return;
      altsFind(a, t).then(function (r) {
        a.note = r.note;
        if (!r.note) a.list.push(r.line);
        a.pending = r.note ? t : '';
        altsDraw(a);
        var again = a.node && a.node.querySelector('.ats-alt-input');
        if (again) again.focus();
      }, function (e) { a.note = 'The studios could not be read: ' + (e && e.message ? e.message : e); altsDraw(a); });
    };
    // A row picked - clicked, or Enter on it - puts "Name [id]" in the box, and that adds it.
    box.addEventListener('input', function () { if (altsId(box.value)) put(); });
    // Enter adds the studio; it never submits Stash's form. Enter on a row of the list is the list's.
    box.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.stopPropagation(); if (!ev.defaultPrevented) put(ev); else ev.preventDefault(); } });
    if (a.note) col.appendChild(el('div', 'ats-alt-note', a.note));
    if (altsDiffers(a)) col.appendChild(el('div', 'ats-alt-note', 'Changed - Save writes the list.'));
    anchor.parentNode.insertBefore(group, anchor.nextSibling);
    a.node = group;
  }
  // On Stash's own save: the list folded in, the stored one where the Edit tab held none - the form's copy may be older.
  function altsBeforeSave(before, input, args) {
    var id = String(input.id), stored = altsOf(((before && before.custom_fields) || {})[ALTS_FIELD]);
    // The add box's text, typed or picked and never added: found as Enter finds it and on the list with this save; one that cannot go on
    // it stays in the box, the reason under it.
    var mine = _alts && _alts.id === id && _alts.list ? _alts : null, typed = mine ? trim(mine.pending || '') : '';
    if (typed) {
      return altsFind(mine, typed).then(function (r) {
        if (r.note) mine.note = r.note; else { mine.list.push(r.line); mine.pending = ''; }
      }, function () { /* unread: left in the box */ }).then(function () {
        var was = mine.pending;
        mine.pending = '';
        return altsBeforeSave(before, input, args).then(function (out) { mine.pending = was; if (was) altsDraw(mine); return out; });
      });
    }
    var list = _alts && _alts.id === id && _alts.list ? _alts.list.slice() : stored.slice();
    // The studio this save sets is never on its own list, as a title is not (the user, 2026-11-09: "2. Yes"): the lines naming it by
    // id taken off in that same save. A save with no studio in it - a rating - leaves the list; a line typed with no id is a note.
    if (hasOwn(input, 'studio_id') && input.studio_id != null && String(input.studio_id) !== '') {
      var sid = String(input.studio_id);
      list = list.filter(function (x) { return altsId(x) !== sid; });
    }
    var carried = altIn(input, ALTS_FIELD), would = altsOf(carried === undefined ? stored.join('\n') : carried);
    if (list.join('\n') === would.join('\n')) return Promise.resolve(null);
    var body = JSON.parse(args[1].body), inp = altInto(body.variables.input, list, ALTS_FIELD), init = {}, k;
    for (k in args[1]) if (hasOwn(args[1], k)) init[k] = args[1][k];
    init.body = JSON.stringify(body);
    args[1] = init;
    var ns = window.__GTTx__ = window.__GTTx__ || {};
    (ns.lockPass = ns.lockPass || {})['Scene:' + id + '|' + ALTS_FIELD] = { field: ALTS_FIELD, value: list.length ? list.join('\n') : null };
    return Promise.resolve({ input: inp, list: list, id: id });
  }
  function altsAfterSave(alts, ok) {
    var ns = window.__GTTx__ || {};
    if (ns.lockPass) delete ns.lockPass['Scene:' + alts.id + '|' + ALTS_FIELD];
    delete _altCache[alts.id];
    if (!ok || !_alts || _alts.id !== alts.id) return;
    _alts.loaded = alts.list.slice();
    _alts.list = alts.list.slice();
    altsDraw(_alts);
  }
  // The studio on a scene's page: the box names the studios it was also released by, read when hovered.
  function altsHoverTick() {
    var at = /^\/scenes\/(\d+)(?:\/|$)/.exec(window.location.pathname), head = at && document.querySelector('.scene-header-container');
    if (!head) return;
    Array.prototype.forEach.call(head.querySelectorAll('a'), function (n) {
      if (n._atsAltsHover || !/^\/studios\/\d+/.test(n.getAttribute('href') || '')) return;
      n._atsAltsHover = true;
      var on = false, shown = false;
      n.addEventListener('mouseenter', function () {
        var m = /^\/scenes\/(\d+)(?:\/|$)/.exec(window.location.pathname);
        if (!m) return;
        on = true;
        sceneRead(m[1]).then(function (s) {
          var list = altsOf(s.cf[ALTS_FIELD]);
          // The studio's name read with the scene, never the link's text: Stash may draw its logo there.
          if (on && n.isConnected && list.length && C.tipOpen) { C.tipOpen(n, altsHoverText(s.studio || n.textContent, list), null, { size: 'large', titles: true }); shown = true; }
        }, function () {});
      });
      n.addEventListener('mouseleave', function () { on = false; if (shown && C.tipClose) { shown = false; C.tipClose(); } });   // only the box it opened
    });
  }
  // A studio's page: a link to the scenes holding it as an alternate, where there are any - one count read per studio shown. On the
  // rating's line, after the o-count (Stash's `.quality-group`), and put back there each tick: appended to the head, it sat under the
  // buttons on a load and, Stash drawing its Edit panel after it, moved up on Edit and stayed (the user, 2026-11-18: "I think it should
  // always appear on the 2nd line").
  var _altsPage = { id: '', n: null };
  // Counted again after a write to a scene, or to this studio, here or in another tab (audit ui-audit-2026-11-19.md, F4).
  if (typeof C.onWritten === 'function') C.onWritten(function (w) {
    if (_altsPage.id && (w.types.indexOf('Scene') !== -1 || (w.types.indexOf('Studio') !== -1 && w.ids.indexOf(_altsPage.id) !== -1))) _altsPage = { id: '', n: null };
  });
  function altsStudioPageTick() {
    var at = /^\/studios\/(\d+)(?:\/|$)/.exec(window.location.pathname), page = at && document.getElementById('studio-page');
    var head = page && page.querySelector('.studio-head');
    if (!head) return;
    var id = at[1];
    if (_altsPage.id !== id) {
      _altsPage = { id: id, n: null };
      var mine = _altsPage;
      gqlRequest('query ATSAltStudioCount($f: [CustomFieldCriterionInput!]) { findScenes(scene_filter: { custom_fields: $f }, filter: { per_page: 1 }) { count } }',
        { f: [{ field: ALTS_FIELD, modifier: 'INCLUDES', value: ['[' + id + ']'] }] }).then(function (d) {
        if (_altsPage === mine) mine.n = (((d || {}).findScenes) || {}).count || 0;
      }, function () { if (_altsPage === mine) mine.n = 0; });
      return;
    }
    var n = _altsPage.n, link = head.querySelector('.ats-alts-link');
    if (!n) { if (link && link.parentNode) link.parentNode.removeChild(link); return; }
    var text = 'Alternate studio of ' + plural(n, 'scene'), after = head.querySelector(':scope > .quality-group');
    var placed = function () { if (after ? link.previousElementSibling !== after : link.parentNode !== head) head.insertBefore(link, after ? after.nextSibling : null); };
    if (link && link.textContent === text) { placed(); return; }
    if (link && link.parentNode) link.parentNode.removeChild(link);
    injectStyle();
    link = el('a', 'ats-alts-link', text);
    placed();
    link.href = altsStudioUrl(id);
    link.target = linkTarget();
    link.rel = 'noopener noreferrer';
    link.title = '# The scenes listing this studio in "' + ALTS_FIELD + '"\nReleased by it as well as by their own studio.\n---\nShown by ' + PLUGIN_NAME + '.';
  }

  // ── Alternate titles ──────────────────────────────────────────────────────
  //
  // The titles a scene is also known as (the user, 2026-11-08: "a dedicated CF ... The value should be the base (non-variant
  // annotated) title. All the recorded titles should be displayed in a hoverbox when mousing-over the title. The list ... should be
  // editable in Scene Edit, Delete (trashcan), and add new (+), even when the new CF is locked"; "saved with Stash's Save button").
  // One title per line, as written - a year where one is known after it, " (2019)".
  //
  // Stash's form posts its whole custom-field map with every save (`custom_fields: { full }`), so a value written beside the form
  // is put back by its next Save: the list goes out inside that save instead - one write, and the page's copy is the answer's.
  // Custom Fields Bulk Editor puts a locked field's stored value back into such a save; it is handed the value this sends, once
  // (`__GTTx__.lockPass`). Save is enabled while the list differs: Stash's own button stays off on a form it thinks unchanged.
  var ALT_DESCRIPTION = 'Other titles this scene is known by, one per line - each the title without ᝯㄝₓ Scene Variants\' postfix ' +
    'and index, a year after it as " (2019)" where one is known.\n\nWritten by ' + PLUGIN_NAME + ' (ATS): its list under Title in the ' +
    'Edit tab, saved with Save, and its question when a save changes the title. Shown in a box when you hover a scene\'s title, ' +
    'on its page and on its card. ᝯㄝₓ Scene Variants\' Synchronize and Propagate carry it between variants.';
  var KEEP_TITLE = 'Keep the Old Title';
  // A field's lines, blank and repeated ones left out.
  function altTitlesOf(v) {
    var seen = {};
    return String(v == null ? '' : v).split('\n').map(trim).filter(function (t) {
      if (!t || hasOwn(seen, t)) return false;
      seen[t] = true;
      return true;
    });
  }
  // A title as an alternate records it: ᝯㄝₓ Scene Variants' postfix and index taken off where it is installed (`baseTitler`).
  function altBase(title, base) { return trim(base(trim(String(title == null ? '' : title)))); }
  function svrApi(name) {
    var api = coop().api && coop().api[SVR_ID];
    return api && typeof api[name] === 'function' ? api : null;
  }
  // Resolves to `fn(title)`: the title without Scene Variants' postfix and index - as written where Scene Variants is not on the
  // page, or older than its `baseTitler`.
  function baseTitler() {
    var plain = function (t) { return t; }, api = svrApi('baseTitler');
    if (!api) return Promise.resolve(plain);
    return Promise.resolve().then(function () { return api.baseTitler(); }).then(function (f) { return typeof f === 'function' ? f : plain; },
      function () { return plain; });
  }
  // Resolves to every variant set, each its scenes as Scene Variants' set scan reads them - null where Scene Variants is not on the
  // page or older than its `variantSets`. `run` shows the scan's progress.
  function variantSets(run) {
    var api = svrApi('variantSets');
    return api ? Promise.resolve().then(function () { return api.variantSets(run); }) : Promise.resolve(null);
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

  // The list in the Edit tab of the scene open: `{ id, loaded, list }`, kept while its page is - across the tabs, as Stash keeps
  // its form's edits, and across a remount (a settings write makes Stash draw the whole page again) - and dropped, unsaved, when
  // the page goes.
  var _alt = null, _altCache = {};
  var ALT_CACHE_MS = 60000;
  // A scene's title and custom fields, one read a minute serving both lists and both hover boxes.
  function sceneRead(id) {
    var c = _altCache[id];
    if (c && Date.now() - c.at < ALT_CACHE_MS) return c.p;
    var p = gqlRequest('query ATSAltTitles($id: ID!) { findScene(id: $id) { id title studio { id name } custom_fields } }', { id: id }).then(function (d) {
      var sc = (d || {}).findScene || {};
      return { title: sc.title || '', studio: (sc.studio && sc.studio.name) || '', studioId: sc.studio ? String(sc.studio.id) : '', cf: sc.custom_fields || {} };
    });
    _altCache[id] = { at: Date.now(), p: p };
    p.then(null, function () { if (_altCache[id] && _altCache[id].p === p) delete _altCache[id]; });
    return p;
  }
  function sceneCfRead(id) { return sceneRead(id).then(function (s) { return s.cf; }); }
  function altRead(id) { return sceneCfRead(id).then(function (cf) { return altTitlesOf(cf[ALT_FIELD]); }); }
  // The hover boxes (the user, 2026-11-09): the full title or studio name, then "Alternate Title(s)" or "Alternate Studio(s)" -
  // plural by the count - and a bullet each, in Core's layout (the user, 2026-11-17: "Any new tooltip regardless of size should get
  // the benefit of the cleaner / more readable at a glance formatting").
  function hoverText(head, list, one, near) {
    return '# ' + C.tipEsc(trim(String(head || ''))) + '\n## ' + one + (list.length === 1 ? '' : 's') + '\n' +
      list.map(function (t) { return '- ' + (near && C.tipPill && near(t) ? C.tipPill(t, '~') : C.tipEsc(t)); }).join('\n');
  }
  // An alternate title that is a stash-box's title as ᝯㄝₓ Stash-Box Sync's record of the scene has it - the one its Edit tab rings yellow -
  // in that yellow (the user, 2026-11-18: "If they match (yellow alt-title in edit tab), they should be displayed yellow in the tooltip").
  // Stash-Box Sync's own rule (`altTitleNear`), so the two never disagree; without it, none.
  function altHoverText(title, list, cf) {
    var api = coop().api && coop().api.StashBoxSync;
    var near = api && typeof api.altTitleNear === 'function' ? function (t) { return api.altTitleNear(cf || {}, t); } : null;
    return hoverText(title, list, 'Alternate Title', near);
  }
  function altsHoverText(studio, lines) { return hoverText(studio, lines.map(altsName), 'Alternate Studio'); }
  // The list as its boxes hold it against the one read: a title counts from its first letter, with no button to press (the user,
  // 2026-11-20: "They don't enable the save on text being different. They wait for a + button to be pressed. That's a lousy UX making
  // it easy to loose edits").
  function altDiffers(a) { return !!a && !!a.list && a.list.join('\n') !== a.loaded.join('\n'); }
  function altEditorTick() {
    var at = /^\/scenes\/(\d+)(?:\/|$)/.exec(window.location.pathname);
    var form = at && document.getElementById('scene-edit-details');
    var titleGroup = form && form.querySelector('.form-group[data-field="title"]');
    if (!titleGroup) { if (_alt && (!at || _alt.id !== at[1])) _alt = null; return; }
    var id = at[1];
    if (!_alt || _alt.id !== id) {
      // A queue's next scene keeps Stash's form, and ours in it (`ScenePage` is not keyed by the scene): the last scene's list goes now.
      if (_alt && _alt.node && _alt.node.parentNode) _alt.node.parentNode.removeChild(_alt.node);
      _alt = { id: id, loaded: null, list: null };
      var mine = _alt;
      altRead(id).then(function (list) {
        if (_alt !== mine) return;
        mine.loaded = list.slice();
        mine.list = list.slice();
        altDraw(mine);
      }, function (e) { console.error('[ats] could not read the alternate titles of scene ' + id, e); });
      return;
    }
    if (!_alt.list) return;
    if (!_alt.node || !_alt.node.isConnected) altDraw(_alt);
    hideRawField(form, ALT_FIELD);
    saveTick(form);
  }
  // Stash's raw box for a field shows its lines run together and is replaced by the list.
  function hideRawField(form, name) {
    Array.prototype.forEach.call(form.querySelectorAll('.custom-fields-row'), function (row) {
      var label = row.querySelector('.custom-fields-field label');
      if (label && trim(label.textContent) === name && row.style.display !== 'none') row.style.display = 'none';
    });
  }
  // Either list changed and not saved yet.
  function editsPending() { return altDiffers(_alt) || altsDiffers(_alts); }
  // Another plugin's write to the scene open - Scene Variants' Synchronize - read again (the user, 2026-11-13: "After a sync variant,
  // the scene is not refreshed and a new alt-title did not show up when going to the edit tab"): each list holding no edits of
  // yours dropped with its read, and drawn afresh from a new one. Told by ᝯㄝₓ Core's `onWritten`; with a Core lacking it, as
  // before.
  function rereadWritten(w) {
    if (!w || w.types.indexOf('Scene') === -1) return;
    w.ids.forEach(function (id) { delete _altCache[id]; });
    var drop = function (a, differs) {
      if (!a || w.ids.indexOf(a.id) === -1 || (a.list && differs(a))) return false;
      if (a.node && a.node.parentNode) a.node.parentNode.removeChild(a.node);
      return true;
    };
    // Drawn again only where a list was dropped: every write to a scene is told here, this plugin's own tasks' too, and a tick
    // per write of a library-wide run read the whole page each time (60,000 writes: 6 s became 382 s on the memory tool's library).
    var gone = false;
    if (drop(_alt, altDiffers)) { _alt = null; gone = true; }
    if (drop(_alts, altsDiffers)) { _alts = null; gone = true; }
    if (gone) tick();
  }
  if (typeof C.onWritten === 'function') C.onWritten(rereadWritten);
  // React skips the click of a button its own props disable, the DOM's state aside: while a list differs, the click is
  // this plugin's and submits Stash's form - its submit asks nothing of `dirty` - and the save watch folds the lists in.
  // One listener for both lists, so a press submits once.
  // Whether Stash itself wants its Save gray: React's props on the button (React 17, `__reactProps$<key>` on the node), which
  // `SceneEditPanel.tsx` sets `disabled={(!isNew && !formik.dirty) || ...}`. Unread - another React - it is taken as wanted on, so a
  // form with edits of its own is never left with a dead Save.
  function stashSaveOff(save) {
    var k = Object.keys(save).filter(function (x) { return x.indexOf('__reactProps$') === 0; })[0];
    return !!(k && save[k] && save[k].disabled);
  }
  function saveTick(form) {
    var save = form.querySelector('.edit-buttons .btn-primary');
    if (!save) return;
    if (!editsPending()) {
      // Gray again once the lists are as read (the user, 2026-11-20: "the [Save] button remains enabled when nothing changed"): React,
      // told nothing, would leave it on - only where this plugin turned it on and Stash's own form still has nothing to save.
      if (save._atsOn) { save._atsOn = false; if (stashSaveOff(save)) save.disabled = true; }
      return;
    }
    if (save.disabled) { save.disabled = false; save._atsOn = true; }
    if (!save._atsAlt) {
      save._atsAlt = true;
      save.addEventListener('click', function (ev) {
        if (!editsPending()) return;
        ev.preventDefault();
        ev.stopPropagation();
        var f = save.closest('form') || form.querySelector('form');
        if (f && typeof f.requestSubmit === 'function') f.requestSubmit();
        else if (f) f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      }, true);
    }
  }
  function altDraw(a) {
    var form = document.getElementById('scene-edit-details');
    var titleGroup = form && form.querySelector('.form-group[data-field="title"]');
    if (!titleGroup) return;
    injectStyle();
    // The box that had the focus has it again in the new list - a row taken off since moves the later ones up (`a.cut`).
    var boxes = a.node ? a.node.querySelectorAll('input') : [], at = Array.prototype.indexOf.call(boxes, document.activeElement);
    var caret = at === -1 ? null : [document.activeElement.selectionStart, document.activeElement.selectionEnd];
    if (at !== -1 && a.cut != null && at > a.cut) at--;
    a.cut = null;
    if (a.node && a.node.parentNode) a.node.parentNode.removeChild(a.node);
    // One list in the form, whatever drew another (review 2026-11-10).
    Array.prototype.forEach.call(form.querySelectorAll('[data-field="ats-alternate-titles"]'), function (n) { n.parentNode.removeChild(n); });
    var group = el('div', titleGroup.className + ' ats-alt');
    group.setAttribute('data-field', 'ats-alternate-titles');
    var tl = titleGroup.firstElementChild, tv = titleGroup.lastElementChild;
    var label = group.appendChild(el(tl && tl.tagName === 'LABEL' ? 'label' : 'div', tl ? tl.className : '', 'Alternate Titles'));
    label.title = '# Other titles this scene is known by\n' +
      'Kept in `' + ALT_FIELD + '`. Each change is written when you press **Save**; leaving the tab or page without saving drops it, ' +
      'as the form\'s own edits.\n\n' +
      'A title is changed in its own box, and a new one typed in the empty box that ends the list:\n' +
      'Enter or leaving the box :: keeps it\n' +
      'Esc :: puts it back\n' +
      'An emptied box :: takes it off';
    var col = group.appendChild(el('div', tv && tv !== tl ? tv.className : ''));
    // A box per title and an empty one last, as Stash's own lists of URLs (`Shared/StringListInput.tsx`: `props.value.concat("")`,
    // the last row's buttons disabled) - typed in, the last box is a row of the list and a new empty one follows (the user, 2026-11-20:
    // "the [+] could be removed: just create a new empty box if last one is not empty").
    a.list.concat(['']).forEach(function (t, i) {
      var last = i === a.list.length;
      var row = col.appendChild(el('div', 'ats-alt-row'));
      // Its own box, as the title's (the user, 2026-11-10: "I can't edit Alt-Titles anymore"): `a.list` follows the typing, so Save
      // turns on; leaving the box checks it.
      var text = row.appendChild(el('input', 'form-control text-input ats-alt-text'));
      text.type = 'text';
      text.value = t;
      text.setAttribute('aria-label', last ? 'Add an alternate title' : 'Alternate title ' + (i + 1));
      if (last) {
        text.placeholder = 'Another title, a year after it as " (2019)"';
        text.title = '# Another title of this scene\nTyped here, it joins the list, and a new empty box follows it.\n---\nWritten when you press **Save**.';
      }
      // What Esc or a refusal puts back: nothing, for a row typed just now (`a.grown`) - it goes again.
      text.addEventListener('focus', function () { text._was = i === a.grown ? '' : a.list[i]; });
      var typed = function (ev) {
        var grows = i === a.list.length;
        // The empty box waits for a letter, and for a word an input method is still composing - a redraw would cut it short.
        if (grows && (!trim(text.value) || (ev && ev.isComposing))) return;
        a.list[i] = text.value;
        if (grows) { a.grown = i; altDraw(a); } else altChangedNote(a);
        saveTick(form);
      };
      text.addEventListener('input', typed);
      text.addEventListener('compositionend', function () { typed(); });   // Chrome sends no `input` after it
      text.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); text.blur(); }
        else if (ev.key === 'Escape') {
          ev.stopPropagation();
          if (i >= a.list.length) text.value = '';
          else if (text._was) { a.list[i] = text.value = text._was; altChangedNote(a); }
          else { a.list.splice(i, 1); a.grown = null; altDraw(a); return; }
          text.blur();
        }
      });
      text.addEventListener('change', function () { altEdit(a, i, text._was, titleGroup, text); });
      // The buttons say "this title", never its text: a row's text moves on under them with no redraw.
      var EMPTY = '# Nothing in this box yet\nType a title in it first.';
      var swap = row.appendChild(button('\u21C6', 'ats-alt-swap'));
      swap.disabled = last;
      swap.title = last ? EMPTY : '# Swap with the title\nThis one becomes the title - ' + SVR_NAME + '\' postfix, where the title has one, kept on it - ' +
        'and the title takes its place on this list, without that postfix.\n---\nWritten when you press **Save**.';
      swap.setAttribute('aria-label', 'Make alternate title ' + (i + 1) + ' the title');
      swap.addEventListener('click', function (ev) { ev.preventDefault(); if (i < a.list.length) altSwap(a, i, titleGroup); });
      var bin = row.appendChild(binButton());
      bin.disabled = last;
      bin.title = last ? EMPTY : '# Take this title off the list\n---\nWritten when you press **Save**.';
      bin.setAttribute('aria-label', 'Remove alternate title ' + (i + 1));
      bin.addEventListener('click', function (ev) { ev.preventDefault(); if (i >= a.list.length) return; a.list.splice(i, 1); a.note = ''; a.grown = null; altDraw(a); });
    });
    if (a.note) col.appendChild(el('div', 'ats-alt-note', a.note));
    if (altDiffers(a)) col.appendChild(el('div', 'ats-alt-note ats-alt-changed', ALT_CHANGED));
    titleGroup.parentNode.insertBefore(group, titleGroup.nextSibling);
    a.node = group;
    var back = at === -1 ? null : group.querySelectorAll('input')[at];
    if (back) { back.focus(); try { back.setSelectionRange(caret[0], caret[1]); } catch (e) { /* a box that keeps no caret */ } }
  }
  // Why a title cannot go in row `i` (-1 a new one), or '': never the title in Stash's box, in any letter case, with or without the
  // postfix; never twice in one spelling.
  function altWhyNot(a, i, t, titleGroup, s) {
    var tb = titleGroup.querySelector('input'), cur = tb ? trim(tb.value) : '', k = t.toLowerCase();
    return cur && (k === cur.toLowerCase() || k === altBase(cur, s).toLowerCase()) ? '"' + t + '" is the title: a title is never on its own list.'
      : a.list.some(function (x, j) { return j !== i && x === t; }) ? '"' + t + '" is on the list already.' : '';
  }
  var ALT_CHANGED = 'Changed - Save writes the list.';
  // The list's "Changed" note on or off as it now differs, in place.
  function altChangedNote(a) {
    var n = a.node && a.node.querySelector('.ats-alt-changed'), add = a.node && a.node.querySelector('.ats-alt-row');
    if (altDiffers(a) && !n && add) add.parentNode.appendChild(el('div', 'ats-alt-note ats-alt-changed', ALT_CHANGED));
    else if (!altDiffers(a) && n) n.parentNode.removeChild(n);
  }
  // A row's box left: trimmed and kept in place; emptied, taken off; refused, put back as `was` with the note why.
  function altEdit(a, i, was, titleGroup, box) {
    return baseTitler().then(function (s) {
      if (a.list[i] == null) return;
      if (a.grown === i) a.grown = null;
      var t = trim(a.list[i]), why = t ? altWhyNot(a, i, t, titleGroup, s) : '', stale = !!a.note;
      if (t && !why) { a.list[i] = box.value = t; a.note = ''; if (!stale) { altChangedNote(a); return; } }
      // Emptied, or refused with nothing to put back - a row typed just now: taken off.
      else if (!t || !was) { a.list.splice(i, 1); a.cut = i; a.note = why; } else { a.list[i] = was; a.note = why; }
      // Redrawn after the click that moved the focus has landed, the box it went to focused again.
      // shortcut: a click on a row's button just as a refused or emptied box is left can land on the old list; patch the row in place if it bites.
      setTimeout(function () { altDraw(a); }, 0);
    });
  }

  // A list's bin: red, as Stash's own remove buttons on this tab (`variant="danger"`), with Core's trash icon (the user, 2026-11-09:
  // "make the trashcan button red for consistency").
  function binButton() {
    var b = button('', 'ats-alt-bin', 'btn-danger');
    b.appendChild(C.trashIcon());
    return b;
  }
  // ⇆ (the user, 2026-11-09: "add a button to swap an Alternate Title with the current title, in the Scene Edit mode"): the
  // alternate title put in Stash's Title box, Scene Variants' postfix kept on it, and the title, without that postfix, put in its
  // place on the list - or taken off, where the box was empty or the list holds it already. Nothing is written until Save, whose
  // question about keeping the old title then has nothing to ask. Resolves to whether it swapped.
  function altSwap(a, i, titleGroup) {
    var tb = titleGroup && titleGroup.querySelector('input'), t = a.list[i];
    if (!tb || t == null) return Promise.resolve(false);
    return baseTitler().then(function (s) {
      if (a.list[i] !== t) return false;   // the list moved on while Scene Variants answered
      var cur = trim(tb.value), base = altBase(cur, s), tail = base && cur.indexOf(base) === 0 ? cur.slice(base.length) : '';
      var held = base && a.list.some(function (x, j) { return j !== i && x.toLowerCase() === base.toLowerCase(); });
      if (base && !held) a.list[i] = base; else a.list.splice(i, 1);
      a.note = '';
      C.putValue(tb, t + tail);
      altDraw(a);
      C.updated(tb);
      var rows = a.node ? a.node.querySelectorAll('.ats-alt-text') : [];
      if (base && !held && rows[i]) C.updated(rows[i]);
      return true;
    });
  }

  // On Stash's own save of a scene: the title's question asked first where it changes, then the list folded into the save. Resolves
  // to `{ input, list, id }` when the save carries a list it would not have, else null.
  function altBeforeSave(before, input, args, s) {
    var id = String(input.id), stored = altTitlesOf(((before && before.custom_fields) || {})[ALT_FIELD]);
    // The boxes as they stand, one still being typed in too: trimmed, a blank or repeated one left out, as the field is read.
    var staged = _alt && _alt.id === id && _alt.list ? altTitlesOf(_alt.list.join('\n')) : null, list = staged || stored.slice();
    var sets = hasOwn(input, 'title'), oldBase = before ? altBase(before.title, s) : '', newBase = sets ? altBase(input.title, s) : oldBase;
    // Not asked where only the letter case changes - the old title would be taken off again below - nor where the list holds it in any case.
    var ask = oldBase && newBase.toLowerCase() !== oldBase.toLowerCase() && !list.some(function (x) { return x.toLowerCase() === oldBase.toLowerCase(); })
      ? confirmDialog(KEEP_TITLE, [['This save changes the title of ', ref('scenes', id, '"' + before.title + '" [' + id + ']'), ' to "' + trim(input.title) + '".'],
        'Keep "' + oldBase + '" as an alternate title, in "' + ALT_FIELD + '"? It goes out with this save.'], false, { ok: 'Keep', cancel: 'Don\'t Keep' })
      : Promise.resolve(false);
    return ask.then(function (keep) {
      if (keep) list.push(oldBase);
      // The title this save sets is never on its own list, in any letter case, with or without Scene Variants' postfix (the user,
      // 2026-11-09: "a save that sets a title take it off the list in the same write"). A save with no title - a rating - leaves it.
      if (sets) {
        var own = trim(String(input.title == null ? '' : input.title)).toLowerCase(), nb = newBase.toLowerCase();
        list = list.filter(function (x) { var k = x.toLowerCase(); return k !== own && k !== nb; });
      }
      var carried = altIn(input), would = altTitlesOf(carried === undefined ? stored.join('\n') : carried);
      if (list.join('\n') === would.join('\n')) return null;
      var body = JSON.parse(args[1].body), inp = altInto(body.variables.input, list), init = {}, k;
      for (k in args[1]) if (hasOwn(args[1], k)) init[k] = args[1][k];
      init.body = JSON.stringify(body);
      args[1] = init;
      var ns = window.__GTTx__ = window.__GTTx__ || {};
      (ns.lockPass = ns.lockPass || {})['Scene:' + id] = { field: ALT_FIELD, value: list.length ? list.join('\n') : null };
      return { input: inp, list: list, id: id };
    });
  }
  function altAfterSave(alt, ok) {
    var ns = window.__GTTx__ || {};
    if (ns.lockPass) delete ns.lockPass['Scene:' + alt.id];
    delete _altCache[alt.id];
    if (!ok || !_alt || _alt.id !== alt.id) return;
    _alt.loaded = alt.list.slice();
    _alt.list = alt.list.slice();
    altDraw(_alt);
  }

  // A scene's title, on its page and on its cards: the box lists the titles it is also known as, read when hovered.
  function altHoverTick() {
    var nodes = document.querySelectorAll('h3.scene-header, .scene-card .card-section-title');
    Array.prototype.forEach.call(nodes, function (n) {
      if (n._atsAltHover) return;
      n._atsAltHover = true;
      var on = false, shown = false;
      n.addEventListener('mouseenter', function () {
        var card = n.closest && n.closest('.scene-card'), a = card ? card.querySelector('a[href*="/scenes/"]') : null;
        var m = a ? /\/scenes\/(\d+)/.exec(a.getAttribute('href')) : /^\/scenes\/(\d+)(?:\/|$)/.exec(window.location.pathname);
        if (!m) return;
        on = true;
        sceneRead(m[1]).then(function (s) {
          var list = altTitlesOf(s.cf[ALT_FIELD]);
          // The title read, never the one drawn: a card cuts a long one short. A scene with none is called as its header calls it.
          // With the other tooltips on the title in the same box - Stash-Box Sync's mark, Annotator's note (the user, 2026-11-17: "I
          // want both (either separately unoverlapping, or in the same box)").
          if (on && n.isConnected && list.length && C.tipOpen) { C.tipOpen(n, altHoverText(s.title || n.textContent, list, s.cf), null, { size: 'large', titles: true }); shown = true; }
        }, function () {});
      });
      // Only the box it opened: one of Core's own tooltips on the title - ᝯㄝₓ Annotator's note, a link in it - stays for the pointer to
      // reach (seen 2026-11-18, the pointer moving onto a note's time: the box shut under it).
      n.addEventListener('mouseleave', function () { on = false; if (shown && C.tipClose) { shown = false; C.tipClose(); } });
    });
  }

  // Both fields this plugin's own writes: described in Custom Fields Bulk Editor's store and locked once. A description Scene
  // Variants filed while the lists were its own is replaced while it is still exactly that sentence (the user, 2026-11-09: "(b)") -
  // CFBE's `ifCurrent`: a description anyone has edited never matches, so it is never touched.
  var SVR_FILED = {};
  SVR_FILED[ALT_FIELD] = 'Other titles this scene is known by, one per line - each the title without this plugin’s postfix and ' +
    'index, a year after it as " (2019)" where one is known.\n\nWritten by ᝯㄝₓ Scene Variants (SVR): its list under Title in the ' +
    'Edit tab, saved with Save, and its question when a save changes the title. Shown in a box when you hover a scene’s title, ' +
    'on its page and on its card. Synchronize and Propagate carry it between variants.';
  SVR_FILED[ALTS_FIELD] = 'Other studios this scene was also released by - one that took over, bought or republished it - one per ' +
    'line as "Name [id]": the id names the studio, the name keeps the line readable. The scene’s own studio stays Stash’s.\n\n' +
    'Written by ᝯㄝₓ Scene Variants (SVR): its list under Studio in the Edit tab, saved with Save, and its Collect Alternate Studios ' +
    'task. Shown in a box when you hover the studio on a scene’s page. Synchronize and Propagate carry it between variants. Find a ' +
    'studio’s scenes with this field including "[id]".';
  function describeFields() {
    var api = coop().api && coop().api.CustomFieldsBulkEditor;
    if (!api || typeof api.describeField !== 'function') return;
    if (typeof api.lockOnceAll === 'function') api.lockOnceAll([ALT_FIELD, ALTS_FIELD, ALT_OFF_FIELD]).then(null, function () {});
    var mine = {};
    mine[ALT_FIELD] = ALT_DESCRIPTION;
    mine[ALT_OFF_FIELD] = 'Titles kept off this scene, one per line: Collect Alternate Titles never offers them here again, and Stash-Box Sync and Scene Variants never add ' +
      'them. A reason, where one was given, is an annotation on the scene.\n\nWritten by ᝯㄝₓ Alternate Titles & Studios (ATS): Keep Off in its Collect Alternate Titles task, and ' +
      'Drop Review there to take one off. Scene Variants carries it between variants.';
    mine[ALTS_FIELD] = ALTS_DESCRIPTION;
    Object.keys(mine).forEach(function (name) {
      api.describeField(name, mine[name]).then(function (outcome) {
        if (outcome === 'added') {
          console.info('[ats] described the custom field "' + name + '" in ' +
            'CustomFieldsBulkEditor\'s description store.');
        } else if (outcome === 'queued') {
          console.info('[ats] a description for "' + name + '" is waiting for ' +
            'CustomFieldsBulkEditor\'s description store - open "Manage Custom Field ' +
            'Descriptions..." and press Apply to file it.');
        }
      }, function () { /* a sentence is not worth an error */ });
    });
    if (typeof api.descriptions !== 'function' || typeof api.updateDescriptions !== 'function') return;
    api.descriptions().then(function (have) {
      var patch = {}, ifCurrent = {};
      Object.keys(SVR_FILED).forEach(function (name) {
        if (have && have[name] === SVR_FILED[name]) { patch[name] = mine[name]; ifCurrent[name] = SVR_FILED[name]; }
      });
      if (!Object.keys(patch).length) return null;
      // CFBE answers what it wrote and what it skipped: a field locked by anyone but CFBE itself keeps its description.
      return api.updateDescriptions(patch, { ifCurrent: ifCurrent }).then(function (r) {
        var said = function (l) { return (l || []).map(function (n) { return '"' + n + '"'; }).join(' and '); };
        if (r && r.written && r.written.length) {
          console.info('[ats] Scene Variants\' description of ' + said(r.written) + ' replaced with this plugin\'s.');
        }
        if (r && r.skipped && r.skipped.length) {
          console.info('[ats] Scene Variants\' description of ' + said(r.skipped) + ' left as it is: Custom Fields Bulk Editor ' +
            'keeps a locked field\'s description.');
        }
      });
    }).then(null, function () { /* tried again on the next page load */ });
  }

  var _settingsOk = false, _described = false;
  function describeTick() {
    var api = coop().api && coop().api.CustomFieldsBulkEditor;
    if (_described || !_settingsOk || !api || typeof api.describeField !== 'function') return;
    _described = true;
    describeFields();
  }
  function tick() {
    try { PAGE.decorate(PAGE.group()); } catch (e) { console.error('[ats] settings tick:', e); }
    // The two Collect tasks' buttons orange, as every sibling's (the user, 2026-11-09: "Make the [Collect Alternate <Titles/Studio>...]
    // task buttons hightlighted") - the call that stayed behind in Scene Variants when the tasks moved here.
    try { C.paintTaskButtons(PLUGIN_NAME, TASKS, function () { return PLUGIN_BTN_VARIANT; }); } catch (e) { console.error('[ats] task paint:', e); }
    try { describeTick(); } catch (e) { console.error('[ats] describe tick:', e); }
    try { altEditorTick(); } catch (e) { console.error('[ats] alternate titles tick:', e); }
    try { altHoverTick(); } catch (e) { console.error('[ats] alternate titles hover:', e); }
    try { altsEditorTick(); } catch (e) { console.error('[ats] alternate studios tick:', e); }
    try { altsHoverTick(); } catch (e) { console.error('[ats] alternate studios hover:', e); }
    try { altsStudioPageTick(); } catch (e) { console.error('[ats] alternate studios on a studio page:', e); }
  }

  // The respecter flag says "I react to saves and will stand down for a lease".
  coop().respecters[PLUGIN_ID] = true;
  installSaveWatch();

  coop().api[PLUGIN_ID] = { version: PLUGIN_VERSION };
  // For the suites.
  window.__GTTx__.ats = { ALT_OFF_FIELD: ALT_OFF_FIELD, altListOf: altListOf, lockedUndoSaid: lockedUndoSaid, altsOf: altsOf, altsId: altsId, altsName: altsName, altsLine: altsLine, altsStudioUrl: altsStudioUrl, altsPlanOf: altsPlanOf,
    ALTS_TASK: ALTS_TASK, altsBeforeSave: altsBeforeSave, altBeforeSave: altBeforeSave, altSwap: altSwap, altsSwap: altsSwap, binButton: binButton, altTitlesOf: altTitlesOf, altPlanOf: altPlanOf, ALT_TASK: ALT_TASK, altIn: altIn, altInto: altInto, altHoverText: altHoverText, altsHoverText: altsHoverText, altRedundant: altRedundant, altFold: altFold, altsRows: altsRows, sceneless: sceneless,
    baseTitler: baseTitler, variantSets: variantSets, sceneName: sceneName, histName: histName,
    open: function (name) { startRun(TASK_BY_NAME[name]); }, dialog: function () { return _active; } };

  if (window.addEventListener) window.addEventListener('load', function () { tick(); });
  C.pageTick(tick);
  _settingsOk = true;
  describeTick();
})();
