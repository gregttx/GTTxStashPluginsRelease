// Annotator
//
// Requires Stash 0.31.0 or newer: PluginApi component patching (its section on an Edit page) depends on it.
//
// A note of your own on any field or value of an entity - why a tag is on a scene, where a date comes from - kept in one
// custom field per entity and edited in an Annotations section under Stash's own Custom Fields, on the Edit page of the seven
// entity types that have custom fields: scenes, performers, studios, tags, groups, galleries and images; read on each one's own
// page, under its Custom Fields there.
//
// **One thing in this file writes to the library: Find and Edit Annotations' Apply**, the notes field of the entities whose
// annotation was typed over in its list (`Finder.prototype.apply`). On an Edit page a note goes into the form in front
// of you, and Stash's own Save commits it with everything else; Stash's unsaved-changes prompt covers it. Custom Fields Bulk Editor's lock on the
// notes field lets this plugin's own staged value through (`__GTTx__.lockPass`) and refuses an edit of it by hand.
//
// The design, its decisions and hazards: AGENTS.md next to this file.
(function () {
  'use strict';

  // ── The shared blocks, from ᝯㄝₓ Core ─────────────────────────────────────
  //
  // Bound here: `ui: requires:` in the .yml is topologically sorted by Stash and `useScript` sets `async = false`, so
  // Core has finished running before this line.
  var C = (window.__GTTx__ || {}).core;
  // The Core floor, ᝯㄝₓ Core 6.52.0 or newer, told by the newest export it binds (`whenFieldNames`, the custom fields' names once the settings are read). Below it nothing else in this file can run, and no shared code is left to say so.
  if (!C || typeof C.whenFieldNames !== 'function') {
    var NAME = 'ᝯㄝₓ Annotator', NO_CORE = NAME + ' cannot start: it needs ᝯㄝₓ Core 6.53.0 or newer, installed and '
      + 'enabled. Install or update it from the same source and reload the page.';
    if (window.console && console.error) console.error('[ann] ' + NO_CORE);
    // Said where it shows, too: a red line under its heading on Settings → Plugins, back whenever Stash redraws it.
    // Plain DOM: no shared code is here to draw it with.
    var mark = function () {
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
  var idTag = C.idTag || function (id) { return ' [' + id + ']'; };
  var hasOwn = C.hasOwn, el = C.el, gqlRequest = C.gqlRequest, coop = C.coop, truthy = C.truthy, plural = C.plural, NOTE_MAX = C.NOTE_MAX, linkTarget = C.linkTarget;

  var PLUGIN_ID = 'Annotator';
  // Byte-identical to the `.yml`'s name: Core's `settingsPage` falls back to finding this plugin's block by its heading.
  var PLUGIN_NAME = 'ᝯㄝₓ Annotator';
  var PLUGIN_SHORT_NAME = 'ᝯㄝₓ Annotator';
  // The one version that proves anything: the settings page reads the manifest, the browser may run a cached script.
  // Bump it with the manifest and the yml; the `version` suite fails if the three disagree.
  var PLUGIN_VERSION = '1.0.0';

  // Printed before anything else runs, so a script that loads and then throws is told apart from one that never loaded.
  function ann(message) {
    if (typeof console !== 'undefined' && (console.info || console.log)) (console.info || console.log).call(console, message);
  }
  ann('[ann] Annotator.js ' + PLUGIN_VERSION + ' loaded. This is the running script\'s own version - the settings page reads ' +
    'the manifest instead, which can be newer than the script your browser has cached.');

  var README_URL = 'https://github.com/gregttx/GTTxStashPluginsRelease/blob/main/GTTx-Annotator/README.md';
  var STYLE_ID = 'ann-style';
  // Find and Edit Annotations' task (below), orange as its dialog writes.
  var FIND_TASK = 'Find and Edit Annotations...', TASKS = [FIND_TASK], SBS_ID = 'StashBoxSync', PLUGIN_BTN_VARIANT = 'btn-warning';
  var ENTITY_KEY = 'entity';   // the note on the entity itself
  // A note's date in Stash-Box Sync's review colors: recent up to its default 90 days, old up to 365, then stale.
  var RECENT_DAYS = 90, OLD_DAYS = 365;

  // ── The seven entity types ────────────────────────────────────────────────
  //
  // Each type's route, its query, its fields - `[GraphQL field, label, note key]`, the field null where no value is shown (a
  // picture, a file's duration) - and its lists, in the order the section draws them. Every field Stash-Box Sync keeps a review
  // on is one, so the reason it writes there is never an orphan. A list's values are keyed by id where they are entities (`tag:12`), so a rename keeps the note,
  // and by themselves where they are text (`url:"https://..."`); `off` is the key of a value kept off, by its name.
  var LISTS = {
    tags: { label: 'Tags', kind: 'tag', off: '-tag', one: 'a tag', word: 'tag', path: 'tags', find: ['findTags', 'tags', 'name'] },
    performers: { label: 'Performers', kind: 'performer', off: '-performer', one: 'a performer', word: 'performer', path: 'performers',
      find: ['findPerformers', 'performers', 'name'] },
    groups: { label: 'Groups', kind: 'group', one: 'a group', word: 'group', path: 'groups', find: ['findGroups', 'groups', 'name'] },
    galleries: { label: 'Galleries', kind: 'gallery', one: 'a gallery', word: 'gallery', path: 'galleries', find: ['findGalleries', 'galleries', 'title'] },
    urls: { label: 'URLs', kind: 'url', off: '-url', text: true, one: 'a URL', word: 'URL' },
    aliases: { label: 'Aliases', kind: 'alias', off: '-alias', text: true, one: 'an alias', word: 'alias' },
    // `off`: a title kept off the scene in ᝯㄝₓ Alternate Titles & Studios' Collect Alternate Titles, its reason the note.
    alttitles: { label: 'Alternate titles', kind: 'alttitle', off: '-alttitle', text: true, one: 'an alternate title', word: 'alternate title' },
    altstudios: { label: 'Alternate studios', kind: 'altstudio', one: 'an alternate studio', word: 'alternate studio', path: 'studios',
      find: ['findStudios', 'studios', 'name'] },
    // The entities above and below one of their own kind (the user, 2026-11-18: "Add Parent Tags and Sub-Tags on tags, Parent Studio on
    // studios, and Containing Groups and Sub-Groups on groups"): by id, each under a kind of its own, so a note says which side it is on.
    parenttags: { label: 'Parent Tags', kind: 'parenttag', one: 'a parent tag', word: 'parent tag', path: 'tags', find: ['findTags', 'tags', 'name'] },
    subtags: { label: 'Sub-Tags', kind: 'subtag', one: 'a sub-tag', word: 'sub-tag', path: 'tags', find: ['findTags', 'tags', 'name'] },
    parentstudio: { label: 'Parent Studio', kind: 'parentstudio', one: 'a parent studio', word: 'parent studio', path: 'studios',
      find: ['findStudios', 'studios', 'name'] },
    containinggroups: { label: 'Containing Groups', kind: 'containinggroup', one: 'a containing group', word: 'containing group', path: 'groups',
      find: ['findGroups', 'groups', 'name'] },
    subgroups: { label: 'Sub-Groups', kind: 'subgroup', one: 'a sub-group', word: 'sub-group', path: 'groups', find: ['findGroups', 'groups', 'name'] },
  };
  function listOf(kind) { var n = Object.keys(LISTS).filter(function (k) { return LISTS[k].kind === kind; })[0]; return n ? LISTS[n] : null; }
  var TYPES = {
    scenes: { find: 'findScene', type: 'Scene', label: 'scene', setting: 'a1Scenes', settingLabel: 'Scenes',
      fields: [['title', 'Title'], ['code', 'Studio Code'], ['date', 'Date'], ['director', 'Director'], ['studio', 'Studio'],
        ['rating100', 'Rating', 'rating'], ['details', 'Details'], [null, 'Duration', 'duration'], [null, 'Cover Image', 'image']],
      lists: ['tags', 'performers', 'groups', 'galleries', 'urls', 'alttitles', 'altstudios'],
      query: 'title code date director rating100 details urls studio { id name } tags { id name } performers { id name } ' +
        'groups { group { id name } } galleries { id title files { basename } folder { basename } } files { basename duration } custom_fields' },
    performers: { find: 'findPerformer', type: 'Performer', label: 'performer', setting: 'a2Performers', settingLabel: 'Performers',
      fields: [['name', 'Name'], ['disambiguation', 'Disambiguation'], ['gender', 'Gender'], ['birthdate', 'Birthdate'],
        ['death_date', 'Death Date'], ['country', 'Country'], ['ethnicity', 'Ethnicity'], ['hair_color', 'Hair Color'],
        ['eye_color', 'Eye Color'], ['height_cm', 'Height', 'height'], ['measurements', 'Measurements'], ['fake_tits', 'Fake Tits'],
        ['career_start', 'Career Start'], ['career_end', 'Career End'], ['tattoos', 'Tattoos'], ['piercings', 'Piercings'],
        ['details', 'Details']],
      lists: ['tags', 'urls', 'aliases'],
      query: 'name disambiguation gender birthdate death_date country ethnicity hair_color eye_color height_cm measurements fake_tits ' +
        'career_start career_end tattoos piercings details urls alias_list tags { id name } custom_fields' },
    studios: { find: 'findStudio', type: 'Studio', label: 'studio', setting: 'a3Studios', settingLabel: 'Studios',
      fields: [['name', 'Name'], ['details', 'Details'], [null, 'Image', 'image']], lists: ['tags', 'urls', 'aliases', 'parentstudio'],
      query: 'name details urls aliases tags { id name } parent_studio { id name } custom_fields' },
    tags: { find: 'findTag', type: 'Tag', label: 'tag', setting: 'a4Tags', settingLabel: 'Tags',
      fields: [['name', 'Name'], ['description', 'Description']], lists: ['aliases', 'parenttags', 'subtags'],
      query: 'name description aliases parents { id name } children { id name } custom_fields' },
    groups: { find: 'findGroup', type: 'Group', label: 'group', setting: 'a5Groups', settingLabel: 'Groups',
      fields: [['name', 'Name'], ['date', 'Date'], ['director', 'Director'], ['studio', 'Studio'], ['synopsis', 'Synopsis']],
      lists: ['tags', 'urls', 'containinggroups', 'subgroups'],
      query: 'name date director synopsis urls studio { id name } tags { id name } containing_groups { group { id name } } ' +
        'sub_groups { group { id name } } custom_fields' },
    galleries: { find: 'findGallery', type: 'Gallery', label: 'gallery', setting: 'a6Galleries', settingLabel: 'Galleries',
      fields: [['title', 'Title'], ['code', 'Code'], ['date', 'Date'], ['photographer', 'Photographer'], ['studio', 'Studio'],
        ['details', 'Details']], lists: ['tags', 'performers', 'urls'],
      query: 'title code date photographer details urls studio { id name } tags { id name } performers { id name } files { basename } folder { basename } custom_fields' },
    images: { find: 'findImage', type: 'Image', label: 'image', setting: 'a7Images', settingLabel: 'Images',
      fields: [['title', 'Title'], ['code', 'Code'], ['date', 'Date'], ['photographer', 'Photographer'], ['studio', 'Studio'],
        ['details', 'Details']], lists: ['tags', 'performers', 'galleries', 'urls'],
      query: 'title code date photographer details urls studio { id name } tags { id name } performers { id name } ' +
        'galleries { id title files { basename } folder { basename } } visual_files { ... on ImageFile { basename } ... on VideoFile { basename } } custom_fields' },
  };
  // The entity an Edit page is of, from the address: `{ key, id }`, or null - a page that makes a new one has no id yet.
  function routeNow() {
    var m = /^\/(scenes|performers|studios|tags|groups|galleries|images)\/(\d+)(?:\/|$)/.exec(window.location.pathname);
    return m ? { key: m[1], id: m[2] } : null;
  }

  // ── Settings ──────────────────────────────────────────────────────────────
  //
  // A switch per entity type, all on (the user, 2026-11-14: "Which entity types"), in a dialog: no row of Stash's own.
  var DEFAULTS = {
    a1Scenes: true,
    a2Performers: true,
    a3Studios: true,
    a4Tags: true,
    a5Groups: true,
    a6Galleries: true,
    a7Images: true,
  };
  C.settingDefaults(PLUGIN_ID, function () { return DEFAULTS; });
  function settingsOf(raw) {
    var s = {};
    for (var k in DEFAULTS) {
      if (!hasOwn(DEFAULTS, k)) continue;
      var has = !!raw && hasOwn(raw, k) && raw[k] != null;
      s[k] = typeof DEFAULTS[k] === 'boolean' ? (has ? truthy(raw[k]) : DEFAULTS[k]) : has ? String(raw[k]) : DEFAULTS[k];
    }
    return s;
  }
  function loadSettings(fresh) {
    return C.pluginConfig(fresh).then(function (d) {
      var plugins = ((d || {}).configuration || {}).plugins || {};
      var st = _stored = settingsOf(plugins[PLUGIN_ID]);   // before the names: a box waiting for them is drawn again as they land (`_late`), by these settings
      setNames(C.fieldNames(plugins));
      return st;
    });
  }
  // The custom fields this plugin reads and writes, by the names the settings give them (Core's `fieldNames`): null until a
  // settings read has landed, and until then no section is drawn and nothing is read or staged under a name (`typeOn`).
  var NOTES = null, ALT_TITLES = null, ALT_STUDIOS = null, REVIEWED = null, OFFICIAL_ENTRY = null;
  var _late = [];   // what draws again each Custom Fields box drawn before the names were known (`installPatch`'s `late`)
  function setNames(n) {
    if (!n) return;
    var first = !NOTES;
    NOTES = n.notes; ALT_TITLES = n.altTitles; ALT_STUDIOS = n.altStudios; REVIEWED = n.reviewed; OFFICIAL_ENTRY = n.officialEntry;
    if (first) _late.splice(0).forEach(function (again) { again(); });
  }
  var _stored = null;
  function storedSettings() {
    if (!_stored) _stored = settingsOf(null);
    loadSettings(false).then(function (st) { _stored = st; }, function () {});
    return _stored;
  }
  C.showDefaults(PLUGIN_ID, function () { return DEFAULTS; });
  function typeOn(key) { var t = TYPES[key], s = storedSettings(); return !!t && !!NOTES && s[t.setting] !== false; }

  // ── Styles ────────────────────────────────────────────────────────────────
  var CSS =
    '.ann-root{margin-top:1rem;}' +
    // The heading is Stash's own Custom Fields button (`CollapseButton`): its classes, its chevron, right while shut. It, the
    // sign and every note in the Highlighted Text Color (the user, 2026-11-14: "Make it Highlighted color").
    '.ann-root .collapse-header{display:flex;align-items:center;}' +
    // Above Stash's `button.collapse-button.btn-primary:not(:disabled):not(.disabled):hover` (and its focus), so it stays
    // while pointed at or focused.
    '.ann-root .collapse-header>button.collapse-button.btn.btn-primary.minimal,.ann-by,.ann-root textarea.ann-box,.ann-root textarea.ann-box:focus' +
    '{color:var(--gttx-highlight,#ffc107);}' +
    '.ann-root.ann-shut .ann-chev{transform:rotate(-90deg);}' +
    '.ann-by{margin-left:auto;font-size:var(--gttx-fs-body,.8rem);}' +
    '.ann-shut>.ann-items{display:none;}' +
    '.ann-items{display:grid;gap:.5rem;margin-top:.5rem;}' +
    // Each part under a line of its own, flush with the heading (the user, 2026-11-17: "Put a separations between the sections";
    // "Remove the indentation"); a note's box in the column of Stash's own boxes above, on Stash's grid (`COLS`), the value's name up to
    // it ("The static fields on the left could be a bit longer (to the edge of the textbox on the right)").
    '.ann-sec,.ann-readsec{display:grid;gap:.25rem;border-top:1px solid var(--gttx-border,#394b59);padding-top:.35rem;}' +
    '.ann-sechead{display:flex;align-items:center;color:var(--gttx-muted,#a7b6c2);' +
    'font-size:var(--gttx-fs-small,.75rem);letter-spacing:.07em;text-transform:uppercase;font-weight:600;}' +
    '.ann-noteline>.ann-what{padding-right:0;}' +
    '.ann-what{min-width:0;font-size:var(--gttx-fs-strong,.85rem);padding-top:.45rem;}' +
    '.ann-valname{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
    '.ann-kindline{display:block;font-size:var(--gttx-fs-small,.75rem);color:var(--gttx-muted,#a7b6c2);}' +
    // A name on the entity's own page, wrapped up to half the row, never cut: Stash cuts a Custom Fields name at 130px (`Shared/styles.scss`,
    // `.custom-fields .detail-item .detail-item-title`) - the user, 2026-11-17: "URLs are cut short too quickly: \"https://www.ia...\"".
    // A word broken only where it cannot fit a line by itself - a long URL. Above its value - Stash's default `.detail-item`, an inline-flex
    // column as wide as its content - the name may take the whole width: half of it, with a short note beside, split "Ethnicity" before
    // its last letter (the user, 2026-11-17: "The word Ethnicity in the Annotation-Fields section is still wrapping on the letter 'y'").
    // Beside its value - full width, a table - half the row.
    '.custom-fields.ann-readbox .detail-item .detail-item-title{max-width:100%;white-space:normal;overflow:visible;overflow-wrap:break-word;}' +
    '.custom-fields.ann-readbox.full-width .detail-item .detail-item-title{max-width:50%;}' +
    // A tag's name on one line, cut where it is too long, the row's tooltip naming it whole (the user, 2026-11-18: "Dont' try to wrap
    // the tags (displayed on more than one line if too long) in the annotation section").
    '.custom-fields.ann-readbox .detail-item .detail-item-title.ann-onename{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;overflow-wrap:normal;}' +
    // Full width, Stash lays an item out as a table, its name a 130px cell (`index.scss`, `.full-width .detail-item .detail-item-title`) that
    // a cell's content widens: the pill no wider, so every note starts where it did (the user, 2026-11-18: "Keep it at the same place as
    // before, just cut the text short with a ... when needed").
    '.custom-fields.ann-readbox.full-width .detail-item .ann-namepill{max-width:130px;}' +
    // A name as a pill (the user, 2026-11-18: "make then color circled pills looking text (same font) with background color (or transparent
    // background) and blue-link text. Regular text color when no link, dark circle when none on pills. Same for the field and orphans"): the
    // ring Stash-Box Sync puts on the page's own pill (`ringOf`), else dark; a link in Stash's link color, a name alone in the text's.
    // Stash's own pill in its type, size and corners (`index.scss`, `.tag-item`: 12px, regular, 16px lines, 2px 6px; Bootstrap's badge,
    // .25rem) and an outline inside the edge: a 2px dark one, Stash-Box Sync's ring 1px (the user, 2026-11-18: "Make their font style the
    // same as pills and the circle more rectangular, and less thick, like the pills. Make the same change in the edit annotations").
    // Not Stash's `tag-item badge` classes: those fill it gray with dark text, and its text here is a link's blue or the page's own.
    '.ann-namepill{display:inline-block;max-width:100%;box-sizing:border-box;vertical-align:top;padding:2px 6px;border-radius:.25rem;' +
    'font-family:var(--font-family-sans-serif);font-size:var(--gttx-fs-strong,.85rem);font-weight:400;line-height:16px;font-style:normal;' +
    'outline:2px solid var(--gttx-border,#394b59);outline-offset:-2px;background:transparent;color:var(--gttx-fg,#f5f8fa);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
    // The colored ones thinner than Stash-Box Sync's on Stash's filled pills, the dark one as it was (the user, 2026-11-18: "Make the
    // colored outlines a bit thinner"; "The thinner outlines should not be on the dark one, but on the colored ones. Still look as thick
    // as first shot"): 1px, whole - 1.5px drew 2 device pixels on a scaled screen.
    '.ann-namepill.ann-np-box,.ann-namepill.ann-np-near,.ann-namepill.ann-np-kept,.ann-namepill.ann-np-only{outline-width:1px;outline-offset:-1px;}' +
    '.ann-namepill.ann-np-box{outline-color:var(--sbs-ring-box,#00ff7b);} .ann-namepill.ann-np-near{outline-color:var(--sbs-ring-near,#ffff00);}' +
    '.ann-namepill.ann-np-kept{outline-color:var(--sbs-ring-kept,#ff6c52);} .ann-namepill.ann-np-only{outline-color:var(--sbs-ring-only,#ffffff);}' +
    '.ann-orph .ann-valname .ann-namepill{color:inherit;}' +
    '.ann-valtext,.ann-age{display:block;font-size:var(--gttx-fs-small,.75rem);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;' +
    'font-variant-numeric:tabular-nums;}' +
    '.ann-valtext{color:var(--gttx-muted,#a7b6c2);}' +
    // Its own line, wrapped where its column is narrow, never cut (the user, 2026-11-17: "Let's put 'no longer on this Scene.' on 2 lines").
    '.ann-valtext.ann-gone{white-space:normal;overflow:visible;}' +
    // Stash's Details box, one line high to start: taller by its corner, and as tall as its note when drawn.
    '.ann-root textarea.ann-box{min-height:calc(1.5em + .75rem + 2px);line-height:1.5;overflow-y:auto;resize:vertical;}' +
    // A note in Core's highlight as it is typed, as in a tooltip and in Stash-Box Sync's Reason box (the user, 2026-11-19: "2. go ahead",
    // to Annotator's boxes as that plugin's); the hint before it as Stash draws one.
    '.ann-root textarea.ann-box.text-input,.ann-root textarea.ann-box.text-input:focus{color:var(--gttx-highlight,#ffc107);}' +
    '.ann-age-recent{color:var(--gttx-good,#84d68a);} .ann-age-old{color:var(--gttx-average,#ffb648);}' +
    '.ann-age-stale{color:var(--gttx-bad,#ff7b72);} .ann-age-staged{color:var(--gttx-highlight,#ffc107);}' +
    '.ann-off{display:grid;gap:.25rem;}' +
    // One column no wider than the form: a grid's own track would take the width of a long value's line (a scene's Details)
    // and push the boxes off the panel.
    '.ann-items,.ann-sec,.ann-readsec,.ann-off{grid-template-columns:minmax(0,1fr);}' +
    '.ann-offlbl{color:var(--gttx-bad,#ff7b72);font-size:var(--gttx-fs-small,.75rem);letter-spacing:.06em;text-transform:uppercase;font-weight:600;}' +
    '.ann-picker{font-size:var(--gttx-fs-strong,.85rem);}' +
    '.ann-drop{font-size:var(--gttx-fs-small,.75rem);padding:.05rem .45rem;margin-top:.25rem;}' +
    '.ann-orph .ann-valname{color:var(--gttx-muted,#a7b6c2);}' +
    '.ann-msg{color:var(--gttx-muted,#a7b6c2);font-size:var(--gttx-fs-strong,.85rem);}' +
    // On an entity's own page: a Custom Fields block of Stash's (`custom-fields`, its `DetailItem`s, so Core counts it as that one),
    // the notes in the Highlighted Text Color, a date or a mark after each.
    // A line of its own in Stash's detail group, which is a wrapping row: in the compact layout a detail is as wide as its text,
    // and the notes stood beside the last one instead of above Face Samples (the user, 2026-12-06).
    '.detail-group>.ann-host{flex:0 0 100%;max-width:100%;}' +
    // As wide as its heading and its sign, so the sign stands right after the heading as Face Identifier's does under it: the whole line
    // wide, the sign was at the panel's right edge (the user, 2026-12-08: "right aligned again ... to align more like with ᝯㄝₓ Face Identifier").
    '.ann-readbox .collapse-header{display:inline-flex;align-items:center;}' +
    '.ann-readbox .collapse-header>button.collapse-button.btn.btn-primary.minimal,.ann-notetext{color:var(--gttx-highlight,#ffc107);}' +
    // A long web address broken where the column ends, in a note and as a URL's name: whole, it widened Stash's table past the panel
    // (the user, 2026-11-18: "URLs in notes are displayed way too widely in detail pages, pushing the annotations partly beyond the right
    // edge"). A name's words keep breaking only where one cannot fit (above).
    '.ann-readbox .ann-notetext,.custom-fields.ann-readbox .detail-item-title .ann-link{overflow-wrap:anywhere;}' +
    '.ann-readbox.ann-shut .ann-chev{transform:rotate(-90deg);}' +
    '.ann-readbox>.ann-items{display:block;margin-top:0;} .ann-readbox.ann-shut>.ann-items{display:none;}' +
    '.ann-readsec{margin-top:.35rem;} .ann-readsec>.ann-items{display:block;margin-top:0;} .ann-readsec.ann-shut>.ann-items{display:none;}' +
    '.ann-readbox .ann-age,.ann-readbox .ann-valtext{display:inline;margin-left:.5em;white-space:nowrap;}' +
    // Find and Edit Annotations: the shared dialog chrome, identical to the siblings' (`.tests/style.test.js` pins it), then its own.
    '.ann-backdrop{position:fixed;inset:0;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.6);' +
    'z-index:1600;display:flex;align-items:center;justify-content:center;}' +
    '.ann-modal{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:4px;' +
    'width:min(100rem,94vw);max-height:88vh;display:flex;flex-direction:column;}' +
    '.ann-head{padding:.75rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);}' +
    '.ann-title{font-size:var(--gttx-fs-title,1.1rem);font-weight:600;}' +
    '.ann-warn{color:var(--gttx-highlight,#ffc107);margin-top:.35rem;}' +
    '.ann-note{color:var(--gttx-muted,#a7b6c2);margin-top:.35rem;}' +
    '.ann-legend{color:var(--gttx-dim,#a0b0bc);margin-top:.35rem;font-size:var(--gttx-fs-body,.8rem);}' +
    '.ann-progress{padding:.5rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);color:var(--gttx-muted,#a7b6c2);' +
    'white-space:pre-wrap;}' +
    '.ann-log{flex:1 1 auto;overflow:auto;padding:.5rem 1rem;font-family:monospace;font-size:var(--gttx-fs-body,.8rem);' +
    'line-height:1.35;min-height:14rem;}' +
    '.ann-line{white-space:pre-wrap;word-break:break-word;}' +
    '.ann-foot{padding:.75rem 1rem;border-top:1px solid var(--gttx-border,#394b59);display:flex;gap:.5rem;' +
    'flex-wrap:wrap;align-items:center;}' +
    '.ann-foot button{margin-right:.5rem;}' +
    '.ann-hidden{display:none !important;}' +
    '.ann-modal.ann-ftall{height:88vh;}' +
    '.ann-fbar{padding:.35rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);display:flex;flex-direction:column;gap:.35rem;font-size:var(--gttx-fs-body,.8rem);}' +
    '.ann-fgroup{display:flex;flex-wrap:wrap;gap:.35rem 1rem;align-items:center;}' +
    '.ann-fname{color:var(--gttx-muted,#a7b6c2);margin-right:.25rem;}' +
    '.ann-ftick,.ann-fpick{display:inline-flex;gap:.35rem;align-items:center;margin:0;cursor:pointer;}' +
    '.ann-fn,.ann-fid,.ann-fkind{color:var(--gttx-dim,#a0b0bc);font-variant-numeric:tabular-nums;}' +
    // The dialog's dark box and light text, as Stash-Box Sync's own dropdowns (the user, 2026-11-17: "the Filter pulldowns text is black and
    // not readable. Make it white"); the color alone, so Core's arrow stays.
    '.ann-fselect{width:auto;max-width:16rem;font-size:var(--gttx-fs-body,.8rem);background-color:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);' +
    'border:1px solid var(--gttx-border,#394b59);border-radius:3px;padding-top:1px;padding-bottom:1px;padding-left:6px;}' +
    '.ann-fselect option{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);}' +
    '.ann-fsearch{width:16rem;max-width:40vw;height:auto;padding:.1rem .4rem;font-size:var(--gttx-fs-body,.8rem);}' +
    '.ann-fkept{direction:rtl;text-align:right;width:4.5rem;height:auto;padding:.1rem .4rem;font-size:var(--gttx-fs-body,.8rem);}' +
    '.ann-fall{padding:0 .4rem;font-size:var(--gttx-fs-small,.75rem);}' +
    '.ann-fcount{color:var(--gttx-muted,#a7b6c2);margin-left:.5rem;}' +
    '.ann-fpager{padding:.25rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);display:flex;gap:.35rem;align-items:center;font-size:var(--gttx-fs-body,.8rem);}' +
    // A row a grid of its columns, none wider than its share: a long value wraps, never cut.
    '.ann-log.ann-frows{font-family:inherit;padding-top:0;}' +
    '.ann-fr{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr) minmax(0,.9fr) minmax(0,1.3fr) minmax(0,1.3fr) minmax(0,2fr) 2.6rem 6rem;' +
    'gap:.5rem;padding:2px 4px;border-bottom:1px solid var(--gttx-border,#394b59);}' +
    '.ann-fr:hover{background:var(--gttx-raised,#3c4f5d);}' +
    '.ann-fc{min-width:0;overflow-wrap:break-word;}' +
    '.ann-fedit{display:flex;align-items:flex-start;} .ann-modal textarea.ann-fbox.ann-fmod{color:var(--gttx-bad,#ff7b72);}' +
    '.ann-modal textarea.ann-fbox{flex:1 1 auto;min-width:0;min-height:calc(1.5em + .4rem + 2px);height:calc(1.5em + .4rem + 2px);line-height:1.5;overflow-y:auto;resize:vertical;font-size:inherit;padding:.2rem .4rem;color:var(--gttx-highlight,#ffc107);}' +
    '.ann-fsaid,.ann-flinks{display:block;} .ann-ffail{color:var(--gttx-bad,#ff7b72);}' +
    '.ann-fheads{position:sticky;top:0;z-index:1;background:var(--gttx-bg,#202b33);}' +
    '.ann-fhead{background:none;border:0;padding:4px 0;color:var(--gttx-fg2,#d6dee4);text-align:left;cursor:pointer;font:inherit;font-weight:600;}' +
    '.ann-fdate{font-variant-numeric:tabular-nums;}' +
    '.ann-fre{display:inline-flex;gap:2px;align-items:center;margin:4px 0 0;white-space:nowrap;cursor:pointer;} .ann-frehead{padding:4px 0;cursor:help;} .ann-fre>input{margin:0;width:13px;height:13px;flex:none;}' +
    '.ann-fspin{margin-left:.5em;}' +
    // The group description and the stale-script banner, as every sibling draws them (the `style` suite pins them equal).
    '.ann-own-group .sub-heading{white-space:pre-wrap;}' +
    '.ann-own-group .sub-heading .ann-p{margin:0 0 .35em;}' +
    '.ann-own-group .sub-heading .ann-p:last-child{margin-bottom:0;}' +
    '.ann-desc-collapsed .ann-p:not(:first-child){display:none;}' +
    '.ann-desc-toggle{display:block;margin-top:.25rem;padding:0;border:0;' +
    'background:none;color:var(--gttx-accent,#7cc4ff);font-size:var(--gttx-fs-body,.8rem);cursor:pointer;' +
    'text-decoration:underline;}' +
    '.ann-stale{margin:.5rem 0;padding:.6rem .75rem;border-left:4px solid var(--gttx-error,#ff7373);' +
    'background:rgba(255,115,115,.14);color:var(--gttx-error,#ff7373);font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;' +
    'font-weight:600;}';
  function injectStyle() { C.styleOnce(STYLE_ID, CSS); }

  // **A scene's production date is a field of its own where this Stash has one** (the user, 2026-11-28): asked of
  // Core once, then listed after Date and read with the rest. Never named to a Stash without it, which would refuse the whole read.
  var _prodAsked = null;
  function prodReady() {
    // COMPAT: a Core with no `hasField`, where no Stash is taken to have the field (since GTTxCore 6.62.0); remove when the Core floor is 6.62.0.
    if (!_prodAsked) {
      _prodAsked = (typeof C.hasField === 'function' ? C.hasField('Scene', 'production_date') : Promise.resolve(false)).then(function (yes) {
        var t = TYPES.scenes, at = t.fields.map(function (f) { return f[0]; }).indexOf('date');
        if (!yes || t.query.indexOf('production_date') !== -1) return;
        t.query = 'production_date ' + t.query;
        t.fields.splice(at + 1, 0, ['production_date', 'Production Date']);
      });
    }
    return _prodAsked;
  }

  // ── An entity as saved ────────────────────────────────────────────────────
  function readEntity(key, id) {
    var t = TYPES[key];
    return (key === 'scenes' ? prodReady() : Promise.resolve()).then(function () {
      return gqlRequest('query ANNEntity($id: ID!) { ' + t.find + '(id: $id) { id ' + t.query + ' } }', { id: String(id) });
    }).then(function (d) { return (d || {})[t.find] || null; });
  }
  function shown(v) {
    if (v == null || v === '') return '';
    if (typeof v === 'object') return v.name || v.title || '';
    return String(v);
  }
  function altLines(cf, name) { return String((cf || {})[name] || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean); }
  // A list's values on the entity: `[{ key, name }]`.
  function listValues(ent, name) {
    var L = LISTS[name], cf = ent.custom_fields || {};
    var ids = function (arr, nameOf) { return (arr || []).map(function (x) { return { key: L.kind + ':' + x.id, name: nameOf(x) }; }); };
    if (name === 'tags' || name === 'performers') return ids(ent[name], function (x) { return x.name; });
    if (name === 'groups') return (ent.groups || []).map(function (g) { return { key: 'group:' + g.group.id, name: g.group.name }; });
    if (name === 'galleries') return ids(ent.galleries, function (x) { return x.title || C.entityText('Gallery', '', C.entityFile(x)); });
    if (name === 'parenttags' || name === 'subtags') return ids(name === 'parenttags' ? ent.parents : ent.children, function (x) { return x.name; });
    if (name === 'parentstudio') return ids(ent.parent_studio ? [ent.parent_studio] : [], function (x) { return x.name; });
    if (name === 'containinggroups' || name === 'subgroups') {
      return ids((ent[name === 'subgroups' ? 'sub_groups' : 'containing_groups'] || []).map(function (g) { return g.group; }), function (x) { return x.name; });
    }
    if (name === 'urls') return (ent.urls || []).map(function (u) { return { key: C.noteKey('url', u), name: u }; });
    if (name === 'aliases') return (ent.alias_list || ent.aliases || []).map(function (a) { return { key: C.noteKey('alias', a), name: a }; });
    if (name === 'alttitles') return altLines(cf, ALT_TITLES).map(function (a) { return { key: C.noteKey('alttitle', a), name: a }; });
    if (name === 'altstudios') {
      return altLines(cf, ALT_STUDIOS).map(function (l) {
        var m = /\[(\d+)\]\s*$/.exec(l);
        return m ? { key: 'altstudio:' + m[1], name: l.replace(/\s*\[\d+\]\s*$/, '') } : null;
      }).filter(Boolean);
    }
    return [];
  }

  // ── What the section shows, from the notes and the entity ─────────────────
  //
  // `entity`: the note on the entity itself, keyed `entity` - no field of Stash's has that name - tied to none of its values
  // (the user, 2026-11-14: "an Annotation on the entity itself. Not tied to the any of its attributes"). `sections`: the Fields,
  // every one listed (`every`), then each list - its noted values (`rows`), the rest offered in its
  // picker (`free`), and the
  // values kept off that have a note (`off`); `orphans` last: a note whose value has left the entity, or whose key this
  // entity type does not have. Exposed for the suite.
  function plan(key, ent, notesRaw, names) {
    var t = TYPES[key], parsed = C.notesOf(notesRaw), byKey = {}, used = {};
    parsed.list.forEach(function (n) { byKey[n.key] = n; });
    var sections = [], take = function (k) { used[k] = true; return byKey[k]; };
    var entity = { key: ENTITY_KEY, name: 'This ' + t.label, note: take(ENTITY_KEY) };
    // The few fields are all listed, noted or not (the user, 2026-11-14: "Just display the few field when expanded"): `every`.
    sections.push({ name: 'Fields', one: 'a field', rows: [], free: [], off: [], every: [] });
    t.fields.forEach(function (f) {
      var k = f[2] || f[0], v = f[0] ? shown(ent[f[0]]) : '', n = take(k), r = { key: k, name: f[1], value: v, note: n, field: true };
      (n ? sections[0].rows : sections[0].free).push(r);
      sections[0].every.push(r);
    });
    t.lists.forEach(function (name) {
      var L = LISTS[name], sec = { name: L.label, one: L.one, rows: [], free: [], off: [] };
      listValues(ent, name).forEach(function (x) { var n = take(x.key); (n ? sec.rows : sec.free).push({ key: x.key, name: x.name, note: n, list: name }); });
      if (L.off) {
        parsed.list.forEach(function (n) {
          if (n.key.indexOf(L.off + ':') !== 0 || used[n.key]) return;
          used[n.key] = true;
          // Your own tag or performer where you have one by that name or an alias (`names`, read by `nameOrphans`): its name, its page, its
          // ring; the stash-box's name in the tooltip (`box`).
          var box = n.key.slice(L.off.length + 2, -1).replace(/""/g, '"'), here = (names || {})[n.key];
          here = here && typeof here === 'object' ? here : null;
          sec.off.push({ key: n.key, name: here ? here.name : box, box: here ? box : '', here: here, note: n, list: name, off: true });
        });
      }
      sections.push(sec);
    });
    var orphans = parsed.list.filter(function (n) { return !used[n.key]; }).map(function (n) {
      return Object.assign({ key: n.key, note: n, orphan: true }, orphanOf(n.key, names || {}, n.name));
    });
    return { entity: entity, sections: sections, orphans: orphans, count: parsed.list.length, rest: parsed.rest };
  }

  // An orphan told by what it was, not its key (the user, 2026-11-16: "I see several 'tag:<idNumber>' as no longer on this scene. Why
  // [not] a more easily identifiable name?"; 2026-11-17: "tag:🎥⏱Promo⚠ (with decoration) ... Even better would be the name on the
  // stash as well when it exists. Could be in the tooltip"): an entity by its name as Stash has it now (`names`, by key; null where
  // Stash has it no more, `[12, deleted]`; its id alone until read), `path` its page while it is there, `now` its name and id for the
  // tooltip; a text value by its text; `word` its kind, drawn before it ("tag:Outdoor"), `one` with its article. Any other key as it is.
  // `kept`: the name the note was written with (Core's notes keep it), shown while Stash's is unread and once the entity is gone.
  function orphanOf(key, names, kept) {
    var m = /^(\w+):(\d+)$/.exec(key), L = m && listOf(m[1]);
    if (L && L.find) {
      var nm = names[key], id = m[2], has = typeof nm === 'string', gone = nm === null;
      return { name: nm || kept || '[' + id + (gone ? ', deleted' : '') + ']', one: L.one, word: L.word, id: id, path: has ? L.path : '', kept: kept || '', gone: gone,
        now: has ? (nm || C.entityText(L.word.charAt(0).toUpperCase() + L.word.slice(1), '', '')) + ' [' + id + ']' : gone ? 'none - [' + id + ', deleted]' : '' };
    }
    var t = /^(\w+):"([\s\S]*)"$/.exec(key), T = t && listOf(t[1]);
    if (T && T.text) return { name: t[2].replace(/""/g, '"'), one: T.one, word: T.word, url: T.kind === 'url' ? t[2].replace(/""/g, '"') : '' };
    return { name: key, one: '', word: '' };
  }
  // What a noted value is, for a tooltip's lead: the field, the entity itself, or its kind and the value - `Tag "Outdoor"`.
  function attrOf(r, t) {
    if (r.key === ENTITY_KEY) return 'This ' + t.label;
    var w = r.orphan ? r.word : r.list ? LISTS[r.list].word : '';
    if (!w) return r.name;
    return w.charAt(0).toUpperCase() + w.slice(1) + ' ' + (/^\[\d+/.test(r.name) ? r.name : '"' + r.name + '"');
  }
  // A noted value's tooltip, in Core's layout - what it is, its value, the note and its date, why it is apart - so a short note
  // ("observed", "IAFD") says what it is on (the user, 2026-11-17: "it should have the name of the attribute as well").
  function noteTip(r, t, why) {
    var Q = C.tipEsc, n = r.note, out = ['# ' + Q(attrOf(r, t))];
    if (r.value) out.push('Value :: ' + Q(r.value));
    if (r.here) out.push('Yours :: ' + Q(r.here.name) + idTag(r.here.id, r.here.name), t.type === 'Performer' ? 'Named when kept off :: ' + Q(r.box) : 'On the stash-box :: ' + Q(r.box));
    if (r.now) out.push('In Stash now :: ' + Q(r.now));
    if (r.kept && r.kept !== r.name) out.push('Named when written :: ' + Q(r.kept));
    if (n && n.note) out.push('Annotation :: ' + (C.tipNote || Q)(n.note));   // the note's words in the highlight
    if (n && n.date) out.push('Written :: ' + n.date);
    if (why) out.push('', why.charAt(0).toUpperCase() + why.slice(1) + '.');
    if (r.orphan) out.push('---', 'Kept in the annotations field as ' + Q(r.key) + '.');
    return out.join('\n');
  }
  // A noted value's name into `node`: an orphan after its kind; a tag with its synthetic marks, as every ᝯㄝₓ dialog draws one (Core's
  // `tagDecor`); with `link`, an entity a link to its page and a URL to itself (the user, 2026-11-17: "The URL, tags, anything linkable
  // should be clickable"), the link's tooltip `tip` and where it goes.
  function tabSaid() { return linkTarget() ? ' in a new tab' : ' in this tab'; }
  // What a note links as it is typed, for the note box's tooltip (the user, 2026-11-19: "So the tooltip for annotation editbox is missing
  // it. Add it."): its own scene's times on a scene alone. Each time as `m:ss`, so this tooltip draws none of them as a link.
  function typedLinks(scene) {
    return '\n---\nTyped in an annotation, these become links:' + (scene ? '\n@m:ss :: this scene, played from that time - @h:mm:ss past an hour' +
      '\nfullscene @m:ss :: its full-duration variant, played from that time - any letter case; the first in Scene Variants\' order' : '') +
      '\nscene <id> @m:ss :: scene <id>, played from that time\nA web address :: opens it' +
      (scene ? '\n\nA stash-box review reason Scene Variants carries to a variant gets this scene\'s id before a bare @m:ss.' : '');
  }
  function nameInto(node, r, link, tip) {
    var key = r.here && r.list ? LISTS[r.list].kind + ':' + r.here.id : r.key;   // a kept-off value of yours: your entity's key
    var m = /^(\w+):(\d+)$/.exec(key), L = r.list ? LISTS[r.list] : m ? listOf(m[1]) : null;
    var path = r.orphan ? r.path : L && L.path && m ? L.path : '', url = r.orphan ? r.url : r.list === 'urls' && !r.off ? r.name : '', n;
    // Its kind on a line of its own (the user, 2026-11-17: "Can we put the prefix 'tag:' on a different line for orphans? Same with
    // performers").
    if (r.orphan && r.word) node.appendChild(el('span', 'ann-kindline', r.word + ':'));
    if (link && path) {
      n = el('a', 'ann-link', r.name);
      n.href = '/' + path + '/' + m[2];
      n.target = linkTarget();
      n.draggable = false;   // a drag across it selects its text, as Core's URL links
      // What a click opens and where, as the reader sees it (the user, 2026-11-19: "Rename 'Opens its page, where Core's links open.' to
      // something intelligible from the user perspective"): said from the link's own target, as Core's `linkTarget()` set it.
      n.title = tip + '\n---\nOpens the ' + (r.orphan ? r.word : L.word) + '\'s page' + tabSaid() + '.';
    } else if (link && url) {
      n = C.urlLink(url, 'ann-link');
      if (n.tagName === 'A') n.title = tip + '\n---\nOpens the web address' + tabSaid() + '.';
    } else n = el('span', null, r.name);
    // Each name a pill, on one line, cut where it is too long (`.ann-namepill`), on the entity's page and in its Edit tab, a URL too (the
    // user, 2026-11-19: "Why URLs have no outline in the annotations? All annotations should have one, colored or not"); ringed by its
    // key as Stash-Box Sync colors the value there - a tag, a performer, a field (the user, 2026-11-19: "a different Director locally than
    // on stashbox, with a note. I appear Red circled in the details tab, but not in the annotations"), a URL, an alias - else dark
    // (`pillRings`).
    var pill = el('span', 'ann-namepill');
    pill.appendChild(n);
    pill.setAttribute('data-ann-ring', key);
    n = pill;
    node.classList.add('ann-onename');
    node.appendChild(n);
    if (m && m[1] === 'tag' && (!r.orphan || r.path)) C.tagDecor(n, m[2]);
    return node;
  }
  // The names of the entities `keys` hold by id (`tag:12`), a request a kind, through Core's `readByIds`: `{ key: name }`, null for
  // one Stash no longer has, '' for a gallery without a title.
  function orphanNames(keys) {
    var want = {};
    keys.forEach(function (k) {
      var m = /^(\w+):(\d+)$/.exec(k), L = m && listOf(m[1]);
      if (L && L.find) (want[m[1]] = want[m[1]] || []).push(m[2]);
    });
    return Promise.all(Object.keys(want).map(function (k) {
      var f = listOf(k).find, out = {};
      want[k].forEach(function (id) { out[k + ':' + id] = null; });
      return C.readByIds(want[k], function (some) {
        return gqlRequest('query ANNOrphanNames($ids: [ID!]) { ' + f[0] + '(ids: $ids, filter: { per_page: -1 }) { ' + f[1] + ' { id ' + f[2] + ' } } }', { ids: some });
      }).then(function (d) {
        (((d || {})[f[0]] || {})[f[1]] || []).forEach(function (x) { out[k + ':' + x.id] = x[f[2]] || ''; });
        return out;
      });
    })).then(function (all) { return Object.assign.apply(null, [{}].concat(all)); });
  }

  function today() {
    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function ageClass(date) {
    if (!date) return '';
    var days = (Date.parse(today() + 'T12:00:00') - Date.parse(date + 'T12:00:00')) / 864e5;
    return days <= RECENT_DAYS ? 'recent' : days <= OLD_DAYS ? 'old' : 'stale';
  }

  // The values Stash's form is given with the notes field set to `text` - taken off when empty - and the value handed to
  // Custom Fields Bulk Editor's lock, which lets this one save of it through and no other edit (the user, 2026-11-14: "the
  // CF should be locked by default"). Exposed for the suite.
  function staged(values, type, id, text) {
    var out = {}, k;
    for (k in values || {}) if (hasOwn(values, k) && k !== NOTES) out[k] = values[k];
    if (text) out[NOTES] = text;
    var ns = window.__GTTx__ || (window.__GTTx__ = {});
    (ns.lockPass = ns.lockPass || {})[type + ':' + String(id) + '|' + NOTES] = { field: NOTES, value: text || null };
    return out;
  }

  // Font Awesome's chevron-down, as Core's fold button draws it; turned to the right while shut, as Stash's own.
  var CHEVRON = '<svg class="svg-inline--fa fa-icon fa-fw ann-chev" viewBox="0 0 512 512" aria-hidden="true" focusable="false" ' +
    'style="height:1em;"><path fill="currentColor" d="M233.4 406.6c12.5 12.5 32.8 12.5 45.3 0l192-192c12.5-12.5 ' +
    '12.5-32.8 0-45.3s-32.8-12.5-45.3 0L256 338.7 86.6 169.4c-12.5-12.5-32.8-12.5-45.3 0s-12.5 32.8 0 45.3l192 192z"/></svg>';

  // Stash's form columns where each type's text boxes sit (read: `utils/form.tsx`'s `formikUtils` defaults for performers,
  // studios, tags and groups; the scene, gallery and image panels' `splitProps`): a value in the label's column, its note's
  // box in the field's, the heading and a picker across both, so their right edge is the boxes' above.
  var COLS = {
    wide: { what: 'col-sm-3 col-xl-2', box: 'col-sm-9 col-xl-7', across: 'col-12 col-xl-9' },
    split: { what: 'col-sm-3', box: 'col-sm-9', across: 'col-12' },
  };
  function cols(key) { return /^(performers|studios|tags|groups)$/.test(key) ? COLS.wide : COLS.split; }
  // A note's box as tall as its text, never shorter than it was dragged.
  function fit(box) {
    if (box.scrollHeight && box.scrollHeight > box.clientHeight) box.style.height = (box.scrollHeight + box.offsetHeight - box.clientHeight) + 'px';
  }

  // ── The Annotations section ───────────────────────────────────────────────
  //
  // Drawn by hand into the element the patch below gives it: the entity read by its id when the page opens, and again
  // after a Save (the form's values change without this section having changed them). Shut each time the page opens, its
  // parts open, nothing kept (the user, 2026-11-14: "Always open the edit view with the 'Annotations' section collapsed").
  function NotesView(host, read) {
    this.host = host;
    this.readOnly = read || null;   // `{ fullWidth }` on an entity's own page: its notes to read
    this.key = null;
    this.id = null;
    this.ent = null;
    this.err = '';
    this.values = {};
    this.onChange = null;
    this.emitted = null;
    this.readAt = 0;
    this.adding = {};
    this.open = { all: false };
    this.boxes = [];
    this.focusables = [];
    this.drawing = false;
    this.names = {};   // an orphan's entity's name by its key, read once (`orphanNames`)
  }
  // Everything here that takes the focus carries an id, so a redraw can hand the focus to the element that replaced it.
  NotesView.prototype.mark = function (node, id) {
    node.setAttribute('data-focus', id);
    this.focusables.push(node);
    return node;
  };
  NotesView.prototype.refocus = function (keep) {
    var back = keep && this.focusables.filter(function (b) { return b.getAttribute('data-focus') === keep.id; })[0];
    if (!back) return;
    if (keep.value != null) back.value = keep.value;
    try {
      if (document.activeElement !== back) back.focus();
      if (keep.a != null) back.setSelectionRange(keep.a, keep.b);
    } catch (e) { /* not focusable here */ }
  };
  NotesView.prototype.notesRaw = function () { return (this.values || {})[NOTES] || ''; };
  // A part opens shut, but for the one part with notes where only one has any (the user, 2026-11-17: "I think the sections should start
  // collapsed, unless there is only one filled"); a click keeps it as set until the page changes.
  NotesView.prototype.isOpen = function (name, dflt) { return name === 'all' ? !!this.open.all : hasOwn(this.open, name) ? this.open[name] !== false : !!dflt; };
  NotesView.prototype.update = function (values, onChange) {
    var r = routeNow(), was = this.values;
    this.onChange = onChange;
    // A render of Stash's that changed nothing here draws nothing, so a box being typed in is left alone.
    if (values && values === was && r && r.key === this.key && r.id === this.id) return;
    this.values = values || {};
    if (!r) { this.key = null; this.draw(); return; }
    if (r.key !== this.key || r.id !== this.id) {
      this.key = r.key;
      this.id = r.id;
      this.ent = null;
      this.adding = {};
      this.open = { all: false };
      this.read();
    } else if (was !== this.values && this.values !== this.emitted && Date.now() - this.readAt > 1500) this.read();
    this.draw();
  };
  NotesView.prototype.read = function () {
    var self = this, key = this.key, id = this.id;
    this.readAt = Date.now();
    readEntity(key, id).then(function (e) {
      if (self.key !== key || self.id !== id) return;
      self.ent = e;
      self.err = e ? '' : 'This ' + TYPES[key].label + ' was not found.';
      self.draw();
      if (e) self.nameOrphans(key, id);
    }, function (e) {
      if (self.key !== key || self.id !== id) return;
      self.err = 'Could not read this ' + TYPES[key].label + ': ' + (e && e.message ? e.message : String(e)) + '.';
      self.draw();
    });
  };
  // The names of what the orphans were, read once each and drawn; where they cannot be read, the id stays.
  // A kept-off tag's or performer's - a stash-box's name - your own where you have one, as Stash-Box Sync's dismissed lines find it
  // (`localNames`); without it, the stash-box's name stays.
  NotesView.prototype.nameOrphans = function (key, id) {
    var self = this, p = plan(key, this.ent, this.notesRaw(), this.names), want = p.orphans.map(function (r) { return r.key; })
      .filter(function (k) { return !hasOwn(self.names, k); });
    var api = (coop().api || {}).StashBoxSync, off = {}, jobs = [];
    if (api && typeof api.localNames === 'function') {
      p.sections.forEach(function (sec) {
        sec.off.forEach(function (r) { var L = LISTS[r.list]; if (L.find && !hasOwn(self.names, r.key)) (off[L.kind] = off[L.kind] || []).push(r); });
      });
    }
    Object.keys(off).forEach(function (kind) {
      jobs.push(api.localNames(kind, off[kind].map(function (r) { return r.name; })).then(function (got) {
        off[kind].forEach(function (r) { self.names[r.key] = got[r.name] || null; });
      }, function () { off[kind].forEach(function (r) { self.names[r.key] = null; }); }));
    });
    if (want.length) jobs.push(orphanNames(want).then(function (got) { Object.keys(got).forEach(function (k) { self.names[k] = got[k]; }); }, function () { /* the id stays */ }));
    if (!jobs.length) return;
    Promise.all(jobs).then(function () { if (self.key === key && self.id === id) self.draw(); });
  };
  // The form's values with `key`'s note set to `text`, taken off when `text` is empty; from `from`, else the view's own.
  // Each note on an entity - `tag:12` - written with that entity's name as Stash has it now, so a note outlives its entity (the user,
  // 2026-11-17: "Should the name be saved with each note so it survives deletion? Yes!"): its lists' names, then the orphans' as read; one
  // Stash no longer has keeps the name it was written with.
  NotesView.prototype.namesNow = function () {
    var out = {}, ent = this.ent, names = this.names;
    Object.keys(names).forEach(function (k) { if (typeof names[k] === 'string' && names[k]) out[k] = names[k]; });
    if (ent) TYPES[this.key].lists.forEach(function (name) {
      listValues(ent, name).forEach(function (x) { if (/^\w+:\d+$/.test(x.key) && x.name) out[x.key] = x.name; });
    });
    return out;
  };
  NotesView.prototype.staging = function (key, text, from) {
    var vals = from || this.values, p = C.notesOf((vals || {})[NOTES] || ''), now = this.namesNow();
    var list = C.noteSet(p.list, key, text, today(), now[key]).map(function (n) { return now[n.key] && n.name !== now[n.key] ? Object.assign({}, n, { name: now[n.key] }) : n; });
    return staged(vals, TYPES[this.key].type, this.id, C.notesText(list, p.rest));
  };
  // Into the form, not written. Stash hands the same object back, so `update` draws nothing for it.
  NotesView.prototype.emit = function (vals) {
    this.emitted = vals;
    this.values = vals;
    if (typeof this.onChange === 'function') this.onChange(vals);
  };
  // A note set, taken off when `text` is empty, and the section drawn again.
  NotesView.prototype.stage = function (key, text) {
    this.emit(this.staging(key, text));
    this.draw();
  };
  NotesView.prototype.draw = function () {
    var host = this.host, self = this;
    if (!host) return;
    injectStyle();
    // The focus stays where it was across the redraw; a box being typed in keeps its text and caret too.
    var act = document.activeElement, was = this.focusables.indexOf(act) !== -1 ? act : null;
    var keep = was ? { id: was.getAttribute('data-focus') } : null;
    if (was && was.tagName === 'TEXTAREA') { keep.value = was.value; keep.a = was.selectionStart; keep.b = was.selectionEnd; }
    this.drawing = true;
    while (host.firstChild) host.removeChild(host.firstChild);
    this.drawing = false;
    this.boxes = [];
    this.focusables = [];
    if (!this.key) return;
    // Before the entity is read too: a queue's next scene keeps Stash's page, its title the last one's tooltip (review 2026-11-14 D2).
    titleNote(this.key, this.ent);
    if (this.readOnly) pillNotesSet(this.key, this.id, this.ent, this.ent ? this.notesRaw() : '');
    if (this.readOnly) { this.drawRead(); this.refocus(keep); return; }
    var p = this.ent ? plan(this.key, this.ent, this.notesRaw(), this.names) : null, c = cols(this.key);
    var open = this.isOpen('all'), root = host.appendChild(el('div', 'ann-root' + (open ? '' : ' ann-shut')));
    var head = root.appendChild(el('div', 'row')).appendChild(el('div', c.across)).appendChild(el('div', 'collapse-header'));
    var btn = this.mark(head.appendChild(el('button', 'minimal collapse-button btn btn-primary')), 'all');
    btn.type = 'button';
    btn.innerHTML = CHEVRON;
    // Counted as Core counts Stash's Custom Fields beside it, and only when it does (the user, 2026-11-14: "No reason for this
    // inconsistency").
    // Its count drawn as Core draws one, in the Highlighted Text Color (the user, 2026-11-17: "The numbers in parentheses added by
    // Core should be highlighted orange everywhere they show (only the '(n)')").
    var word = btn.appendChild(el('span'));
    // COMPAT: a Core with no `headGlyph`, where the heading has no mark before its word (since GTTxCore 6.68.0); remove when the Core floor is 6.68.0.
    if (C.headGlyph) word.appendChild(C.headGlyph('notes'));
    word.appendChild(document.createTextNode('Annotations'));
    if (p && C.headCountsOn()) word.appendChild(el('span', 'gttx-headcount', ' (' + p.count + ')'));
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.title = '# ' + (open ? 'Fold the annotations away' : 'Show the annotations') + '\n' +
      (p ? plural(p.count, 'annotation') + ' on this ' + TYPES[this.key].label + '. ' : '') + 'Shut again each time the page opens.';
    btn.addEventListener('click', function () { self.open.all = !open; self.draw(); });
    head.appendChild(el('span', 'ann-by', PLUGIN_NAME));
    var body = root.appendChild(el('div', 'ann-items'));
    if (!p) { body.appendChild(el('div', 'ann-msg', this.err || 'Reading this ' + TYPES[this.key].label + '…')); return; }
    self.row(body, p.entity);   // the note on the entity itself, always offered, first
    var filled = p.sections.filter(function (sec) { return sec.rows.length + sec.off.length > 0; }).map(function (sec) { return sec.name; })
      .concat(p.orphans.length ? ['Orphans'] : []), only = filled.length === 1 ? filled[0] : '';
    p.sections.forEach(function (sec) { if (sec.rows.length || sec.free.length || sec.off.length) self.section(body, sec, sec.name === only); });
    if (p.orphans.length) self.section(body, { name: 'Orphans', rows: p.orphans, free: [], off: [], orphan: true }, only === 'Orphans');
    if (p.rest) {
      var rest = body.appendChild(el('div', 'ann-msg', 'Also in the field, not an annotation: "' + p.rest + '" - kept as it is.'));
      rest.title = 'Text the annotations field holds that is no annotation entry, typed by hand: it stays after the annotations.';
    }
    this.refocus(keep);
    if (open) this.boxes.forEach(fit);
  };
  // An entity's own page: each noted value as Stash draws a custom field there - its name, then its note with a web address or a
  // scene's time a link, then the note's date - in a Custom Fields block of Stash's own, shut until opened as that one is. Nothing
  // until the entity is read, and nothing where it has no note.
  // Each part with notes under its heading, folded as the Edit tab's are (the user, 2026-11-17: "The detail tab should probably have the
  // same section expansions"); the entity's own note first, outside them.
  NotesView.prototype.drawRead = function () {
    var self = this, host = this.host, label = TYPES[this.key].label;
    if (!this.ent) return;
    var p = plan(this.key, this.ent, this.notesRaw(), this.names), groups = [];
    p.sections.forEach(function (sec) {
      var items = [];
      sec.rows.forEach(function (r) { if (r.note) items.push({ r: r }); });
      sec.off.forEach(function (r) { items.push({ r: r, mark: 'kept off' }); });
      if (items.length) groups.push({ name: sec.name, items: items });
    });
    if (p.orphans.length) groups.push({ name: 'Orphans', items: p.orphans.map(function (r) { return { r: r, mark: r.gone ? 'deleted from Stash' : 'no longer on this ' + label }; }) });
    var count = groups.reduce(function (a, g) { return a + g.items.length; }, p.entity.note ? 1 : 0);
    if (!count) return;
    var open = this.isOpen('all'), wide = !!this.readOnly.fullWidth;
    var root = host.appendChild(el('div', 'custom-fields ann-readbox' + (wide ? ' full-width' : '') + (open ? '' : ' ann-shut')));
    var head = root.appendChild(el('div', 'collapse-header'));
    var btn = this.mark(head.appendChild(el('button', 'minimal collapse-button btn btn-primary')), 'all');
    btn.type = 'button';
    btn.innerHTML = CHEVRON;
    var readWord = btn.appendChild(el('span'));   // its count Core's, as Custom Fields' above it
    // COMPAT: a Core with no `headGlyph`, where the heading has no mark before its word (since GTTxCore 6.68.0); remove when the Core floor is 6.68.0.
    if (C.headGlyph) readWord.appendChild(C.headGlyph('notes'));
    readWord.appendChild(document.createTextNode('Annotations'));
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.title = '# ' + (open ? 'Fold the annotations away' : 'Show the annotations') + '\n' + plural(count, 'annotation') + ' on this ' + label +
      '. Shut again each time the page opens; written on its Edit page.';
    btn.addEventListener('click', function () { self.open.all = !open; self.draw(); });
    head.appendChild(el('span', 'ann-by', PLUGIN_NAME));
    var body = root.appendChild(el('div', 'ann-items'));
    var scene = this.key === 'scenes' ? { id: String(this.id), len: Math.max.apply(null, [0].concat((this.ent.files || []).map(function (f) { return f.duration || 0; }))) } : null;
    if (p.entity.note) this.readItem(body, { r: p.entity }, scene, wide);
    groups.forEach(function (g) {
      var on = self.isOpen(g.name, groups.length === 1), box = body.appendChild(el('div', 'ann-readsec' + (on ? '' : ' ann-shut')));
      var h = self.mark(box.appendChild(el('div', 'ann-sechead gttx-fold')), 'sec:' + g.name);
      h.appendChild(el('span', 'gttx-twisty', on ? '▾' : '▸'));
      h.appendChild(document.createTextNode(g.name + ' (' + g.items.length + ')'));
      C.foldable(h, on, (on ? 'Fold ' : 'Show ') + g.name.toLowerCase() + '.');
      h.addEventListener('click', function () { self.open[g.name] = !on; self.draw(); });
      var inner = box.appendChild(el('div', 'ann-items'));
      g.items.forEach(function (it) { self.readItem(inner, it, scene, wide); });
    });
  };
  // One noted value to read, as Stash draws a custom field: its name - a link where it has a page - then its note, a web address or a
  // scene's time in it a link, then why it is apart and the note's date; the whole row's tooltip saying what it is on.
  NotesView.prototype.readItem = function (into, it, scene, wide) {
    var r = it.r, note = r.note, t = TYPES[this.key], row = into.appendChild(el('div', 'detail-item ann-readitem'));
    var tip = noteTip(r, t, it.mark);
    nameInto(row.appendChild(el('span', 'detail-item-title')), r, true, tip);
    if (wide && !row.lastChild.querySelector('.ann-namepill')) row.lastChild.appendChild(document.createTextNode(':'));
    var v = row.appendChild(el('span', 'detail-item-value'));
    C.linkText(v.appendChild(el('span', 'ann-notetext')), note.note, { scene: scene, never: 'The annotation on ' + attrOf(r, t) + ': your own words, never checked.' });
    if (it.mark) v.appendChild(el('small', 'ann-valtext', it.mark));
    if (note.date) v.appendChild(el('small', 'ann-age ann-age-' + ageClass(note.date), note.date)).title = 'Last written on ' + note.date + '.';
    row.title = tip;
  };
  NotesView.prototype.section = function (body, sec, dflt) {
    var self = this, open = this.isOpen(sec.name, dflt);
    var box = body.appendChild(el('div', 'ann-sec' + (open ? '' : ' ann-shut')));
    var h = this.mark(box.appendChild(el('div', 'ann-sechead gttx-fold')), 'sec:' + sec.name);
    h.appendChild(el('span', 'gttx-twisty', open ? '▾' : '▸'));
    h.appendChild(document.createTextNode(sec.name + (sec.rows.length + sec.off.length ? ' (' + (sec.rows.length + sec.off.length) + ')' : '')));
    C.foldable(h, open, (open ? 'Fold ' : 'Show ') + sec.name.toLowerCase() + '.');
    h.addEventListener('click', function () { self.open[sec.name] = !open; self.draw(); });
    var inner = box.appendChild(el('div', 'ann-items'));
    (sec.every || sec.rows).forEach(function (r) { self.row(inner, r, sec.orphan); });
    sec.free.filter(function (r) { return self.adding[r.key]; }).forEach(function (r) { self.row(inner, r, false, true); });
    if (sec.off.length) {
      var off = inner.appendChild(el('div', 'ann-off'));
      // On a performer no stash-box has tags: its tags kept off are Performer Auto-Tag's, declined in its audit with Keep Off.
      off.appendChild(el('span', 'ann-offlbl', sec.name === LISTS.alttitles.label ? 'Kept off - excluded in Collect Alternate Titles'
        : self.key === 'performers' ? 'Kept off - Performer Auto-Tag\'s rules call for them' : 'Kept off - the stash-box has them'));
      sec.off.forEach(function (r) { self.row(off, r); });
    }
    var free = sec.every ? [] : sec.free.filter(function (r) { return !self.adding[r.key]; });
    if (free.length) {
      var col = inner.appendChild(el('div', 'row')).appendChild(el('div', cols(this.key).across + ' ann-pickcol'));
      // A box of Core's own with its list (`suggestBox`), where a browser's `select` stood (the user, 2026-11-28: "be able to type
      // something ... in case the list is long ... show only the remaining matches"): a press shows every value, what is typed
      // leaves the ones holding it, and a pick adds its line.
      var pick = this.mark(col.appendChild(el('input', 'ann-picker text-input form-control')), 'pick:' + sec.name);
      pick.type = 'text';
      // Saying what it adds a note to (the user, 2026-11-17: "could you customize each 'Add a note to...' (to what?)").
      pick.placeholder = 'Add an annotation to ' + (sec.one || 'a value') + '...';
      pick.setAttribute('aria-label', pick.placeholder);
      var named = free.map(function (r) { return { key: r.key, label: r.name + (r.value ? ' - ' + r.value : '') }; });
      C.suggestBox(pick, function (text) {
        var low = String(text || '').toLowerCase();
        return Promise.resolve(named.filter(function (n) { return n.label.toLowerCase().indexOf(low) !== -1; })
          .map(function (n) { return { value: n.label, tip: 'Add an annotation line for "' + n.label + '".' }; }));
      }, true, null, null, named.length, 'all');
      pick.title = '# Pick a ' + (sec.name === 'Fields' ? 'field' : 'value') + ' to write an annotation on\nA press shows them all; typing leaves only the ones holding what ' +
        'you typed.\n---\nIts line goes into the form, and Save writes it.';
      pick.addEventListener('change', function () {
        var hit = named.filter(function (n) { return n.label === pick.value; })[0];
        // Once: the redraw takes this box off the page while it holds the focus, and the browser sends its `change` again as it goes.
        if (!hit || self.adding[hit.key]) return;
        self.adding[hit.key] = true;
        self.draw();
      });
    }
  };
  NotesView.prototype.row = function (into, r, orphan, fresh) {
    var self = this, c = cols(this.key), row = into.appendChild(el('div', 'row ann-noteline' + (orphan ? ' ann-orph' : '')));
    row.setAttribute('data-gttx-row', 'ann:' + r.key);   // Core's note beside it while it is edited and not saved
    var what = row.appendChild(el('div', c.what + ' ann-what')), gone = orphan ? (r.gone ? 'deleted from Stash' : 'no longer on this ' + TYPES[this.key].label) : '';
    // Cut to its column: whole in the tooltip, which says what it is, its value and its note.
    what.title = noteTip(r, TYPES[this.key], gone || (r.off ? 'kept off' : ''));
    nameInto(what.appendChild(el('div', 'ann-valname')), r, false);
    if (r.value) what.appendChild(el('small', 'ann-valtext', r.value));
    if (orphan) what.appendChild(el('small', 'ann-valtext ann-gone', gone));
    var note = r.note ? r.note.note : '', date = r.note ? r.note.date : '';
    var stagedHere = this.values === this.emitted && C.notesOf(this.notesRaw()).list.some(function (n) { return n.key === r.key; }) &&
      date === today() && this.ent && !C.notesOf((this.ent.custom_fields || {})[NOTES]).list.some(function (n) { return n.key === r.key && n.note === note; });
    if (stagedHere || date) {
      var age = what.appendChild(el('small', 'ann-age ann-age-' + (stagedHere ? 'staged' : ageClass(date)), stagedHere ? 'staged' : date));
      age.title = stagedHere ? 'Not written yet: Save writes it with the rest of the form.' : 'Last written on ' + date + '.';
    }
    // Stash's own Details box - its classes, so its background and border - one line at a time: Enter keeps the note (the
    // user, 2026-11-14: "Make the Noteboxes expandable (like details textboxes)").
    var input = row.appendChild(el('div', c.box)).appendChild(el('textarea', 'ann-box text-input form-control'));
    var called = r.key === ENTITY_KEY ? r.name.toLowerCase() : attrOf(r, TYPES[this.key]);
    input.rows = 1;
    input.maxLength = NOTE_MAX;
    input.value = note;
    input.placeholder = 'Add an annotation';
    input.setAttribute('data-key', r.key);
    input.setAttribute('aria-label', 'Annotation on ' + called);
    input.title = '# ' + (note ? 'The annotation on ' : 'Add an annotation on ') + C.tipEsc(called) + (r.key === ENTITY_KEY ? '\nOn the ' + TYPES[this.key].label +
      ' itself, tied to none of its values: shown in the tooltip of its title on its page and in its hover card.' : '') +
      '\nWhat you type goes into the form as you type it, and Save writes it; emptied, the annotation is taken off. Escape puts back what ' +
      'it was. Its corner drags it taller.' + typedLinks(this.key === 'scenes');
    this.boxes.push(this.mark(input, 'box:' + r.key));
    // Into the form as it is typed, nothing drawn, so Stash's Save is on at once (the user, 2026-11-16: "Why not enabling the button
    // as soon as the text changes?"); back to the note, the form gets back the values the box was drawn with.
    var base = this.values;
    var typed = function () {
      var t = input.value.replace(/\s+/g, ' ').trim();
      self.emit(t === note ? staged(base, TYPES[self.key].type, self.id, base[NOTES] || '') : self.staging(r.key, t, base));
    };
    var commit = function () {
      var t = input.value.replace(/\s+/g, ' ').trim();
      if (t !== note) { delete self.adding[r.key]; self.stage(r.key, t); } else if (fresh) { delete self.adding[r.key]; self.draw(); }
    };
    input.addEventListener('input', function () { fit(input); typed(); });
    input.addEventListener('blur', function (e) {
      if (self.drawing) return;   // taken away by a redraw, which keeps what was typed
      var to = e && e.relatedTarget, id = to && self.focusables.indexOf(to) !== -1 ? to.getAttribute('data-focus') : null;
      commit();
      // The focus on its way to something here that the redraw replaced: to its new one once the browser's own move is done.
      if (id) setTimeout(function () { self.refocus({ id: id }); }, 0);
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); commit(); }
      if (e.key === 'Escape') { e.preventDefault(); input.value = note; typed(); }
    });
    if (fresh) setTimeout(function () { try { input.focus(); } catch (e) { /* gone */ } }, 0);
    if (orphan) {
      var drop = this.mark(input.parentNode.appendChild(C.button('Drop Annotation', 'ann-drop btn btn-secondary btn-sm')), 'drop:' + r.key);
      drop.title = '# Take this annotation off\nIts value has left this ' + TYPES[this.key].label + '. Into the form; Save writes it.';
      drop.addEventListener('click', function (e) { e.preventDefault(); self.stage(r.key, ''); });
    }
  };

  // ── The note on the page's title ──────────────────────────────────────────
  //
  // The entity's own note in the tooltip of its title at the top of its page (the user, 2026-11-14: "appended to the tooltip on
  // Name or title"): the title whole, then the note - Core's tooltip, as on every element of ours. The title is Stash's
  // (read: `Shared/DetailsPage/DetailTitle.tsx`, `<prefix>-name`; `Scenes/SceneDetails/Scene.tsx` and its gallery and image
  // twins, `h3.<type>-header` round `TruncatedText`). The saved note, not one staged in the form. Exposed for the suite.
  var TITLE_EL = { scenes: 'h3.scene-header', galleries: 'h3.gallery-header', images: 'h3.image-header', performers: '.performer-name',
    studios: '.studio-name', tags: '.tag-name', groups: '.group-name' };
  function titleNote(key, ent) {
    var h = TITLE_EL[key] && document.querySelector(TITLE_EL[key]);
    if (!h) return;
    var n = ent && C.notesOf((ent.custom_fields || {})[NOTES]).list.filter(function (x) { return x.key === ENTITY_KEY; })[0];
    if (!n) {
      if (h.classList.contains('ann-titletip')) { h.classList.remove('ann-titletip'); h.removeAttribute('title'); h.removeAttribute('data-gttx-around'); }
      return;
    }
    h.classList.add('ann-titletip');   // ours, so Core draws its tooltip
    // With a tooltip of ours inside it - Stash-Box Sync's mark on the title's text - in one box (`data-gttx-around`).
    h.setAttribute('data-gttx-around', '');
    h.title = '# ' + C.tipEsc(h.textContent.trim()) + '\nAnnotation :: ' + (C.tipNote || C.tipEsc)(n.note) + (n.date ? '\nWritten on ' + n.date + '.' : '');
  }

  // ── A noted tag's pill on the entity's own page ───────────────────────────
  //
  // Its note in its tooltip, on all seven types (the user, 2026-11-20: "Tags on non-scene entities with Annotation have no tooltips.
  // Should have"): Stash's own pills of the entity's Tags - a tag's Parent Tags and Sub-Tags too - found by name where Core's counts
  // find them (a `.tag-item` carrying `data-sort-name`; a tag's two lists in `.detail-item.parent_tags` and `.sub_tags`), never one in
  // a card, a popover or a form. A pill with a tooltip of another's - Stash-Box Sync's ring, which says the note itself - is left alone; put
  // back each tick where Stash drew the pill afresh, and nothing written while it is there.
  var PILL_AT = { tags: 1, parenttags: 1, subtags: 1 };   // the lists whose values Stash draws as tag pills
  var _pillNotes = { page: '', tips: null, on: [] };
  function pillName(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
  // The entity as read, or null with its notes gone: each noted tag's tooltip, by list and name.
  function pillNotesSet(key, id, ent, notesRaw) {
    var tips = null;
    if (ent && notesRaw) {
      plan(key, ent, notesRaw, null).sections.forEach(function (sec) {
        sec.rows.forEach(function (r) {
          if (!r.list || !PILL_AT[r.list] || !r.note || !r.note.note) return;
          tips = tips || {};
          (tips[r.list] = tips[r.list] || {})[pillName(r.name)] = noteTip(r, TYPES[key]);
        });
      });
    }
    _pillNotes.page = key + '/' + id;
    _pillNotes.tips = tips;
    pillNotes();
  }
  function pillNotes() {
    var r = routeNow(), tips = r && _pillNotes.page === r.key + '/' + r.id ? _pillNotes.tips : null, on = [];
    if (!tips && !_pillNotes.on.length) return;
    if (tips) Array.prototype.forEach.call(document.querySelectorAll('.tag-item'), function (b) {
      // One selector a call: the suites' stand-in page knows no selector list.
      if (!b.closest || ['.card', '.popover', 'form', '.ann-host', '.sbs-dismissed'].some(function (q) { return !!b.closest(q); })) return;
      var list = b.closest('.parent_tags') ? 'parenttags' : b.closest('.sub_tags') ? 'subtags' : b.hasAttribute('data-sort-name') ? 'tags' : '';
      var tip = list && tips[list] ? tips[list][pillName(b.textContent)] : '';
      if (!tip) return;
      on.push(b);
      // Another's tooltip there, or its own held empty while Core shows it: left as it is.
      if (b.hasAttribute('title') && (b.getAttribute('title') !== b._annTip || b._annTip === tip)) return;
      b.classList.add('ann-pilltip');   // ours, so Core draws its tooltip
      b.setAttribute('title', tip);
      b._annTip = tip;
    });
    _pillNotes.on.forEach(function (b) {
      if (on.indexOf(b) !== -1) return;
      if (b._annTip && b.getAttribute('title') === b._annTip) b.removeAttribute('title');
      b.classList.remove('ann-pilltip');
      b._annTip = null;
    });
    _pillNotes.on = on;
  }

  // ── The patch on Stash's own custom-fields editor ─────────────────────────
  //
  // `CustomFieldsInput`, a PatchComponent taking `{ values, onChange }`, drawn by all seven Edit panels (read: Stash's
  // `Shared/CustomFields.tsx`). Its values go to Stash's editor without the notes field, put back in every `onChange`,
  // so the field cannot be edited two ways at once; the Annotations section follows it.
  var _patched = false;
  function installPatch(atLoad) {
    var api = window.PluginApi;
    if (_patched || !api || !api.patch || typeof api.patch.instead !== 'function' || !api.React) return _patched;
    var React = api.React;
    // A box drawn before the field names are known is drawn again when they land (the user, 2026-12-10: "49. Yes. Go ahead."), by a
    // state of the box's own. Only where the patch went in as this script loaded: Stash draws its pages after the plugins' scripts
    // (`PluginsLoader`, plugins.tsx), so every box then has the hook from its first draw - one added to a box already drawn breaks it.
    var late = function () {
      if (!atLoad || !React.useReducer) return;
      var known = !!NOTES, again = React.useReducer(function (n) { return n + 1; }, 0)[1];
      React.useEffect(function () {
        if (known) return undefined;
        if (NOTES) { again(); return undefined; }   // landed between the draw and now
        _late.push(again);
        return function () { var i = _late.indexOf(again); if (i !== -1) _late.splice(i, 1); };
      }, [known]);
    };
    var Section = function (p) {
      var ref = React.useRef(null), view = React.useRef(null);
      React.useEffect(function () {
        view.current = new NotesView(ref.current, p.read);
        return function () { view.current = null; };
      }, []);
      React.useEffect(function () { if (view.current) view.current.update(p.values, p.onChange); });
      return React.createElement('div', { ref: ref, className: 'ann-host' });
    };
    try {
      api.patch.instead('CustomFieldsInput', function (props) {
        var Original = arguments[arguments.length - 1], rest = Array.prototype.slice.call(arguments, 1, arguments.length - 1);
        late();
        var r = routeNow();
        if (!r || !typeOn(r.key)) return Original.apply(this, [props].concat(rest));
        var vals = (props && props.values) || {};
        var wrapped = Object.assign({}, props, { values: hidden(vals), onChange: function (v) { props.onChange(withNotes(v, vals)); } });
        return React.createElement(React.Fragment, null, Original.apply(this, [wrapped].concat(rest)),
          React.createElement(Section, { values: vals, onChange: props.onChange }));
      });
      _patched = true;
    } catch (e) {
      console.warn('[ann] could not patch CustomFieldsInput:', e);
    }
    // `CustomFields`, the same seven panels' read-only display, `{ values, fullWidth }` (read: `Shared/CustomFields.tsx`): its values
    // without the notes field, and the notes to read after it where there are any.
    try {
      if (_patched) api.patch.instead('CustomFields', function (props) {
        var Original = arguments[arguments.length - 1], rest = Array.prototype.slice.call(arguments, 1, arguments.length - 1);
        late();
        var r = routeNow(), vals = (props && props.values) || {};
        if (!r || !typeOn(r.key) || !vals[NOTES]) {
          if (r) setTimeout(function () { titleNote(r.key, null); pillNotesSet(r.key, r.id, null, ''); }, 0);   // a note taken off since: its title's tooltip with it, its pills' too
          return Original.apply(this, [props].concat(rest));
        }
        return React.createElement(React.Fragment, null, Original.apply(this, [Object.assign({}, props, { values: hidden(vals) })].concat(rest)),
          React.createElement(Section, { values: vals, read: { fullWidth: !!(props && props.fullWidth) } }));
      });
    } catch (e) {
      console.warn('[ann] could not patch CustomFields:', e);
    }
    return _patched;
  }
  // Stash's editor's values without the notes field, and its change with them put back. Exposed for the suite.
  function hidden(vals) {
    var out = {}, k;
    for (k in vals || {}) if (hasOwn(vals, k) && k !== NOTES) out[k] = vals[k];
    return out;
  }
  function withNotes(v, vals) {
    var out = {}, k;
    for (k in v || {}) if (hasOwn(v, k)) out[k] = v[k];
    if (vals && hasOwn(vals, NOTES)) out[NOTES] = vals[NOTES];
    return out;
  }

  // ── The settings page ─────────────────────────────────────────────────────
  var PAGE = C.settingsPage({
    id: PLUGIN_ID, name: PLUGIN_NAME, shortName: PLUGIN_SHORT_NAME, version: PLUGIN_VERSION,
    prefix: 'ann', keys: [], tasks: TASKS,
    readmeUrl: README_URL, readmeLabel: 'GTTx-Annotator/README.md', injectStyle: injectStyle,
  });
  var TYPE_FIELDS = Object.keys(TYPES).map(function (k) {
    var t = TYPES[k];
    return { key: t.setting, label: t.settingLabel,
      tip: '# ' + t.settingLabel + ' ((on by default))\nThe Annotations section on a ' + t.label + '\'s Edit page and its own page, under Stash\'s Custom Fields.\n' +
        'Off :: the page as Stash draws it, the annotations field shown raw in its Custom Fields' };
  });
  var SHOWN = C.settingsDialog({
    id: PLUGIN_ID, shortName: PLUGIN_SHORT_NAME, prefix: 'ann', key: 'types', title: 'Where Annotations Show',
    line: 'The entity types whose Edit page and own page have the Annotations section: scenes, performers, studios, tags, groups, galleries, ' +
      'images. Seven switches, in a dialog.',
    fields: TYPE_FIELDS, settings: storedSettings,
    allToggles: { onTip: 'The Annotations section on every entity type\'s Edit page.', offTip: 'No Annotations section anywhere: every annotations field shown raw.' },
    summary: function (st) {
      var on = Object.keys(TYPES).filter(function (k) { return st[TYPES[k].setting] !== false; }).map(function (k) { return TYPES[k].settingLabel.toLowerCase(); });
      return on.length === 7 ? 'On every Edit page with custom fields.' : on.length ? 'On ' + on.join(', ') + '.' : 'Nowhere: every annotations field shown raw.';
    },
    load: function () { return loadSettings(true); },
    saved: function (patch) { var c = storedSettings(); for (var k in patch) if (hasOwn(patch, k)) c[k] = patch[k]; },
  });

  // Each pill's ring as Stash-Box Sync puts it on the page's pill, put again as its marks land or change; none known, the dark one.
  function pillRings() {
    var api = (coop().api || {}).StashBoxSync, ringOf = api && typeof api.ringOf === 'function' ? api.ringOf : null;
    // Stash's pill's own font, the page's as Core sets it on <body> (its symbols with it, on Windows its flags): the cell around the
    // pill may have another.
    var font = window.getComputedStyle && document.body ? (window.getComputedStyle(document.body) || {}).fontFamily || '' : '';
    Array.prototype.forEach.call(document.querySelectorAll('.ann-namepill'), function (p) {
      if (font && p._annFont !== font) { p.style.fontFamily = font; p._annFont = font; }
      if (!p.getAttribute('data-ann-ring')) return;
      var k = ringOf ? ringOf(p.getAttribute('data-ann-ring')) : null, want = k ? 'ann-np-' + k : '';
      ['box', 'near', 'kept', 'only'].forEach(function (x) { var c = 'ann-np-' + x; if (c !== want && p.classList.contains(c)) p.classList.remove(c); });
      if (want && !p.classList.contains(want)) p.classList.add(want);
    });
  }
  // The notes field described in Custom Fields Bulk Editor's store, once a page load and only where it has no description yet
  // (CFBE's `describeField`; the user, 2026-11-23: "Add one").
  var NOTES_DESCRIPTION = 'Your annotations on this entity\'s fields and values, each as key "annotation" date, comma-separated - for example ' +
    'title "the festival cut" 2026-11-17, tag:12 "pool scene" 2026-11-17 "Outdoor". A " inside an annotation is doubled; an annotation on a tag, ' +
    'performer, group, gallery or alternate studio carries its name last.\n\nWritten by ᝯㄝₓ Annotator (ANN): its Annotations section on ' +
    'the Edit page, saved with Stash\'s own Save. The reason given when a value is kept off (Stash-Box Sync, Performer Auto-Tag, Alternate Titles & Studios) is an annotation here too. Find them all with the Find ' +
    'Annotations... task.';
  var _described = false;
  function describeTick() {
    var api = coop().api && coop().api.CustomFieldsBulkEditor;
    if (_described || !NOTES || !api || typeof api.describeField !== 'function') return;
    _described = true;
    api.describeField(NOTES, NOTES_DESCRIPTION).then(null, function () { /* a sentence is not worth an error */ });
  }
  function tick() {
    try { describeTick(); } catch (e) { console.error('[ann] describe failed', e); }
    try { pillRings(); } catch (e) { console.error('[ann] pill rings failed', e); }
    try { pillNotes(); } catch (e) { console.error('[ann] pill annotations failed', e); }
    try {
      var group = PAGE.group();
      PAGE.decorate(group);
      if (group) SHOWN.tick(group);
    } catch (e) { console.error('[ann] settings tick failed', e); }
    try { C.paintTaskButtons(PLUGIN_NAME, TASKS, function () { return PLUGIN_BTN_VARIANT; }); } catch (e) { console.error('[ann] task paint failed', e); }
    if (!_patched) installPatch();
  }

  // ── Find and Edit Annotations ──────────────────────────────────────────────────────
  //
  // The user, 2026-11-17: "I need a Annotation Finder Task", its design "Ok as designed except Keep the search text after a reload: yes,
  // use LRU with usual buffer size". A task opening a dialog that lists, across the library, every note, every stash-box review and -
  // when ticked - every difference from a recorded entry no review covers yet: filtered, sorted, counted, copied. It only reads Stash -
  // never a stash-box. An annotation is typed over in its row and written by Apply (`editCell`, `apply`); anything else is changed on
  // the entity's own page, which its row links to. Stash-Box Sync answers for its reviews and records (`coop().api.StashBoxSync`); without it, those kinds are
  // hidden and a line says why. Read: holders of each field alone, by Stash's custom-field filter (`NOT_NULL`), in pages of FIND_PAGE.
  // Each type's list query: its plural, its filter's argument.
  var FIND_TYPES = { scenes: ['Scenes', 'scene_filter'], performers: ['Performers', 'performer_filter'], studios: ['Studios', 'studio_filter'],
    tags: ['Tags', 'tag_filter'], groups: ['Groups', 'group_filter'], galleries: ['Galleries', 'gallery_filter'], images: ['Images', 'image_filter'] };
  var FIND_ORDER = ['scenes', 'performers', 'studios', 'tags', 'groups', 'galleries', 'images'];
  var SBS_TYPES = { scenes: 1, performers: 1, studios: 1, tags: 1 };
  var FIND_PAGE = 500;   // entities a request
  var FIND_POOL = 4;     // requests at once, past a field's first page
  var DIFF_ALWAYS = false;   // whether the unreviewed differences are read with the rest, or when their tick is first set
  // An annotation is one of two kinds (the user, 2026-12-08): a stash-box review reason - what a review in ᝯㄝₓ Stash-Box Sync says of
  // why - or a plain annotation, every other. Each kind: its key, its tick's name, its tooltip and, where it differs, its word in
  // the Kind column.
  var FIND_KINDS = [
    ['kept', 'Kept different', '# A value kept here different from a stash-box\'s recorded entry\nA field, a picture, a description or an alias\'s ' +
      'letter case kept by a review in ᝯㄝₓ Stash-Box Sync, and a name kept by its Keep Name.'],
    ['only', 'Kept only here', '# A value kept though no stash-box has it\nA URL, alias, tag, performer, field or alternate title kept by a review in ' +
      'ᝯㄝₓ Stash-Box Sync.'],
    ['dismissed', 'Dismissed', '# A value a stash-box has and this library leaves off\nA URL, alias, tag or performer dismissed by a review in ' +
      'ᝯㄝₓ Stash-Box Sync.'],
    ['note', 'Plain Annotations', '# A plain annotation: one that is no stash-box review reason\nOn a field, a value or the entity itself. ' +
      'Typically a source, or a trace of where something came from - written by you, or by a ᝯㄝₓ plugin as it merges or propagates.', 'Plain annotation'],
    ['orphan', 'Orphan', '# An annotation whose value has left the entity\nA tag taken off, a URL gone - or the tag, performer, group or gallery deleted ' +
      'from Stash, shown by the name its annotation kept.'],
    ['stale', 'No longer applies', '# A scene\'s review the scene no longer matches\nIts tag, performer, URL or alternate title gone or back, or ' +
      'its field changed since.\n---\nJudged for scenes\' tag, performer, URL, alternate title and field reviews.'],
    ['unreadable', 'Unreadable text', '# Text in an annotations or reviews field that is no entry\nA hand edit, shown as it is stored - never repaired.'],
    ['diff', 'Unreviewed difference', '# A value a recorded entry has otherwise, with no review yet\nWhat the entity\'s own page marks.\n---\n' +
      (DIFF_ALWAYS ? 'Read with the rest: every entity with a recorded entry.' : 'Read when first turned on: every entity with a recorded entry, a request for each ' + FIND_PAGE + ' - about 110 on a library of 55,000.')],
  ];
  var SBS_KINDS = { kept: 1, only: 1, dismissed: 1, stale: 1, diff: 1 };
  var KIND_LABEL = {};
  FIND_KINDS.forEach(function (k) { KIND_LABEL[k[0]] = k[3] || k[1]; });
  var DATE_RANGES = [['any', 'All: any or none'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['old', 'Older than a year'], ['none', 'None']];
  var REASONS = [['any', 'All: with or without'], ['with', 'With text'], ['without', 'Without text']];
  var COLUMNS = [['entity', 'Entity'], ['kind', 'Kind'], ['field', 'Field'], ['value', 'Value here'], ['box', 'Value on stash-box'], ['note', 'Annotation'], ['date', 'Date']];
  // The filters, the sort and the searches kept in this browser, newest search first: FEBTC's default history size (the user, 2026-11-17).
  var FIND_STORE = '__GTTx__.annFind', SEARCH_KEEP = 10, SEARCH_MAX = 50;
  // Its own number, as Find & Replace's box (the user, 2026-11-17: "Would be nice to have the LRU buffer size like any other find text").
  function keptOf(v) { var n = parseInt(v, 10); return v == null || v === '' || isNaN(n) ? SEARCH_KEEP : Math.max(0, Math.min(SEARCH_MAX, n)); }
  var REASON_MARKS = { 'kept empty': 1, 'placeholder?': 1 };   // words a review keeps for itself in its reason: no reason of yours
  function findStore() { try { return JSON.parse(window.localStorage.getItem(FIND_STORE) || '{}') || {}; } catch (e) { return {}; } }
  function findKeep(st) { try { window.localStorage.setItem(FIND_STORE, JSON.stringify(st)); } catch (e) { /* kept for this visit only */ } }
  function sbsApi() {
    var a = (coop().api || {})[SBS_ID];
    return a && typeof a.differences === 'function' && typeof a.reviewsWithNotes === 'function' ? a : null;
  }
  // A review's kind by its sign (Stash-Box Sync's `reviewedOf`): dismissed `-`, kept only here `+`, else kept unlike the box.
  function reviewKind(sign) {
    return /^(tag|perf|a)?-$/.test(sign) ? 'dismissed' : /^(tag\+|perf\+|a\+|\+|title\+)$/.test(sign) || /^f\+:/.test(sign) ? 'only' : 'kept';
  }
  var STALE_SIGNS = /^(tag[+-]|perf[+-]|[+-]|title\+|f:.+)$/;
  function hereOf(e, input) { return input === 'studio_id' ? (e.studio ? String(e.studio.name || '') : '') : e[input] == null ? '' : String(e[input]); }
  // An entity's name in the finder: with no title, as Core names one - `Untitled Scene beach.mp4`, by its file, or `Untitled Scene`.
  function entName(type, e) { return String(e.name || e.title || C.entityText(TYPES[type].type, '', C.entityFile(e))); }
  // An entity's rows: its reviews (a review's reason its own, never a second row as a note), its notes, its orphans, what no entry
  // could read, and - `diffs` - what differs with no review. `names`: an orphan's entity's name by its key, as `orphanNames` reads them.
  function finderRows(type, e, api, names, diffs) {
    var out = [], cf = e.custom_fields || {}, t = TYPES[type], one = t.label, len = 0;
    (e.files || []).forEach(function (f) { if (f && f.duration > len) len = f.duration; });
    var add = function (o) { out.push(Object.assign({ type: type, id: String(e.id), name: entName(type, e), len: len, value: '', box: '', theirs: '', note: '', date: '', key: '', ids: e.stash_ids || [] }, o)); };
    var reasons = {};
    if (api && SBS_TYPES[type]) {
      api.reviewsWithNotes(cf, e).forEach(function (r) {
        var k = typeof api.reviewKey === 'function' ? api.reviewKey(r, e) : '', kind = reviewKind(r.sign), fin = /^f\+?:(.+)$/.exec(r.sign);
        var seen = typeof api.reviewValue === 'function' ? api.reviewValue(r) : r.url, print = seen == null ? '(compared by fingerprint)' : seen;
        if (k) reasons[k] = true;
        var stale = type === 'scenes' && STALE_SIGNS.test(r.sign) && typeof api.reviewApplies === 'function' && !api.reviewApplies(r, e);
        // A dismissed value is one the stash-box has and this library leaves off: it reads under the stash-box, never as a value here
        // (the user, 2026-12-08).
        add({ kind: stale ? 'stale' : kind, field: typeof api.reviewLabel === 'function' ? api.reviewLabel(r) : r.sign, box: r.box, date: r.date, note: r.reason || '',
          value: kind === 'dismissed' ? '' : fin && kind === 'kept' ? hereOf(e, fin[1]) : print, theirs: kind === 'dismissed' || (fin && kind === 'kept') ? print : '', key: k });
      });
      if (typeof api.keptNames === 'function') api.keptNames(cf).forEach(function (n) { add({ kind: 'kept', field: 'Name', value: entName(type, e), box: n.box, theirs: n.name, date: n.date }); });
      var rrest = typeof api.reviewsRest === 'function' ? api.reviewsRest(cf[REVIEWED]) : '';
      if (rrest) add({ kind: 'unreadable', field: REVIEWED, value: rrest });
    }
    var p = plan(type, e, cf[NOTES] || '', names || {});
    var noted = function (r, field, value) { if (r.note && !reasons[r.key]) add({ kind: 'note', field: field, value: value, note: r.note.note, date: r.note.date, key: r.key }); };
    if (p.entity.note) noted(p.entity, 'This ' + one, '');
    p.sections.forEach(function (sec) {
      sec.rows.forEach(function (r) { noted(r, r.list ? cap(LISTS[r.list].word) : r.name, r.list ? r.name : r.value || ''); });
      sec.off.forEach(function (r) { noted(r, cap(LISTS[r.list].word) + ' kept off', r.name); });
    });
    p.orphans.forEach(function (r) {
      if (reasons[r.key]) return;
      add({ kind: 'orphan', field: r.word ? cap(r.word) : r.name, value: r.word ? r.name : '', theirs: r.gone ? 'deleted from Stash' : '', note: r.note.note, date: r.note.date, key: r.key });
    });
    if (p.rest) add({ kind: 'unreadable', field: NOTES, value: p.rest });
    if (diffs && api && SBS_TYPES[type]) api.differences(type, e).forEach(function (d) {
      add({ kind: 'diff', field: d.label, value: d.here, box: d.box, theirs: d.theirs, date: d.recorded, note: d.note });
    });
    return out;
  }
  function cap(w) { return w ? w.charAt(0).toUpperCase() + w.slice(1) : ''; }
  // A row whose annotation is kept under a key can be typed over in the list: a plain annotation, an orphan, a review's reason -
  // never a review's own mark, text that is no entry, an unreviewed difference or a kept name.
  var EDIT_KINDS = { note: 1, orphan: 1, kept: 1, only: 1, dismissed: 1, stale: 1 };
  var DRAW_SLICE = 100;   // rows of the list drawn a turn
  function editKey(r) { return r.type + ':' + r.id + '|' + r.key; }
  function editable(r) { return !!r.key && !!EDIT_KINDS[r.kind] && !REASON_MARKS[r.note]; }
  function spaced(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
  // What a row is tested against by the filters, every one but `but`: the dialog's choices `st`, the search's words `q`.
  function rowPasses(r, st, q, but, now) {
    if (but !== 'types' && st.types[r.type] === false) return false;
    if (but !== 'kinds' && !st.kinds[r.kind]) return false;
    if (but !== 'field' && st.field && r.field !== st.field) return false;
    if (but !== 'box' && st.box && (st.box === '-' ? r.box : r.box !== st.box)) return false;
    if (st.date !== 'any') {
      if (st.date === 'none') { if (r.date) return false; }
      else {
        var age = r.date ? Math.floor((now - Date.parse(r.date + 'T00:00:00')) / 864e5) : null;
        if (age == null || (st.date === 'old' ? age <= 365 : age > Number(st.date))) return false;
      }
    }
    var has = !!r.note && !REASON_MARKS[String(r.note).trim()];
    if ((st.reason === 'with' && !has) || (st.reason === 'without' && has)) return false;
    if (q && [r.name, r.field, r.value, r.theirs, r.box, r.note, KIND_LABEL[r.kind]].join('\n').toLowerCase().indexOf(q) === -1) return false;
    return true;
  }
  // Sorted by `col` (`dir` 1 or -1), ties broken by entity, kind, field and value, so the order never varies.
  function rowSort(rows, col, dir) {
    var key = function (r, c) { return c === 'entity' ? r.type + '\u0001' + r.name.toLowerCase() + '\u0001' + r.id : c === 'kind' ? KIND_LABEL[r.kind] : String(r[c] || '').toLowerCase(); };
    return rows.slice().sort(function (a, b) {
      var order = [col, 'entity', 'kind', 'field', 'value', 'box', 'date'];
      for (var i = 0; i < order.length; i++) {
        var x = key(a, order[i]), y = key(b, order[i]);
        if (x !== y) return (x < y ? -1 : 1) * (i ? 1 : dir);
      }
      return 0;
    });
  }
  // Every holder of `field` of `type`, a page at a time in id order, each page handed to `onPage`; stops where `alive()` turns false.
  // The first page says how many there are; the rest are asked FIND_POOL at a time (the user, 2026-12-08, of the unreviewed
  // differences: "Why is that one so slow?" - one request after another). `onPage(list, pages)`: `pages`, how many the field takes.
  function readHolders(type, field, sel, onPage, alive) {
    var T = FIND_TYPES[type];
    var ask = function (page, first) {
      return gqlRequest('query ANNFind { o: find' + T[0] + '(' + T[1] + ': { custom_fields: [{ field: ' + JSON.stringify(field) + ', modifier: NOT_NULL }] }, ' +
        'filter: { per_page: ' + FIND_PAGE + ', page: ' + page + ', sort: "id", direction: ASC }) { count ' + type + ' { id ' + sel + ' } } }', null).then(function (d) {
        var o = (d || {}).o || {}, pages = Math.max(1, Math.ceil((o.count || 0) / FIND_PAGE));
        onPage(o[type] || [], first ? pages : 0);
        return pages;
      });
    };
    if (!alive()) return Promise.resolve();
    return ask(1, true).then(function (pages) {
      var next = 2, lanes = [];
      var lane = function () { return next > pages || !alive() ? Promise.resolve() : ask(next++, false).then(lane); };
      for (var i = 0; i < FIND_POOL; i++) lanes.push(lane());
      return Promise.all(lanes);
    });
  }
  function tsvCell(v) { return String(v == null ? '' : v).replace(/[\t\r\n]+/g, ' '); }

  if (document.addEventListener) {
    document.addEventListener('click', function (event) {
      var btn = event.target && event.target.closest ? event.target.closest('button') : null;
      if (!btn || !C.ownTaskName(btn, PLUGIN_NAME, TASKS)) return;
      if (event.preventDefault) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
      openFinder();
    }, true);
  }
  var _finder = null;
  function openFinder() { if (!_finder) _finder = new Finder(); return _finder; }
  // Remember Choices (the user, 2026-11-17: "Also there is no remember check box"), as Find & Replace's: ticked, the filters, the sort
  // and the last search come back next time; unticked, the defaults - the searches' list is kept either way. Ticked to start: the
  // user's "Keep the search text after a reload: yes".
  function Finder() {
    var stored = findStore(), persist = stored.persist == null ? true : !!stored.persist, st = persist ? stored : {}, kinds = {};
    FIND_KINDS.forEach(function (k) { kinds[k[0]] = st.kinds && hasOwn(st.kinds, k[0]) ? !!st.kinds[k[0]] : k[0] !== 'diff'; });
    this.st = { types: st.types || {}, kinds: kinds, field: st.field || '', box: st.box || '', date: st.date || 'any', reason: st.reason || 'any',
      sort: Array.isArray(st.sort) ? st.sort : ['entity', 1], searchKept: keptOf(stored.searchKept), persist: persist };
    this.st.searches = Array.isArray(stored.searches) ? stored.searches.slice(0, this.st.searchKept) : [];
    // The box as it was left - empty too (the user, 2026-11-17: "The search box ... is always reloading with the last non-empty value set.
    // Even after clearing it"): its own text, not the newest of the searches' list.
    this.q = persist && typeof st.text === 'string' ? st.text : '';
    this.ents = {};
    this.names = {};
    this.done = { base: false, diff: false };
    this.rows = [];
    this.edits = {};      // `type:id|key` -> { row, text, base, on, fail }: an annotation typed over and not written yet (`editCell`)
    this.applying = false;
    this.wrote = false;
    this.page = 0;
    this.state = 'idle';
    this.alive = true;
    this.gen = 0;
    this.api = sbsApi();
    this.build();
    this.find(false);
  }
  Finder.prototype.button = function (label, cls, tip, go) {
    var b = C.button(label, cls);
    b.className = b.className.replace('btn-secondary', 'btn-primary');   // blue: it only reads - Apply, which writes, is made apart
    b.title = b._tip = tip;   // its own copy: `draw` says "Nothing listed." in its place while nothing is
    b.addEventListener('click', go);
    return b;
  };
  Finder.prototype.build = function () {
    injectStyle();
    var self = this, sbs = !!this.api;
    this.backdrop = el('div', 'ann-backdrop');
    this.modal = this.backdrop.appendChild(el('div', 'ann-modal ann-ftall'));
    var head = this.modal.appendChild(el('div', 'ann-head'));
    var title = head.appendChild(el('div', 'ann-title', PLUGIN_NAME + ' - Find and Edit Annotations'));
    var legend = head.appendChild(el('div', 'ann-legend', 'Every annotation - a stash-box review\'s reason, or a plain one - every stash-box review and every difference from a recorded entry ' +
      'no review keeps yet, across the library, read from Stash alone. An annotation is changed in its box: what you type is ticked, and ' +
      'Apply writes every ticked one. Anything else - a review itself, a value - is changed on the entity\'s page, which its link opens.'));
    C.foldDesc(title, [legend], 'ann');
    if (!sbs) head.appendChild(el('div', 'ann-note', 'ᝯㄝₓ Stash-Box Sync is not running here, or is older than this needs: its reviews and ' +
      'differences are not listed, annotations alone.'));
    this.progressRow = this.modal.appendChild(el('div', 'ann-progress'));
    this.progressEl = this.progressRow.appendChild(el('span', null, 'Reading…'));
    var bar = this.modal.appendChild(el('div', 'ann-fbar'));
    this.typeBox = bar.appendChild(el('div', 'ann-fgroup'));
    this.kindBox = bar.appendChild(el('div', 'ann-fgroup'));
    var pick = bar.appendChild(el('div', 'ann-fgroup'));
    var select = function (label, tip, opts, get, set) {
      var lab = pick.appendChild(el('label', 'ann-fpick'));
      lab.appendChild(el('span', 'ann-fname', label));
      var s = lab.appendChild(C.dropdown('ann-fselect'));
      s.title = tip;
      s.addEventListener('change', function () { set(s.value); self.page = 0; self.keep(); self.draw(); });
      return { el: s, opts: opts, get: get };
    };
    this.fieldSel = select('Field', '# Only rows on this field or list\nEach with the count it would list, the other filters as they are.', null,
      function () { return self.st.field; }, function (v) { self.st.field = v; });
    if (sbs) this.boxSel = select('Stash-box', '# Only rows of this stash-box\'s reviews and records\nAll :: every row, of any stash-box or of none\nNone :: the rows no stash-box is part of - plain annotations, orphans, unreadable text', null,
      function () { return self.st.box; }, function (v) { self.st.box = v; });
    this.dateSel = select('Date', '# Only rows dated in this range\nA review\'s date, or its reason\'s when that is newer; a plain annotation\'s; a difference\'s recorded entry\'s.\nAll :: every row, dated or not\nNone :: the rows with no date',
      DATE_RANGES, function () { return self.st.date; }, function (v) { self.st.date = v; });
    this.reasonSel = select('Annotation Text', '# Rows with annotation text, without any, or both\nWithout text :: the reviews with no reason written yet, among others\n---\nA review\'s `kept empty` is no text of yours.',
      REASONS, function () { return self.st.reason; }, function (v) { self.st.reason = v; });
    var sl = pick.appendChild(el('label', 'ann-fpick'));
    sl.appendChild(el('span', 'ann-fname', 'Search'));
    this.searchEl = sl.appendChild(el('input', 'text-input form-control ann-fsearch'));
    this.searchEl.type = 'search';
    this.searchEl.value = this.q;
    this.searchEl.title = '# Only rows holding these words\nIn the entity\'s name, the field, the values, the stash-box, the annotation - any letter case. ' +
      'Your last searches are kept in this browser, newest first, in the box\'s list - as many as **Recent searches kept** says.';
    this.searchList = sl.appendChild(el('datalist'));
    this.searchList.id = 'ann-find-searches';
    this.searchEl.setAttribute('list', this.searchList.id);
    // COMPAT: a Core with no `historyBox`, where the box keeps the browser's own list (since GTTxCore 6.58.0); remove when the Core floor is 6.58.0.
    if (typeof C.historyBox === 'function') C.historyBox(this.searchEl, this.searchList, true);
    this.searchEl.addEventListener('input', function () { self.q = self.searchEl.value; self.page = 0; self.keep(); self.draw(); });
    this.searchEl.addEventListener('change', function () { self.remember(self.searchEl.value); });
    var kl = pick.appendChild(el('label', 'ann-fpick'));
    kl.appendChild(el('span', 'ann-fname', 'Recent searches kept'));
    this.keptInput = kl.appendChild(el('input', 'text-input form-control ann-fkept'));
    this.keptInput.type = 'number';
    this.keptInput.min = '0';
    this.keptInput.max = String(SEARCH_MAX);
    this.keptInput.value = String(this.st.searchKept);
    kl.title = this.keptInput.title = '# How many previous searches the box offers back as you type ((10 by default))\nIn this browser, ' + 0 + ' to ' +
      SEARCH_MAX + '. Zero keeps none - and setting it to zero also throws away the ones already kept, which is how the list is cleared.';
    var setKept = function () { self.st.searchKept = keptOf(self.keptInput.value.trim() || 0); self.st.searches = self.st.searches.slice(0, self.st.searchKept); self.keep(); self.draw(); };
    // Left, the box shows what is kept: 107 typed is 50 held, and says so (the UI audit's F19).
    this.keptInput.addEventListener('change', function () { setKept(); self.keptInput.value = String(self.st.searchKept); });
    this.keptInput.addEventListener('input', setKept);
    var go = bar.appendChild(el('div', 'ann-fgroup'));
    this.rescanBtn = go.appendChild(this.button('Rescan', 'ann-frescan', '# Read everything again, as the library is now', function () { self.find(true); }));
    var rem = go.appendChild(el('label', 'ann-ftick'));
    this.persistBox = rem.appendChild(el('input'));
    this.persistBox.type = 'checkbox';
    this.persistBox.checked = !!this.st.persist;
    rem.appendChild(document.createTextNode('Remember Choices'));
    rem.title = '# Keep the filters, the sort and the last search for the next time this dialog opens ((on by default))\nIn this browser; ' +
      'nothing is written to your library or the settings.\nOff :: it opens with every type and every kind but Unreviewed difference, by entity, ' +
      'the search box empty - the list of recent searches kept either way';
    this.persistBox.addEventListener('change', function () { self.st.persist = !!self.persistBox.checked; self.keep(); });
    this.countEl = go.appendChild(el('span', 'ann-fcount'));
    var pager = this.modal.appendChild(el('div', 'ann-fpager'));
    var pg = function (label, tip, f) { return pager.appendChild(self.button(label, 'ann-fpg', tip, function () { f(); self.draw(); })); };
    this.topBtn = pg('Top', 'The first page of rows.', function () { self.page = 0; });
    this.prevBtn = pg('Previous', 'The page of rows before this one.', function () { self.page = Math.max(0, self.page - 1); });
    this.pageEl = pager.appendChild(el('span', 'ann-fcount'));
    this.nextBtn = pg('Next', 'The page of rows after this one.', function () { self.page++; });
    this.bottomBtn = pg('Bottom', 'The last page of rows.', function () { self.page = 1e9; });
    this.listEl = this.modal.appendChild(el('div', 'ann-log ann-frows'));
    var foot = this.modal.appendChild(el('div', 'ann-foot'));
    this.copyBtn = foot.appendChild(this.button('Copy Results', 'ann-fcopy', '# Copy every row listed - not only this page - as tab-separated text\n' +
      'A header line first; it pastes into a spreadsheet as it is.', function () { self.copy(); }));
    this.saveBtn = foot.appendChild(this.button('Save Results', 'ann-fsave', '# Download what **Copy Results** copies, as a text file named by the date and time',
      function () { C.saveLogFile('find-annotations', self.tsv()); }));
    // Cancel while anything typed waits, asking before it is lost (Core's `leaveGuard`); Close otherwise.
    this.closeBtn = foot.appendChild(this.button('Close', 'ann-fclose', '', function () { self.guard.press(); }));
    this.guard = C.leaveGuard(this.closeBtn, { dirty: function () { return Object.keys(self.edits).length > 0; }, close: function () { self.close(); }, rest: function () { self.footSync(); } });
    foot.insertBefore(this.closeBtn, foot.firstChild);
    this.applyBtn = foot.insertBefore(C.button('Apply' + C.pressDots('write'), 'ann-fapply'), foot.firstChild);   // the write, then the way out: the footer's one order (`dialog-chrome.md`)
    this.applyBtn.className = this.applyBtn.className.replace('btn-secondary', PLUGIN_BTN_VARIANT);
    this.applyBtn.addEventListener('click', function () { if (!self.applyBtn.disabled && C.pressTwice(self, self.applyBtn, 'write', 'apply')) self.apply(); });
    this.footSync();
    C.wireEscape(this, 'ann');
    document.body.appendChild(this.backdrop);
  };
  Finder.prototype.kindsShown = function () { var sbs = !!this.api; return FIND_KINDS.filter(function (k) { return sbs || !SBS_KINDS[k[0]]; }); };
  Finder.prototype.keep = function () {
    var keep = { searches: this.st.searches, searchKept: this.st.searchKept, persist: this.st.persist };
    if (this.st.persist) Object.assign(keep, { types: this.st.types, kinds: this.st.kinds, field: this.st.field, box: this.st.box, date: this.st.date,
      reason: this.st.reason, sort: this.st.sort, text: String(this.q || '') });
    findKeep(keep);
  };
  // A search kept: newest first, each once, at most as many as Recent searches kept says.
  Finder.prototype.remember = function (q) {
    q = String(q || '').trim();
    if (!q) return;
    this.st.searches = [q].concat(this.st.searches.filter(function (x) { return x !== q; })).slice(0, this.st.searchKept);
    this.keep();
    this.draw();
  };
  Finder.prototype.say = function (text) { if (this.progressEl.textContent !== text) this.progressEl.textContent = text; };
  // Reads what is missing - the notes and reviews, then the records where Unreviewed difference is ticked - or, `again`, everything.
  // What is read of an entity: for the list, and for one entity again right before it is written.
  Finder.prototype.selOf = function (type) {
    var api = this.api;
    return TYPES[type].query + (api && SBS_TYPES[type] ? ' stash_ids { endpoint stash_id }' + (typeof api.differenceSelection === 'function' ? ' ' + api.differenceSelection(type) : '') : '');
  };
  Finder.prototype.find = function (again) {
    var self = this, api = this.api;
    // The fields' names are settings: read first where none has landed (a task opened as the page loads).
    if (!NOTES) return loadSettings(false).then(function () { return NOTES ? self.find(again) : Promise.reject(new Error('the settings naming the custom fields could not be read')); });
    if (again) { this.ents = {}; this.names = {}; this.done = { base: false, diff: false }; this.rows = []; }
    var wantBase = !this.done.base, wantDiff = !!api && (DIFF_ALWAYS || !!this.st.kinds.diff) && !this.done.diff;
    if (!wantBase && !wantDiff) { this.sync(); return Promise.resolve(); }
    // A tick set while a read runs starts none where that read already brings what it needs.
    if (this.state === 'reading' && !again && (!wantDiff || this.readsDiff)) return Promise.resolve();
    var gen = ++this.gen;
    this.readsDiff = wantDiff;
    var alive = function () { return self.alive && self.gen === gen; }, jobs = [], reqs = 0, known = 0, t0 = Date.now();
    FIND_ORDER.forEach(function (type) {
      var sel = self.selOf(type);
      if (wantBase) jobs.push([type, NOTES, sel]);
      if (wantBase && api && SBS_TYPES[type]) jobs.push([type, REVIEWED, sel]);
      if (wantDiff && SBS_TYPES[type]) jobs.push([type, OFFICIAL_ENTRY, sel]);
    });
    this.state = 'reading';
    this.failed = '';
    this.sync();
    var n = 0;
    var next = function () {
      var j = jobs[n++];
      if (!j || !alive()) return Promise.resolve();
      var what = 'Reading the ' + TYPES[j[0]].settingLabel.toLowerCase() + ' holding ' + j[1] + '… (' + n + ' of ' + jobs.length + ')';
      self.say(what);
      return readHolders(j[0], j[1], j[2], function (list, pages) {
        reqs++;
        known += pages;
        var m = self.ents[j[0]] = self.ents[j[0]] || {};
        list.forEach(function (e) { m[String(e.id)] = Object.assign(m[String(e.id)] || {}, e); });
        // What is left, from the requests answered so far: a field not started yet counts as one, so it reads low until the last starts.
        var left = Math.round((Date.now() - t0) / reqs * (known - reqs + jobs.length - n) / 1000);
        if (alive()) self.say(what + (left >= 2 ? ' - about ' + left + ' s left' : ''));
      }, alive).then(next);
    };
    return next().then(function () {
      if (!alive()) return null;
      if (wantBase) self.done.base = true;
      if (wantDiff) self.done.diff = true;
      return self.nameOrphans(alive);
    }).then(function () { return alive() ? self.rebuild(alive) : false; }).then(function (built) {
      if (!built || !alive()) return;
      self.state = 'listing';
      self.say('Read ' + plural(self.entityCount(), 'entity', 'entities') + ' in ' + plural(reqs, 'request') + ', ' + ((Date.now() - t0) / 1000).toFixed(1) +
        ' s.');
      self.sync();
      self.draw();
    }, function (err) {
      if (!alive()) return null;
      return self.rebuild(alive).then(function (built) {
        if (!built || !alive()) return;
        self.state = 'listing';
        self.failed = err && err.message ? err.message : String(err);
        self.say('Incomplete: the read stopped - ' + self.failed + '. What was read is listed; Rescan reads everything again.');
        self.sync();
        self.draw();
      });
    });
  };
  // The names of the entities orphaned notes are on, read once (`orphanNames`): a deleted one is told from one left on another.
  Finder.prototype.nameOrphans = function (alive) {
    var self = this, want = [];
    FIND_ORDER.forEach(function (type) {
      var m = self.ents[type] || {};
      Object.keys(m).forEach(function (id) {
        plan(type, m[id], (m[id].custom_fields || {})[NOTES] || '', {}).orphans.forEach(function (r) {
          if (/^\w+:\d+$/.test(r.key) && !hasOwn(self.names, r.key) && want.indexOf(r.key) === -1) want.push(r.key);
        });
      });
    });
    if (!want.length || !alive()) return Promise.resolve();
    self.say('Reading the names of ' + plural(want.length, 'entity', 'entities') + ' orphaned annotations are on…');
    return orphanNames(want).then(function (got) { Object.keys(got).forEach(function (k) { self.names[k] = got[k]; }); }, function () { /* the kept names stay */ });
  };
  Finder.prototype.entityCount = function () { var self = this; return FIND_ORDER.reduce(function (a, t) { return a + Object.keys(self.ents[t] || {}).length; }, 0); };
  // The rows of everything read, in slices that leave the page its turns (the user, 2026-12-08: the pointer "stalls ... for ~5 sec"
  // after the last read, every entity then compared in one go); resolves false where `alive` says the read was overtaken.
  Finder.prototype.rebuild = function (alive) {
    var self = this, rows = [], all = [], i = 0;
    FIND_ORDER.forEach(function (type) {
      var m = self.ents[type] || {};
      Object.keys(m).forEach(function (id) { all.push([type, m[id]]); });
    });
    return new Promise(function (resolve) {
      (function slice() {
        var until = Date.now() + 30;
        if (alive && !alive()) { resolve(false); return; }
        while (i < all.length) { rows.push.apply(rows, finderRows(all[i][0], all[i][1], self.api, self.names, self.done.diff)); i++; if (Date.now() >= until) break; }   // a slice always moves on
        if (i < all.length) { self.say('Comparing ' + i + ' of ' + plural(all.length, 'entity', 'entities') + '…'); setTimeout(slice, 0); }
        else { self.rows = rows; resolve(true); }
      })();
    });
  };
  Finder.prototype.listed = function () {
    var self = this, q = String(this.q || '').trim().toLowerCase(), now = Date.now();
    return rowSort(this.rows.filter(function (r) { return rowPasses(r, self.st, q, '', now) || (!!r.key && !!self.edits[editKey(r)]); }), this.st.sort[0], this.st.sort[1]);
  };
  Finder.prototype.sync = function () {
    var busy = this.state === 'reading';
    this.rescanBtn.disabled = busy || this.applying;
    this.footSync();
    if (busy && !this.spinEl) this.spinEl = this.progressRow.appendChild(C.busyCursor('span', 'ann-fspin'));
    if (!busy && this.spinEl) { if (this.spinEl.parentNode) this.spinEl.parentNode.removeChild(this.spinEl); this.spinEl = null; }
  };
  // Ticks with counts: what each would list, the other filters as they are.
  Finder.prototype.ticks = function (box, label, items, on, set, but) {
    var self = this, q = String(this.q || '').trim().toLowerCase(), now = Date.now();
    while (box.firstChild) box.removeChild(box.firstChild);
    box.appendChild(el('span', 'ann-fname', label));
    items.forEach(function (it) {
      var n = self.rows.filter(function (r) { return r[but === 'types' ? 'type' : 'kind'] === it[0] && rowPasses(r, self.st, q, but, now); }).length;
      var lab = box.appendChild(el('label', 'ann-ftick'));
      var cb = lab.appendChild(el('input'));
      cb.type = 'checkbox';
      cb.checked = on(it[0]);
      cb.addEventListener('change', function () { set(it[0], cb.checked); self.page = 0; self.keep(); self.sync(); self.draw(); self.find(false); });
      lab.appendChild(document.createTextNode(it[1] + ' '));
      lab.appendChild(el('span', 'ann-fn', it[0] === 'diff' && !self.done.diff ? 'not read' : String(n)));
      lab.title = it[2] || '# ' + it[1] + '\nOn, its rows are listed.';
      // COMPAT: a Core with no `filterTick`, where a filter stays a tick (since GTTxCore 6.82.0); remove when the Core floor is 6.82.0.
      if (C.filterTick) C.filterTick(lab, cb);
    });
    // All On and All Off on the line, a filter's pair named apart from a list's selection pair (the user, 2026-11-17: "Also select all / none for both lines (Types and Kinds)").
    [['All On', true], ['All Off', false]].forEach(function (b) {
      var btn = box.appendChild(self.button(b[0], 'ann-fall', '# ' + 'Turn ' + (b[1] ? 'on' : 'off') + ' every one of the ' + label.toLowerCase(), function () {
        items.forEach(function (it) { set(it[0], b[1]); });
        self.page = 0; self.keep(); self.sync(); self.draw(); self.find(false);
      }));
      btn.disabled = items.every(function (it) { return !!on(it[0]) === b[1]; });
    });
  };
  Finder.prototype.options = function (P, all, but, none) {
    var self = this, q = String(this.q || '').trim().toLowerCase(), now = Date.now(), seen = {}, list = [];
    if (!P) return;
    if (P.opts) list = P.opts.map(function (o) { return [o[0], o[1]]; });
    else {
      this.rows.forEach(function (r) { var v = r[but]; if (v && !seen[v]) { seen[v] = true; list.push([v, v]); } });
      list.sort(function (a, b) { return a[1].toLowerCase() < b[1].toLowerCase() ? -1 : a[1].toLowerCase() > b[1].toLowerCase() ? 1 : 0; });
      list.unshift(['', all]);
      if (none) list.push(['-', none]);
      var cur = P.get();
      if (cur && cur !== '-' && !seen[cur]) list.push([cur, cur]);
    }
    var s = P.el;
    while (s.firstChild) s.removeChild(s.firstChild);
    list.forEach(function (o) {
      var probe = P.opts ? null : o[0] === '' ? null : o[0];
      var n = probe == null ? '' : ' (' + self.rows.filter(function (r) { return (probe === '-' ? !r.box : r[but] === probe) && rowPasses(r, self.st, q, but, now); }).length + ')';
      var opt = s.appendChild(el('option', null, o[1] + n));
      opt.value = o[0];
    });
    s.value = P.get();
  };
  Finder.prototype.draw = function () {
    var self = this, st = this.st, sbs = !!this.api;
    this.relink();
    this.footSync();
    this.ticks(this.typeBox, 'Types', FIND_ORDER.map(function (t) { return [t, TYPES[t].settingLabel]; }), function (k) { return st.types[k] !== false; },
      function (k, v) { st.types[k] = v; }, 'types');
    this.ticks(this.kindBox, 'Kinds', this.kindsShown(), function (k) { return !!st.kinds[k]; }, function (k, v) { st.kinds[k] = v; }, 'kinds');
    this.options(this.fieldSel, 'Any field', 'field');
    if (sbs) this.options(this.boxSel, 'All: any or none', 'box', 'None');
    this.options(this.dateSel, '', 'date');
    this.options(this.reasonSel, '', 'reason');
    while (this.searchList.firstChild) this.searchList.removeChild(this.searchList.firstChild);
    this.st.searches.forEach(function (q) { self.searchList.appendChild(el('option')).value = q; });
    var rows = this.listed(), per = Math.max(1, Number(C.linesDrawn ? C.linesDrawn() : 1000) || 1000), pages = Math.max(1, Math.ceil(rows.length / per));
    if (this.page >= pages) this.page = pages - 1;
    var from = this.page * per, seen = rows.slice(from, from + per), ents = {};
    rows.forEach(function (r) { ents[r.type + r.id] = true; });
    this.countEl.textContent = plural(rows.length, 'item') + ' on ' + plural(Object.keys(ents).length, 'entity', 'entities');
    this.pageEl.textContent = rows.length ? 'Rows ' + (from + 1) + '-' + (from + seen.length) + ' of ' + rows.length : 'No rows';
    this.topBtn.disabled = this.prevBtn.disabled = this.page === 0;
    this.nextBtn.disabled = this.bottomBtn.disabled = this.page >= pages - 1;
    this.copyBtn.disabled = this.saveBtn.disabled = !rows.length;
    [this.copyBtn, this.saveBtn].forEach(function (b) { b.title = rows.length ? b._tip : 'Nothing listed.'; });
    var L = this.listEl;
    while (L.firstChild) L.removeChild(L.firstChild);
    var heads = L.appendChild(el('div', 'ann-fr ann-fheads'));
    COLUMNS.forEach(function (c) {
      if (c[0] === 'date') heads.appendChild(el('div', 'ann-fc ann-frehead', '🔃')).title = '# Written by Apply, dated today\nA row ticked in this column is written by **Apply** and dated today: ticked by typing in its annotation, or by hand to date it today with its text as it is.';
      var h = heads.appendChild(el('button', 'ann-fc ann-fhead', c[1] + (st.sort[0] === c[0] ? (st.sort[1] > 0 ? ' ▲' : ' ▼') : '')));
      h.type = 'button';
      h.title = 'Sort by ' + c[1].toLowerCase() + '; again, the other way. Kept in this browser.';
      h.addEventListener('click', function () { st.sort = [c[0], st.sort[0] === c[0] ? -st.sort[1] : 1]; self.keep(); self.draw(); });
    });
    if (!rows.length) {
      L.appendChild(el('div', 'ann-line', this.state === 'reading' ? 'Reading…' : !this.rows.length ? 'No annotations or reviews in this library yet: an annotation is ' +
        'written in the Annotations section of an entity\'s Edit page, a review in Stash-Box Sync\'s Compare.' : 'Nothing matches these filters - ' +
        plural(this.rows.length, 'item') + ' read.'));
      return;
    }
    // A hundred rows a turn (the user, 2026-12-08: switching the date to all "hanged the tab", and a reopened dialog "gets stuck
    // on comparing entities ... and hangs" - the last compare ran straight into every row of the page drawn in one go, each edit
    // box measured as it was made, a layout a box: 0.5 s at 1000 rows a page, 5.6 s at 4000, 12 s and over at 10000). The first
    // hundred at once; each turn's boxes measured together, then sized together - one layout a turn. A newer draw, or Close, ends it.
    var gen = this.drawGen = (this.drawGen || 0) + 1, i = 0;
    (function slice() {
      if (!self.alive || self.drawGen !== gen) return;
      var boxes = self.fits = [], end = Math.min(seen.length, i + DRAW_SLICE);
      while (i < end) self.row(L, seen[i++]);
      self.fits = null;
      var tall = boxes.map(function (b) { return b.scrollHeight && b.scrollHeight > b.clientHeight ? b.scrollHeight + b.offsetHeight - b.clientHeight : 0; });
      boxes.forEach(function (b, j) { if (tall[j]) b.style.height = tall[j] + 'px'; });
      if (i < seen.length) setTimeout(slice, 0);
    })();
  };
  Finder.prototype.row = function (into, r) {
    var self = this, t = TYPES[r.type], row = into.appendChild(el('div', 'ann-fr'));
    var ent = row.appendChild(el('div', 'ann-fc'));
    ent.appendChild(el('span', 'ann-fkind', cap(t.label) + ' '));
    var a = ent.appendChild(el('a', 'ann-link', r.name));
    a.href = '/' + r.type + '/' + r.id;
    a.target = linkTarget();
    a.draggable = false;
    a.title = 'Opens this ' + t.label + '\'s page' + tabSaid() + '.';
    if (r.type === 'tags') C.tagDecor(a, r.id);
    // Core's hover card on the entity, and on a value that is an entity of its own - a tag, a performer (the user, 2026-12-09: "The
    // tooltips on entities are gone", "The tooltips on field columns (tags for example) are replaced by the Annotation Kind tooltip").
    C.entityTip(a, r.type, r.id);
    ent.appendChild(el('span', 'ann-fid', idTag(r.id, r.name)));
    var kc = row.appendChild(el('div', 'ann-fc', KIND_LABEL[r.kind]));
    row.appendChild(el('div', 'ann-fc', r.field));
    var vk = r.kind === 'orphan' || !r.value ? null : /^(tag|performer|group|gallery):(\d+)$/.exec(r.key || ''), vc = row.appendChild(el('div', 'ann-fc', vk ? '' : r.value));
    if (vk) {
      var vt = LISTS[{ tag: 'tags', performer: 'performers', group: 'groups', gallery: 'galleries' }[vk[1]]], va = vc.appendChild(el('a', 'ann-link', r.value));
      va.href = '/' + vt.path + '/' + vk[2];
      va.target = linkTarget();
      va.rel = 'noopener noreferrer';
      va.draggable = false;
      va.title = 'Opens this ' + vt.word + '\'s page' + tabSaid() + '.';
      C.entityTip(va, vt.path, vk[2]);
    }
    // The stash-box's cell: its name a link to the entity's entry there where the entity holds a stash-id of it - one link an id,
    // numbered past the first - then its value; said in so many words where no stash-box is part of the row.
    var bx = row.appendChild(el('div', 'ann-fc'));
    if (r.box) {
      // COMPAT: a Stash-Box Sync with no `boxOf`, where the name is no link (since StashBoxSync 0.93.0); remove when its floor is 0.93.0.
      var at = typeof (this.api || {}).boxOf === 'function' ? (r.ids || []).filter(function (x) { return x && x.endpoint && x.stash_id && self.api.boxOf(x.endpoint) === r.box; }) : [];
      if (!at.length) bx.appendChild(document.createTextNode(r.box));
      at.forEach(function (x, i) {
        var b = bx.appendChild(el('a', 'ann-link', i ? String(i + 1) : r.box));
        b.href = String(x.endpoint).replace(/\/graphql\/?$/, '') + '/' + r.type + '/' + x.stash_id;
        b.target = linkTarget();
        b.rel = 'noopener noreferrer';
        b.draggable = false;
        b.title = 'Opens this ' + t.label + '\'s entry on ' + r.box + tabSaid() + (at.length > 1 ? ' - stash-id ' + (i + 1) + ' of the ' + at.length + ' it holds there' : '') + '.';
        if (i + 1 < at.length) bx.appendChild(document.createTextNode(' '));
      });
      if (r.theirs) bx.appendChild(document.createTextNode(': ' + r.theirs));
    } else if (r.theirs) bx.appendChild(document.createTextNode(r.theirs));
    else bx.appendChild(el('span', 'ann-fkind', '[Not stash-box related]'));
    var note = row.appendChild(el('div', 'ann-fc ann-notetext')), tc = row.appendChild(el('div', 'ann-fc'));
    row.appendChild(el('div', 'ann-fc ann-fdate', r.date));
    if (editable(r)) this.editCell(note, r, tc);
    else if (r.note) C.linkText(note, r.note, { scene: r.type === 'scenes' ? { id: r.id, len: r.len } : null, never: 'Your own words, never checked.' });
    var Q = C.tipEsc;
    kc.title = '# ' + Q(KIND_LABEL[r.kind]) + ' - ' + Q(cap(t.label)) + ' "' + Q(r.name) + '"\n' + (r.field ? 'Field :: ' + Q(r.field) + '\n' : '') +
      (r.value ? 'Value here :: ' + Q(r.value) + '\n' : '') + (r.box ? 'Value on stash-box :: ' + Q(r.box) + (r.theirs ? ', "' + Q(r.theirs) + '"' : '') + '\n' : r.theirs ? 'In Stash now :: ' + Q(r.theirs) + '\n' : '') +
      (r.note ? 'Annotation :: ' + (C.tipNote || Q)(r.note) + '\n' : '') + (r.date ? 'Date :: ' + r.date + '\n' : '') + (r.key ? '---\nKept in the annotations field as ' + Q(r.key) + '.' : '');
  };
  // ── Editing an annotation in the list (the user, 2026-12-08: "The 'Annotation' value column should become an edit box (auto-growing
  // by lines as the text grows)", "ticks with one Apply") ──
  // The box of a row whose annotation is kept under a key. Text that differs from the stored note stages the row, ticked; put back,
  // it is dropped. The links a note holds stand under the box: text in a box cannot be pressed.
  // One tick a row, with 🔃, between the annotation and its date: ticked, Apply writes the row and dates it today (the user,
  // 2026-12-09: "The single tick, reviews re-dated when written", "I would like to see a different text color on at modidified
  // text (brigh red)"). Typing ticks it; ticked by hand - the edit's fresh - a row is dated with its text as it is, where it
  // holds a date to refresh (the user, 2026-12-09: "only where there is a date to refresh").
  Finder.prototype.editCell = function (cell, r, tickCell) {
    var self = this, k = editKey(r), t = TYPES[r.type], wrap = cell.appendChild(el('div', 'ann-fedit'));
    var box = wrap.appendChild(el('textarea', 'ann-box ann-fbox text-input form-control')), said = cell.appendChild(el('small', 'ann-fsaid'));
    var what = (r.field || 'this ' + t.label) + (r.value ? ' "' + r.value + '"' : '') + ' of ' + t.label + ' "' + r.name + '"';
    var isRev = !!SBS_KINDS[r.kind], lab = tickCell.appendChild(el('label', 'ann-fre')), chk = lab.appendChild(el('input'));
    chk.type = 'checkbox';
    chk.setAttribute('aria-label', 'Write, dated today: ' + what);
    lab.appendChild(el('span', '', '🔃')).setAttribute('aria-hidden', 'true');
    box.rows = 1;
    box.maxLength = NOTE_MAX;
    box.value = this.edits[k] ? this.edits[k].text : r.note;
    box.placeholder = SBS_KINDS[r.kind] ? 'Add a reason' : 'Add an annotation';
    box.setAttribute('aria-label', 'Annotation on ' + what);
    var paint = function () {
      var e = self.edits[k], typed = !!e && e.text !== e.base, none = !e && !r.date;   // no date to refresh, nothing typed: nothing to write
      chk.checked = !!e && e.on;
      chk.disabled = self.applying || none;
      box.disabled = self.applying;
      box.className = box.className.replace(' ann-fmod', '') + (typed ? ' ann-fmod' : '');
      said.className = 'ann-fsaid ' + (e && e.fail ? 'ann-ffail' : 'ann-age-staged');
      said.textContent = !e ? '' : e.fail ? 'Left alone: ' + e.fail + '.' : !e.on ? 'Typed, not ticked: Apply leaves it out.' :
        !typed ? 'Not written yet: dated today, its text as it is.' : e.text ? 'Not written yet.' : 'Not written yet: removes this annotation.';
      lab.title = '# Ticked, Apply writes this row, dated today\n' + (self.applying ? 'Not while annotations are written.' :
        none ? 'Nothing to write: this row has no date to refresh. Type in its box first.' :
          'Typing in the box ticks it.' + (r.date ? ' Ticked by hand, **Apply** dates this ' + (isRev ? 'review' : 'annotation') + ' today and leaves its text alone.' : '') +
          ' Unticked, what you typed stays in the box and Apply leaves it out.' + (isRev ? '\n\nThe date is the review\'s own: its age is counted from it.' : ''));
      box.title = '# ' + (r.note ? 'The annotation on ' : 'Add an annotation on ') + C.tipEsc(what) + '\nType to change it: it turns red and is ticked, and **Apply** writes every ticked one - nothing before that. ' +
        'Emptied, the annotation is taken off' + (SBS_KINDS[r.kind] ? '; its review stays' : '') + '. Put back as it was, nothing is staged.' + typedLinks(r.type === 'scenes') +
        (e && e.fail ? '\n---\nLeft alone by the last Apply: ' + C.tipEsc(e.fail) + '.' : '');
    };
    box.addEventListener('input', function () {
      fit(box);
      var text = spaced(box.value), e = self.edits[k], base = e ? e.base : r.note, fresh = !!(e && e.fresh && r.date);
      if (text === base && !fresh) delete self.edits[k]; else self.edits[k] = { row: r, text: text, base: base, on: true, fail: '', fresh: fresh };
      paint();
      self.footSync();
    });
    // One line of text: Enter leaves the box, as on the Edit page.
    box.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); if (box.blur) box.blur(); } });
    chk.addEventListener('change', function () {
      var e = self.edits[k];
      if (chk.checked) { e = self.edits[k] = e || { row: r, text: r.note, base: r.note, fail: '' }; e.on = e.fresh = true; }
      else if (e) { e.on = e.fresh = false; if (e.text === e.base) delete self.edits[k]; }
      paint();
      self.footSync();
    });
    if (r.note) {
      var tmp = el('span'), links = [];
      C.linkText(tmp, r.note, { scene: r.type === 'scenes' ? { id: r.id, len: r.len } : null, never: 'Your own words, never checked.' });
      for (var i = 0; i < tmp.childNodes.length; i++) if (tmp.childNodes[i] && tmp.childNodes[i].href) links.push(tmp.childNodes[i]);
      if (links.length) {
        var ln = cell.appendChild(el('small', 'ann-flinks'));
        links.forEach(function (a) { ln.appendChild(a); ln.appendChild(document.createTextNode(' ')); });
      }
    }
    paint();
    if (this.fits) this.fits.push(box); else fit(box);   // a row of a page being drawn is sized with its turn's others (`draw`)
  };
  // The edits against the rows as they are now: each on its row, one whose row is gone - its annotation taken off elsewhere - dropped.
  Finder.prototype.relink = function () {
    var e = this.edits, have = {};
    if (!Object.keys(e).length) return;
    this.rows.forEach(function (r) { if (r.key) have[editKey(r)] = r; });
    Object.keys(e).forEach(function (k) { if (have[k]) e[k].row = have[k]; else delete e[k]; });
  };
  Finder.prototype.ticked = function () { var e = this.edits; return Object.keys(e).filter(function (k) { return e[k].on; }).map(function (k) { return e[k]; }); };
  // Apply and the way out, by what is staged. A button asking for its second press is left alone.
  Finder.prototype.footSync = function () {
    if (!this.applyBtn) return;
    var n = this.ticked().length, any = Object.keys(this.edits).length > 0, busy = this.state === 'reading', a = this.applyBtn, c = this.closeBtn;
    a.textContent = (n ? 'Apply ' + plural(n, 'Change') : 'Apply') + C.pressDots('write');
    a.disabled = !n || busy || this.applying;
    a.title = '# Write every ticked annotation\n' + (this.applying ? 'Writing now.' : busy ? 'Not while the library is read.' : !n ? 'Nothing is ticked: type in an annotation\'s box, or tick the 🔃 before its date, first.' :
      'An entity at a time: read again, left alone where its annotation changed since it was listed, written, and read back. Undo History can take it back.');
    if (this.guard && this.guard.armed()) return;
    c.textContent = any ? 'Cancel' : 'Close';
    c.disabled = this.applying;
    c.className = c.className.replace(/btn-(primary|success|secondary)/, any ? 'btn-secondary' : 'btn-success');   // green where leaving loses nothing
    c.title = this.applying ? 'Not while annotations are written.' : any ? '# Close without writing\nWhat you typed here is not kept, so the first press asks.' :
      'Close the dialog.' + (this.wrote ? '' : ' Nothing was written.');
  };
  // One entity's ticked edits: read by id, each note compared with the one typed from, the notes field built from the field as
  // read - a review's reason by Stash-Box Sync's own writer, the review field with it - one mutation of those fields alone, read
  // back. Resolves to { n, after, same, forward, undo }; an edit left alone carries `fail`.
  Finder.prototype.writeEntity = function (type, id, list) {
    var self = this, api = this.api, T = TYPES[type];
    var read = function () { return gqlRequest('query ANNFindOne($id: ID!) { ' + T.find + '(id: $id) { id ' + self.selOf(type) + ' } }', { id: String(id) }).then(function (d) { return (d || {})[T.find] || null; }); };
    return read().then(function (e) {
      if (!e) throw new Error('the ' + T.label + ' is gone');
      var cf = e.custom_fields || {}, work = {}, parsed = C.notesOf(cf[NOTES]), plain = parsed.list, todo = [], f;
      for (f in cf) if (hasOwn(cf, f)) work[f] = cf[f];
      var reviews = api && SBS_TYPES[type] ? api.reviewsWithNotes(cf, e) : [];
      list.forEach(function (ed) {
        var r = ed.row, isRev = !!SBS_KINDS[r.kind], rev = isRev ? reviews.filter(function (x) { return api.reviewKey(x, e) === r.key; })[0] : null;
        var now = isRev ? (rev ? rev.reason || '' : null) : (plain.filter(function (n) { return n.key === r.key; })[0] || {}).note || '';
        ed.fail = now === null ? 'its review is gone' : now !== ed.base ? 'the annotation changed since it was listed; Rescan shows it' : '';
        if (!ed.fail) todo.push([ed, isRev]);
      });
      if (!todo.length) return { n: 0 };
      var mine = todo.filter(function (x) { return !x[1]; }), theirs = todo.filter(function (x) { return x[1]; });
      mine.forEach(function (x) { plain = C.noteSet(plain, x[0].row.key, x[0].text, today()); });
      if (mine.length) { var text = C.notesText(plain, parsed.rest); if (text) work[NOTES] = text; else delete work[NOTES]; }
      if (theirs.length) {
        var patch = api.reviewPatch(work, api.reviewsWithNotes(work, e).map(function (x) {
          var hit = theirs.filter(function (y) { return api.reviewKey(x, e) === y[0].row.key; })[0], o = {}, k;
          if (!hit) return x;
          for (k in x) if (hasOwn(x, k)) o[k] = x[k];
          o.reason = hit[0].text;
          o.date = today();   // written, a review is dated today (the user, 2026-12-09: "reviews re-dated when written")
          o.cleared = !hit[0].text;
          return o;
        }), e).input;
        (patch.remove || []).forEach(function (n) { delete work[n]; });
        Object.keys(patch.partial || {}).forEach(function (n) { work[n] = patch.partial[n]; });
      }
      // Only the two fields, and only where they differ from what was read.
      var fields = [NOTES].concat(theirs.length && REVIEWED ? [REVIEWED] : []), forward = {}, undo = {}, changed = false;
      var put = function (o, n, v) { if (v === undefined) (o.remove = o.remove || []).push(n); else (o.partial = o.partial || {})[n] = v; };
      fields.forEach(function (n) {
        var a = hasOwn(cf, n) ? cf[n] : undefined, b = hasOwn(work, n) ? work[n] : undefined;
        if (a === b) return;
        changed = true;
        put(forward, n, b);
        put(undo, n, a);
      });
      var same = todo.map(function (x) { return x[0]; });
      if (!changed) return { n: 0, after: e, same: same };
      // Undo History has it: the Apply's run (`apply`), the two fields as they were and as written.
      var mut = T.type.charAt(0).toLowerCase() + T.type.slice(1) + 'Update';
      return gqlRequest('mutation ANNFindWrite($input: ' + T.type + 'UpdateInput!) { ' + mut + '(input: $input) { id } }', { input: { id: String(id), custom_fields: forward } }).then(read).then(function (after) {
        var got = (after || {}).custom_fields || {};
        if (!after || !fields.every(function (n) { return (hasOwn(work, n) ? work[n] : undefined) === (hasOwn(got, n) ? got[n] : undefined); })) {
          throw new Error('Stash accepted the change, but the ' + T.label + ' does not read back as written');
        }
        return { n: todo.length, after: after, same: same, forward: { id: String(id), custom_fields: forward }, undo: { id: String(id), custom_fields: undo } };
      });
    });
  };
  // Every ticked edit, an entity after another, under a lease and in one Undo History run; then the rows built again from what was
  // read back. Recording never holds a write back: a history that cannot be written is said, no more.
  Finder.prototype.apply = function () {
    var self = this, jobs = {}, order = [], J = coop().journal, hist = !!J && typeof J.pass === 'function', pass = null, wrote = 0, ents = 0, at = 0;
    if (this.applying || this.state === 'reading') return null;
    this.listed().forEach(function (r) {
      var ed = r.key && self.edits[editKey(r)], k = r.type + ':' + r.id;
      if (!ed || !ed.on) return;
      if (!jobs[k]) { jobs[k] = []; order.push(k); }
      jobs[k].push(ed);
    });
    if (!order.length) return null;
    this.applying = true;
    this.sync();
    this.draw();
    var lease = C.lease(PLUGIN_ID, 'Annotator (find)');
    var one = function () {
      var k = order[at++];
      if (!k) return Promise.resolve();
      var list = jobs[k], r0 = list[0].row;
      lease.renew();
      self.say('Writing ' + at + ' of ' + plural(order.length, 'entity', 'entities') + '…');
      return self.writeEntity(r0.type, r0.id, list).then(function (res) {
        (res.same || []).forEach(function (ed) { Object.keys(self.edits).forEach(function (x) { if (self.edits[x] === ed) delete self.edits[x]; }); });
        if (res.after) { var m = self.ents[r0.type] = self.ents[r0.type] || {}; m[String(r0.id)] = Object.assign(m[String(r0.id)] || {}, res.after); }
        if (!res.forward) return;
        wrote += res.n;
        ents++;
        if (hist) { pass = pass || J.pass({ plugin: PLUGIN_SHORT_NAME, label: 'Annotations edited in Find and Edit Annotations' }); pass.add(r0.type, String(r0.id), r0.name, res.forward, res.undo); }
      }, function (err) {
        var why = err && err.message ? err.message : String(err);
        list.forEach(function (ed) { ed.fail = why; });
      }).then(one);
    };
    return one().then(function () {
      lease.release();
      if (!wrote) return '';
      if (!hist) return ' Undo History is not running, so this is not recorded.';
      return pass.finish().then(function () { return ' Undo History can take it back.'; }, function () { return ' Undo History could not record it.'; });
    }).then(function (said) {
      self.applying = false;
      if (wrote) self.wrote = true;
      if (!self.alive) return null;
      return self.rebuild(function () { return self.alive; }).then(function () {
        var left = Object.keys(self.edits).filter(function (x) { return self.edits[x].fail; }).length;
        self.say((wrote ? 'Wrote ' + plural(wrote, 'annotation') + ' on ' + plural(ents, 'entity', 'entities') + '.' + said : 'Nothing written.') +
          (left ? ' ' + plural(left, 'change') + ' left alone: the reason is under each.' : ''));
        self.sync();
        self.draw();
      });
    });
  };
  Finder.prototype.tsv = function () {
    var head = ['Type', 'Id', 'Name', 'Kind', 'Field', 'Value here', 'Stash-box', 'Value on stash-box', 'Annotation', 'Date'];
    return [this.failed ? 'Incomplete: ' + this.failed : null, head.join('\t')].filter(function (x) { return x != null; }).concat(this.listed().map(function (r) {
      return [TYPES[r.type].label, r.id, r.name, KIND_LABEL[r.kind], r.field, r.value, r.box, r.theirs, r.note, r.date].map(tsvCell).join('\t');
    })).join('\n') + '\n';
  };
  Finder.prototype.copy = function () {
    var b = this.copyBtn, was = b.textContent;
    C.copyToClipboard(this.tsv(), function (ok) { C.holdWidth(b); b.textContent = ok ? 'Copied' : 'Failed'; setTimeout(function () { b.textContent = was; }, 2000); });
  };
  Finder.prototype.close = function () {
    this.alive = false;
    if (this.guard) this.guard.off();
    C.unwireEscape(this);
    if (this.backdrop && this.backdrop.parentNode) this.backdrop.parentNode.removeChild(this.backdrop);
    if (_finder === this) _finder = null;
  };

  // For Stash-Box Sync and the suite: the field's name, and the pieces the section is built from.
  // `shows(type)`: whether this plugin draws a type's notes, so Core's hover card shows its entity note only where this does.
  coop().api[PLUGIN_ID] = { version: PLUGIN_VERSION, entityKey: ENTITY_KEY, shows: typeOn };
  (window.__GTTx__ = window.__GTTx__ || {}).ann = { plan: plan, noteTip: noteTip, staged: staged, hidden: hidden, withNotes: withNotes, routeNow: routeNow,
    TYPES: TYPES, NotesView: NotesView, installPatch: installPatch, cols: cols, titleNote: titleNote,
    finderRows: finderRows, rowPasses: rowPasses, rowSort: rowSort, reviewKind: reviewKind, openFinder: openFinder, finder: function () { return _finder; } };

  // Patches have to be registered before the components they target first render, so this runs at script load; the
  // load-event retry and the tick cover Stash setting window.PluginApi later than usual.
  installPatch(true);
  if (window.addEventListener) {
    window.addEventListener('load', function () { tick(); });
    window.addEventListener('popstate', function () { setTimeout(tick, 300); });
  }
  C.pageTick(tick, { mutations: true });
  storedSettings();
  tick();
}());
