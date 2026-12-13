// Find Duplicate URLs
//
// Requires Stash 0.31.0 or newer.
//
// Lists every URL more than one scene, gallery, image, performer, studio or group holds - compared without
// its case, its scheme, a leading www., a #fragment and a last slash - each opening to its holders, with a
// Merge... where Stash can merge two of them, and a trash can that deletes the URL from all of them. No URL is ever requested.
//
// The rules are in AGENTS.md next to this file, and the argument for them in NOTES.md.
(function () {
  'use strict';

  // ── The shared blocks, from ᝯㄝₓ Core ─────────────────────────────────────
  var C = (window.__GTTx__ || {}).core;
  // The Core floor, ᝯㄝₓ Core 6.61.6 or newer, told by the newest export it binds (`pressTwice`, a button that asks twice).
  // Below it nothing else in this file can run, and no shared code is left to say so.
  if (!C || typeof C.pressTwice !== 'function') {
    var NAME = 'ᝯㄝₓ Find Duplicate URLs', NO_CORE = NAME + ' cannot start: it needs ᝯㄝₓ Core 6.61.6 or newer, installed and '
      + 'enabled. Install or update it from the same source and reload the page.';
    if (window.console && console.error) console.error('[fdu] ' + NO_CORE);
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
  var idTag = C.idTag || function (id) { return ' [' + id + ']'; }, idCut = C.idCut || function (t) { return t; }, idMarks = C.idMarks || function (n) { return n; };
  // Shared with every ᝯㄝₓ plugin, from Core.
  var button = C.button, foldable = C.foldable, coop = C.coop, plural = C.plural, linkTarget = C.linkTarget, copyToClipboard = C.copyToClipboard,
    saveLogFile = C.saveLogFile, keepLog = C.keepLog, droppedLine = C.droppedLine, holdWidth = C.holdWidth, entityTip = C.entityTip,
    staleReloadButton = C.staleReloadButton, gqlRequest = C.gqlRequest, el = C.el, paintButton = C.paintButton;

  var PLUGIN_ID = 'FindDuplicateUrls';
  var PLUGIN_NAME = 'ᝯㄝₓ Find Duplicate URLs';
  var PLUGIN_SHORT_NAME = 'ᝯㄝₓ Find Duplicate URLs';
  // The one version that proves anything: the settings page reads the manifest, which can be
  // newer than the script the browser has cached.
  var PLUGIN_VERSION = '1.0.0';

  function fdu(message) {
    if (typeof console !== 'undefined' && (console.info || console.log)) {
      (console.info || console.log).call(console, message);
    }
  }
  fdu('[fdu] FindDuplicateUrls.js ' + PLUGIN_VERSION + ' loaded. This is the running ' +
    'script\'s own version - the settings page reads the manifest instead, which can be ' +
    'newer than the script your browser has cached.');

  var README_URL = 'https://github.com/gregttx/GTTxStashPluginsRelease/blob/main/GTTx-FindDuplicateUrls/README.md';
  var STYLE_ID = 'fdu-style';
  var PLUGIN_BTN_VARIANT = 'btn-warning';
  var LEASE_TTL_MS = 60000;
  var PAGE_SIZE = 1000;   // entities read per request
  // A URL its holders rightly share, recorded on each of them (the user, 2026-12-06: "It would be nice to dismiss duplicate URLs as
  // normal, so it does not get reoffered to decide. We probably need a new CF for that and a button [Accept Duplicates] to mark
  // all the entities involved"): the URLs as compared (`canonical`), one a line. A URL every holder has accepted is left out of
  // the list; a new holder has not accepted it, so it is listed again.
  var ACCEPT_FIELD = 'ᱜ╦╦🞮_Duplicate_URLs_Accepted';
  var ACCEPT_DESCRIPTION = 'The URLs this entity rightly shares with others, as ' + 'ᝯㄝₓ Find Duplicate URLs' + ' compares them (no case, scheme, leading www., #fragment or last slash), one a line. ' +
    'On scenes, galleries, images, performers, studios and groups. Its Accept Duplicates button writes it and Take Back Acceptance removes a line; its scan reads it, and leaves out a URL every holder has accepted.';
  var _described = false;
  function describeField() {
    var api = (coop().api || {}).CustomFieldsBulkEditor;
    if (_described || !api || typeof api.describeField !== 'function') return;
    _described = true;
    if (typeof api.lockOnceAll === 'function') Promise.resolve(api.lockOnceAll([ACCEPT_FIELD])).then(null, function () {});
    Promise.resolve(api.describeField(ACCEPT_FIELD, ACCEPT_DESCRIPTION)).then(null, function () { /* a sentence is not worth an error */ });
  }
  function acceptedOf(e) { return String(((e && e.custom_fields) || {})[ACCEPT_FIELD] || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean); }
  var LIST = 200;         // URLs drawn at first, and more at each press of Show More
  var PAIRS_MOST = 3;     // a merge is offered among at most this many of one kind: a URL many hold is no sign of a duplicate
  var FID_ID = 'FaceIdentifier', SVR_ID = 'SceneVariants';

  // ── The kinds that hold URLs ──────────────────────────────────────────────
  // Every kind whose schema has `urls`; a tag has none. `ask`: what a row needs. `merge`: Stash can merge two of them.
  var BOX = ' stash_ids { endpoint stash_id }';
  var KINDS = [
    { key: 'scenes', label: 'Scene', many: 'Scenes', find: 'findScenes', arg: 'scene_filter', type: 'SceneFilterType', route: '/scenes/', ask: 'id title urls files { basename } groups { group { id } }' + BOX, merge: true },
    { key: 'galleries', label: 'Gallery', many: 'Galleries', find: 'findGalleries', arg: 'gallery_filter', type: 'GalleryFilterType', route: '/galleries/', ask: 'id title urls files { basename } folder { basename }' },
    { key: 'images', label: 'Image', many: 'Images', find: 'findImages', arg: 'image_filter', type: 'ImageFilterType', route: '/images/', ask: 'id title urls visual_files { ... on ImageFile { basename } ... on VideoFile { basename } }' },
    { key: 'performers', label: 'Performer', many: 'Performers', find: 'findPerformers', arg: 'performer_filter', type: 'PerformerFilterType', route: '/performers/', ask: 'id name disambiguation urls' + BOX, merge: true },
    { key: 'studios', label: 'Studio', many: 'Studios', find: 'findStudios', arg: 'studio_filter', type: 'StudioFilterType', route: '/studios/', ask: 'id name urls' + BOX },
    { key: 'groups', label: 'Group', many: 'Groups', find: 'findGroups', arg: 'group_filter', type: 'GroupFilterType', route: '/groups/', ask: 'id name urls' },
  ];
  var KIND_BY = {};
  KINDS.forEach(function (k) { KIND_BY[k.key] = k; });

  // ── The pure logic ────────────────────────────────────────────────────────
  // A URL as it is compared: case ignored, no scheme, no leading `www.`, no `#fragment`, no last slash; the query string
  // counts, for `person.rme/id=...` names the person (the user, 2026-12-05, of query kept and fragment dropped: "right").
  function canonical(url) {
    return String(url == null ? '' : url).trim().replace(/#.*$/, '').replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^www\./i, '').replace(/\/+$/, '').toLowerCase();
  }
  // An entity named as every ᝯㄝₓ plugin names one, through Core: `Scene "Beach Day" [12]`, or by its file where it has no title.
  function ownName(e) { return (e.name || e.title || '') + (e.disambiguation ? ' (' + e.disambiguation + ')' : ''); }
  function textOf(kind, e) { return C.entityText(KIND_BY[kind].label, ownName(e), C.entityFile(e)) + ' [' + e.id + ']'; }
  // The URLs more than one entity holds: `[{ key, items: [{ kind, e, url }] }]`, an entity once a URL however it spells it,
  // the fewest holders first - two holding one URL is the likely duplicate, hundreds holding a studio's home page are not.
  function matches(byKind) {
    var by = {}, out = [];
    KINDS.forEach(function (k) {
      (byKind[k.key] || []).forEach(function (e) {
        var seen = {};
        (e.urls || []).forEach(function (u) {
          var key = canonical(u);
          if (!key || seen[key]) return;
          seen[key] = true;
          (by[key] = by[key] || []).push({ kind: k.key, e: e, url: u });
        });
      });
    });
    Object.keys(by).forEach(function (key) { if (by[key].length > 1) out.push({ key: key, items: by[key] }); });
    return out.sort(function (a, b) { return a.items.length - b.items.length || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0); });
  }
  // A scene's groups as one word: their ids in order, '' for a scene in none.
  function groupsOf(e) { return (e.groups || []).map(function (g) { return String((g.group || {}).id); }).sort().join(','); }
  // Holders that are all scenes of exactly the same groups, and of one at least (the user, 2026-12-06: "only scenes whose
  // groups are exactly the same"): the parts of one film, each holding the film's page.
  function oneGroup(items) {
    var first = items.length && items[0].kind === 'scenes' ? groupsOf(items[0].e) : '';
    return !!first && items.every(function (x) { return x.kind === 'scenes' && groupsOf(x.e) === first; });
  }
  // The dialog's choices, kept in this browser only while its Remember Choices is ticked (`what-persists.md`).
  var KEEP_KEY = '__GTTx__.fduFind';
  function keptChoices() {
    try { var v = JSON.parse(window.localStorage.getItem(KEEP_KEY) || 'null'); return v && typeof v === 'object' && v.remember ? v : null; } catch (e) { return null; }
  }
  function keepChoices(f) {
    try { if (f.remember) window.localStorage.setItem(KEEP_KEY, JSON.stringify(f)); else window.localStorage.removeItem(KEEP_KEY); return true; } catch (e) { return false; }
  }
  // "2 performers, 1 studio", in the kinds' order.
  function countsText(items) {
    return KINDS.map(function (k) {
      var n = items.filter(function (x) { return x.kind === k.key; }).length;
      return n ? plural(n, k.label.toLowerCase(), k.many.toLowerCase()) : '';
    }).filter(function (t) { return !!t; }).join(', ');
  }
  // Which of two is kept (the user, 2026-12-05: "Same priority to select target/kept: Stash-ID, number of scenes..."): more
  // stash-box links, then - a performer - more scenes, more images, - a scene - more files, then the lower id.
  function keeperOf(kind, a, b) {
    var rank = function (x) {
      return [-(x.stash_ids || []).length].concat(kind === 'performers' ? [-(x.scene_count || 0), -(x.image_count || 0)] : [-(x.files || []).length]).concat([Number(x.id) || 0]);
    };
    var ra = rank(a), rb = rank(b);
    for (var i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] < rb[i] ? a : b;
    return a;
  }
  function boxKeys(e) { return (e.stash_ids || []).map(function (s) { return s.endpoint + '|' + s.stash_id; }); }
  function boxUnion(keep, gone) {
    var has = boxKeys(keep);
    return (keep.stash_ids || []).concat((gone.stash_ids || []).filter(function (s) { return has.indexOf(s.endpoint + '|' + s.stash_id) === -1; }))
      .map(function (s) { return { endpoint: s.endpoint, stash_id: s.stash_id }; });
  }
  function union(a, b) { return a.concat(b.filter(function (x) { return a.indexOf(x) === -1; })); }
  function ids(list) { return (list || []).map(function (x) { return String(x.id); }); }
  function said(e) { return e && e.message ? e.message : String(e); }

  var CSS =
    // The shared dialog chrome, identical to the siblings' (`.tests/style.test.js` pins it).
    '.fdu-backdrop{position:fixed;inset:0;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.6);' +
    'z-index:1600;display:flex;align-items:center;justify-content:center;}' +
    '.fdu-modal{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:4px;' +
    'width:min(100rem,94vw);max-height:88vh;display:flex;flex-direction:column;}' +
    '.fdu-head{padding:.75rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);}' +
    '.fdu-title{font-size:var(--gttx-fs-title,1.1rem);font-weight:600;}' +
    '.fdu-warn{color:var(--gttx-highlight,#ffc107);margin-top:.35rem;}' +
    '.fdu-note{color:var(--gttx-muted,#a7b6c2);margin-top:.35rem;}' +
    '.fdu-legend{color:var(--gttx-dim,#a0b0bc);margin-top:.35rem;font-size:var(--gttx-fs-body,.8rem);}' +
    '.fdu-progress{padding:.5rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);color:var(--gttx-muted,#a7b6c2);' +
    'white-space:pre-wrap;}' +
    '.fdu-log{flex:1 1 auto;overflow:auto;padding:.5rem 1rem;font-family:monospace;font-size:var(--gttx-fs-body,.8rem);' +
    'line-height:1.35;min-height:14rem;}' +
    '.fdu-line{white-space:pre-wrap;word-break:break-word;}' +
    '.fdu-stale{margin:.5rem 0;padding:.6rem .75rem;border-left:4px solid var(--gttx-error,#ff7373);' +
    'background:rgba(255,115,115,.14);color:var(--gttx-error,#ff7373);font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;' +
    'font-weight:600;}' +
    '.fdu-ERROR{color:var(--gttx-error,#ff7373);} .fdu-WARN{color:var(--gttx-highlight,#ffc107);} .fdu-INFO{color:var(--gttx-muted,#a7b6c2);}' +
    '.fdu-foot{padding:.75rem 1rem;border-top:1px solid var(--gttx-border,#394b59);display:flex;gap:.5rem;' +
    'flex-wrap:wrap;align-items:center;}' +
    '.fdu-foot button{margin-right:.5rem;}' +
    '.fdu-hidden{display:none !important;}' +
    '.fdu-modal.fdu-tall{height:88vh;}' +
    '.fdu-spin{margin-left:.5em;}' +
    '.gttx-tipbox{display:none;position:fixed;left:0;top:0;z-index:2010;' +
    'width:20rem;max-width:90vw;padding:.5rem .65rem;background:var(--gttx-bg,#202b33);color:var(--gttx-fg2,#d6dee4);' +
    'border:1px solid var(--gttx-border-strong,#425a6b);border-radius:3px;font-size:var(--gttx-fs-body,.8rem);line-height:1.45;' +
    'white-space:pre-wrap;pointer-events:none;text-align:left;font-family:inherit;' +
    'box-shadow:0 2px 10px rgba(0,0,0,.55);}' +
    '.gttx-tipbox.gttx-tip-open{display:block;}' +
    '.gttx-tipbox img{display:block;width:100%;max-height:14rem;object-fit:contain;' +
    'margin-bottom:.4rem;border-radius:3px;background:var(--gttx-sunken,#111a20);}' +
    // ── This dialog's own: one heading per URL, one row per holder ─────────
    '.fdu-typehead{font-weight:600;margin:8px 0 2px;color:var(--gttx-fg2,#d6dee4);}' +
    // A URL's headline a quarter larger; its two buttons under it, over the entity lines and the size of Merge... (the user, 2026-12-08).
    '.fdu-urlhead{overflow-wrap:anywhere;font-size:1.25em;}.fdu-url-acts{display:flex;gap:4px;margin:2px 0 4px;}' +
    '.fdu-group{padding:0 0 .35rem 1.6rem;}' +
    '.fdu-ent-row{padding:1px 0;overflow-wrap:anywhere;}' +
    '.fdu-ent-row>*{margin-right:8px;}' +
    '.fdu-holder{display:inline-block;min-width:5.5em;color:var(--gttx-muted,#a7b6c2);}' +
    '.fdu-pair{display:flex;align-items:center;gap:8px;}.fdu-pair-acts{display:flex;gap:4px;flex:0 0 auto;}.fdu-pair-acts:empty{display:none;}.fdu-pair-rows{flex:1 1 auto;min-width:0;}' +
    '.fdu-urlhead a.fdu-key{color:inherit;}.fdu-chain{font-size:.85em;}.fdu-tally-num{color:var(--gttx-highlight,#ffc107);font-weight:600;}' +
    '.fdu-nomerge{color:var(--gttx-muted,#a7b6c2);}' +
    '.fdu-more{margin:.5rem 0;}' +
    // ── The plan of a merge ───────────────────────────────────────────────
    '.fdu-modal.fdu-plan{width:min(52rem,94vw);}' +
    '.fdu-mergeplan{flex:1 1 auto;min-height:8rem;overflow:auto;padding:.75rem 1rem;}' +
    '.fdu-plan-keep{display:flex;gap:.5rem;align-items:center;margin:0 0 .6rem;}' +
    '.fdu-select{width:auto;max-width:100%;padding-right:1.75rem;}.fdu-leave-pick{display:inline-flex;align-items:center;gap:.35rem;margin:0;white-space:nowrap;}' +
    '.fdu-plan-line{margin:.2rem 0;}' +
    '.fdu-filter{padding:.25rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);display:flex;gap:.35rem 1rem;' +
    'flex-wrap:wrap;align-items:center;font-size:var(--gttx-fs-body,.8rem);}' +
    '.fdu-filter-label{color:var(--gttx-muted,#a7b6c2);}' +
    '.fdu-spacer{flex:1 1 auto;}' +
    '.fdu-filter-type{display:inline-flex;gap:.25rem;align-items:center;margin:0;cursor:pointer;}' +
    '.fdu-id{color:var(--gttx-dim,#a0b0bc);}' +
    '.fdu-ent{text-decoration:none;}' +
    '.fdu-ent:hover{text-decoration:underline;}' +
    // ── The settings page: the shared description rules ───────────────────
    '.fdu-own-group .sub-heading{white-space:pre-wrap;}' +
    '.fdu-own-group .sub-heading .fdu-p{margin:0 0 .35em;}' +
    '.fdu-own-group .sub-heading .fdu-p:last-child{margin-bottom:0;}' +
    '.fdu-desc-collapsed .fdu-p:not(:first-child){display:none;}' +
    '.fdu-desc-toggle{display:block;margin-top:.25rem;padding:0;border:0;' +
    'background:none;color:var(--gttx-accent,#7cc4ff);font-size:var(--gttx-fs-body,.8rem);cursor:pointer;' +
    'text-decoration:underline;}';

  function injectStyle() { C.styleOnce(STYLE_ID, CSS); }

  // ── The task ──────────────────────────────────────────────────────────────
  //
  // Handled here, never by the server: a capture-phase click on our own task button opens the
  // dialog and stops Stash queueing a job that has no `exec` behind it.
  var TASK_NAME = 'Find Duplicate URLs...';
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

  var _active = null, _plan = null;
  function startRun() {
    if (_active) return;
    try { describeField(); } catch (e) { fdu('describing the custom field: ' + said(e)); }
    _active = new Run();
    _active.checkVersion();
    _active.sync();
    _active.autoScan();   // only where Remember Choices kept the tick
  }

  function Run() {
    var self = this;
    var kept = keptChoices();
    this.on = {};             // the kinds ticked: all, as it opens, unless remembered
    KINDS.forEach(function (k) { self.on[k.key] = kept && kept.on ? !!kept.on[k.key] : true; });
    // What is left off the list: a URL held only by the variants of one scene (on), or only by scenes of the same groups (off).
    this.leave = { variants: kept ? !!kept.variants : true, group: kept ? !!kept.group : false, accepted: kept ? kept.accepted !== false : true,
      mode: kept && kept.mode === 'in' ? 'in' : 'out' };   // Out: the ticked are left off the list; In: they alone are listed
    this.auto = !!(kept && kept.auto);
    this.remember = !!kept;
    this.groups = null;       // null until a scan has finished
    this.open = {};           // the URLs opened, by key
    this.shown = LIST;
    this.read = 0;
    this.notes = [];          // [kind, text] under the list
    this.logText = [];
    this.logDropped = 0;
    this.state = 'idle';      // 'scanning'
    this.stopping = false;
    this.stale = false;
    this.alive = true;
    this.variantKeys = null;  // Scene Variants' reading of a scene's keys, where it is installed
    this.variantField = '';   // and the custom field it keeps a variant's lines in
    this.inSet = null;        // scene id -> in a variant set already; null while unknown,
    this.noSets = '';         // and then why: still being read, unreadable, or written since
    this.scanned = [];        // the kinds the last scan read, in words
    this.spinEl = null;
    this.build();
  }

  Run.prototype.build = function () {
    injectStyle();
    var self = this;
    this.backdrop = el('div', 'fdu-backdrop');
    this.modal = el('div', 'fdu-modal fdu-tall');
    this.backdrop.appendChild(this.modal);

    var head = el('div', 'fdu-head');
    var foldTitle = head.appendChild(el('div', 'fdu-title', PLUGIN_NAME));
    this.staleEl = el('div', 'fdu-stale fdu-hidden', '');
    head.appendChild(this.staleEl);
    var foldPart1 = head.appendChild(el('div', 'fdu-legend', 'Every URL more than one scene, gallery, image, performer, studio or group holds, the fewest holders ' +
      'first: two holding one URL may be one thing entered twice. URLs are compared without their case, http:// or https://, a leading www., a #fragment and ' +
      'a last slash. The scan only reads, and opens and checks no URL. Nothing is written before the Merge or Apply of a plan that a button here opens - but for the two buttons under an opened URL\'s headline: Accept Duplicates, which records the URL on its holders, and the trash can, which deletes that URL from every entity holding it, at its second press.'));
    // The description folded under the title (Core's `foldDesc`).
    C.foldDesc(foldTitle, [foldPart1], 'fdu');
    this.modal.appendChild(head);

    this.filterEl = this.modal.appendChild(el('div', 'fdu-filter'));
    this.filterEl.appendChild(el('span', 'fdu-filter-label', 'Look in:'));
    this.boxes = {};
    KINDS.forEach(function (k) {
      var lab = el('label', 'fdu-filter-type fdu-kind-' + k.key), b = el('input');
      b.type = 'checkbox';
      b.checked = !!self.on[k.key];
      lab.title = '# ' + k.many + '\nOn, the URLs of your ' + k.many.toLowerCase() + ' are read at the next Scan and compared with the others\'.\n---\nIt changes the next scan alone. Kept for the next time only while Remember Choices is ticked.';
      b.addEventListener('change', function () { self.on[k.key] = !!b.checked; self.keep(); self.sync(); self.autoScan(); });
      lab.appendChild(b);
      lab.appendChild(el('span', null, ' ' + k.many));
      self.boxes[k.key] = b;
      self.filterEl.appendChild(lab);
      // COMPAT: a Core with no `filterTick`, where a filter stays a tick (since GTTxCore 6.82.0); remove when the Core floor is 6.82.0.
      if (C.filterTick) C.filterTick(lab, b);
    });
    // All On and All Off at the line's right end, over the six kinds: a filter's pair, named apart from a list's selection pair.
    this.filterEl.appendChild(el('span', 'fdu-spacer'));
    var allKinds = function (on) {
      KINDS.forEach(function (k) { self.on[k.key] = on; self.boxes[k.key].checked = on; });
      self.keep(); self.sync(); self.autoScan();
    };
    this.allBtn = this.filterEl.appendChild(button('All On', 'fdu-kinds-all'));
    this.allBtn.addEventListener('click', function () { if (!self.allBtn.disabled) allKinds(true); });
    this.noneBtn = this.filterEl.appendChild(button('All Off', 'fdu-kinds-none'));
    this.noneBtn.addEventListener('click', function () { if (!self.noneBtn.disabled) allKinds(false); });
    // What the list leaves out, and the two ticks about the dialog itself.
    this.leaveEl = this.modal.appendChild(el('div', 'fdu-filter fdu-leave'));
    // "Leave" and a choice of In or Out (the user, 2026-12-10: "Make 'Leave Out:' into a toggle 'Leave [Out / In <>]'"), as two joined
    // buttons in the order Face Identifier's review has them (the user, 2026-12-11: "2 joined buttons [In][Out] with the one in force lit").
    var modeLab = this.leaveEl.appendChild(el('label', 'fdu-filter-label fdu-leave-pick')), mode = el('select', 'input-control form-control fdu-select fdu-leave-mode');
    modeLab.appendChild(el('span', null, 'Leave '));
    [['in', 'In'], ['out', 'Out']].forEach(function (m) { mode.appendChild(el('option', null, m[1])).value = m[0]; });
    mode.value = this.leave.mode;
    modeLab.title = '# Leave Out or In ((Out by default))\nOut :: the URLs the buttons after it match are left off the list\n' +
      'In :: only the URLs they match are listed - everything else is left off\n---\nWith none of the three on, both list every URL found. ' +
      'It changes the list alone: no scan is run again for it. Kept for the next time only while Remember Choices is ticked.';
    mode.addEventListener('change', function () { self.leave.mode = mode.value === 'in' ? 'in' : 'out'; self.keep(); self.shown = LIST; self.render(); });
    modeLab.appendChild(mode);
    // COMPAT: a Core with no `filterChoice`, where the choice stays a dropdown (since GTTxCore 6.83.0); remove when the Core floor is 6.83.0.
    if (C.filterChoice) C.filterChoice(mode);
    var choice = function (cls, label, tip, get, set, filter) {
      var lab = el('label', 'fdu-filter-type ' + cls), b = el('input');
      b.type = 'checkbox';
      b.checked = get();
      lab.title = tip;
      b.addEventListener('change', function () { set(!!b.checked); self.keep(); });
      lab.appendChild(b);
      lab.appendChild(el('span', null, ' ' + label));
      self.leaveEl.appendChild(lab);
      // A filter is an on/off button; Auto-Scan and Remember Choices, about the dialog itself, stay ticks.
      // COMPAT: a Core with no `filterTick`, where a filter stays a tick (since GTTxCore 6.82.0); remove when the Core floor is 6.82.0.
      if (filter && C.filterTick) C.filterTick(lab, b);
      return b;
    };
    choice('fdu-leave-variants', 'Variants of One Scene', '# Leave out the variants of one scene ((on by default))\nOn, a URL held only by scenes that are variants of one scene is not listed: ' +
      'a full scene and its partial cuts share their page. Variants are told as ᝯㄝₓ Scene Variants tells them where it is installed, and by a shared stash-box link otherwise.\n\n' +
      'A URL that anything else holds too is listed whole.\n\nWith **Leave In** chosen before these buttons, it is the reverse: only such URLs are listed.\n---\nIt changes the list alone: no scan is run again for it. Kept for the next time only while Remember Choices is ticked.',
      function () { return self.leave.variants; }, function (v) { self.leave.variants = v; self.shown = LIST; self.render(); }, true);
    choice('fdu-leave-group', 'Scenes of the Same Groups', '# Leave out the scenes of the same groups ((off by default))\nOn, a URL held only by scenes that are in exactly the same groups, one at least, is not listed: ' +
      'the parts of one film each hold the film\'s page. A scene in one more group, or in none, does not count.\n\n' +
      'A URL that anything else holds too is listed whole.\n\nWith **Leave In** chosen before these buttons, it is the reverse: only such URLs are listed.\n---\nIt changes the list alone: no scan is run again for it. Kept for the next time only while Remember Choices is ticked.',
      function () { return self.leave.group; }, function (v) { self.leave.group = v; self.shown = LIST; self.render(); }, true);
    choice('fdu-leave-accepted', 'Accepted Duplicates', '# Leave out the accepted duplicates ((on by default))\nOn, a URL every one of its holders has accepted is not listed: ' +
      'Accept Duplicates, under an opened URL\'s headline, records it on each of them. A URL another entity has come to hold since is listed again, whole.\n\n' +
      'Off, they are listed with Take Back Acceptance in its place.\n\nWith **Leave In** chosen before these buttons, it is the reverse: only such URLs are listed.\n---\nIt changes the list alone: no scan is run again for it. Kept for the next time only while Remember Choices is ticked.',
      function () { return self.leave.accepted; }, function (v) { self.leave.accepted = v; self.shown = LIST; self.render(); }, true);
    this.leaveEl.appendChild(el('span', 'fdu-spacer'));
    choice('fdu-auto', 'Auto-Scan', '# Auto-Scan ((off by default))\nTicked, the scan runs by itself: now, each time a kind is turned on or off, and as the dialog opens while Remember Choices keeps this tick. ' +
      'Stop ends a scan as ever.\n---\nA scan only reads. With Images on in a large library it takes the longest.',
      function () { return self.auto; }, function (v) { self.auto = v; self.autoScan(); });
    choice('fdu-remember', 'Remember Choices', '# Remember Choices ((off by default))\nTick to keep the kinds that are on, Leave Out or In with its three buttons and Auto-Scan for the next time, in this browser. ' +
      'Unticked, nothing is kept and every opening starts as new: every kind, variants left out, no scan by itself.',
      function () { return self.remember; }, function (v) { self.remember = v; });
    this.progressRow = this.modal.appendChild(el('div', 'fdu-progress'));
    this.progressEl = this.progressRow.appendChild(el('span', null, ''));
    this.listEl = el('div', 'fdu-log');
    this.modal.appendChild(this.listEl);

    var foot = el('div', 'fdu-foot');
    this.rescanBtn = button('Scan', 'fdu-scan');
    paintButton(this.rescanBtn, 'btn-primary');   // blue: it reads
    this.stopBtn = button('Stop', 'fdu-stop fdu-hidden');
    this.closeBtn = button('Close', 'fdu-close');
    this.copyBtn = button('Copy Log', 'fdu-copy');
    this.copyBtn.title = '# Copy the counters, the list and every message as plain text';
    this.saveLogBtn = button('Save Log', 'fdu-savelog');
    this.saveLogBtn.title = '# Download what **Copy Log** copies as a text file named by the date and time';
    this.rescanBtn.addEventListener('click', function () { if (!self.rescanBtn.disabled) self.scan(); });
    this.stopBtn.addEventListener('click', function () {
      if (self.state === 'idle' || self.stopping) return;
      self.stopping = true;
      self.sync();
    });
    this.closeBtn.addEventListener('click', function () { self.close(); });
    this.copyBtn.addEventListener('click', function () { self.copyLog(); });
    this.saveLogBtn.addEventListener('click', function () { saveLogFile('find-duplicate-urls', self.logLines()); });
    // At the footer's right, as Group Organizer's and Scan for Face ID's: every URL listed opened, or folded.
    this.expandBtn = button('Expand All', 'fdu-expand');
    this.collapseBtn = button('Collapse All', 'fdu-collapse');
    this.expandBtn.addEventListener('click', function () { if (self.expandBtn.disabled) return; self.listed().forEach(function (g) { self.open[g.key] = true; }); self.render(); });
    this.collapseBtn.addEventListener('click', function () { if (self.collapseBtn.disabled) return; self.open = {}; self.render(); });
    // The footer's one order (`.docs/decisions/dialog-chrome.md`): the way out, Stop, the read, Copy Log, Save Log. This dialog has no write.
    [this.closeBtn, this.stopBtn, this.rescanBtn, this.copyBtn, this.saveLogBtn, el('span', 'fdu-spacer'), this.expandBtn, this.collapseBtn].forEach(function (b) { foot.appendChild(b); });
    this.modal.appendChild(foot);

    C.wireEscape(this, 'fdu');
    document.body.appendChild(this.backdrop);
  };

  Run.prototype.show = function (node, visible) {
    node.className = node.className.replace(/\s*fdu-hidden/g, '') + (visible ? '' : ' fdu-hidden');
  };

  Run.prototype.checkVersion = function () {
    var self = this;
    C.installedVersion(PLUGIN_ID, 'FDUPluginVersion').then(function (installed) {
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

  // One kind read whole, a page at a time: only what holds a URL at all. Resolves to its entities, or null where Stop ended it.
  Run.prototype.readKind = function (k) {
    var self = this, all = [];
    var query = 'query FDU' + k.many + '($f: ' + k.type + ', $page: Int!, $n: Int!) { ' + k.find + '(' + k.arg + ': $f, filter: { per_page: $n, page: $page, sort: "id", direction: ASC }) { count ' + k.key + ' { ' +
      k.ask + ' custom_fields } } }';
    function page(n) {
      if (self.stopping || !self.alive) return Promise.resolve(null);
      return gqlRequest(query, { f: { url: { value: '', modifier: 'NOT_NULL' } }, page: n, n: PAGE_SIZE }).then(function (d) {
        var f = (d || {})[k.find] || {}, list = f[k.key] || [];
        all = all.concat(list);
        self.read += list.length;
        self.progressEl.textContent = 'Reading the ' + k.many.toLowerCase() + '… ' + plural(self.read, 'entity', 'entities') + ' with a URL read so far.';
        return list.length < PAGE_SIZE || all.length >= (Number(f.count) || 0) ? all : page(n + 1);
      });
    }
    return page(1);
  };

  // The ticked kinds read one after the other, then compared. A scan that failed or was stopped lists nothing.
  Run.prototype.scan = function () {
    if (this.state !== 'idle') return;
    var self = this, kinds = KINDS.filter(function (k) { return self.on[k.key]; }), byKind = {};
    this.state = 'scanning';
    this.stopping = false;
    this.groups = null;
    this.open = {};
    this.shown = LIST;
    this.read = 0;
    this.notes = [];
    this.render();
    var svr = (coop().api || {})[SVR_ID];
    var ready = svr && typeof svr.stashIds === 'function' ? Promise.resolve(svr.stashIds()).then(function (o) { self.variantKeys = o && typeof o.of === 'function' ? o.of : null; self.variantField = (o && o.field) || ''; }, function () { self.variantKeys = null; self.variantField = ''; })
      : Promise.resolve();
    ready.then(function () {
      return kinds.reduce(function (p, k) {
        return p.then(function (ok) {
          if (!ok) return false;
          return self.readKind(k).then(function (list) { if (!list) return false; byKind[k.key] = list; return true; });
        });
      }, Promise.resolve(true));
    }).then(function (ok) {
      if (!self.alive) return;
      self.state = 'idle';
      if (!ok) { self.msg('INFO', 'Stopped: nothing is listed from a scan that did not finish.'); self.render(); return; }
      self.groups = matches(byKind);
      self.scanned = kinds.map(function (k) { return k.many.toLowerCase(); });
      self.render();
      // Which scenes are in a variant set already, for Create Variant Set: ᝯㄝₓ Scene Variants' own reading, after the list is up.
      self.inSet = null;
      self.noSets = 'The variant sets are still being read: it is not known yet whether one of these two is in a set already.';
      if (!byKind.scenes || !svr || typeof svr.variantSets !== 'function') { self.inSet = {}; return; }
      Promise.resolve().then(function () { return svr.variantSets(); }).then(function (sets) {
        var has = {};
        (sets || []).forEach(function (set) { if (set.length > 1) set.forEach(function (sc) { has[String(sc.id)] = true; }); });
        if (!self.alive || self.state === 'scanning') return;
        self.inSet = has;
        self.render();
      }, function (e) {
        if (!self.alive || self.state === 'scanning') return;
        self.noSets = 'The variant sets could not be read, so it is not known whether one of these two is in a set already: press Scan to read again.';
        self.msg('WARN', 'The variant sets could not be read (' + said(e) + '), so Create Variant Set is off: press Scan to read again.');
        self.render();
      });
    }, function (e) {
      if (!self.alive) return;
      self.state = 'idle';
      self.msg('ERROR', 'The scan failed (' + said(e) + '): nothing is listed from a scan that did not finish. Press Scan to try again.');
      self.render();
    });
  };

  // The choices as they stand, kept or forgotten by the Remember Choices tick.
  Run.prototype.keep = function () {
    if (!keepChoices({ remember: this.remember, on: this.on, variants: this.leave.variants, group: this.leave.group, accepted: this.leave.accepted, mode: this.leave.mode, auto: this.auto })) this.msg('WARN', 'This browser would not keep the choices: they hold for this opening alone.');
  };
  // Auto-Scan's press: made where Scan could be pressed.
  Run.prototype.autoScan = function () {
    var self = this;
    if (this.auto && this.alive && this.state === 'idle' && KINDS.some(function (k) { return self.on[k.key]; })) this.scan();
  };
  // A scene's keys as a variant: Scene Variants' reading where it is installed, its stash-box links otherwise.
  Run.prototype.keysOf = function (e) {
    var of = this.variantKeys, k = null;
    try { k = of ? of(e) : null; } catch (x) { k = null; }
    return Array.isArray(k) ? k : boxKeys(e);
  };
  // Holders that are all scenes of one variant set: one key at least is every one's.
  Run.prototype.oneSet = function (items) {
    var self = this, common = null;
    return items.every(function (x) {
      if (x.kind !== 'scenes') return false;
      var keys = self.keysOf(x.e);
      common = common ? common.filter(function (k) { return keys.indexOf(k) !== -1; }) : keys;
      return common.length > 0;
    });
  };
  // Every holder of the URL has it in its accepted list.
  Run.prototype.accepted = function (g) { return g.items.every(function (x) { return acceptedOf(x.e).indexOf(g.key) !== -1; }); };
  // The URLs listed: what the scan found, less what the Leave ticks match - or, with Leave In, those alone; none ticked, all of it.
  Run.prototype.listed = function () {
    var self = this, L = this.leave, any = L.variants || L.group || L.accepted;
    var hit = function (g) { return (L.variants && self.oneSet(g.items)) || (L.group && oneGroup(g.items)) || (L.accepted && self.accepted(g)); };
    return (this.groups || []).filter(function (g) { return L.mode === 'in' ? !any || hit(g) : !hit(g); });
  };
  // Two scenes Scene Variants - or, without it, a shared stash-box link - knows as variants of one scene: never offered as a
  // merge (the user, 2026-12-05: "no merge, when two scenes of one URL are known variants, offer it otherwise").
  Run.prototype.variants = function (a, b) {
    var of = this.variantKeys, ka, kb;
    try { ka = of ? of(a) : null; kb = of ? of(b) : null; } catch (e) { ka = kb = null; }
    if (!Array.isArray(ka) || !Array.isArray(kb)) { ka = boxKeys(a); kb = boxKeys(b); }
    return ka.some(function (k) { return kb.indexOf(k) !== -1; });
  };

  Run.prototype.entityRow = function (x) {
    var k = KIND_BY[x.kind], e = x.e, row = el('div', 'fdu-ent-row');
    row.appendChild(el('span', 'fdu-holder', C.nameLead(k.label, ownName(e)).replace(/ $/, '')));
    var a = el('a', 'fdu-ent', ((ownName(e) || C.entityFile(e)) + idTag(e.id, ownName(e) || C.entityFile(e))).replace(/^ /, ''));
    a.href = k.route + e.id;
    a.target = linkTarget();
    a.rel = 'noopener noreferrer';
    entityTip(a, x.kind, String(e.id));
    row.appendChild(a);
    // COMPAT: a Core with no `boxMark`, where nothing gets the mark (since GTTxCore 6.67.0); remove when the Core floor is 6.67.0.
    // A scene's mark by its variant custom field too, where ᝯㄝₓ Scene Variants names the field: a stash-id kept there only, or a local set id only.
    var held = x.kind === 'scenes' && this.variantField ? String((e.custom_fields || {})[this.variantField] || '').split('\n') : null;
    var sb = C.boxMark ? C.boxMark(e.stash_ids, x.kind, held) : null;
    if (sb) row.appendChild(sb);
    return row;
  };

  // What two of one kind are offered: Merge..., and for two scenes Create Variant Set... - or `note`, why neither (the user,
  // 2026-12-05: "no merge, when two scenes of one URL are known variants"). { buttons: [], note: '' }.
  Run.prototype.pairActs = function (k, x, y) {
    var self = this, names = textOf(k.key, x.e) + ' and ' + textOf(k.key, y.e);
    if (k.key === 'scenes' && this.variants(x.e, y.e)) return { buttons: [], note: 'Variants of one scene: no merge is offered.' };
    var b = button('Merge...', 'fdu-merge'), fid = (coop().api || {})[FID_ID], theirs = k.key === 'performers' && !!fid && typeof fid.mergePerformers === 'function';
    paintButton(b, PLUGIN_BTN_VARIANT);
    // COMPAT: a Core with no `mergeRecorded`, where a merge would not reach Undo History (since GTTxCore 6.71.0); remove when the Core floor is 6.71.0.
    b.disabled = !theirs && !C.mergeRecorded;
    b.title = b.disabled ? 'Merge needs ᝯㄝₓ Core 6.71.0 or later: update Core, then reload the page.' : '# Merge...\nOpens the plan of a merge of ' + C.tipEsc(names) + ': which is kept, what moves and what the other alone holds. ' +
      'Nothing is written before the plan\'s own Merge.' + (k.key === 'performers' ? '\n---\nWith ᝯㄝₓ Face Identifier installed the plan is its Merge Performers, which fills and picks values and can undo; without it, Stash\'s plain merge behind a short plan.' : '');
    b.addEventListener('click', function () { if (!b.disabled) self.merge(k.key, x.e, y.e); });
    if (k.key !== 'scenes') return { buttons: [b], note: '' };
    // Two scenes that are one work in two cuts are no duplicate: a variant set, which ᝯㄝₓ Scene Variants makes (the user, 2026-12-06).
    var v = button('Create Variant Set...', 'fdu-variant'), svr = (coop().api || {})[SVR_ID], ka = this.keysOf(x.e), kb = this.keysOf(y.e);
    var inSet = function (e) { return self.inSet && self.inSet[String(e.id)] ? textOf('scenes', e) : ''; }, taken = inSet(x.e) || inSet(y.e);
    // COMPAT: a Scene Variants that lends no `join` (since SceneVariants 4.33.0); remove when no older one is in use.
    var why = !svr ? 'Create Variant Set needs ᝯㄝₓ Scene Variants: install and enable it, then reload the page.'
      : typeof svr.join !== 'function' ? 'Create Variant Set needs ᝯㄝₓ Scene Variants 4.33.0 or later: update it, then reload the page.'
        : this.state !== 'idle' ? (this.state === 'deleting' ? 'Not while a change is being written.' : 'Not while a scan runs.')
          : !this.inSet ? this.noSets
            : taken ? C.tipEsc(taken) + ' is in a variant set already: add the other to that set from the scene\'s own page, with Join as Variant... on its Variants tab.'
              : ka.length && kb.length ? 'The two name different works: each holds a stash-id, or a line of the variant custom field, the other does not share.' : '';
    paintButton(v, PLUGIN_BTN_VARIANT);
    v.disabled = !!why;
    v.title = why || '# Create Variant Set...\nFor two cuts of one work - a full scene and its trailer - rather than one scene entered twice. Opens ᝯㄝₓ Scene Variants\' plan to make ' + C.tipEsc(names) +
      ' variants of one scene: ' + (ka.length || kb.length ? 'the stash-id one of them holds is written into the variant custom field of the other'
        : 'neither holds a stash-id, so a new local id is written into the variant custom field of both') +
      '. Once that is written, its Migrate & Flag Variants plan follows for the set: the variant tag, and the stash-ids a partial-duration scene gives up.\n---\nNothing is written before each plan\'s own Apply.';
    v.addEventListener('click', function () {
      if (v.disabled || self.state !== 'idle') return;
      var behind = { closed: false, reread: function () { self.joined(x, y); } };
      if (svr.join(x.e.id, y.e.id, behind) === false) { self.msg('WARN', 'ᝯㄝₓ Scene Variants did not open its plan: it has a dialog open already.'); self.render(); }
    });
    return { buttons: [b, v], note: '' };
  };
  // Scene Variants wrote for two listed scenes: the two are read again, so their line shows what they are now - the mark of their
  // set, and no offer for two variants of one scene - without a Scan (the user, 2026-12-09: "the [Create Variant Set...] is disable
  // but the set does mot show the Red variant set ID"). Where they cannot be read, the list says it is of before the write.
  Run.prototype.joined = function (x, y) {
    var self = this;
    if (!this.alive) return;
    gqlRequest('query FDUJoined($ids: [ID!]) { findScenes(ids: $ids) { scenes { ' + KIND_BY.scenes.ask + ' custom_fields } } }', { ids: [String(x.e.id), String(y.e.id)] }).then(function (d) {
      if (!self.alive) return;
      var got = (((d || {}).findScenes) || {}).scenes || [];
      if (got.length < 2) throw new Error('Stash returned ' + got.length + ' of the two scenes');
      got.forEach(function (sc) { [x, y].forEach(function (z) { if (String(z.e.id) === String(sc.id)) Object.assign(z.e, sc); }); });
      if (self.inSet) self.inSet[String(x.e.id)] = self.inSet[String(y.e.id)] = true;
      // Said, since a URL only the two hold leaves the list with the default Leave Out tick.
      self.msg('INFO', textOf('scenes', x.e) + ' and ' + textOf('scenes', y.e) + ' were read again after ᝯㄝₓ Scene Variants wrote' +
        (self.leave.mode !== 'in' && self.leave.variants && self.variants(x.e, y.e) ? ': they are variants of one scene now, which Leave Out Variants of One Scene takes off this list.' : '.'));
      self.render();
    }).catch(function (e) {
      if (!self.alive) return;
      self.inSet = null;
      self.noSets = 'A variant set was written since this list was read: press Scan to read again.';
      self.msg('WARN', 'A variant set was written, and the two scenes could not be read again (' + said(e) + '): this list is of before it. Press Scan to read again.');
      self.render();
    });
  };
  // Three of one kind: each pair a line under them, named, since no button can stand before a pair there. More than
  // `PAIRS_MOST` of a kind are offered nothing.
  Run.prototype.mergeRows = function (g, into) {
    var self = this;
    KINDS.filter(function (k) { return k.merge; }).forEach(function (k) {
      var of = g.items.filter(function (x) { return x.kind === k.key; });
      if (of.length < 3) return;
      if (of.length > PAIRS_MOST) {
        into.appendChild(el('div', 'fdu-ent-row fdu-nomerge', plural(of.length, k.label.toLowerCase(), k.many.toLowerCase()) + ' hold this URL: more than ' + PAIRS_MOST + ', so no merge is offered among them.'));
        return;
      }
      of.forEach(function (x, i) {
        of.slice(i + 1).forEach(function (y) {
          var row = el('div', 'fdu-ent-row'), acts = self.pairActs(k, x, y), names = textOf(k.key, x.e) + ' and ' + textOf(k.key, y.e);
          if (acts.note) { row.className += ' fdu-nomerge'; row.textContent = names + ': ' + acts.note.charAt(0).toLowerCase() + acts.note.slice(1); into.appendChild(row); return; }
          // The names stand right of the buttons however long they are, centered on them, as two entities' lines do (the user, 2026-12-08).
          var pair = into.appendChild(el('div', 'fdu-pair')), col = pair.appendChild(el('div', 'fdu-pair-acts'));
          acts.buttons.forEach(function (b) { col.appendChild(b); });
          row.textContent = names;
          pair.appendChild(el('div', 'fdu-pair-rows')).appendChild(row);
        });
      });
    });
  };

  Run.prototype.render = function () {
    var self = this, list = this.listEl, gs = this.listed();
    while (list.firstChild) list.removeChild(list.firstChild);
    gs.slice(0, this.shown).forEach(function (g) {
      var open = !!self.open[g.key], head = list.appendChild(el('div', 'fdu-typehead fdu-urlhead gttx-fold'));
      head.appendChild(el('span', 'gttx-twisty', open ? '▾' : '▸'));
      // The URL a link, as its first holder spells it, the chain after it (the user, 2026-12-06: "Make the URL a link (with the chain glyph at the end)"); it opens in a new tab, as Core's `linkTarget()` says.
      var link = head.appendChild(el('a', 'fdu-key', g.key)), href = String(g.items[0].url).trim();
      link.href = /^[a-z][a-z0-9+.-]*:\/\//i.test(href) ? href : 'https://' + href;
      link.target = linkTarget();
      link.rel = 'noopener noreferrer';
      link.appendChild(el('span', 'fdu-chain', ' 🔗'));
      link.title = '# Open this URL\n' + C.tipEsc(link.href) + '\n---\nYour browser opens it, in a new tab: this plugin itself never requests a URL.';
      head.appendChild(el('span', 'fdu-id', ' - ' + countsText(g.items)));
      // Accept Duplicates, or Take Back Acceptance where every holder has accepted it: written from the button, as the trash can.
      // Both stand under the headline, in sight only while it is open (the user, 2026-12-08: "under the headline, not visible when collapsed").
      var urlActs = el('div', 'fdu-url-acts'), took = self.accepted(g), acc = urlActs.appendChild(button((took ? 'Take Back Acceptance' : 'Accept Duplicates') + C.pressDots('write'), 'fdu-accept'));
      paintButton(acc, PLUGIN_BTN_VARIANT);   // orange: it writes
      acc.disabled = self.state !== 'idle';
      acc.title = self.state === 'deleting' ? 'A change is being written: wait for it, or press Stop.' : acc.disabled ? 'Not while a scan runs.'
        : took ? '# Take back the acceptance of this URL\n' + C.tipEsc(g.key) + '\nRemoves it from the "' + ACCEPT_FIELD + '" custom field of its ' + countsText(g.items) + ', so it is listed as any other URL more than one entity holds.\n---\n' +
          'Writes from this button, with no plan to review: one entity a write, each recorded in Undo History.'
          : '# Accept these duplicates\n' + C.tipEsc(g.key) + '\nRecords this URL as rightly shared on each of its ' + countsText(g.items) + ', in their "' + ACCEPT_FIELD + '" custom field. ' +
            'It is then left out of this list while Leave Out: Accepted Duplicates is on - until another entity holds it too, which lists it again.\n---\n' +
            'Writes from this button, with no plan to review: one entity a write, each recorded in Undo History. No URL is changed.';
      acc.addEventListener('click', function () { if (!acc.disabled && C.pressTwice(self, acc, 'write', took ? 'take it back' : 'accept them', 'accept:' + g.key)) self.acceptUrl(g, !took); });
      // The trash can (the user, 2026-12-06: "put a delete button for each URL header (trash can icon - double click), to delete that link on
      // all entiies having it"): it writes at its second press with no plan dialog - the line it stands on says who holds the URL.
      var del = urlActs.appendChild(button('🗑' + C.pressDots('danger'), 'fdu-del'));
      paintButton(del, 'btn-danger');   // red: it deletes
      del.disabled = self.state !== 'idle';
      del.title = self.state === 'deleting' ? 'A change is being written: wait for it, or press Stop.' : del.disabled ? 'Not while a scan runs.'
        : '# Delete this URL from every entity holding it\n' + C.tipEsc(g.key) + '\nHeld by ' + countsText(g.items) + '. Each is read again first, and only this URL leaves its list - in every spelling that compares equal to it.\n---\n' +
          'Writes at the second press, with no plan to review: one entity a write, each recorded in Undo History, which can take it back. Nothing is asked of the URL itself.';
      del.addEventListener('click', function () { if (!del.disabled && C.pressTwice(self, del, 'danger', 'delete it', g.key)) self.dropUrl(g); });
      foldable(head, open, '# ' + C.tipEsc(g.key) + '\nHeld by ' + countsText(g.items) + '.\n\n' + (open ? 'Click to fold it.' : 'Click to list them, each a link, with Merge... where Stash can merge two of them.'));
      head.addEventListener('click', function (ev) {
        for (var t = ev && ev.target; t && t !== head; t = t.parentNode) if (/^(a|button)$/.test(String(t.tagName || '').toLowerCase())) return;   // the link is the link's, the trash can the trash can's
        if (self.open[g.key]) delete self.open[g.key]; else self.open[g.key] = true;
        self.render();
      });
      if (!open) return;
      var body = list.appendChild(el('div', 'fdu-group'));
      body.appendChild(urlActs);
      // A kind's holders together. Two that Stash can merge stand behind their buttons, which straddle the two lines (the user,
      // 2026-12-06: "move the [Merge] button in front the entities (stradling both line). Drop the text").
      KINDS.forEach(function (k) {
        var of = g.items.filter(function (x) { return x.kind === k.key; });
        if (!of.length) return;
        if (!k.merge || of.length !== 2) { of.forEach(function (x) { body.appendChild(self.entityRow(x)); }); return; }
        var acts = self.pairActs(k, of[0], of[1]), pair = body.appendChild(el('div', 'fdu-pair')), col = pair.appendChild(el('div', 'fdu-pair-acts')), rows = pair.appendChild(el('div', 'fdu-pair-rows'));
        acts.buttons.forEach(function (b) { col.appendChild(b); });
        of.forEach(function (x) { rows.appendChild(self.entityRow(x)); });
        if (acts.note) rows.appendChild(el('div', 'fdu-ent-row fdu-nomerge', acts.note));
      });
      self.mergeRows(g, body);
    });
    if (gs.length > this.shown) {
      var more = button('Show ' + Math.min(LIST, gs.length - this.shown) + ' More', 'fdu-more');
      more.title = 'List the next URLs: ' + this.shown + ' of ' + gs.length + ' are shown.';
      more.addEventListener('click', function () { self.shown += LIST; self.render(); });
      list.appendChild(more);
    }
    this.notes.forEach(function (n) {
      var line = el('div', 'fdu-line fdu-' + n[0]);
      line.textContent = '[' + n[0] + '] ' + n[1];
      idMarks(line);
      list.appendChild(line);
    });
    this.sync();
  };

  Run.prototype.sync = function () {
    var self = this, deleting = this.state === 'deleting', scanning = this.state === 'scanning' || deleting, none = !KINDS.some(function (k) { return self.on[k.key]; }), b = this.rescanBtn;
    var busy = deleting ? 'Not while a change is being written.' : 'Not while a scan runs.';
    KINDS.forEach(function (k) { self.boxes[k.key].disabled = scanning; });
    this.show(this.stopBtn, scanning);
    this.stopBtn.disabled = this.stopping;
    this.stopBtn.title = deleting ? '# Stop the write\nAfter the entity being written. Those written keep the change, which Undo History holds; the others are as they were.'
      : '# Stop the scan\nAfter the request in flight. Nothing is listed from a scan that did not finish.';
    // A dialog is left freely while it reads; a write holds the exit and offers Stop.
    this.closeBtn.disabled = deleting;
    this.closeBtn.title = deleting ? 'A change is being written: Stop ends it after the entity being written.' : 'Close the dialog. A scan stops, and its list goes with the dialog.';
    b.disabled = scanning || none;
    var every = KINDS.every(function (k) { return self.on[k.key]; }), gs = this.listed(), opened = gs.filter(function (g) { return self.open[g.key]; }).length;
    this.noneBtn.disabled = scanning || none;
    this.noneBtn.title = scanning ? busy : none ? 'No kind is on.' : '# Turn off every kind\nScan is then off until one is on.';
    this.allBtn.disabled = scanning || every;
    this.allBtn.title = scanning ? busy : every ? 'Every kind is on.' : '# Turn on every kind\nScenes, galleries, images, performers, studios and groups are all read at the next Scan.';
    this.expandBtn.disabled = !gs.length || opened === gs.length;
    this.expandBtn.title = !gs.length ? 'No URL is listed.' : opened === gs.length ? 'Every URL listed is open.' : '# Open every URL listed\nEach to its holders, those behind Show More too.\n---\nOnly the view changes.';
    this.collapseBtn.disabled = !opened;
    this.collapseBtn.title = !opened ? 'No URL listed is open.' : '# Fold every URL listed\n---\nOnly the view changes.';
    b.title = deleting ? busy : scanning ? 'A scan is running: Stop ends it.' : none ? 'Turn a kind on to look in first.'
        : '# Scan\nReads the URLs of every kind that is on from Stash, a thousand entities a request, and lists each URL more than one of them holds.\n---\nIt only reads.';
    if (deleting) this.progressEl.textContent = 'Writing to the holders of a URL, one entity a write…';
    else if (!scanning) {
      // What is listed first, its number in the highlight (the user, 2026-12-06: "I want to see the main number first ... and highlight the 230").
      var pe = this.progressEl;
      pe.textContent = '';
      if (!this.groups) pe.appendChild(document.createTextNode('Turn on the kinds to look in, then press Scan.'));
      else {
        pe.appendChild(document.createTextNode('Results: '));
        pe.appendChild(el('span', 'fdu-tally-num', String(gs.length)));
        pe.appendChild(document.createTextNode(' ' + (gs.length === 1 ? 'URL' : 'URLs') + ' listed' + (gs.length > this.shown ? ' (showing ' + this.shown + ')' : '') + '. ' +
          (this.groups.length ? plural(this.groups.length, 'URL') + ' held by more than one entity' : 'No URL is held by more than one entity') + ', among ' +
          plural(this.read, 'entity', 'entities') + ' with a URL (' + this.scanned.join(', ') + ').' +
          (gs.length < this.groups.length ? ' ' + (this.groups.length - gs.length) + ' left out by the buttons above.' : '')));
      }
    }
    // While reading, Core's busy cursor turns at the end of the progress line.
    if (scanning && !this.spinEl) this.spinEl = this.progressRow.appendChild(C.busyCursor('span', 'fdu-spin'));
    else if (!scanning && this.spinEl) { if (this.spinEl.parentNode) this.spinEl.parentNode.removeChild(this.spinEl); this.spinEl = null; }
  };

  // A merge's plan: Face Identifier's for two performers where it is installed, this plugin's own otherwise and for two scenes.
  Run.prototype.merge = function (kind, a, b) {
    if (_plan || this.state !== 'idle') return;
    var self = this, fid = (coop().api || {})[FID_ID];
    if (kind === 'performers' && fid && typeof fid.mergePerformers === 'function') {
      // The list behind Face Identifier's dialog: the one deleted leaves it; after an Undo there it no longer says what Stash holds.
      var behind = { closed: false, drop: function (src) { self.drop(kind, src); },
        reread: function () { self.msg('WARN', 'A merge was undone or half undone: this list is of before it. Press Scan to read again.'); self.render(); } };
      if (fid.mergePerformers(a.id, b.id, behind) === false) { this.msg('WARN', 'ᝯㄝₓ Face Identifier did not open its merge: it has one open already, or its ᝯㄝₓ Core is too old to record one.'); this.render(); }
      return;
    }
    _plan = new PlanRun(this, kind, a.id, b.id);
  };
  // After a merge: the one deleted leaves every URL, and a URL left with one holder leaves the list. Nothing is read again.
  Run.prototype.drop = function (kind, id) {
    if (!this.alive || !this.groups) return;
    this.groups.forEach(function (g) { g.items = g.items.filter(function (x) { return !(x.kind === kind && String(x.e.id) === String(id)); }); });
    this.groups = this.groups.filter(function (g) { return g.items.length > 1; });
    this.render();
  };

  // A URL deleted from every entity holding it, from the trash can on its line. The hazards, each with its guard:
  // the list is of the last scan, so each holder is read again by id and only the spellings that compare equal to this URL
  // (`canonical`) leave its list - an entity that no longer holds it, or is gone, is written nothing; a second run finds none
  // to take; one entity a write, so a failure or Stop leaves the rest holding it, said in the line under the list; `urls` in
  // an update replaces the whole list (Stash, graphql/schema/types/*.graphql: `urls: [String!]` in each UpdateInput), so the
  // list sent is the one just read less this URL, and a change made between that read and the write is lost as any last
  // write loses one. Nothing but the URL is deleted. Each write is in Undo History as one run, where it is running.
  Run.prototype.dropUrl = function (g) {
    if (this.state !== 'idle' || !this.alive) return;
    var self = this, J = coop().journal, pass = null, done = 0, gone = 0, failed = '';
    var lease = C.lease(PLUGIN_ID, PLUGIN_SHORT_NAME + ' (delete a URL)', LEASE_TTL_MS);
    this.state = 'deleting';
    this.stopping = false;
    this.render();
    g.items.reduce(function (p, x) {
      return p.then(function () {
        if (self.stopping || failed) return null;
        var k = KIND_BY[x.kind], id = String(x.e.id);
        return gqlRequest('query FDUHolder($id: ID!) { find' + k.label + '(id: $id) { id urls } }', { id: id }).then(function (d) {
          var now = (d || {})['find' + k.label], was = (now && now.urls) || [], left = was.filter(function (u) { return canonical(u) !== g.key; });
          x.e.urls = was;
          if (left.length === was.length) { gone++; return null; }
          var forward = { id: id, urls: left };
          return gqlRequest('mutation FDUDropUrl($input: ' + k.label + 'UpdateInput!) { ' + k.label.toLowerCase() + 'Update(input: $input) { id } }', { input: forward }).then(function () {
            done++;
            x.e.urls = left;
            if (!J || typeof J.pass !== 'function') return;
            pass = pass || J.pass({ plugin: PLUGIN_SHORT_NAME, label: 'A URL deleted from its holders' });
            pass.add(x.kind, id, ownName(x.e), forward, { id: id, urls: was });
          });
        }).then(null, function (e) { failed = textOf(x.kind, x.e) + ' (' + said(e) + ')'; });
      });
    }, Promise.resolve()).then(function () {
      if (!done) return '';
      if (!pass) return ' Undo History is not running, so this is not recorded.';
      return pass.finish().then(function () { return ' Undo History can take it back.'; }, function () { return ' Undo History could not record it.'; });
    }).then(function (undo) {
      var rest = g.items.length - done - gone;
      lease.release();
      self.state = 'idle';
      if (!self.alive) return;
      self.msg(failed ? 'ERROR' : rest ? 'WARN' : 'INFO', 'Deleted ' + g.key + ' from ' + plural(done, 'entity', 'entities') + (gone ? '; ' + plural(gone, 'entity', 'entities') + ' no longer held it' : '') +
        (failed ? '; it failed at ' + failed + ', and ' + plural(rest, 'entity still holds', 'entities still hold') + ' it' : rest ? '; stopped, and ' + plural(rest, 'entity still holds', 'entities still hold') + ' it' : '') + '.' + undo);
      // Who still holds it stays on its line; a URL left with one holder is no duplicate and leaves the list.
      g.items = g.items.filter(function (x) { return (x.e.urls || []).some(function (u) { return canonical(u) === g.key; }); });
      self.groups = (self.groups || []).filter(function (o) { return o.items.length > 1; });
      self.render();
    });
  };

  // A URL accepted as rightly shared - or its acceptance taken back - on every entity holding it. As `dropUrl`: each holder is
  // read again by id, and only its accepted list changes, by this one line; a holder that says so already is written
  // nothing; one entity a write under the lease, Stop or a failure leaving the rest as they were; each write is in Undo
  // History with the field as it was. `custom_fields: { partial }` sets the one field and `{ remove }` takes it off (Stash,
  // graphql/schema/types/*.graphql, `CustomFieldsInput`), so no other field of the entity is touched.
  Run.prototype.acceptUrl = function (g, on) {
    if (this.state !== 'idle' || !this.alive) return;
    var self = this, J = coop().journal, pass = null, done = 0, same = 0, failed = '';
    var lease = C.lease(PLUGIN_ID, PLUGIN_SHORT_NAME + ' (accept a URL)', LEASE_TTL_MS);
    var input = function (id, lines) {
      var cf = {};
      if (!lines.length) return { id: id, custom_fields: { remove: [ACCEPT_FIELD] } };
      cf[ACCEPT_FIELD] = lines.join('\n');
      return { id: id, custom_fields: { partial: cf } };
    };
    this.state = 'deleting';
    this.stopping = false;
    this.render();
    g.items.reduce(function (p, x) {
      return p.then(function () {
        if (self.stopping || failed) return null;
        var k = KIND_BY[x.kind], id = String(x.e.id);
        return gqlRequest('query FDUAccepted($id: ID!) { find' + k.label + '(id: $id) { id custom_fields } }', { id: id }).then(function (d) {
          var now = (d || {})['find' + k.label];
          if (!now) { same++; return null; }
          var was = acceptedOf(now), next = on ? (was.indexOf(g.key) === -1 ? was.concat([g.key]) : was) : was.filter(function (l) { return l !== g.key; });
          x.e.custom_fields = now.custom_fields || {};
          if (next.length === was.length) { same++; return null; }
          var forward = input(id, next);
          return gqlRequest('mutation FDUAccept($input: ' + k.label + 'UpdateInput!) { ' + k.label.toLowerCase() + 'Update(input: $input) { id } }', { input: forward }).then(function () {
            done++;
            var cf = {}, has = x.e.custom_fields;
            Object.keys(has).forEach(function (n) { if (n !== ACCEPT_FIELD) cf[n] = has[n]; });
            if (next.length) cf[ACCEPT_FIELD] = next.join('\n');
            x.e.custom_fields = cf;
            if (!J || typeof J.pass !== 'function') return;
            pass = pass || J.pass({ plugin: PLUGIN_SHORT_NAME, label: on ? 'A duplicate URL accepted on its holders' : 'A duplicate URL\'s acceptance taken back' });
            pass.add(x.kind, id, ownName(x.e), forward, input(id, was));
          });
        }).then(null, function (e) { failed = textOf(x.kind, x.e) + ' (' + said(e) + ')'; });
      });
    }, Promise.resolve()).then(function () {
      if (!done) return '';
      if (!pass) return ' Undo History is not running, so this is not recorded.';
      return pass.finish().then(function () { return ' Undo History can take it back.'; }, function () { return ' Undo History could not record it.'; });
    }).then(function (undo) {
      var rest = g.items.length - done - same;
      lease.release();
      self.state = 'idle';
      if (!self.alive) return;
      self.msg(failed ? 'ERROR' : rest ? 'WARN' : 'INFO', (on ? 'Accepted ' + g.key + ' as a duplicate on ' : 'Took back the acceptance of ' + g.key + ' on ') + plural(done, 'entity', 'entities') +
        (same ? '; ' + plural(same, 'entity', 'entities') + ' already said so' : '') +
        (failed ? '; it failed at ' + failed + ', and ' + plural(rest, 'entity is', 'entities are') + ' as before' : rest ? '; stopped, and ' + plural(rest, 'entity is', 'entities are') + ' as before' : '') + '.' + undo +
        (on && !failed && !rest && self.leave.accepted && self.leave.mode !== 'in' ? ' It is left out of the list: turn off Leave Out: Accepted Duplicates to see it.' : ''));
      self.render();
    });
  };

  Run.prototype.msg = function (kind, message) {
    this.notes.push([kind, message]);
    this.logText.push('[' + kind + '] ' + message);
    this.logDropped += keepLog(this.logText);
  };

  Run.prototype.logLines = function () {
    var lines = [this.progressEl.textContent, ''];
    this.listed().forEach(function (g) {
      lines.push(g.key + ' - ' + countsText(g.items));
      g.items.forEach(function (x) { lines.push('    ' + textOf(x.kind, x.e) + ' ' + x.url); });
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

  Run.prototype.close = function () {
    if (_plan || this.state === 'deleting') return;
    this.alive = false;
    this.stopping = true;
    C.unwireEscape(this);
    if (this.backdrop && this.backdrop.parentNode) this.backdrop.parentNode.removeChild(this.backdrop);
    _active = null;
  };

  // ── The plan of a merge of this plugin's own ──────────────────────────────
  // Two scenes, or two performers where ᝯㄝₓ Face Identifier is not installed: Stash's own merge behind a plan that says who is
  // kept, what moves and what the other alone holds. Sent through Core, so Undo History holds it.
  var PLAN_ASK = {
    performers: 'id name disambiguation urls alias_list scene_count image_count gallery_count' + BOX,
    scenes: 'id title urls files { id basename } tags { id } performers { id } galleries { id } scene_markers { id } play_count o_counter' + BOX,
  };
  var PLAN_FIND = { performers: 'findPerformer', scenes: 'findScene' };
  function readTwo(kind, a, b) {
    return gqlRequest('query FDUPlan($a: ID!, $b: ID!) { a: ' + PLAN_FIND[kind] + '(id: $a) { ' + PLAN_ASK[kind] + ' } b: ' + PLAN_FIND[kind] + '(id: $b) { ' + PLAN_ASK[kind] + ' } }', { a: String(a), b: String(b) })
      .then(function (d) { return [(d || {}).a || null, (d || {}).b || null]; });
  }
  function PlanRun(list, kind, a, b) {
    var self = this, K = KIND_BY[kind];
    this.list = list; this.kind = kind; this.ids = [String(a), String(b)];
    this.two = null; this.keepId = null; this.said = 'Reading the two…'; this.kindOfSaid = 'INFO';
    this.merging = this.merged = this.closed = false;
    injectStyle();
    this.backdrop = el('div', 'fdu-backdrop');
    this.modal = el('div', 'fdu-modal fdu-plan');
    var head = el('div', 'fdu-head');
    head.appendChild(el('div', 'fdu-title', PLUGIN_SHORT_NAME + ' - Merge ' + K.many));
    head.appendChild(el('div', 'fdu-warn', 'Backing up your database before proceeding is strongly recommended. ' + (kind === 'scenes'
      ? 'A scene merge cannot be undone: ᝯㄝₓ Core\'s Undo History records it and does not take it back, for the files have moved.'
      : 'The merge is recorded in ᝯㄝₓ Core\'s Undo History, which makes the one deleted again under a new id - not everything can be undone there.')));
    head.appendChild(el('div', 'fdu-note', kind === 'scenes'
      ? 'For two scenes that are one. One is kept; the other\'s files, markers and play and O history move to it, its tags, performers, galleries, URLs and stash-box links are added to the kept one\'s, and the other is deleted with its generated previews; no file is deleted from disk. What else it alone holds - its title, date, details, studio, rating, groups, custom fields - is not carried over.'
      : 'For two performers who are one person, as Stash\'s own merge does it. One is kept; the other\'s scenes, images, galleries and tags move to them, and the other is deleted. What else the other alone holds - aliases, URLs, stash-box links, details - is not carried over: ᝯㄝₓ Face Identifier\'s merge keeps those.'));
    this.modal.appendChild(head);
    this.body = this.modal.appendChild(el('div', 'fdu-mergeplan'));
    var foot = el('div', 'fdu-foot');
    this.mergeBtn = button('Merge' + C.pressDots('danger'), 'fdu-plan-merge');
    paintButton(this.mergeBtn, 'btn-danger');   // red: it deletes one of the two
    this.mergeBtn.addEventListener('click', function () { if (!self.mergeBtn.disabled && C.pressTwice(self, self.mergeBtn, 'danger', 'merge')) self.merge(); });
    foot.appendChild(this.mergeBtn);
    this.closeBtn = button('Cancel', 'fdu-close');
    this.closeBtn.addEventListener('click', function () { self.close(); });
    foot.appendChild(this.closeBtn);
    this.modal.appendChild(foot);
    this.backdrop.appendChild(this.modal);
    document.body.appendChild(this.backdrop);
    C.wireEscape(this, 'fdu');
    this.render();
    this.read();
  }
  function planSig(two) { return JSON.stringify(two); }
  PlanRun.prototype.read = function () {
    var self = this;
    return readTwo(this.kind, this.ids[0], this.ids[1]).then(function (two) {
      if (self.closed) return;
      if (!two[0] || !two[1]) { self.two = null; self.say('ERROR', 'One of the two is gone from Stash: nothing to merge. Close, and scan again.'); return; }
      self.two = two;
      if (!self.keepId) self.keepId = String(keeperOf(self.kind, two[0], two[1]).id);
      self.say('INFO', 'Nothing is written yet.');
    }, function (e) { if (!self.closed) self.say('ERROR', 'The two could not be read (' + said(e) + '). Close and try again.'); });
  };
  PlanRun.prototype.say = function (kind, text) { this.kindOfSaid = kind; this.said = text; this.render(); };
  PlanRun.prototype.link = function (e) {
    var K = KIND_BY[this.kind], a = el('a', 'fdu-ent', idCut(textOf(this.kind, e), e.id));
    a.href = K.route + e.id;
    a.target = linkTarget();
    a.rel = 'noopener noreferrer';
    entityTip(a, this.kind, String(e.id));
    return a;
  };
  PlanRun.prototype.facts = function (e) {
    return plural((e.stash_ids || []).length, 'stash-box link') + ', ' + (this.kind === 'performers' ? plural(e.scene_count || 0, 'scene') + ', ' + plural(e.image_count || 0, 'image')
      : plural((e.files || []).length, 'file'));
  };
  PlanRun.prototype.render = function () {
    var self = this, body = this.body, two = this.two, K = KIND_BY[this.kind];
    while (body.firstChild) body.removeChild(body.firstChild);
    C.pressDisarm(this);
    if (two && !this.merged) {
      var keep = two[0].id === this.keepId ? two[0] : two[1], gone = keep === two[0] ? two[1] : two[0];
      var pick = el('label', 'fdu-plan-keep'), sel = el('select', 'input-control form-control fdu-select');
      two.forEach(function (e) {
        var o = el('option', null, textOf(self.kind, e) + ' - ' + self.facts(e));
        o.value = String(e.id);
        sel.appendChild(o);
      });
      sel.value = this.keepId;
      sel.disabled = this.merging;
      pick.title = '# Keep\nThe one that stays. As it opens: the one with more stash-box links, then ' + (this.kind === 'performers' ? 'more scenes, more images' : 'more files') +
        ', then the lower id. The other is deleted by the merge.';
      sel.addEventListener('change', function () { self.keepId = sel.value; self.render(); });
      pick.appendChild(el('span', null, 'Keep '));
      pick.appendChild(sel);
      body.appendChild(pick);
      var line = function (cls, name, node, text) {
        var row = el('div', 'fdu-plan-line ' + cls);
        row.appendChild(el('b', null, name + ': '));
        if (node) row.appendChild(node);
        if (text) row.appendChild(el('span', null, text));
        body.appendChild(row);
      };
      line('fdu-plan-kept', 'Kept', this.link(keep), ' - ' + this.facts(keep));
      line('fdu-plan-gone', 'To delete', this.link(gone), this.kind === 'performers'
        ? ', after ' + plural(gone.scene_count || 0, 'scene') + ', ' + plural(gone.image_count || 0, 'image') + ' and ' + plural(gone.gallery_count || 0, 'gallery', 'galleries') + ' move to the kept one.'
        : ', after ' + plural((gone.files || []).length, 'file') + ' and ' + plural((gone.scene_markers || []).length, 'marker') + ' move to the kept one, with its play and O history.');
      if (this.kind === 'scenes') {
        var more = function (key) { return ids(gone[key]).filter(function (id) { return ids(keep[key]).indexOf(id) === -1; }).length; };
        var urls = (gone.urls || []).filter(function (u) { return (keep.urls || []).map(canonical).indexOf(canonical(u)) === -1; }).length;
        line('fdu-plan-joined', 'Added to the kept one', null, plural(more('tags'), 'tag') + ', ' + plural(more('performers'), 'performer') + ', ' + plural(more('galleries'), 'gallery', 'galleries') + ', ' + plural(urls, 'URL') + ' and ' + plural(boxUnion(keep, gone).length - (keep.stash_ids || []).length, 'stash-box link') + ' it lacks.');
      } else {
        var lost = [[(gone.alias_list || []).length + 1, 'name and alias', 'names and aliases'], [(gone.urls || []).length, 'URL'], [(gone.stash_ids || []).length, 'stash-box link']];
        line('fdu-plan-gone', 'Not carried over', null, lost.map(function (x) { return plural(x[0], x[1], x[2]); }).join(', ') + ' of the one deleted, and whatever else only it holds.');
      }
    }
    body.appendChild(idMarks(el('div', 'fdu-line fdu-' + this.kindOfSaid, this.said)));
    this.mergeBtn.disabled = !two || this.merging || this.merged;
    this.mergeBtn.title = this.merged ? 'The merge is written.' : this.merging ? 'The merge is being written.' : !two ? 'The two are not read.'
      : '# Merge\nReads the two again, then merges them as the plan says: one ' + K.label.toLowerCase() + ' is deleted.' + (C.asks('danger') ? ' Asks for a second press.' : '') +
        '\n---\n' + (this.kind === 'scenes' ? 'It cannot be undone: Undo History records a scene merge and does not take it back.' : 'Undo History records it and can take it back, the one deleted coming back under a new id.');
    this.closeBtn.textContent = this.merged ? 'Close' : 'Cancel';
    this.closeBtn.disabled = this.merging;
    this.closeBtn.title = this.merging ? 'The merge is being written.' : this.merged ? 'Close this dialog. The one deleted leaves the list.' : 'Close this dialog. Nothing is written.';
  };
  // The two read again right before the write: a plan of before a change is not merged by.
  PlanRun.prototype.merge = function () {
    var self = this, was = planSig(this.two), kind = this.kind, keepId = this.keepId;
    this.merging = true;
    this.say('INFO', 'Reading the two again…');
    var lease = C.lease(PLUGIN_ID, PLUGIN_SHORT_NAME + ' (merge)', LEASE_TTL_MS);
    readTwo(kind, this.ids[0], this.ids[1]).then(function (two) {
      if (!two[0] || !two[1] || planSig(two) !== was) {
        self.two = two[0] && two[1] ? two : null;
        throw new Error('one of the two changed since the plan was shown: read the plan again, then press Merge');
      }
      var keep = two[0].id === keepId ? two[0] : two[1], gone = keep === two[0] ? two[1] : two[0];
      var input = { source: [String(gone.id)], destination: String(keep.id) };
      if (kind === 'scenes') {
        input.values = { id: String(keep.id), tag_ids: union(ids(keep.tags), ids(gone.tags)), performer_ids: union(ids(keep.performers), ids(gone.performers)),
          gallery_ids: union(ids(keep.galleries), ids(gone.galleries)), stash_ids: boxUnion(keep, gone),
          urls: (keep.urls || []).concat((gone.urls || []).filter(function (u) { return (keep.urls || []).map(canonical).indexOf(canonical(u)) === -1; })) };
        input.play_history = true;
        input.o_history = true;
      }
      self.say('INFO', 'Merging…');
      var sent = C.mergeRecorded(kind, input, { plugin: PLUGIN_SHORT_NAME, label: KIND_BY[kind].many + ' merged' });
      return sent.sent.then(function () { return sent.recorded.then(null, function () { return null; }); }).then(function (run) {
        self.merged = true;
        self.gone = String(gone.id);
        self.say('INFO', textOf(kind, gone) + ' is merged into ' + textOf(kind, keep) + ' and deleted. ' +
          (!run ? 'Undo History did not record it: it cannot be taken back from there.' : kind === 'scenes' ? 'Undo History holds a record of it; a scene merge is not undone there.' : 'Undo History holds it and can take it back.'));
      });
    }).then(null, function (e) {
      self.say('ERROR', 'Not merged: ' + said(e) + '.');
    }).then(function () {
      lease.release();
      self.merging = false;
      self.render();
    });
  };
  PlanRun.prototype.close = function () {
    if (this.closed || this.merging) return;
    this.closed = true;
    C.pressDisarm(this);
    C.unwireEscape(this);
    if (this.backdrop.parentNode) this.backdrop.parentNode.removeChild(this.backdrop);
    if (_plan === this) _plan = null;
    if (this.merged) this.list.drop(this.kind, this.gone);
  };

  // ── The settings page ─────────────────────────────────────────────────────
  //
  // The siblings' description treatment and stale-script banner from Core's `settingsPage`. No setting of its own.
  var PAGE = C.settingsPage({
    id: PLUGIN_ID, name: PLUGIN_NAME, shortName: PLUGIN_SHORT_NAME, version: PLUGIN_VERSION,
    prefix: 'fdu', keys: [], tasks: TASKS,
    readmeUrl: README_URL, readmeLabel: 'GTTx-FindDuplicateUrls/README.md', injectStyle: injectStyle,
  });

  function tick() {
    try { PAGE.decorate(PAGE.group()); } catch (e) { console.error('[fdu] settings tick failed', e); }
    // Orange: its dialog writes - a URL taken off, a pair accepted, a variant set made (the user, 2026-12-10).
    try { C.paintTaskButtons(PLUGIN_NAME, TASKS, function () { return PLUGIN_BTN_VARIANT; }); } catch (e) { console.error('[fdu] task paint failed', e); }
  }

  if (window.addEventListener) {
    window.addEventListener('load', function () { tick(); });
    window.addEventListener('popstate', function () { setTimeout(tick, 300); });
  }
  C.pageTick(tick);
  tick();

  coop();
  coop().api[PLUGIN_ID] = { version: PLUGIN_VERSION };

  window.__GTTx__.fdu = {
    canonical: canonical, matches: matches, keeperOf: keeperOf, countsText: countsText, textOf: textOf,
    open: startRun,
    dialog: function () { return _active; },
    plan: function () { return _plan; },
  };
}());
