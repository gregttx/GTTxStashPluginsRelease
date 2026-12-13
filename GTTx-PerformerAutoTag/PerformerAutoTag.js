// Performer Auto-Tag
//
// Requires Stash 0.31.0 or newer.
//
// Lists, per performer, the tags its Stash fields imply and it lacks - gender, race read from the
// ethnicity, country, height, eye color, circumcised, a surgery custom field - and the tags a rule manages that its
// fields contradict, and adds and removes the ones ticked, each write recorded in ᝯㄝₓ Core's Undo
// History under this plugin's name. Every tag is a setting, prefilled with the author's.
//
// The rules are in AGENTS.md next to this file, and the argument for them in NOTES.md.
(function gttxStart(gttxNamed) {
  'use strict';

  // ── The shared blocks, from ᝯㄝₓ Core ─────────────────────────────────────
  var C = (window.__GTTx__ || {}).core;
  // The Core floor, ᝯㄝₓ Core 6.61.6 or newer, told by the newest export it binds (`pressTwice`, a button that asks twice).
  // Below it nothing else in this file can run, and no shared code is left to say so.
  if (!C || typeof C.pressTwice !== 'function') {
    var NAME = 'ᝯㄝₓ Performer Auto-Tag', NO_CORE = NAME + ' cannot start: it needs ᝯㄝₓ Core 6.61.6 or newer, installed and '
      + 'enabled. Install or update it from the same source and reload the page.';
    if (window.console && console.error) console.error('[pat] ' + NO_CORE);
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
  var idMarks = C.idMarks || function (n) { return n; };
  // The custom fields' names are settings (ᝯㄝₓ Core's Custom Field Names): this plugin starts once Core has read them and
  // keeps them for the page - Core says so across the page where one changes, until it is reloaded.
  var NAMES = C.fieldNamesNow();
  if (!NAMES) { if (!gttxNamed) C.whenFieldNames(function () { gttxStart(true); }); return; }
  // Shared with every ᝯㄝₓ plugin, from Core.
  var tagText = C.tagText, tagQuoted = C.tagQuoted;
  var trim = C.trim, truthy = C.truthy, button = C.button, listShown = C.listShown, movingDefaults = C.movingDefaults;
  var coop = C.coop, plural = C.plural, linkTarget = C.linkTarget, copyToClipboard = C.copyToClipboard,
    saveLogFile = C.saveLogFile, keepLog = C.keepLog, droppedLine = C.droppedLine, holdWidth = C.holdWidth,
    entityTip = C.entityTip, staleReloadButton = C.staleReloadButton, gqlRequest = C.gqlRequest,
    el = C.el, paintButton = C.paintButton, hasOwn = C.hasOwn, foldable = C.foldable;

  var PLUGIN_ID = 'PerformerAutoTag';
  // The settings that name tags, which a tag rename made by a sibling plugin follows, and nothing else of ours (Core's
  // `tagSettings`; the user, 2026-11-03, review 2026-11-02 #57).
  C.tagSettings(PLUGIN_ID, { names: function (key, stored) {
    return EXCEPTION_KEY.test(key) || /^g\d+RegionTag$/.test(key) || tagKeysOf(settingsOf(stored || {})).indexOf(key) !== -1;
  }, follow: function (key, value, renamed) {
    // An Origin row's codes, left of its " = ", are no tag: only the tag after it follows (review 2026-11-03). Other keys: null,
    // the follower's plain rule.
    var v = String(value), at = v.indexOf('=');
    if (!EXCEPTION_KEY.test(key) || at < 0) return null;
    var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(v.slice(at + 1)), k = m[2].toLowerCase();
    return Object.prototype.hasOwnProperty.call(renamed, k) ? v.slice(0, at + 1) + m[1] + renamed[k] + m[3] : v;
  } });
  var PLUGIN_NAME = 'ᝯㄝₓ Performer Auto-Tag';
  var PLUGIN_SHORT_NAME = 'ᝯㄝₓ Performer Auto-Tag';
  // The one version that proves anything: the settings page reads the manifest, which can be
  // newer than the script the browser has cached.
  var PLUGIN_VERSION = '1.0.0';

  function pat(message) {
    if (typeof console !== 'undefined' && (console.info || console.log)) {
      (console.info || console.log).call(console, message);
    }
  }
  pat('[pat] PerformerAutoTag.js ' + PLUGIN_VERSION + ' loaded. This is the running ' +
    'script\'s own version - the settings page reads the manifest instead, which can be ' +
    'newer than the script your browser has cached.');

  var README_URL = 'https://github.com/gregttx/GTTxStashPluginsRelease/blob/main/GTTx-PerformerAutoTag/README.md';
  var STYLE_ID = 'pat-style';
  var PLUGIN_BTN_VARIANT = 'btn-warning';
  var PAGE_BTN_CAPTION = 'Performer Auto-Tag...';   // the performer page's button, viewing (`pageButton`)
  var LEASE_TTL_MS = 60000;
  var LEASE_CAP_MS = 3600000;   // how long an Apply may keep renewing the lease
  var WRITE_CHUNK = 50;   // performers read again, then written one by one, per batch
  // A run this long puts the list away until it ends. Measured 2026-11-01 (5,574 lines, 65,000 elements, 9998, `t-speed-1101.js`): a performer took 64-81 ms with
  // the list drawn and 9 ms without, the write itself 2.5 ms on the server; the spinner, the log and the flash made no difference at one line a performer.
  var PUT_AWAY_AT = 50;

  // ── What the rules read ───────────────────────────────────────────────────
  //
  // Stash's own values - the gender enum, the circumcised enum, ISO country codes - are fixed; every
  // tag, every word read from the free-text ethnicity and eye color and every country list is a setting.
  // Stash's genders (`GenderEnum` in graphql/schema/types/performer.graphql), fixed: the Covers ticks of a gender row.
  var STASH_GENDERS = [
    { g: 'FEMALE', k: 'Female', label: 'Female' },
    { g: 'MALE', k: 'Male', label: 'Male' },
    { g: 'TRANSGENDER_FEMALE', k: 'TransFemale', label: 'Transgender Female' },
    { g: 'TRANSGENDER_MALE', k: 'TransMale', label: 'Transgender Male' },
    { g: 'INTERSEX', k: 'Intersex', label: 'Intersex' },
    { g: 'NON_BINARY', k: 'NonBinary', label: 'Non-Binary' },
  ];
  // **Rows** (the user, 2026-10-30): the genders and gender groups, the ethnicities, the height brackets and the tags only
  // checked are Core's list rows, any number, reordered with ▲/▼. A gender or ethnicity row holds a hidden id that moves
  // with it, and every other row names one by that id - so a rename, a move or a delete never points a rule at another row.
  var GENDER_KEY = /^q(\d+)(?:Gender(?:Label|Tag|Keep|Id)|Covers[A-Za-z]+)$/;
  var ETHNICITY_KEY = /^t(\d+)(?:Ethnicity(?:Label|Words|Tag|Id)|With\d+)$/;
  var HEIGHT_KEY = /^v(\d+)Height(?:Gender|Tag|UpTo)$/, CHECK_KEY = /^w(\d+)Check(?:Tag|[GE]\d+)$/;
  function qk(n, f) { return 'q' + n + 'Gender' + f; }
  function coversKey(n, S) { return 'q' + n + 'Covers' + S.k; }
  function tk(n, f) { return 't' + n + 'Ethnicity' + f; }
  function withKey(n, gid) { return 't' + n + 'With' + gid; }
  function vk(n, f) { return 'v' + n + 'Height' + f; }
  function wk(n, f) { return 'w' + n + 'Check' + f; }
  // **Eye color** (the user, 2026-11-29: "Eye Colors ... since those rarely change"): rows of the values Stash's free-text
  // eye color holds and the tag they stand for. Nothing names a row, so it holds no id. The defaults are the six values
  // stash-box records, as Stash writes one it reads there (`enumToStringPtr` in pkg/stashbox/performer.go: title case),
  // with the spelling typed by hand beside Grey.
  var EYE_KEY = /^y(\d+)Eye(?:Words|Tag)$/;
  function yk(n, f) { return 'y' + n + 'Eye' + f; }
  var DEFAULT_EYES = [['Blue', 'Blue Eyes'], ['Brown', 'Brown Eyes'], ['Green', 'Green Eyes'], ['Grey, Gray', 'Grey Eyes'],
    ['Hazel', 'Hazel Eyes'], ['Red', 'Red Eyes']];
  // The switches of a row: false, never '', where a row is emptied.
  function tickKey(k) { return /^q\d+(?:Covers[A-Za-z]+|GenderKeep)$|^w\d+Check[GE]\d+$/.test(k); }
  // COMPAT: the fixed gender, ethnicity, height and checked-only settings of PAT before 0.12.0 (since 0.0.1); remove when no
  // library saved before 0.12.0 is left. Read once into the rows (`rowsFrom`), and kept, unread, so an older PAT still
  // finds them.
  var OLD_GENDERS = [
    { g: 'FEMALE', k: 'Female', label: 'Cisgender Female' },
    { g: 'MALE', k: 'Male', label: 'Cisgender Male' },
    { g: 'TRANSGENDER_FEMALE', k: 'TransFemale', label: 'Transgender Female' },
    { g: 'TRANSGENDER_MALE', k: 'TransMale', label: 'Transgender Male' },
    { g: 'NON_BINARY', k: 'NonBinary', label: 'Non-Binary' },
  ];
  var OLD_RACES = [
    { k: 'White', label: 'White', own: '👫🌎⚪White' }, { k: 'Latin', label: 'Latin', own: '👫🌎🟢LatinX' }, { k: 'Black', label: 'Black', own: '👫🌎⚫Black' },
    { k: 'Asian', label: 'East Asian', own: '👫🌎🟡Asian' }, { k: 'MidEast', label: 'Middle Eastern', own: '👫🌎🟤MidEastern' },
    { k: 'Indian', label: 'South Asian', own: '👫🌎🟣EIndian' }, { k: 'NativeAm', label: 'Native American', own: '👫🌎🟠NativeAm' },
    { k: 'Native', label: 'Native', own: '👫🌎🟠Native' },
  ];
  // The two gender groups the user asked for, after the five rows above: what the old height sets covered.
  var OLD_GROUPS = [{ label: 'Female (Cis and Trans)', genders: ['FEMALE', 'TRANSGENDER_FEMALE'] },
    { label: 'Male (Cis and Trans)', genders: ['MALE', 'TRANSGENDER_MALE'] }];
  var OLD_HEIGHTS = [
    { group: 6, tags: ['h1WomenTinyTag', 'h2WomenShortTag', 'h3WomenAvgHeightTag', 'h4WomenTallTag'],
      bounds: ['h8WomenTinyMaxCm', 'h9WomenShortMaxCm', 'h10WomenAvgHeightMaxCm'] },
    { group: 7, tags: ['h5MenShortTag', 'h6MenAvgHeightTag', 'h7MenTallTag'], bounds: ['h11MenShortMaxCm', 'h12MenAvgHeightMaxCm'] },
  ];
  // BTC on Transgender Female, BBC on Black, BWC on White or Latin: the old gender row and ethnicity ids.
  var OLD_CHECKS = [{ key: 'd7BtcTag', g: ['3'], e: [] }, { key: 'd8BbcTag', g: [], e: ['3'] }, { key: 'd9BwcTag', g: [], e: ['1', '2'] }];
  // **Origins from the tree** (the user, 2026-10-29): a country's tag is the one whose name holds its flag. The regions
  // are rows of a region's tag and the codes of the countries that take it, any number of them (Core's list rows); a region
  // under another one's tag in the tree is its sub-region, read from there. Exceptions are rows of codes = tag, beating the
  // tree; none by default.
  var REGION_KEY = /^g(\d+)Region(Tag|Codes)$/, EXCEPTION_KEY = /^o(\d+)Origin$/;
  function regionTagKey(n) { return 'g' + n + 'RegionTag'; }
  function regionCodesKey(n) { return 'g' + n + 'RegionCodes'; }
  function exceptionKey(n) { return 'o' + n + 'Origin'; }
  // The user's tree on 2026-10-29, each region with the UN geoscheme's codes - North Africa in Africa, AF in
  // CentralAsia, MA in Africa, as the tree has them - and Asia with none of its own: its sub-regions hold them.
  // A country of two regions is in both lists (the user, 2026-11-02): RU and KZ in Euro and CentralAsia and TR in Euro and MidEast,
  // as their tree has them; GE AM AZ CY in Euro and MidEast and EG in Africa and MidEast, by ancestry; MQ GF in Euro and PR VI in
  // NorthAm, under FR and US in the tree. Pick Countries bands each where it is ticked.
  // THM keeps a copy for its Missing Country Tag (`.tests/thm.test.js` pins the two equal).
  var DEFAULT_REGIONS = [
    ['👫🌐⚪Euro', 'AD AL AM AT AX AZ BA BE BG BY CH CY CZ DE DK EE ES EU FI FO FR GB GE GF GG GI GR HR HU IE IM IS IT JE KZ LI LT LU ' +
      'LV MC MD ME MK MQ MT NL NO PL PT RO RS RU SE SI SJ SK SM TR UA VA XK'],
    ['👫🌐⚫Africa', 'AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EG EH ER ET GA GH GM GN GQ GW KE KM LR LS LY MA MG ML MR MU MW MZ NA ' +
      'NE NG RE RW SC SD SH SL SN SO SS ST SZ TD TG TN TZ UG YT ZA ZM ZW'],
    ['👫🌐🔴Caribbean', 'AG AI AW BB BL BQ BS CU CW DM DO GD GP HT JM KN KY LC MF MQ MS PR SX TC TT VC VG VI'],
    ['👫🌐🔵Oceania', 'AS AU CK FJ FM GU KI MH MP NC NF NR NU NZ PF PG PN PW SB TK TO TV UM VU WF WS'],
    ['👫🌐🟠NorthAm', 'BM BZ CA CR GL GT HN MX NI PA PM PR SV US VI'],
    ['👫🌐🟡Asia', ''],
    ['👫🌐🟡CentralAsia', 'AF KG KZ RU TJ TM UZ'],
    ['👫🌐🟡EastAsia', 'CN HK JP KP KR MN MO TW'],
    ['👫🌐🟡SEAsia', 'BN ID KH LA MM MY PH SG TH TL VN'],
    ['👫🌐🟢SouthAm', 'AR BO BR CL CO EC FK GF GY PE PY SR UY VE'],
    ['👫🌐🟣IndianSCont', 'BD BT IN LK MV NP PK'],
    ['👫🌐🟤MidEast', 'AE AM AZ BH CY EG GE IL IQ IR JO KW LB OM PS QA SA SY TR YE'],
  ];
  // The row numbers a settings map holds for a list, in order.
  function listRows(st, re) {
    var seen = {};
    Object.keys(st || {}).forEach(function (k) { var m = re.exec(k); if (m) seen[m[1]] = true; });
    return Object.keys(seen).map(Number).sort(function (a, b) { return a - b; });
  }

  var OLD_DEFAULTS = {
    a1FemaleTag: '✨🌈♀CisF',
    a2MaleTag: '✨🌈♂CisM',
    a3TransFemaleTag: 'Transgender (Female)',
    a4TransMaleTag: 'Transgender (Male)',
    a5NonBinaryTag: 'Transgender (Non-Binary)',
    a6FemaleKeepOthers: false,
    a7MaleKeepOthers: false,
    a8TransFemaleKeepOthers: false,
    a9TransMaleKeepOthers: true,
    a10NonBinaryKeepOthers: true,
    b1FemaleWhite: 'White Woman',
    b1FemaleLatin: 'Latina Woman',
    b1FemaleBlack: 'Black Woman',
    b1FemaleAsian: 'Asian Woman',
    b1FemaleMidEast: 'Middle Eastern Woman',
    b1FemaleIndian: '👫🌎🟣♀EIndianF',
    b1FemaleNativeAm: '👫🌎🟠♀NativeAmF',
    b1FemaleNative: '👫🌎🟠🚺NativeW',
    b2MaleWhite: 'White Man',
    b2MaleLatin: 'Latino Man',
    b2MaleBlack: 'Black Man',
    b2MaleAsian: 'Asian Man',
    b2MaleMidEast: 'Middle Eastern Man',
    b2MaleIndian: 'South Asian Man',
    b2MaleNativeAm: '👫🌎🟠♂NativeAmM',
    b2MaleNative: '👫🌎🟠🚹NativeM',
    b3TransFemaleWhite: 'White Trans Woman',
    b3TransFemaleLatin: 'Latina Trans',
    b3TransFemaleBlack: 'Black Trans',
    b3TransFemaleAsian: '👫🌎🟡⚨AT',
    b3TransFemaleMidEast: '👫🌎🟤⚨MidEastT',
    b3TransFemaleIndian: '👫🌎🟣⚨EIndianT',
    b3TransFemaleNativeAm: '👫🌎🟠⚨NativeAmT',
    b3TransFemaleNative: '👫🌎🟠⚨NativeT',
    b4TransMaleWhite: 'White',
    b4TransMaleLatin: '',
    b4TransMaleBlack: '',
    b4TransMaleAsian: '',
    b4TransMaleMidEast: '',
    b4TransMaleIndian: '',
    b4TransMaleNativeAm: '',
    b4TransMaleNative: '👫🌎🟠🚹NativeM',
    b6WhiteWords: 'Caucasian, White',
    b6LatinWords: 'Latin, Latina, Latino, Hispanic',
    b6BlackWords: 'Black',
    b6AsianWords: 'Asian',
    b6MidEastWords: 'Middle Eastern, Middle East, Arab',
    b6IndianWords: 'Indian, South Asian, East Indian',
    b6NativeAmWords: 'Native American',
    b6NativeWords: 'Native',
    d7BtcTag: '👫🍆⚨ BTC',
    d8BbcTag: 'Big Black Cock (BBC)',
    d9BwcTag: 'Big White Cock (BWC)',
    h1WomenTinyTag: '👫🚺TinyW',
    h2WomenShortTag: '👫🚺ShortW',
    h3WomenAvgHeightTag: '👫🚺AvgHeightW',
    h4WomenTallTag: '👫🚺TallW',
    h5MenShortTag: '👫🚹ShortM',
    h6MenAvgHeightTag: '👫🚹AvgHeightM',
    h7MenTallTag: '👫🚹TallM',
    h8WomenTinyMaxCm: '155',
    h9WomenShortMaxCm: '165',
    h10WomenAvgHeightMaxCm: '175',
    h11MenShortMaxCm: '170',
    h12MenAvgHeightMaxCm: '182',
  };
  var DEFAULTS = {
    f1RegionOnlyWithoutCountryTag: false,
    b5MixedTag: 'Mixed Race',
    b7MixedWords: 'Mixed',
    b8SeparateTags: true,
    b9CombinedTags: true,
    d1CutTag: 'Circumcised',
    d2UncutTag: 'Uncircumcised',
    d3OpField: 'Op',
    d4OpFromStartValue: 'Yes',
    d5PostOpTag: '✨🌈⚨M2FPostOp',
    d6PrePostOpTag: '🌈⚨M2FPrePostOp',
    d10OpGender: '3',
    d11HeightOn: false,
    d12EyeOn: false,
    d13CheckedOn: false,
    d14CircOn: false,
    d15OpOn: false,
    e1IgnoreField: 'ᱜ╦╦🞮_Perf_Auto_Tag_Perf_Ignore',
    e2KeepField: 'ᱜ╦╦🞮_Perf_Auto_Tag_Tags_Kept',
    e4KeepOffField: 'ᱜ╦╦🞮_Perf_Auto_Tag_Tags_Keep_Off',
    e3PageButton: true,
  };
  DEFAULT_REGIONS.forEach(function (r, i) { DEFAULTS[regionTagKey(i + 1)] = r[0]; DEFAULTS[regionCodesKey(i + 1)] = r[1]; });
  DEFAULT_EYES.forEach(function (r, i) { DEFAULTS[yk(i + 1, 'Words')] = r[0]; DEFAULTS[yk(i + 1, 'Tag')] = r[1]; });
  // The rows' defaults are the old settings' defaults read into rows: a library that never changed them reads the same.
  (function () { var rows = rowsFrom(null); for (var k in rows) if (hasOwn(rows, k)) DEFAULTS[k] = rows[k]; }());
  // Every setting's default, for Core's Reset to Default Settings (an older Core has no reset to ask).
  // A row added past the shipped ones is one the reset takes out: emptied, as the dialog's Delete does.
  C.settingDefaults(PLUGIN_ID, function (raw) {
    var out = {}, k;
    for (k in DEFAULTS) if (hasOwn(DEFAULTS, k)) out[k] = DEFAULTS[k];
    for (k in raw || {}) if (hasOwn(raw, k) && !hasOwn(out, k) && rowKey(k)) out[k] = tickKey(k) ? false : '';
    out._rows = function (key) {
      var row = [[GENDER_KEY, 'Gender'], [ETHNICITY_KEY, 'Ethnicity'], [HEIGHT_KEY, 'Bracket'], [EYE_KEY, 'Eye Color'], [CHECK_KEY, 'Checked Tag'], [REGION_KEY, 'Region'], [EXCEPTION_KEY, 'Exception']]
        .filter(function (x) { return x[0].test(key); })[0];
      return row ? row[1] + ' ' + row[0].exec(key)[1] : null;
    };
    return out;
  });
  // Kept by the plugin, never shown: the id each tag box resolved to, so a renamed tag is followed,
  // and the custom field's carriers, so a renamed field is.
  var HIDDEN = { z1TagIds: '', z2FieldPrint: '', z3IgnorePrint: '', z4KeepPrint: '', z5RowsMoved: '', z6OldPrint: '', z7KeepOffPrint: '' };
  // The custom fields followed when renamed: the setting naming each, the key its print is kept
  // under, and the settings row it is set on.
  var FIELD_FOLLOW = [{ key: 'd3OpField', print: 'z2FieldPrint', row: 'Body Tags' },
    { key: 'e1IgnoreField', print: 'z3IgnorePrint', row: 'Performer Fields and Page Button' },
    { key: 'e2KeepField', print: 'z4KeepPrint', row: 'Performer Fields and Page Button' },
    { key: 'e4KeepOffField', print: 'z7KeepOffPrint', row: 'Performer Fields and Page Button' }];
  var CFBE_ID = 'CustomFieldsBulkEditor', CFBE_NAME = 'ᝯㄝₓ Custom Fields Bulk Editor';

  // The boxes naming a tag, in the order they are resolved.
  function tagKeysOf(st) {
    var keys = [], genders = gendersOf(st);
    genders.forEach(function (G) { keys.push(G.tagKey); });
    ethnicitiesOf(st).forEach(function (E) {
      keys.push(E.tagKey);
      genders.forEach(function (G) { keys.push(withKey(E.n, G.id)); });
    });
    keys.push('b5MixedTag', 'd1CutTag', 'd2UncutTag', 'd5PostOpTag', 'd6PrePostOpTag');
    heightsOf(st).forEach(function (H) { keys.push(H.tagKey); });
    eyesOf(st).forEach(function (E) { keys.push(E.tagKey); });
    checksOf(st).forEach(function (c) { keys.push(c.tagKey); });
    return keys;
  }
  // **Body Tags' sections, each behind a switch** (the user, 2026-11-29: "Add a master-switch (Disable/Enable) at top of Body for
  // each section. When Off, a section is not handled and displayed. Make all Off by default."), in the dialog's order (the same
  // day: "what I think whould be more interesting for others on average"). A section off decides nothing - none of its tags
  // wanted, none checked - its part of the dialog is put away, and a box of it naming no tag is not warned of. What it holds
  // is kept, and its tag boxes still follow a rename.
  var BODY_SECTIONS = [{ k: 'height', key: 'd11HeightOn', label: 'Height' }, { k: 'eye', key: 'd12EyeOn', label: 'Eye Color' },
    { k: 'flag', key: 'd13CheckedOn', label: 'Checked, Never Added' }, { k: 'circ', key: 'd14CircOn', label: 'Circumcised' },
    { k: 'op', key: 'd15OpOn', label: 'Surgery' }];
  function bodyOn(st) {
    var on = {};
    BODY_SECTIONS.forEach(function (s) { on[s.k] = truthy(st[s.key]); });
    return on;
  }
  // The section a tag box is of, '' for a box of another dialog.
  function sectionOfKey(k) {
    return HEIGHT_KEY.test(k) ? 'height' : EYE_KEY.test(k) ? 'eye' : CHECK_KEY.test(k) ? 'flag' : /^d[12][A-Z]/.test(k) ? 'circ' : /^d[56][A-Z]/.test(k) ? 'op' : '';
  }
  // The tag a box names: an exception's after its " = ".
  function tagOfBox(key, st) { return EXCEPTION_KEY.test(key) ? originOf(st[key]).tag : st[key]; }

  function settingsOf(raw) {
    var s = {}, k;
    for (k in DEFAULTS) {
      if (!hasOwn(DEFAULTS, k)) continue;
      var has = !!raw && hasOwn(raw, k) && raw[k] != null;
      s[k] = typeof DEFAULTS[k] === 'boolean' ? (has ? truthy(raw[k]) : DEFAULTS[k]) : has ? trim(raw[k]) : DEFAULTS[k];
    }
    for (k in HIDDEN) if (hasOwn(HIDDEN, k)) s[k] = raw && raw[k] != null ? String(raw[k]) : '';
    // The rows past the shipped ones.
    for (k in raw || {}) if (hasOwn(raw, k) && !hasOwn(s, k) && raw[k] != null && rowKey(k)) s[k] = tickKey(k) ? truthy(raw[k]) : trim(raw[k]);
    s.oldChanged = !!(raw && raw.z6OldPrint && oldPrint(raw) !== raw.z6OldPrint);
    return s;
  }
  function rowKey(k) { return [REGION_KEY, EXCEPTION_KEY, GENDER_KEY, ETHNICITY_KEY, HEIGHT_KEY, EYE_KEY, CHECK_KEY].some(function (re) { return re.test(k); }); }
  function gendersOf(st) {
    return listShown(st, GENDER_KEY, function (n) { return qk(n, 'Label'); }).map(function (n) {
      var covers = {};
      STASH_GENDERS.forEach(function (S) { if (truthy(st[coversKey(n, S)])) covers[S.g] = true; });
      return { n: n, id: trim(st[qk(n, 'Id')]), label: trim(st[qk(n, 'Label')]) || 'Gender ' + n, covers: covers, tagKey: qk(n, 'Tag'),
        keep: truthy(st[qk(n, 'Keep')]) };
    });
  }
  function ethnicitiesOf(st) {
    return listShown(st, ETHNICITY_KEY, function (n) { return tk(n, 'Label'); }).map(function (n) {
      return { n: n, id: trim(st[tk(n, 'Id')]), label: trim(st[tk(n, 'Label')]) || 'Ethnicity ' + n, words: st[tk(n, 'Words')], tagKey: tk(n, 'Tag') };
    });
  }
  // A bracket's Up To empty - or not a height - holds every height: the tallest.
  function heightsOf(st) {
    return listShown(st, HEIGHT_KEY, function (n) { return vk(n, 'Gender'); }).map(function (n) {
      var up = parseInt(st[vk(n, 'UpTo')], 10);
      return { n: n, gender: trim(st[vk(n, 'Gender')]), tagKey: vk(n, 'Tag'), upTo: up > 0 ? up : Infinity };
    });
  }
  function eyesOf(st) {
    return listShown(st, EYE_KEY, function (n) { return yk(n, 'Words'); }).map(function (n) {
      return { n: n, words: st[yk(n, 'Words')], tagKey: yk(n, 'Tag') };
    });
  }
  function checksOf(st) {
    return listShown(st, CHECK_KEY, function (n) { return wk(n, 'Tag'); }).map(function (n) {
      var g = [], e = [], m;
      Object.keys(st).forEach(function (k) {
        if (!truthy(st[k]) || !(m = /^w(\d+)Check([GE])(\d+)$/.exec(k)) || Number(m[1]) !== n) return;
        (m[2] === 'G' ? g : e).push(m[3]);
      });
      return { n: n, tagKey: wk(n, 'Tag'), genders: g, eths: e };
    });
  }
  // A new row's id: past every id a row holds or a rule names - in the dialog's boxes and in what is stored - so a
  // deleted row's id is never handed to another while something still names it.
  function nextId(boxes, kind) {
    var top = 0, st = storedSettings(), see = function (v) { var x = parseInt(v, 10); if (x > top) top = x; };
    var own = kind === 'gender' ? /^q\d+GenderId$/ : /^t\d+EthnicityId$/;
    var named = kind === 'gender' ? /^(?:t\d+With|w\d+CheckG)(\d+)$/ : /^w\d+CheckE(\d+)$/;
    Object.keys(boxes).forEach(function (k) { if (own.test(k)) see(boxes[k].value); });
    Object.keys(st).forEach(function (k) {
      var m = named.exec(k);
      if (own.test(k)) see(st[k]);
      else if (m) see(m[1]);
      else if (kind === 'gender' && (/^v\d+HeightGender$/.test(k) || k === 'd10OpGender')) see(st[k]);
    });
    return top + 1;
  }

  // COMPAT: the fixed settings before PAT 0.12.0 read into rows (since 0.12.0); remove when OLD_DEFAULTS goes. Each old value
  // as stored, else its old default; the five genders, the two groups, the eight ethnicities with a combination per old
  // gender, the two height sets as brackets of the groups, the three checked-only tags.
  function gKey(i, G) { return 'a' + (i + 1) + G.k + 'Tag'; }
  function keepKey(i, G) { return 'a' + (i + 6) + G.k + 'KeepOthers'; }
  function raceKey(gi, G, R) { return 'b' + (gi + 1) + G.k + R.k; }
  function wordsKey(R) { return 'b6' + R.k + 'Words'; }
  function rowsFrom(raw) {
    var old = function (k) { return raw && raw[k] != null ? raw[k] : OLD_DEFAULTS[k]; }, out = {}, n = 0, ids = {};
    function gender(label, covers, tag, keep, from) {
      n++;
      out[qk(n, 'Label')] = label;
      STASH_GENDERS.forEach(function (S) { out[coversKey(n, S)] = covers.indexOf(S.g) !== -1; });
      out[qk(n, 'Tag')] = trim(tag);
      out[qk(n, 'Keep')] = keep;
      out[qk(n, 'Id')] = String(n);
      if (from) ids[from] = qk(n, 'Tag');
    }
    OLD_GENDERS.forEach(function (G, i) { gender(G.label, [G.g], old(gKey(i, G)), truthy(old(keepKey(i, G))), gKey(i, G)); });
    OLD_GROUPS.forEach(function (G) { gender(G.label, G.genders, '', false); });
    OLD_RACES.forEach(function (Rc, ri) {
      var e = ri + 1;
      out[tk(e, 'Label')] = Rc.label;
      // The words' oldest default, "Native" in both rows, as `oldDefaults` moves it: the move may read before that write lands.
      var words = trim(old(wordsKey(Rc)));
      out[tk(e, 'Words')] = Rc.k === 'NativeAm' && words === 'Native American, Native' ? 'Native American' : words;
      out[tk(e, 'Tag')] = Rc.own;
      out[tk(e, 'Id')] = String(e);
      for (var gid = 1; gid <= n; gid++) {
        var G = OLD_GENDERS[gid - 1], key = gid <= 4 ? raceKey(gid - 1, G, Rc) : null;
        out[withKey(e, gid)] = key ? trim(old(key)) : '';
        if (key) ids[key] = withKey(e, gid);
      }
    });
    var b = 0;
    OLD_HEIGHTS.forEach(function (H) {
      H.tags.forEach(function (t, i) {
        b++;
        out[vk(b, 'Gender')] = String(H.group);
        out[vk(b, 'Tag')] = trim(old(t));
        out[vk(b, 'UpTo')] = i < H.bounds.length ? trim(old(H.bounds[i])) : '';
        ids[t] = vk(b, 'Tag');
      });
    });
    OLD_CHECKS.forEach(function (c, i) {
      out[wk(i + 1, 'Tag')] = trim(old(c.key));
      for (var gid = 1; gid <= n; gid++) out[wk(i + 1, 'G' + gid)] = c.g.indexOf(String(gid)) !== -1;
      OLD_RACES.forEach(function (Rc, ri) { out[wk(i + 1, 'E' + (ri + 1))] = c.e.indexOf(String(ri + 1)) !== -1; });
      ids[c.key] = wk(i + 1, 'Tag');
    });
    // The ids each old box resolved to, kept under its row's key too, so a tag renamed before the move is still followed.
    var kept = jsonOf(raw && raw.z1TagIds), more = false;
    Object.keys(ids).forEach(function (k) { if (kept[k] && !kept[ids[k]]) { kept[ids[k]] = kept[k]; more = true; } });
    if (more) out.z1TagIds = JSON.stringify(sortedKeys(kept));
    return out;
  }
  // Read once from a library holding the old settings: the rows it has none of yet, written with the marker - one request
  // of the whole map read fresh, recorded in Undo History as "Settings moved". Its undo takes them and the marker out, and
  // the next load reads them again from the old settings, which stay. Every load waits for the write, so nothing else - a
  // renamed tag followed - writes the map from a copy older than it.
  var ROWS_MOVED = 'z5RowsMoved', _rowsMove = null, _rowsMoveNote = '';   // the note: what the next audit's log says of a move Undo History did not take
  function rowsMove(raw) {
    if (!raw || truthy(raw[ROWS_MOVED]) || !Object.keys(OLD_DEFAULTS).some(function (k) { return raw[k] != null; })) return null;
    var rows = rowsFrom(raw), patch = {};
    for (var k in rows) if (hasOwn(rows, k) && (k === 'z1TagIds' || raw[k] == null)) patch[k] = rows[k];
    patch[ROWS_MOVED] = 'true';
    patch.z6OldPrint = oldPrint(raw);
    return patch;
  }
  // The old keys as the move read them. Changed since - an export from before the move imported, a Save in an older PAT -
  // they are not read, and the audit says so; the rows may have been edited, so they are not read over them.
  function oldPrint(raw) {
    var text = '', h = 0, i;
    Object.keys(OLD_DEFAULTS).sort().forEach(function (k) { if (raw[k] != null) text += k + '=' + raw[k] + '\n'; });
    for (i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
    return String(h);
  }
  function movedRows(raw) {
    var patch = rowsMove(raw), out = {}, k;
    if (!patch) return Promise.resolve(raw);
    for (k in raw) if (hasOwn(raw, k)) out[k] = raw[k];
    for (k in patch) if (hasOwn(patch, k)) out[k] = patch[k];
    if (!_rowsMove) _rowsMove = C.pluginConfig(true, [PLUGIN_ID]).then(function (d) {
      var now = ((((d || {}).configuration || {}).plugins || {})[PLUGIN_ID]) || {}, left = rowsMove(now);
      if (!left) return null;
      return C.writePluginSettings(PLUGIN_ID, left, 'PATRowsMovedJournaled').then(function () {
        var pass = coop().journal.pass({ plugin: PLUGIN_SHORT_NAME, label: 'Settings moved' });
        pass.entries(Object.keys(left).sort().map(function (key) {
          return { type: 'settings', id: PLUGIN_ID, name: PLUGIN_ID, field: 'settings.' + key, before: now[key] == null ? undefined : now[key], after: left[key] };
        }));
        return pass.finish().then(function (said) {
          if (/^Not recorded/.test(said || '')) _rowsMoveNote = 'The gender, ethnicity and body settings were moved into rows. ' + said;
        });
      });
    }).then(null, function (e) {
      console.warn('[pat] The gender, ethnicity and body settings were read into rows for now, but not written: ' + (e && e.message || e));
    });
    return _rowsMove.then(function () { return out; });
  }
  // COMPAT: Native American Words' old default, which held Native too (since PAT 0.0.1), the forty Origin rows and six
  // regions of PAT before 0.10.0 (since 0.0.1; the regions since 0.2.0), which the tree's flags and the region rows replace,
  // and the ethnicity rows' own tags, empty before 0.13.0 (since 0.12.0); remove when no library saved before PAT 0.13.0 is
  // left. Core's `movedDefaults` moves the words and the own tags, and takes the old rows out, once - recorded in Undo
  // History, which puts them back. A row renamed is the user's, so its box stays.
  function oldDefaults(raw) {
    var olds = { b6NativeAmWords: { from: ['Native American, Native'], to: 'Native American' } };
    OLD_RACES.forEach(function (Rc, ri) {
      if (raw && raw[tk(ri + 1, 'Label')] === Rc.label) olds[tk(ri + 1, 'Tag')] = { from: [''], to: Rc.own };
    });
    Object.keys(raw || {}).forEach(function (k) {
      if (/^(c\d+Origin|r\d+\w*Region|r0OriginsTag|b8LatinCountries)$/.test(k) && typeof raw[k] === 'string') olds[k] = { from: [trim(raw[k])], to: undefined };
    });
    return olds;
  }
  // With Core's Name Tags in Settings by Their Official Name as `_names`, for the resolver.
  function loadSettings(fresh) {
    return Promise.all([C.pluginConfig(fresh), C.officialTagNames(fresh)]).then(function (both) {
      var all = ((both[0] || {}).configuration || {}).plugins || {}, raw = all[PLUGIN_ID];
      if (C.movedDefaults && raw) raw = C.movedDefaults(PLUGIN_ID, PLUGIN_SHORT_NAME, raw, oldDefaults(raw));
      // After Core's write of the moved defaults, so this one - and a follow - reads the map it left.
      return movingDefaults(PLUGIN_ID).then(function () { return movedRows(raw); }).then(function (moved) {
        var st = settingsOf(moved);
        st._names = both[1];
        return st;
      });
    });
  }
  C.showDefaults(PLUGIN_ID, function () {
    var out = {};
    for (var k in DEFAULTS) if (hasOwn(DEFAULTS, k)) out[k] = DEFAULTS[k];
    return out;
  });

  // "US PR VI = Tag" → { codes: ['US', 'PR', 'VI'], tag: 'Tag' }; a value with no " = " is a tag alone.
  function originOf(v) {
    var s = String(v || ''), at = s.indexOf('=');
    if (at < 0) return { codes: [], tag: trim(s) };
    return { codes: codesOf(s.slice(0, at)), tag: trim(s.slice(at + 1)) };
  }
  function codesOf(v) {
    return String(v || '').toUpperCase().split(/[^A-Z]+/).filter(function (c) { return c; });
  }
  function wordsOf(v) {
    return String(v || '').split(',').map(function (w) { return trim(w).toLowerCase(); }).filter(function (w) { return w; });
  }
  // The tag names a Keep field holds: separated by commas, trimmed.
  // ISO 3166-1's two letters, as the browser names them - not a grouping (EU, UN, EZ, QO) or a test code.
  var NOT_COUNTRIES = { EU: true, EZ: true, UN: true, QO: true, XA: true, XB: true };
  function isCountryCode(c, dn) {
    if (!/^[A-Z]{2}$/.test(c) || NOT_COUNTRIES[c]) return false;
    if (!dn) return true;
    try { var n = dn.of(c); return !!n && n !== c && !/unknown/i.test(n); } catch (e) { return false; }
  }
  function keptNames(v) {
    return String(v == null ? '' : v).split(',').map(function (n) { return trim(n); }).filter(function (n) { return n; });
  }
  // **The reasons this plugin writes of itself**, as Stash-Box Sync's "Inherited from ..." (the user, 2026-11-29: "include default
  // reasons for all auto-tagging based on which attribute name, value and date taken", the words "similar to SBS: "Auto-Tagged
  // from 'Eye Color' = 'Blue'""; the date is the annotation's own - "The annotation timestamp is good enough"). A tag the rules
  // add gets `Auto-Tagged from` and what the line said it came from (`from`, built by `says`); a keep with no reason typed starts
  // on `Kept despite` or `Kept off despite` and the same. A `tag:` note starting `Auto-Tagged from '` is this plugin's own: written
  // again as the value changes, taken off with its tag. Any other is a person's and is never replaced by one of these. None is
  // offered in a Reason box's list (`MADE_RE`): each is one performer's.
  var AUTO_HEAD = 'Auto-Tagged from ', KEPT_HEAD = 'Kept despite ', KEPT_OFF_HEAD = 'Kept off despite ';
  var AUTO_RE = /^Auto-Tagged from '/, MADE_RE = /^(?:Auto-Tagged from|Kept despite|Kept off despite) '/;
  // `'Eye Color' = 'Blue'`, of a name and its value, and any more pairs after a comma. Spaces together in a value are said as
  // one, as Core's `noteSet` stores a note: said as the field holds them, the reason never equaled the one stored, and its tag
  // was listed for Update Reason at every audit (the user, 2026-11-29: "keep comming back after an apply and rescan").
  function says() {
    var out = [];
    for (var i = 0; i + 1 < arguments.length; i += 2) out.push('\'' + arguments[i] + '\' = \'' + trim(arguments[i + 1]).replace(/\s+/g, ' ') + '\'');
    return out.join(', ');
  }
  function madeReason(head, from) { return from ? (head + from).slice(0, C.NOTE_MAX) : ''; }
  // The day a note is written, as Stash-Box Sync and ᝯㄝₓ Annotator date theirs: this computer's.
  function today() {
    var d = new Date(), two = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  }
  function jsonOf(v) {
    try { var o = JSON.parse(v); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
  }

  // ── Resolving the boxes to tags, and following renames ─────────────────────
  //
  // Core's resolver (`tagIndex`, `resolveTagSetting`): a box matched by its exact name, then by the id
  // it matched last time while it still holds that name (a rename), then by an alias; and written with
  // the tag's name - or its official name, where Core's Name Tags in Settings by Their Official Name
  // is on. `st._names` is that switch as `loadSettings` read it.
  var tagIndex = C.tagIndex;
  // Every box resolved: `ids[key]` the tag id (null where none has the name), `patch` the settings to
  // write back - a box whose tag was renamed or that named an alias, and the kept `{ id, name }` per
  // box - and `lines` what to say about each change.
  function resolveAll(st, ix) {
    var kept = jsonOf(st.z1TagIds), ids = {}, nextKept = {}, patch = {}, lines = [], notes = [];
    var mode = st._names || { on: false, source: '' };
    function one(key, name, write) {
      var r = C.resolveTagSetting(name, kept[key], ix, mode);
      if (!r) return;
      ids[key] = r.id;
      if (r.id) nextKept[key] = { id: r.id, name: r.name };
      if (r.id && r.name !== trim(name)) {
        patch[key] = write(r.name);
        lines.push('"' + trim(name) + '" → "' + r.name + '" (' + (r.how === 'official' ? 'its official ' + mode.source + ' name'
          : r.how === 'renamed' ? 'the tag was renamed' : r.how === 'alias' ? 'an alias of it' : r.how === 'name' ? 'its name here'
            : 'its name\'s case') + (r.why ? '; ' + r.why : '') + ')');
      } else if (r.id && r.why && mode.on) {
        notes.push('"' + trim(name) + '" keeps its name here: ' + r.why + '.');
      }
    }
    tagKeysOf(st).forEach(function (k) { one(k, st[k], function (n) { return n; }); });
    listRows(st, EXCEPTION_KEY).forEach(function (n) {
      var key = exceptionKey(n), o = originOf(st[key]);
      one(key, o.tag, function (nm) { return o.codes.length ? o.codes.join(' ') + ' = ' + nm : nm; });
    });
    listRows(st, REGION_KEY).forEach(function (n) { one(regionTagKey(n), st[regionTagKey(n)], function (nm) { return nm; }); });
    if (JSON.stringify(sortedKeys(nextKept)) !== JSON.stringify(sortedKeys(kept))) patch.z1TagIds = JSON.stringify(sortedKeys(nextKept));
    return { ids: ids, patch: patch, lines: lines, notes: notes };
  }
  function sortedKeys(o) {
    var out = {};
    Object.keys(o).sort().forEach(function (k) { out[k] = o[k]; });
    return out;
  }

  // The custom field's print: who carried it, a short hash of each one's value, and what keys they held. When nobody
  // carries the field any more, the one key every old carrier still here holds, did not hold then,
  // and holds with the field's old value is its new name - a rename moves the value with the key.
  // A value as an FNV-1a hash (32 bits, base 36, at most 7 characters): the saved settings keep no performer's value,
  // however long (review 2026-11-02 #48). A clash would need a new key on every old carrier hashing alike as well.
  function sumOf(v) {
    var h = 0x811c9dc5, s = JSON.stringify(v === undefined ? null : v);
    for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
    return h.toString(36);
  }
  function fieldPrintOf(field, performers) {
    var ids = [], keys = {}, sums = {};
    performers.forEach(function (p) {
      var cf = p.custom_fields || {};
      if (!hasOwn(cf, field)) return;
      ids.push(String(p.id));
      sums[String(p.id)] = sumOf(cf[field]);
      Object.keys(cf).forEach(function (k) { keys[k] = true; });
    });
    ids.sort();
    return ids.length ? { field: field, ids: ids, keys: Object.keys(keys).sort(), sums: sortedKeys(sums) } : null;
  }
  function renamedField(print, field, performers) {
    if (!print || print.field !== field || !(print.ids || []).length) return { to: null, why: 'nothing was kept' };
    var byId = {};
    performers.forEach(function (p) { byId[String(p.id)] = p; });
    var still = print.ids.filter(function (id) { return byId[id]; });
    if (!still.length) return { to: null, why: 'none of the performers that carried it is left' };
    var cands = null;
    // COMPAT: a print saved before Performer Auto-Tag 0.21.6 holds the values themselves (since Performer Auto-Tag 0.0.1);
    // remove when every saved print has been rewritten - the next scan that finds the field rewrites it.
    var old = !print.sums, of = old ? function (v) { return JSON.stringify(v); } : sumOf;
    still.forEach(function (id) {
      var cf = byId[id].custom_fields || {}, was = old ? JSON.stringify((print.values || {})[id]) : print.sums[id];
      var ks = Object.keys(cf).filter(function (k) { return print.keys.indexOf(k) === -1 && of(cf[k]) === was; });
      cands = cands === null ? ks : cands.filter(function (k) { return ks.indexOf(k) !== -1; });
    });
    if (cands.length === 1) return { to: cands[0], why: '' };
    return { to: null, why: cands.length ? 'its old carriers hold ' + cands.length + ' new fields' : 'no new field on its old carriers' };
  }

  // A country tag is one whose name holds a flag - two regional indicators, the country's code - with the code's
  // letters right before it (`👫🌐🟠🗽US🇺🇸`). `byCode[code]` its tag's id, null where two tags hold the flag;
  // `notes` what a scan says of letters that disagree with their flag, and of a flag on two tags.
  var FLAG_RE = /\uD83C([\uDDE6-\uDDFF])\uD83C([\uDDE6-\uDDFF])/;
  function flagCode(name) {
    var m = FLAG_RE.exec(String(name || ''));
    return m ? { code: String.fromCharCode(m[1].charCodeAt(0) - 0xDDE6 + 65, m[2].charCodeAt(0) - 0xDDE6 + 65), at: m.index } : null;
  }
  function countryTags(tags) {
    var byCode = {}, names = {}, notes = [];
    (tags || []).forEach(function (t) {
      var f = flagCode(t.name);
      if (!f) return;
      var before = String(t.name).slice(Math.max(0, f.at - 2), f.at);
      if (before !== f.code) notes.push('"' + t.name + '" [' + t.id + '] holds the flag of ' + f.code + ' but "' + before + '" before it: the ' +
        'flag counts. Rename the tag so the two agree.');
      (names[f.code] = names[f.code] || []).push('"' + t.name + '" [' + t.id + ']');
      byCode[f.code] = hasOwn(byCode, f.code) ? null : String(t.id);
    });
    Object.keys(names).sort().forEach(function (c) {
      if (names[c].length > 1) notes.push(names[c].join(' and ') + ' hold the same flag, so neither is ' + c + '\'s tag: its performers\' ' +
        'origin goes by an exception or a region. Leave the flag on one.');
    });
    return { byCode: byCode, notes: notes };
  }

  // ── The rules ─────────────────────────────────────────────────────────────
  //
  // `rulesOf(st, ids, countries, parents)`: the settings with every tag box as an id, the tree's country tags (`countryTags`)
  // and each tag's parents (`parentsOf`). `audit(p, R)`: what one performer lacks (`add`) and carries against its fields
  // (`remove`), each `{ tag, rule, why }`. A field that is not set decides nothing: it never removes, and adds nothing.
  function rulesOf(st, ids, countries, parents) {
    var R = { genders: [], eths: [], mixed: ids.b5MixedTag || null, words: {}, mixedWords: {}, separate: truthy(st.b8SeparateTags),
      combined: truthy(st.b9CombinedTags), origin: {}, from: {}, regions: [], listed: {}, cut: ids.d1CutTag || null,
      uncut: ids.d2UncutTag || null, opField: st.d3OpField, opStart: st.d4OpFromStartValue, opGender: trim(st.d10OpGender),
      post: ids.d5PostOpTag || null, pre: ids.d6PrePostOpTag || null, heights: [], eyes: {}, checks: [],
      managed: { gender: {}, race: {}, origin: {}, circ: {}, op: {}, height: {}, eye: {} } };
    // A section of Body Tags switched off decides nothing (`BODY_SECTIONS`).
    var on = R.on = bodyOn(st);
    if (!on.circ) R.cut = R.uncut = null;
    if (!on.op) { R.post = R.pre = null; R.opGender = ''; }
    gendersOf(st).forEach(function (G) {
      var id = ids[G.tagKey] || null;
      if (id) R.managed.gender[id] = true;
      R.genders.push({ id: G.id, covers: G.covers, tag: id, keep: G.keep });
    });
    // An ethnicity's own tag, and its tag for each gender row; a word two rows name is the first one's.
    ethnicitiesOf(st).forEach(function (E) {
      var e = { id: E.id, tag: ids[E.tagKey] || null, with: {} };
      // A family switched off is neither added nor checked, so its tags are nobody's to call erroneous.
      if (e.tag && R.separate) R.managed.race[e.tag] = true;
      R.genders.forEach(function (G) {
        var id = ids[withKey(E.n, G.id)];
        if (id) { e.with[G.id] = id; if (R.combined) R.managed.race[id] = true; }
      });
      wordsOf(E.words).forEach(function (w) { if (!hasOwn(R.words, w)) R.words[w] = E.id; });
      R.eths.push(e);
    });
    if (R.mixed) R.managed.race[R.mixed] = true;
    wordsOf(st.b7MixedWords).forEach(function (w) { R.mixedWords[w] = true; });
    // A country's origin tags: the first exception naming it gives its tag alone, and one naming no tag gives none. Else the
    // tag holding its flag and the tag of every region row listing it, each on its own (the user, 2026-10-31): Prune takes a
    // region's tag off where the country's is under it (`dropPruned`), and no row's order counts. Region Tags Only Without a
    // Country Tag, for a library without Prune, gives a region's tag only where no tag holds the flag. `from[code]` says
    // which, for the Country Map.
    var regionsOnly = truthy(st.f1RegionOnlyWithoutCountryTag);
    listRows(st, EXCEPTION_KEY).forEach(function (n) {
      var id = ids[exceptionKey(n)] || null;
      if (id) R.managed.origin[id] = true;
      originOf(st[exceptionKey(n)]).codes.forEach(function (c) {
        if (!hasOwn(R.origin, c)) { R.origin[c] = id ? [id] : []; R.from[c] = 'Exception ' + n; }
      });
    });
    var byCode = (countries || {}).byCode || {};
    Object.keys(byCode).forEach(function (c) {
      if (!byCode[c]) return;
      R.managed.origin[byCode[c]] = true;
      if (!hasOwn(R.origin, c)) { R.origin[c] = [byCode[c]]; R.from[c] = 'its flag'; }
    });
    listRows(st, REGION_KEY).forEach(function (n) {
      var id = ids[regionTagKey(n)], codes = codesOf(st[regionCodesKey(n)]);
      // A region whose tag is missing - warned of with every box naming none - still lists its codes.
      if (trim(st[regionTagKey(n)])) codes.forEach(function (c) { R.listed[c] = true; });
      if (!id) return;
      R.managed.origin[id] = true;
      R.regions.push({ n: n, id: id, codes: codes });
      codes.forEach(function (c) {
        if (/^Exception /.test(R.from[c] || '') || (regionsOnly && R.from[c] === 'its flag')) return;
        if (!hasOwn(R.origin, c)) { R.origin[c] = []; R.from[c] = 'its region'; }
        if (R.origin[c].indexOf(id) === -1) R.origin[c].push(id);
      });
    });
    // What is above each tag an origin gives, in the tree (`audit`), and whether a region's tag is called erroneous anyway.
    R.above = {};
    R.regionsOnly = regionsOnly;
    Object.keys(R.origin).forEach(function (c) {
      R.origin[c].forEach(function (id) { if (!R.above[id]) R.above[id] = aboveOf(parents || {}, id); });
    });
    if (R.cut) R.managed.circ[R.cut] = true;
    if (R.uncut) R.managed.circ[R.uncut] = true;
    if (R.post) R.managed.op[R.post] = true;
    if (R.pre) R.managed.op[R.pre] = true;
    (on.height ? heightsOf(st) : []).forEach(function (H) {
      var id = ids[H.tagKey] || null;
      if (id) R.managed.height[id] = true;
      R.heights.push({ gender: H.gender, tag: id, upTo: H.upTo });
    });
    // An eye color word's tag: a word two rows name is the first one's, and a row naming no tag still claims its words -
    // they decide nothing, and are not said to be unnamed.
    (on.eye ? eyesOf(st) : []).forEach(function (E) {
      var id = ids[E.tagKey] || null;
      if (id) R.managed.eye[id] = true;
      wordsOf(E.words).forEach(function (w) { if (!hasOwn(R.eyes, w)) R.eyes[w] = id; });
    });
    var live = function (list) { return function (id) { return list.some(function (x) { return String(x.id) === String(id); }); }; };
    // A tick of a row deleted since, which the dialog no longer shows, ticks nothing.
    (on.flag ? checksOf(st) : []).forEach(function (c) { var id = ids[c.tagKey]; if (id) R.checks.push({ tag: id, genders: c.genders.filter(live(R.genders)), eths: c.eths.filter(live(R.eths)) }); });
    return R;
  }

  function aboveOf(parents, id) {
    var seen = {}, queue = (parents[id] || []).slice();
    while (queue.length) {
      var x = queue.shift();
      if (!seen[x]) { seen[x] = true; queue = queue.concat(parents[x] || []); }
    }
    return seen;
  }

  // The races an ethnicity names, whether it says mixed, and whether it decides what is wrong:
  // "Mixed, Latin, Black" → Latin, Black, mixed, known.
  function racesOf(ethnicity, R) {
    var words = wordsOf(ethnicity), races = [], mixed = false;
    words.forEach(function (w, i) {
      if (i === 0 && hasOwn(R.mixedWords, w)) { mixed = true; return; }
      var r = hasOwn(R.words, w) ? R.words[w] : null;
      if (r && races.indexOf(r) === -1) races.push(r);
    });
    // "Mixed" alone adds the Mixed tag but names no race, so it calls no race tag wrong.
    return { races: races, mixed: mixed || races.length > 1, known: races.length > 0 };
  }

  // The eye color as the rows' words are kept: trimmed, in lower case.
  function eyeOf(p) { return trim(p.eye_color).toLowerCase(); }

  function audit(p, R) {
    var has = {}, add = [], remove = [], carried = [];
    (p.tags || []).forEach(function (t) { has[String(t.id)] = true; });
    // `from`: the field and its value as a reason says them (`says`) - one for the rule, or a map by tag with '' for the rest.
    // `carried`: the tags the rules call for that are there, for the reason each should have.
    function want(rule, wanted, managed, decides, why, from) {
      var of = function (id) { return typeof from === 'string' ? from : hasOwn(from, id) ? from[id] : from['']; };
      Object.keys(wanted).forEach(function (id) { (has[id] ? carried : add).push({ tag: id, rule: rule, why: wanted[id], from: of(id) }); });
      if (!decides) return;
      Object.keys(managed).forEach(function (id) {
        if (has[id] && !hasOwn(wanted, id)) remove.push({ tag: id, rule: rule, why: why, from: of('') });
      });
    }
    // The gender rows covering the performer's gender: a gender no row covers - or none recorded - has none.
    var g = p.gender || null, wanted, mine = g ? R.genders.filter(function (G) { return G.covers[g]; }) : [], mineIds = {};
    mine.forEach(function (G) { mineIds[G.id] = true; });
    // Gender: the tag of every row covering it; one no row with a tag covers decides nothing. Another gender row's tag is
    // erroneous unless a row covering it keeps other gender tags.
    wanted = {};
    mine.forEach(function (G) { if (G.tag) wanted[G.tag] = 'gender ' + g; });
    if (Object.keys(wanted).length) want('gender', wanted, R.managed.gender, !mine.some(function (G) { return G.keep; }), 'gender ' + g, says('Gender', g));
    // Ethnicity, from the ethnicity field alone (decision 1 of the working note `origins-ethnicity.md`): each ethnicity's own tag
    // (Separate Gender and Ethnicity Tags) and its tag for each row covering the gender (Combined Tags), and the Mixed tag.
    // The rule is the performer's where some row names it a tag; only an ethnicity named with a tag for it decides what
    // is wrong - an empty box turns its rule off.
    var rc = racesOf(p.ethnicity, R), country = String(p.country || '').toUpperCase(), ethWhy = 'ethnicity "' + p.ethnicity + '"';
    var ownTag = function (E) { return R.separate && E.tag; };
    var withTags = function (E) { return R.combined ? mine.map(function (G) { return E.with[G.id]; }).filter(Boolean) : []; };
    if (R.eths.some(function (E) { return ownTag(E) || withTags(E).length; })) {
      wanted = {};
      // A combined tag comes from the gender too.
      var named = false, spared = {}, checked = {}, ethFrom = { '': says('Ethnicity', p.ethnicity) };
      rc.races.forEach(function (eid) {
        var E = R.eths.filter(function (x) { return x.id === eid; })[0];
        if (!E) return;
        var mineWith = withTags(E);
        mineWith.forEach(function (id) { ethFrom[id] = says('Gender', g, 'Ethnicity', p.ethnicity); });
        if (ownTag(E)) ethFrom[ownTag(E)] = ethFrom[''];
        [ownTag(E)].concat(mineWith).forEach(function (id) { if (id) { wanted[id] = ethWhy; named = true; } });
        // No tag of its own for this gender: its tags for the others agree with the field, so the own tag calls none erroneous.
        if (!mineWith.length) Object.keys(E.with).forEach(function (gid) { spared[E.with[gid]] = true; });
      });
      if (rc.mixed && R.mixed) wanted[R.mixed] = ethWhy;
      Object.keys(R.managed.race).forEach(function (id) { if (!spared[id]) checked[id] = true; });
      want('race', wanted, checked, named, ethWhy, ethFrom);
    }
    // Origin: a code nothing names decides nothing, nor does one an exception naming no tag claims.
    var origins = country && hasOwn(R.origin, country) ? R.origin[country] : [];
    if (origins.length) {
      wanted = {};
      origins.forEach(function (id) { wanted[id] = 'country ' + country; });
      var before = remove.length;
      want('origin', wanted, R.managed.origin, true, 'country ' + country, says('Country', country));
      // A tag above the performer's own contradicts nothing (the user, 2026-10-31: Puerto Rico's tag is under the US's), so
      // `dropPruned` decides it - unless Region Tags Only Without a Country Tag calls a region's tag erroneous there.
      remove.slice(before).forEach(function (x) {
        var own = origins.filter(function (o) { return R.above[o][x.tag]; })[0];
        if (own && !(R.regionsOnly && R.regions.some(function (row) { return row.id === x.tag; }))) x.under = own;
      });
    }
    // Height: for each row covering the gender, the first of its brackets, in order, whose Up To holds the height. No
    // height decides nothing, and neither does a bracket whose box is empty.
    var cm = Number(p.height_cm) || 0;
    if (cm > 0) {
      wanted = {};
      mine.forEach(function (G) {
        var H = R.heights.filter(function (x) { return x.gender === G.id && cm <= x.upTo; })[0];
        if (H && H.tag) wanted[H.tag] = 'height ' + cm + ' cm';
      });
      if (Object.keys(wanted).length) want('height', wanted, R.managed.height, true, 'height ' + cm + ' cm', says('Height', cm + ' cm'));
    }
    // Eye color: the whole value, in any case, is a row's word. Empty, a value no row names, or a row naming no tag
    // decides nothing.
    var eye = eyeOf(p), eyeTag = eye && hasOwn(R.eyes, eye) ? R.eyes[eye] : null;
    if (eyeTag) {
      wanted = {};
      wanted[eyeTag] = 'eye color "' + trim(p.eye_color) + '"';
      want('eye', wanted, R.managed.eye, true, wanted[eyeTag], says('Eye Color', p.eye_color));
    }
    // Circumcised.
    var circ = p.circumcised === 'CUT' ? R.cut : p.circumcised === 'UNCUT' ? R.uncut : null;
    if (circ) {
      wanted = {};
      wanted[circ] = 'circumcised ' + p.circumcised;
      want('circ', wanted, R.managed.circ, true, 'circumcised ' + p.circumcised, says('Circumcised', p.circumcised));
    }
    // The surgery field, on a performer the Surgery Gender row covers: absent decides nothing.
    var cf = p.custom_fields || {}, op = R.opField && hasOwn(cf, R.opField) ? trim(cf[R.opField] == null ? '' : String(cf[R.opField])) : '';
    if (R.opGender && mineIds[R.opGender] && op) {
      var tag = op.toLowerCase() === String(R.opStart || '').toLowerCase() ? R.post : R.pre;
      if (tag) {
        wanted = {};
        wanted[tag] = R.opField + ' "' + op + '"';
        want('op', wanted, R.managed.op, true, R.opField + ' "' + op + '"', says(R.opField, op));
      }
    }
    // Checked, never added: a tag on a performer outside what its row ticks - a recorded gender no ticked row covers, or
    // an ethnicity field naming known ethnicities, none of them ticked. A side with nothing ticked checks nothing.
    R.checks.forEach(function (c) {
      if (!has[c.tag]) return;
      if (c.genders.length && g && !c.genders.some(function (id) { return mineIds[id]; })) remove.push({ tag: c.tag, rule: 'flag', why: 'gender ' + g, from: says('Gender', g) });
      else if (c.eths.length && rc.known && !c.eths.some(function (id) { return rc.races.indexOf(id) !== -1; })) remove.push({ tag: c.tag, rule: 'flag', why: ethWhy, from: says('Ethnicity', p.ethnicity) });
    });
    return { add: add, remove: remove, carried: carried };
  }

  // **A tag Normalize Parent Tags' Prune would take straight off is not proposed** (the user, 2026-10-31): a Black woman's
  // 👫🌎⚫♀BF is under 👫🌎⚫Black, so the audit and Prune would undo each other. Its own planner decides, over what the
  // performer would then carry, so its exclusions count (a ✨ tag stays beside its child) and a performer it leaves alone
  // is proposed everything. Takes them out of `a.add`, and says how many; with no such plugin nothing is pruned.
  // **A carried tag above the performer's own (`under`) goes only where pruning is on** (the user, 2026-10-31): it stays
  // listed only where Performers are set to Prune and the planner would take it off, as Apply's lease stands that mode down.
  function dropPruned(p, a, planner) {
    var isUnder = function (x) { return x.under; };
    if (!planner) { a.remove = a.remove.filter(function (x) { return !x.under; }); return 0; }
    if (!a.add.length && !a.remove.some(isUnder)) return 0;
    var after = {};
    (p.tags || []).forEach(function (t) { after[String(t.id)] = true; });
    a.remove.forEach(function (x) { if (!x.under) delete after[x.tag]; });
    a.add.forEach(function (x) { after[x.tag] = true; });
    var tagIds = Object.keys(after);
    var off = planner.excludes({ tagIds: tagIds }) ? [] : planner.plan({ mode: 'prune', tagIds: tagIds }).remove, was = a.add.length;
    a.remove = a.remove.filter(function (x) { return !x.under || (planner.autoMode === 'prune' && off.indexOf(x.tag) !== -1); });
    a.add = a.add.filter(function (x) { return off.indexOf(x.tag) === -1; });
    return was - a.add.length;
  }

  // The tags a performer's field names, by name then alias, as a map of their ids: the Keep field's, never erroneous on it; the
  // Keep Off field's, never missing. `unknown(name, field)` hears a name no tag has.
  function keptIn(p, field, all, unknown) {
    var cf = p.custom_fields || {}, ids = {};
    if (!field || !hasOwn(cf, field)) return ids;
    keptNames(cf[field]).forEach(function (kn) {
      var l = String(kn).toLowerCase(), t = all.ix.byLower[l] || all.ix.byAlias[l];
      if (t) ids[String(t.id)] = true;
      else if (unknown) unknown(kn, field);
    });
    return ids;
  }

  // One performer's audit as the dialog lists it: what its Keep field names never called erroneous, what its Keep Off field names
  // never called missing, Normalize Parent Tags' Prune heeded. `{ a, kept, keptOff, pruned, above, reviews }`. The page button asks
  // it too, to count the lines the dialog would tick.
  // `reviews`: each keep, `{ tag, off, stale, why, from }` - `why` and `from` of the line it holds, where the rules still make one; stale with
  // nothing left to keep, a kept tag no longer on the performer or a kept-off tag now on it (the user, 2026-11-21).
  // `a.note`: each tag the rules call for that is there with no reason, or with one of this plugin's own saying another value
  // (`was`) - `{ tag, rule, why, from, auto, was }`, a tag once (the user, 2026-11-29: "Should be added where missing", "Listed in the
  // audit as lines of their own to tick"). A note a person wrote is a reason: no line.
  function auditOne(p, all, R, unknown) {
    var a = audit(p, R), keep = keptIn(p, all.st.e2KeepField, all, unknown), off = keptIn(p, all.st.e4KeepOffField, all, unknown);
    var have = {}, reviews = [];
    (p.tags || []).forEach(function (t) { have[String(t.id)] = true; });
    var review = function (ids, isOff, lines) {
      Object.keys(ids).forEach(function (id) {
        var hit = lines.filter(function (x) { return x.tag === id; })[0];
        reviews.push({ tag: id, off: isOff, stale: isOff ? !!have[id] : !have[id], why: hit ? hit.why : '', from: hit ? hit.from : '' });
      });
    };
    var notes = null, seen = {};
    a.note = [];
    a.carried.forEach(function (x) {
      if (seen[x.tag]) return;
      seen[x.tag] = true;
      notes = notes || C.notesOf((p.custom_fields || {})[NAMES.notes]).list;
      var key = C.noteKey('tag', x.tag), n = notes.filter(function (y) { return y.key === key; })[0], auto = madeReason(AUTO_HEAD, x.from);
      if (auto && (!n || (AUTO_RE.test(n.note) && n.note !== auto))) a.note.push({ tag: x.tag, rule: x.rule, why: x.why, from: x.from, auto: auto, was: n ? n.note : '' });
    });
    review(keep, false, a.remove);
    review(off, true, a.add);
    var was = a.remove.length, wasAdd = a.add.length;
    a.remove = a.remove.filter(function (x) { return !keep[x.tag]; });
    a.add = a.add.filter(function (x) { return !off[x.tag]; });
    var kept = was - a.remove.length, keptOff = wasAdd - a.add.length;
    var listed = a.remove.length, pruned = dropPruned(p, a, all.prune);
    return { a: a, kept: kept, keptOff: keptOff, pruned: pruned, above: listed - a.remove.length, reviews: reviews };
  }

  // ── Styles ────────────────────────────────────────────────────────────────

  var CSS =
    // The shared dialog chrome, identical to the siblings' (`.tests/style.test.js` pins it).
    '.pat-backdrop{position:fixed;inset:0;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.6);' +
    'z-index:1600;display:flex;align-items:center;justify-content:center;}' +
    '.pat-modal{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:4px;' +
    'width:min(100rem,94vw);max-height:88vh;display:flex;flex-direction:column;}' +
    '.pat-head{padding:.75rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);}' +
    '.pat-title{font-size:var(--gttx-fs-title,1.1rem);font-weight:600;}' +
    '.pat-warn{color:var(--gttx-highlight,#ffc107);margin-top:.35rem;}' +
    '.pat-note{color:var(--gttx-muted,#a7b6c2);margin-top:.35rem;}' +
    '.pat-legend{color:var(--gttx-dim,#a0b0bc);margin-top:.35rem;font-size:var(--gttx-fs-body,.8rem);}' +
    '.pat-progress{padding:.5rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);color:var(--gttx-muted,#a7b6c2);' +
    'white-space:pre-wrap;}' +
    '.pat-log{flex:1 1 auto;overflow:auto;padding:.5rem 1rem;font-family:monospace;font-size:var(--gttx-fs-body,.8rem);' +
    'line-height:1.35;min-height:14rem;}' +
    '.pat-line{white-space:pre-wrap;word-break:break-word;}' +
    '.pat-stale{margin:.5rem 0;padding:.6rem .75rem;border-left:4px solid var(--gttx-error,#ff7373);' +
    'background:rgba(255,115,115,.14);color:var(--gttx-error,#ff7373);font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;' +
    'font-weight:600;}' +
    '.pat-ERROR{color:var(--gttx-error,#ff7373);} .pat-WARN{color:var(--gttx-highlight,#ffc107);} .pat-INFO{color:var(--gttx-muted,#a7b6c2);}' +
    '.pat-ADD{color:var(--gttx-good,#84d68a);} .pat-REMOVE{color:var(--gttx-bad,#ff7b72);} .pat-UNDO{color:var(--gttx-good,#84d68a);} .pat-SKIP{color:var(--gttx-muted,#a7b6c2);}' +
    '.pat-foot{padding:.75rem 1rem;border-top:1px solid var(--gttx-border,#394b59);display:flex;gap:.5rem;' +
    'flex-wrap:wrap;align-items:center;}' +
    '.pat-foot button{margin-right:.5rem;}' +
    '.pat-hidden{display:none !important;}' +
    '.pat-modal.pat-tall{height:88vh;}' +
    '.pat-spacer{flex:1 1 auto;}' +
    '.gttx-tipbox{display:none;position:fixed;left:0;top:0;z-index:2010;' +
    'width:20rem;max-width:90vw;padding:.5rem .65rem;background:var(--gttx-bg,#202b33);color:var(--gttx-fg2,#d6dee4);' +
    'border:1px solid var(--gttx-border-strong,#425a6b);border-radius:3px;font-size:var(--gttx-fs-body,.8rem);line-height:1.45;' +
    'white-space:pre-wrap;pointer-events:none;text-align:left;font-family:inherit;' +
    'box-shadow:0 2px 10px rgba(0,0,0,.55);}' +
    '.gttx-tipbox.gttx-tip-open{display:block;}' +
    '.gttx-tipbox img{display:block;width:100%;max-height:14rem;object-fit:contain;' +
    'margin-bottom:.4rem;border-radius:3px;background:var(--gttx-sunken,#111a20);}' +
    // ── This dialog's own: one heading per performer, one row per change ───
    // A row flows as text with a hanging indent, laid out in whole pixels (the `style` suite).
    '.pat-modal .pat-log{line-height:18px;}' +
    // A line: its box and its button first, each in a column as wide over the list (the button's as `reveal` measures it),
    // then the text - as Tag Harmonizer's and Stash-Box Sync's lines. Each line its own grid, and one out of view not laid out
    // until it scrolls near (`content-visibility`, as Stash-Box Sync's): one grid over tens of thousands of nodes held the page for seconds.
    '.pat-perf,.pat-change{content-visibility:auto;contain-intrinsic-size:auto 20px;}' +
    '.pat-perf{display:grid;grid-template-columns:39px var(--pat-markcol,auto) minmax(12em,1fr);align-items:start;' +
    'font-weight:600;margin:8px 0 2px;color:var(--gttx-fg2,#d6dee4);}' +
    '.pat-perftext{grid-column:3;overflow-wrap:anywhere;}' +
    '.pat-perftext>*{margin-right:8px;}' +
    '.pat-fields{font-weight:400;color:var(--gttx-dim,#a0b0bc);}' +
    '.pat-change{display:grid;grid-template-columns:var(--pat-actcol,auto) var(--pat-keepcol,auto) minmax(12em,1fr);align-items:start;' +
    'padding:1px 4px 1px 20px;margin:0;}' +
    '.pat-change:hover{background:var(--gttx-raised,#3c4f5d);}' +
    '.pat-change input{width:13px;height:13px;margin:0;}' +
    // A line's Reason box, in the line's text: Stash-Box Sync's look, a line high.
    // Room on the right for the arrow of its list (Core's `gttx-suggest-box`): sized to its text, a box that starts filled had its last letters under it.
    '.pat-change input.pat-reason{width:auto;min-width:22em;max-width:100%;height:18px;box-sizing:border-box;field-sizing:content;' +
    'font-size:var(--gttx-fs-small,.75rem);line-height:16px;padding:0 1.4rem 0 4px;vertical-align:top;}' +
    '.pat-reason:disabled{opacity:.3;cursor:not-allowed;}' +
    // As Stash-Box Sync's Reason box and ᝯㄝₓ Annotator's note box: the ground of every box in the dialog, the reason in Core's highlight as it is typed.
    '.pat-change input.pat-reason.text-input,.pat-change input.pat-reason.text-input:focus{background-color:var(--gttx-bg,#202b33);color:var(--gttx-highlight,#ffc107);}' +
    // A line is laid out on its own (`content-visibility`), which cuts what its box draws past it - the top and the bottom of the
    // focus ring, the sides left (the user, 2026-11-22: "some white bracket/side-outline on the box when selected"): not while its box has the focus.
    '.pat-change:focus-within{content-visibility:visible;}' +
    '.pat-action{display:inline-flex;align-items:center;gap:6px;margin:0;white-space:nowrap;}' +
    '.pat-action-keep{grid-column:2;}' +
    '.pat-action-btn{padding:0 6px;font-size:var(--gttx-fs-small,.75rem);line-height:16px;}' +
    '.pat-away{color:var(--gttx-muted,#a7b6c2);}' +
    '.pat-probe{position:absolute;visibility:hidden;}' +
    '.pat-changetext{grid-column:3;overflow-wrap:anywhere;}' +
    '.pat-changetext>*{margin-right:8px;}' +
    '.pat-why{color:var(--gttx-dim,#a0b0bc);}' +
    '.pat-filter{padding:.25rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);display:flex;gap:.35rem 1rem;' +
    'flex-wrap:wrap;align-items:center;font-size:var(--gttx-fs-body,.8rem);}' +
    '.pat-filter-label{color:var(--gttx-muted,#a7b6c2);}' +
    // The Tags strip: each rule's tick and fold, always in full, and the tags of each open rule under them.
    '.pat-tags{padding:.35rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);font-size:var(--gttx-fs-body,.8rem);}' +
    '.pat-tags-top{display:flex;gap:.5rem;align-items:center;margin-bottom:4px;}' +
    '.pat-tags-top button{padding:0 6px;font-size:var(--gttx-fs-small,.75rem);line-height:16px;}' +
    '.pat-tags-find{width:16rem;max-width:60%;}' +
    '.pat-tags-count{color:var(--gttx-muted,#a7b6c2);margin-left:.5rem;}' +
    '.pat-tagrules{display:flex;flex-wrap:wrap;gap:2px 16px;line-height:18px;}' +
    '.pat-tagrule{display:inline-flex;align-items:center;gap:3px;white-space:nowrap;}' +
    '.pat-tagrule input{width:13px;height:13px;margin:0;}' +
    '.pat-tagpanels{max-height:40vh;overflow:auto;line-height:18px;}' +
    '.pat-tagpanel{margin-top:4px;}' +
    '.pat-tagpanel-head{color:var(--gttx-muted,#a7b6c2);margin-right:8px;}' +
    '.pat-chip{display:inline-block;margin:0 10px 0 0;padding:0;cursor:pointer;white-space:nowrap;}' +
    '.pat-chip input{width:13px;height:13px;margin:0 3px 0 0;vertical-align:top;}' +
    '.pat-chip-n{color:var(--gttx-dim,#a0b0bc);margin-left:4px;}' +
    '.pat-filter-type{display:inline-flex;gap:.25rem;align-items:center;margin:0;cursor:pointer;}' +
    '.pat-filter-remember{margin-left:auto;}' +
    '.pat-id{color:var(--gttx-dim,#a0b0bc);}' +
    '.pat-ent{text-decoration:none;}' +
    '.pat-markbtn{grid-column:2;justify-self:start;margin:0 8px 0 0;padding:0 6px;font-size:var(--gttx-fs-small,.75rem);line-height:16px;white-space:nowrap;}' +
    // While reading or writing, Core's busy cursor turns at the end of the progress line.
    '.pat-spin{margin-left:.5em;}' +
    '.pat-MARK{color:var(--gttx-highlight,#ffc107);}' +
    '.pat-map{font-family:inherit;font-size:var(--gttx-fs-strong,.85rem);}' +
    '.pat-map-fold{font-weight:600;padding:2px 0;color:var(--gttx-fg2,#d6dee4);}' +
    '.pat-map-fold>*{margin-right:.4em;}' +
    '.pat-map-count{font-weight:400;color:var(--gttx-dim,#a0b0bc);}' +
    '.pat-map-body{margin:0 0 .35rem 1.25rem;}' +
    '.pat-map-cols{columns:22rem auto;column-gap:2rem;}' +
    '.pat-map-cols3{columns:26rem 3;column-gap:2rem;}' +
    '.pat-map-row{break-inside:avoid;padding:1px 0;}' +
    '.pat-map-row>*{margin-right:.4em;}' +
    '.pat-map-code{color:var(--gttx-dim,#a0b0bc);}' +
    '.pat-map-sub{color:var(--gttx-muted,#a7b6c2);margin-top:.35rem;}' +
    '.pat-map-none{color:var(--gttx-muted,#a7b6c2);}' +
    '.pat-pickfind{margin-top:.5rem;width:min(24rem,80vw);background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);' +
    'border:1px solid var(--gttx-border,#394b59);border-radius:3px;padding:.1rem .35rem;}' +
    '.pat-pickscroll{font-family:inherit;font-size:var(--gttx-fs-strong,.85rem);}' +
    '.pat-pickgroup{font-weight:600;margin:.5rem 0 .15rem;color:var(--gttx-fg2,#d6dee4);}' +
    '.pat-picksub{font-weight:400;color:var(--gttx-muted,#a7b6c2);}' +
    '.pat-picklist{columns:24rem 2;column-gap:2rem;}' +
    '.pat-pickrow{display:flex;align-items:baseline;margin:0;cursor:pointer;break-inside:avoid;}' +
    '.pat-pickrow input{margin:0 .4rem 0 0;flex:none;}.pat-pickflag{flex:none;width:1.6em;}.pat-picktext{flex:1 1 auto;min-width:0;}' +
    '.pat-pickcode{color:var(--gttx-dim,#a0b0bc);}' +
    '.pat-ent:hover{text-decoration:underline;}' +
    // ── The world map: a view of Pick Countries and the Country Map, filling what the list would ─
    '.pat-views{display:flex;gap:4px;margin-top:.35rem;}' +
    '.pat-mapholder{flex:1 1 auto;min-height:14rem;display:flex;flex-direction:column;padding:.5rem 1rem;}' +
    '.pat-worldstage{position:relative;flex:1 1 auto;min-height:0;}' +
    '.pat-worldstage svg{position:absolute;top:0;left:0;width:100%;height:100%;cursor:grab;}' +
    // At the whole map there is nowhere to drag it, so no hand (the user, 2026-10-31).
    '.pat-worldstage.pat-whole svg{cursor:default;}' +
    '.pat-worldstage path,.pat-worldstage circle{vector-effect:non-scaling-stroke;stroke:var(--gttx-bg,#202b33);stroke-width:.5px;}' +
    '.pat-worldstage circle{stroke:var(--gttx-fg,#f5f8fa);}' +
    // The arrow over a place, whose tip is the exact point pressed; the hand only over open sea (the user, 2026-10-31).
    '.pat-worldstage [data-code],.pat-worldstage path[data-name]{outline:none;cursor:default;}' +
    '.pat-worldstage.pat-dragging svg,.pat-worldstage.pat-dragging [data-code],.pat-worldstage.pat-dragging path[data-name]{cursor:grabbing;}' +
    // A small island's outline is its own color, not the border's, which ate an island a few pixels across (the user, 2026-10-31).
    '.pat-worldstage path[data-isle]{stroke:var(--pat-isle,#8a949c);stroke-width:1px;}' +
    '.pat-worldstage .pat-w-free[data-isle]{stroke:#8a949c;}.pat-worldstage .pat-w-other[data-isle]{stroke:#56636d;}' +
    '.pat-worldstage .pat-w-on[data-isle]{stroke:var(--gttx-accent,#7cc4ff);}.pat-worldstage .pat-w-none[data-isle]{stroke:#8a949c;}' +
    '.pat-worldstage .pat-worldhit{fill:transparent;stroke:none;pointer-events:all;}' +
    '.pat-worldstage path[data-name]{fill:var(--gttx-sunken,#111a20);}' +
    '.pat-w-free{fill:#8a949c;}.pat-w-other{fill:#56636d;}.pat-w-on{fill:var(--gttx-accent,#7cc4ff);}.pat-w-none{fill:#2f3b44;stroke:#8a949c;stroke-dasharray:3 2;}' +
    '.pat-w-dim{opacity:.2;}' +
    // Performer Count's black, outlined: the sea is nearly as dark.
    '.pat-worldstage [data-code].pat-w-zero{fill:#000;stroke:#56636d;}' +
    '.pat-worldswitch{margin-left:12px;font-size:var(--gttx-fs-body,.8rem);align-self:center;}' +
    '.pat-worldscale{position:relative;display:inline-block;width:16rem;height:.7rem;margin:0 1.4rem 1.15rem .6rem;border-radius:2px;}' +
    // None: a rectangle joined to the bar's left end, its top and height the bar's own, so its 0 hangs level with the 1.
    '.pat-worldzero{position:absolute;right:100%;top:0;width:2rem;height:100%;border-radius:2px 0 0 2px;}' +
    '.pat-worldscale.pat-haszero{margin-left:2.6rem;border-radius:0 2px 2px 0;}' +
    '.pat-worldtick{position:absolute;top:100%;transform:translateX(-50%);padding-top:2px;font-size:var(--gttx-fs-small,.75rem);line-height:1.2;white-space:nowrap;}' +
    '.pat-worldtick::before{content:"";position:absolute;left:50%;top:-2px;height:4px;border-left:1px solid var(--gttx-fg2,#d6dee4);}' +
    '.pat-countstate{margin-left:8px;font-size:var(--gttx-fs-body,.8rem);color:var(--gttx-dim,#a0b0bc);align-self:center;}' +
    '.pat-map-perfs{white-space:nowrap;}' +
    '.pat-map-perfs>i{display:inline-block;width:.7em;height:.7em;margin-right:.25em;border:1px solid #56636d;border-radius:2px;vertical-align:-.05em;}' +
    '.pat-worldstage [data-code].pat-w-hover{stroke:var(--gttx-fg,#f5f8fa);stroke-width:1.5px;}' +
    // A place whose tick changed blinks and fades, on Core's beat: its flash is a box-shadow, which a shape does not draw.
    '.pat-worldstage [data-code].pat-w-changed{animation:pat-w-changed 2.5s linear;}' +
    '@keyframes pat-w-changed{0%,3.8%{stroke:var(--gttx-highlight,#ffc107);stroke-width:2.5px;}3.9%,7.8%{stroke:transparent;}7.9%{stroke:var(--gttx-highlight,#ffc107);stroke-width:2.5px;}}' +
    '.pat-worldbar{display:flex;gap:4px;margin-top:4px;align-items:center;flex-wrap:wrap;}' +
    // The handle stands out from the track: Stash's own `input[type="range"]` rules drew a dark handle on a blue track, and only
    // a selector as specific as this beats them (the user, 2026-10-31).
    'input.pat-worldzoom[type="range"]{width:20rem;max-width:60%;margin:0 8px;cursor:pointer;}' +
    'input.pat-worldzoom[type="range"]::-webkit-slider-runnable-track{height:6px;border:0;border-radius:3px;box-shadow:none;background:var(--gttx-border-strong,#425a6b);}' +
    'input.pat-worldzoom[type="range"]::-moz-range-track{height:6px;border:0;border-radius:3px;box-shadow:none;background:var(--gttx-border-strong,#425a6b);}' +
    'input.pat-worldzoom[type="range"]::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:18px;height:18px;margin-top:-6px;border-radius:50%;' +
    'background:var(--gttx-accent,#7cc4ff);border:2px solid var(--gttx-fg,#f5f8fa);box-shadow:0 0 0 1px rgba(0,0,0,.5);cursor:grab;}' +
    'input.pat-worldzoom[type="range"]::-moz-range-thumb{width:14px;height:14px;border-radius:50%;' +
    'background:var(--gttx-accent,#7cc4ff);border:2px solid var(--gttx-fg,#f5f8fa);box-shadow:0 0 0 1px rgba(0,0,0,.5);cursor:grab;}' +
    '.pat-worldend{font-size:var(--gttx-fs-body,.8rem);color:var(--gttx-fg2,#d6dee4);}' +
    '.pat-worldinfo{margin-top:4px;line-height:1.5;min-height:3em;color:var(--gttx-fg2,#d6dee4);font-size:var(--gttx-fs-strong,.85rem);}' +
    '.pat-worldkey{display:inline-flex;align-items:center;gap:4px;margin:0 12px 0 0;font-size:var(--gttx-fs-body,.8rem);color:var(--gttx-fg2,#d6dee4);}' +
    '.pat-worldswatch{width:12px;height:12px;display:inline-block;border:1px solid var(--gttx-border-strong,#425a6b);}' +
    // ── The settings page: the shared description rules ───────────────────
    '.pat-own-group .sub-heading{white-space:pre-wrap;}' +
    '.pat-own-group .sub-heading .pat-p{margin:0 0 .35em;}' +
    '.pat-own-group .sub-heading .pat-p:last-child{margin-bottom:0;}' +
    '.pat-desc-collapsed .pat-p:not(:first-child){display:none;}' +
    '.pat-desc-toggle{display:block;margin-top:.25rem;padding:0;border:0;' +
    'background:none;color:var(--gttx-accent,#7cc4ff);font-size:var(--gttx-fs-body,.8rem);cursor:pointer;' +
    'text-decoration:underline;}' +
    // The performer page's count of changes waiting, as Scene Variants' tab badge.
    '.pat-page-count{margin-left:.4em;background:var(--gttx-highlight,#ffc107);color:#000;vertical-align:text-top;}';

  function injectStyle() { C.styleOnce(STYLE_ID, CSS); }

  // ── Reading what the rules need ───────────────────────────────────────────
  //
  // The settings, every tag, every performer: renames followed and written back first, so the
  // dialog lists against the boxes as they read now. `say(kind, text)` hears each follow.
  var PERF_SEL = 'id name disambiguation gender ethnicity country height_cm eye_color circumcised custom_fields tags { id } stash_ids { endpoint stash_id }';
  // `onlyId`: that performer alone (the performer page's Auto-Tag); a custom field renamed is then left for the full audit to
  // follow, which reads every performer to tell a rename from a field this one lacks.
  // `dry`: a renamed tag followed for this read alone, the settings not written - the page button's look before any click.
  function readAll(say, onlyId, dry) {
    return loadSettings(true).then(function (st) {
      return gqlRequest('query PATRead' + (onlyId ? '($ids: [ID!])' : '') + ' { findTags(filter: { per_page: -1 }) { tags { id name aliases custom_fields parents { id } } } ' +
        'findPerformers(' + (onlyId ? 'ids: $ids, ' : '') + 'filter: { per_page: -1, sort: "name", direction: ASC }) { performers { ' + PERF_SEL + ' } } }',
      onlyId ? { ids: [String(onlyId)] } : null)
        .then(function (d) {
          var tags = ((d || {}).findTags || {}).tags || [], ix = tagIndex(tags);
          var performers = ((d || {}).findPerformers || {}).performers || [];
          return follow(st, ix, onlyId ? null : performers, say, dry).then(function (st2) {
            return prunePlanner().then(function (planner) {
              return { st: st2, ix: ix, performers: performers, ids: resolveAll(st2, ix).ids, countries: countryTags(tags), parents: parentsOf(tags), prune: planner };
            });
          });
        });
    });
  }
  // Normalize Parent Tags' planner for a performer, where it is loaded. One it cannot give rejects: the audit stops on that
  // (the user, 2026-10-31), as its list would hold every tag Prune would take off, ticked.
  function prunePlanner() {
    var api = (coop().api || {}).NormalizeParentTags;
    if (!api || !api.prepare) return Promise.resolve(null);
    return api.prepare({ entityType: 'performers' }).then(null, function (e) {
      throw new Error('Normalize Parent Tags could not say what its Prune would take off: ' + (e && e.message ? e.message : String(e)));
    });
  }

  // Renamed tags and a renamed custom field, followed into the settings and written in one save.
  function follow(st, ix, performers, say, dry) {
    var res = resolveAll(st, ix), patch = res.patch, k;
    res.lines.forEach(function (l) { say('INFO', 'A setting follows its tag: ' + l + '.'); });
    res.notes.forEach(function (l) { say('INFO', l); });
    if (performers) {
      FIELD_FOLLOW.forEach(function (F) {
        var field = st[F.key];
        if (!field) return;
        var print = fieldPrintOf(field, performers), kept = jsonOf(st[F.print]);
        if (print) {
          if (JSON.stringify(print) !== JSON.stringify(kept)) patch[F.print] = JSON.stringify(print);
        } else if (kept.field === field) {
          var ren = renamedField(kept, field, performers);
          if (ren.to) {
            patch[F.key] = ren.to;
            var moved = fieldPrintOf(ren.to, performers);
            patch[F.print] = moved ? JSON.stringify(moved) : '';
            // A guess from the values: a field taken off and another put on with the same values reads the same.
            say('WARN', 'A setting follows its custom field: "' + field + '" → "' + ren.to + '" - no performer holds "' + field +
              '" any more, and "' + ren.to + '" is new on every one that did, with the same values. If it is not the same field, set ' +
              F.row + ' back.');
          } else {
            // Said once: the print goes, so the next scan has nothing to look for - the field may
            // simply have been taken off every performer.
            patch[F.print] = '';
            say('WARN', 'No performer holds the custom field "' + field + '" any more, and no rename of it could be told (' +
              ren.why + '). If it was renamed, set its new name in ' + F.row + '.');
          }
        }
      });
    }
    if (!Object.keys(patch).length) return Promise.resolve(st);
    if (dry) return Promise.resolve(Object.assign({}, st, patch));
    // Named `…State`, so Undo History does not record it: undoing a follow would only point the box
    // back at a name no tag has any more.
    return C.writePluginSettings(PLUGIN_ID, patch, 'PATFollowState').then(function () {
      for (k in patch) if (hasOwn(patch, k)) st[k] = patch[k];
      _stored = st;
      return st;
    }, function (e) {
      say('WARN', 'The renames could not be written to the settings, so they hold only for this list: ' +
        (e && e.message ? e.message : String(e)));
      for (k in patch) if (hasOwn(patch, k)) st[k] = patch[k];
      return st;
    });
  }

  // ── The task ──────────────────────────────────────────────────────────────
  //
  // Handled here, never by the server: a capture-phase click on our own task button opens the
  // dialog and stops Stash queueing a job that has no `exec` behind it.
  var TASK_NAME = 'Audit Performer Tags...';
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

  // `hide`: unticked to start, as Stash-Box Sync's Reviewed. A review's line shows by its own box alone, never by the Tags strip.
  var KINDS = [{ k: 'add', label: 'Missing' }, { k: 'remove', label: 'Erroneous' },
    { k: 'stale', label: 'Stale Reviews', tip: '# Turn off to hide the stale reviews\nA keep with nothing left to keep: a tag kept that is no longer on its performer, ' +
      'or a tag kept off that is now on it. **Drop Stale Review** takes it off its field, ticked to start.' },
    { k: 'reviewed', label: 'Reviewed', hide: true, tip: '# Turn on to list the tags kept and kept off\nThe lines left out because a performer\'s Keep or Keep Off field names ' +
      'their tag, each with its reason: **Update Review** writes the reason again, **Drop Review** lists the line again.' },
    { k: 'note', label: 'Reason Missing', hide: true, tip: '# Turn on to list the tags with no reason written\nA tag the rules call for that is on its performer with no annotation ' +
      'saying why - added before reasons were written, by hand, or in the Edit form - or with one of this plugin\'s own saying another value. **Add Reason** writes it, ticked to start.' }];
  // A line shown by its own box in Show alone, never by the Tags strip nor by Show All Actions: a review's, and a reason missing.
  function ownBox(f) { return !!f.review || f.kind === 'note'; }
  var TAG_RULES = [{ k: 'gender', label: 'Gender' }, { k: 'race', label: 'Ethnicity' }, { k: 'origin', label: 'Origin' }, { k: 'height', label: 'Height' },
    { k: 'eye', label: 'Eye Color' }, { k: 'flag', label: 'Checked, Never Added' }, { k: 'circ', label: 'Circumcised' }, { k: 'op', label: 'Surgery' }];
  var VIEW_KEY = 'pat-audit-view';
  // What this browser kept, as a map or nothing: anything else would throw at the first write to it, in strict mode.
  function storedBag(x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; }
  function auditView() {
    var v = null;
    try { v = JSON.parse(window.localStorage.getItem(VIEW_KEY)); } catch (e) { /* none kept */ }
    // Kept only with its tick: a view saved without one hides nothing.
    v = v && v.remember === true ? v : {};
    return { remember: v.remember === true, kinds: storedBag(v.kinds), tags: storedBag(v.tags), open: storedBag(v.open), all: v.all !== false };
  }

  var _active = null;
  // `only`: { id, name } - the audit of that performer alone, from its page's Performer Auto-Tag... button.
  function startRun(only) {
    if (_active) return;
    _active = new Run(only && only.id ? only : null);
    _active.begin();
  }

  function Run(only) {
    this.only = only || null;
    this.found = [];          // { kind, p, c, box, row } per change listed, in list order
    this.runs = [];           // Undo History runs this dialog recorded, oldest first
    this.logText = [];
    this.logDropped = 0;
    this.state = 'idle';      // 'scanning', 'listing', 'applying', 'undoing'
    this.stopping = false;
    this.stale = false;
    this.alive = true;
    // The kinds the Show strip hides, the tags the Tags strip hides, its open folds and Show All Actions: kept in this browser
    // only with Remember Choices ticked.
    var view = auditView();
    this.remember = view.remember;
    this.allActions = view.all;
    this.off = view.kinds;
    if (this.off.reviewed === undefined) this.off.reviewed = true;   // hidden until ticked; a kept view says which, true or false
    if (this.off.note === undefined) this.off.note = true;
    this.reasons = {};        // the reasons read on the performers or written here, offered in every Reason box
    this.hidden = view.tags;
    this.openRules = view.open;
    this.countText = {};      // what each filter box's numbers last read, so a redraw with the same ones does not flash
    this.tagIx = null;        // the Tags strip's rules and chips, for what is listed now
    this.heads = [];          // each performer's heading in the list
    this.names = {};          // tag id → name, from the last read
    this.marks = [];          // { kind, p, btn, label, doneLabel, done } per Skip This Performer drawn
    this.build();
  }

  Run.prototype.build = function () {
    injectStyle();
    var self = this;
    this.backdrop = el('div', 'pat-backdrop');
    this.modal = el('div', 'pat-modal pat-tall');
    this.backdrop.appendChild(this.modal);

    var head = el('div', 'pat-head');
    var foldTitle = head.appendChild(el('div', 'pat-title', PLUGIN_SHORT_NAME + ' - ' + TASK_NAME.replace(/\.\.\.$/, '') + (this.only ? ': "' + this.only.name + '" alone' : '')));
    this.staleEl = el('div', 'pat-stale pat-hidden', '');
    head.appendChild(this.staleEl);
    head.appendChild(el('div', 'pat-warn', 'Backing up your database before proceeding is strongly recommended. ' +
      'Every change is recorded in ᝯㄝₓ Core\'s Undo History.'));
    var foldPart1 = head.appendChild(el('div', 'pat-legend', 'Missing: a tag a performer\'s gender, ethnicity, country, height, eye color, circumcised ' +
      'or surgery field implies and it lacks - ticked. Erroneous: a tag those fields contradict - unticked, since the field ' +
      'may be the wrong side; fix that on the performer\'s page instead, or tick Keep Tag on a tag set by hand ' +
      'on purpose. Keep Off on a missing line declines its tag there for good. Either takes a reason, kept as an annotation on the performer; ' +
      'Reviewed, in Show, lists what is kept. A tag above the performer\'s own origin tag contradicts nothing: it is listed, ticked, only where Normalize Parent Tags ' +
      'prunes performers. Skip This Performer leaves a performer out of every audit. A field left empty adds nothing and checks nothing. The ' +
      'tags are set on this plugin\'s settings.'));
    // The description folded under the title (Core's `foldDesc`; the user, 2026-11-11: "Can you do that on all busy task dialogs?").
    C.foldDesc(foldTitle, [foldPart1], 'pat', function () { return !!auditView().remember; });
    this.modal.appendChild(head);

    this.progressRow = this.modal.appendChild(el('div', 'pat-progress'));
    this.progressEl = this.progressRow.appendChild(el('span', null, 'Reading performers…'));
    this.filterEl = el('div', 'pat-filter pat-hidden');
    this.modal.appendChild(this.filterEl);
    this.tagsEl = el('div', 'pat-tags pat-hidden');
    this.modal.appendChild(this.tagsEl);
    this.listEl = el('div', 'pat-log');
    this.modal.appendChild(this.listEl);
    this.awayEl = el('div', 'pat-log pat-away pat-hidden', 'The list is put away while this writes, which makes it several times faster. It comes back when this ends, or when you press Stop.');
    this.modal.appendChild(this.awayEl);

    var foot = el('div', 'pat-foot');
    this.applyBtn = button('Apply²', 'pat-apply');
    paintButton(this.applyBtn, PLUGIN_BTN_VARIANT);
    this.undoBtn = button('Undo', 'pat-undo pat-hidden');
    paintButton(this.undoBtn, PLUGIN_BTN_VARIANT);
    this.undoBtn.title = '# Put back every performer\'s tags and fields this dialog changed\n' +
      'Newest first, from Undo History.\n' +
      '---\n' +
      'The undo is recorded there too.';
    this.stopBtn = button('Stop', 'pat-stop pat-hidden');
    this.stopBtn.title = '# Stop after the performer in flight\nWhat is written so far stays, and **Undo** still reaches it.';
    this.copyBtn = button('Copy Log', 'pat-copy');
    this.copyBtn.title = '# Copy the counters, the list and every message as plain text';
    this.saveLogBtn = button('Save Log', 'pat-savelog');
    this.saveLogBtn.title = '# Download what **Copy Log** copies as a text file named by the date and time\nA long log ' +
      'may be too large to paste, and a file can be kept with the backup.';
    this.rescanBtn = button('Rescan', 'pat-rescan');
    this.closeBtn = button('Close', 'pat-close');
    this.closeBtn.title = 'Close the dialog. Undo History keeps what was changed.';
    this.unselAllBtn = button('Unselect All', 'pat-unselall');
    this.unselAllBtn.title = '# Untick every change shown\n**Keep Tag**, **Keep Off** and the reviews too.';
    this.selAllBtn = button('Select All', 'pat-selall');
    this.selAllBtn.title = '# Tick **Add Tag** and **Remove Tag** on every line shown, erroneous ones too\n' +
      'A line the filters hide is left alone, a line with **Keep Tag** or **Keep Off** ticked stays kept, and a review is never ticked by it.\n' +
      '---\n' +
      'Nothing is written until **Apply²** is pressed twice.';

    this.applyBtn.addEventListener('click', function () { self.pressApply(); });
    this.undoBtn.addEventListener('click', function () { self.pressUndo(); });
    this.stopBtn.addEventListener('click', function () {
      if ((self.state !== 'applying' && self.state !== 'undoing') || self.stopping) return;
      self.stopping = true;
      self.msg('INFO', 'Stopping after the performer in flight.');
      self.sync();
    });
    this.copyBtn.addEventListener('click', function () { self.copyLog(); });
    this.saveLogBtn.addEventListener('click', function () { saveLogFile('performer-auto-tag', self.logLines()); });
    this.rescanBtn.addEventListener('click', function () { self.scan(); });
    this.closeBtn.addEventListener('click', function () { self.close(); });
    this.unselAllBtn.addEventListener('click', function () { self.tickAll(false); });
    this.selAllBtn.addEventListener('click', function () { self.tickAll(true); });
    // The footer's one order (`.docs/decisions/dialog-chrome.md`; the user, 2026-11-23, the UI audit's A4): the write, the
    // way out, Stop, Undo, Rescan, Copy Log, Save Log, the dialog's own extras, then the selection pair at the right.
    [this.applyBtn, this.closeBtn, this.stopBtn, this.undoBtn, this.rescanBtn, this.copyBtn, this.saveLogBtn]
      .forEach(function (b) { foot.appendChild(b); });
    foot.appendChild(el('div', 'pat-spacer'));
    foot.appendChild(this.unselAllBtn);
    foot.appendChild(this.selAllBtn);
    this.modal.appendChild(foot);

    C.wireEscape(this, 'pat');
    document.body.appendChild(this.backdrop);
  };

  Run.prototype.show = function (node, visible) {
    node.className = node.className.replace(/\s*pat-hidden/g, '') + (visible ? '' : ' pat-hidden');
  };
  // The time left at the pace so far, worded as De-Spicer and Stash-Box Sync word it.
  function aboutLeft(ms) {
    if (!(ms >= 0) || !isFinite(ms)) return '';
    var s = Math.round(ms / 1000);
    return s >= 90 ? 'about ' + Math.round(s / 60) + ' min left' : s >= 10 ? 'about ' + Math.round(s / 10) * 10 + ' s left' : 'a few seconds left';
  }

  Run.prototype.begin = function () {
    this.checkVersion();
    this.scan();
  };

  Run.prototype.checkVersion = function () {
    var self = this;
    C.installedVersion(PLUGIN_ID, 'PATPluginVersion').then(function (installed) {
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

  Run.prototype.scan = function () {
    if (this.state === 'applying' || this.state === 'undoing' || this.state === 'scanning' || this.state === 'marking') return;
    var self = this;
    this.disarm();
    this.state = 'scanning';
    this.stayPut = false;
    this.found = [];
    this.clearList();
    this.tagIx = null;
    this.drawTags();
    this.drawFilter();
    this.progressEl.textContent = 'Reading performers…';
    this.sync();
    readAll(function (kind, text) { if (self.alive) self.msg(kind, text); }, this.only && this.only.id).then(function (all) {
      if (!self.alive) return;
      if (_rowsMoveNote) { self.msg('WARN', _rowsMoveNote); _rowsMoveNote = ''; }
      try { self.list(all); } catch (e) { self.listFailed(e); }
    }, function (e) {
      if (!self.alive) return;
      self.state = 'listing';
      self.progressEl.textContent = 'Nothing is listed: the performers could not be read. Rescan to try again.';
      self.msg('ERROR', 'Reading the performers failed, so nothing is listed: ' + (e && e.message ? e.message : String(e)));
      self.sync();
    });
  };

  // A slip while listing is said, and the dialog stays usable: it would otherwise turn its cursor for good, with Rescan held.
  Run.prototype.listFailed = function (e) {
    this.state = 'listing';
    this.show(this.listEl, true);
    this.progressEl.textContent = 'The list could not be finished. Rescan to try again.';
    this.msg('ERROR', 'Listing the performers stopped: ' + (e && e.message ? e.message : String(e)));
    this.sync();
  };

  var SLICE_MS = 40;   // of work at a time before the page gets a turn
  Run.prototype.list = function (all) {
    var self = this, R = rulesOf(all.st, all.ids, all.countries, all.parents);
    this.rules = R;
    this.names = {};
    this.aliases = {};
    Object.keys(all.ix.byId).forEach(function (id) { self.names[id] = all.ix.byId[id].name; self.aliases[id] = all.ix.byId[id].aliases || []; });
    // A box naming no tag is said once.
    var unnamed = [], bodyNow = bodyOn(all.st);
    Object.keys(all.ids).forEach(function (k) { var sec = sectionOfKey(k); if (!all.ids[k] && (!sec || bodyNow[sec])) unnamed.push(k); });
    if (unnamed.length) {
      this.msg('WARN', plural(unnamed.length, 'setting names', 'settings name') + ' no tag, by its name or an alias, so ' +
        (unnamed.length === 1 ? 'its rule adds and checks' : 'their rules add and check') + ' nothing: ' +
        unnamed.map(function (k) { return '"' + tagOfBox(k, all.st) + '"'; }).join(', ') + '.');
    }
    (all.countries.notes || []).forEach(function (t) { self.msg('WARN', t); });
    if (all.st.oldChanged) {
      this.msg('WARN', 'Settings in the layout from before the gender, ethnicity and body rows have changed since they were moved into rows - an ' +
        'older export imported, or a Save in an older copy of this plugin. They are not read: set what you need in the rows.');
    }
    // A country nothing names at all - one an exception naming no tag claims was warned of above.
    var codes = {}, eyes = {}, adds = 0, removes = 0, perfs = 0, noteN = 0;
    // The two performer fields: one holding the Ignore field is not audited; a tag its Keep field
    // names is never listed erroneous on it. A name no tag has is said once.
    var ignoreF = all.st.e1IgnoreField, keepF = all.st.e2KeepField, offF = all.st.e4KeepOffField, ignored = 0, keptN = 0, offN = 0, staleN = 0, prunedN = 0, aboveN = 0, unknown = {};
    // A country's count and its first few performers, so a warning says who.
    function holders(list) {
      return list.length + ': ' + list.slice(0, 5).map(function (x) { return x.name + ' [' + x.id + ']'; }).join(', ') +
        (list.length > 5 ? ' and ' + (list.length - 5) + ' more' : '');
    }
    this.ix = all.ix;
    this.st = all.st;
    function one(p) {
      var c = String(p.country || '').toUpperCase();
      if (c && !hasOwn(R.origin, c) && !hasOwn(R.listed, c)) (codes[c] = codes[c] || []).push(p);
      var cf = p.custom_fields || {};
      if (ignoreF && hasOwn(cf, ignoreF)) { ignored++; return; }
      // An eye color no row names, under its first spelling.
      var eye = eyeOf(p);
      if (R.on.eye && eye && !hasOwn(R.eyes, eye)) (eyes[eye] = eyes[eye] || { said: trim(p.eye_color), list: [] }).list.push(p);
      var r = auditOne(p, all, R, function (kn, field) { var u = unknown[field] = unknown[field] || {}; (u[kn] = u[kn] || []).push(p.name); }), a = r.a;
      keptN += r.kept;
      offN += r.keptOff;
      staleN += r.reviews.filter(function (x) { return x.stale; }).length;
      prunedN += r.pruned;
      aboveN += r.above;
      noteN += a.note.length;
      if (!a.add.length && !a.remove.length && !r.reviews.length && !a.note.length) return;
      if (a.add.length || a.remove.length) perfs++;
      adds += a.add.length;
      removes += a.remove.length;
      self.addPerformer(p, a, r.reviews);
    }
    function done() {
      if (ignored) self.msg('INFO', plural(ignored, 'performer') + ' left out: ' + (ignored === 1 ? 'it holds' : 'they hold') + ' "' + ignoreF + '".');
      if (keptN) self.msg('INFO', plural(keptN, 'erroneous tag') + ' not listed: named in "' + keepF + '" on ' + (keptN === 1 ? 'its performer' : 'their performers') + '. Reviewed, in Show, lists ' + (keptN === 1 ? 'it' : 'them') + '.');
      if (offN) self.msg('INFO', plural(offN, 'missing tag') + ' not listed: named in "' + offF + '" on ' + (offN === 1 ? 'its performer' : 'their performers') + '. Reviewed, in Show, lists ' + (offN === 1 ? 'it' : 'them') + '.');
      if (adds && !(coop().api || {}).NormalizeParentTags) {
        self.msg('INFO', 'Normalize Parent Tags is not loaded, so nothing is pruned: a tag is listed beside the tag under it - a region\'s beside its country\'s, an ethnicity\'s beside its gender tag. Region Tags Only Without a Country Tag, in Origin Tags, leaves out the first.');
      }
      if (prunedN) self.msg('INFO', plural(prunedN, 'missing tag') + ' not listed: a tag under ' + (prunedN === 1 ? 'it is' : 'each is') + ' on the performer, or listed for it, so Normalize Parent Tags\' Prune would take ' + (prunedN === 1 ? 'it' : 'them') + ' straight off.');
      if (aboveN) self.msg('INFO', plural(aboveN, 'origin tag') + ' not listed: ' + (aboveN === 1 ? 'it is' : 'each is') + ' above the performer\'s own tag in the tree, and Normalize Parent Tags is not set to prune ' + (aboveN === 1 ? 'it' : 'them') + ' from performers.');
      [keepF, offF].forEach(function (field) {
        var u = unknown[field] || {};
        Object.keys(u).sort().forEach(function (kn) {
          self.msg('WARN', 'No tag has the name or alias "' + kn + '" that "' + field + '" names on ' + u[kn].map(function (x) { return '"' + x + '"'; }).join(', ') + ', so it keeps nothing.');
        });
      });
      // A value that is no two-letter country code - "UNITED STATES OF AMERICA", or a grouping like EU - is
      // said apart: Stash's country field holds a code, and no rule can read the rest.
      var dn = null;
      try { dn = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) { dn = null; }
      var notCodes = Object.keys(codes).filter(function (c) { return !isCountryCode(c, dn); }).sort();
      if (notCodes.length) {
        self.msg('WARN', plural(notCodes.reduce(function (sum, c) { return sum + codes[c].length; }, 0), 'performer has', 'performers have') +
          ' a country that is no two-letter country code: ' + notCodes.map(function (c) { return '"' + c + '" (' + holders(codes[c]) + ')'; }).join(', ') +
          '. Set it on the performer\'s page.');
      }
      var stray = Object.keys(codes).filter(function (c) { return notCodes.indexOf(c) === -1; }).sort();
      if (stray.length) {
        self.msg('INFO', 'No country tag, region or exception names ' + plural(stray.length, 'country', 'countries') + ' set on performers, ' +
          'so their origin is not checked: ' + stray.map(function (c) { return c + ' (' + holders(codes[c]) + ')'; }).join(', ') + '. Add the code to a ' +
          'region in Origin Tags, or make its country tag - ᝯㄝₓ Tag Harmonizer\'s Missing Country Tag does.');
      }
      var strayEyes = Object.keys(eyes).sort();
      if (strayEyes.length) {
        self.msg('INFO', 'No Eye Color row names ' + plural(strayEyes.length, 'eye color') + ' set on performers, so ' +
          (strayEyes.length === 1 ? 'it is' : 'they are') + ' not checked: ' +
          strayEyes.map(function (w) { return '"' + eyes[w].said + '" (' + holders(eyes[w].list) + ')'; }).join(', ') +
          '. Add the word to a row in Body Tags.');
      }
      self.indexTags();
      self.drawTags();
      self.drawFilter();
      self.state = 'listing';
      self.progressEl.textContent = (perfs ? plural(adds, 'missing tag') + ' and ' + plural(removes, 'erroneous tag') + ' on ' +
        plural(perfs, 'performer') + ', of ' + all.performers.length + ' read' : 'Every performer\'s tags agree with its fields: ' +
        all.performers.length + ' read') + '.' + (staleN ? ' ' + plural(staleN, 'stale review') + ' to drop.' : '') +
        (noteN ? ' ' + plural(noteN, 'tag') + ' the rules call for ' + (noteN === 1 ? 'has' : 'have') + ' no reason written: Reason Missing, in Show, lists ' + (noteN === 1 ? 'it' : 'them') + '.' : '');
      self.sync();
    }
    // In slices, so the page stays alive and the busy cursor keeps turning through a large library; the list is drawn hidden,
    // as a layout of it after each slice would cost more than the work.
    var at = 0, total = all.performers.length;
    function reveal() {
      if (!self.alive) return;
      self.show(self.listEl, true);
      self.sizeColumns();
      done();
    }
    this.show(this.listEl, false);
    (function slice() {
      if (!self.alive) return;
      var until = Date.now() + SLICE_MS;
      try {
        do { if (at < total) one(all.performers[at++]); } while (at < total && Date.now() < until);
        if (at < total) {
          self.progressEl.textContent = 'Checking performers: ' + at + ' of ' + total + '…';
          setTimeout(slice, 0);
          return;
        }
        reveal();
      } catch (e) { self.listFailed(e); }
    }());
  };

  // Each box's numbers, n/t (the user, 2026-10-31): t all there are, n what it lists with the other group's ticks as they stand.
  var COUNT_TIP = '\n---\nThe numbers: what it lists with the other filters as they stand, of all there are. **Show All Actions** can show more.\n\nDefault: ((on)).';
  // Show: a switch per kind the list holds. A kind switched off is hidden, and Select All, the
  // count and Apply leave it alone; its ticks wait for it to be shown again.
  Run.prototype.drawFilter = function () {
    var self = this, bar = this.filterEl;
    while (bar.firstChild) bar.removeChild(bar.firstChild);
    var kinds = KINDS.filter(function (k) { return self.found.some(function (f) { return f.kind === k.k; }); });
    this.show(bar, kinds.length > 0);
    if (!kinds.length) { this.applyFilter(); return; }
    bar.appendChild(el('span', 'pat-filter-label', 'Show:'));
    this.kindCounts = {};
    kinds.forEach(function (k) {
      var n = self.found.filter(function (f) { return f.kind === k.k; }).length;
      var box = el('input');
      box.type = 'checkbox';
      box.checked = !self.off[k.k];
      box.addEventListener('change', function () {
        if (!box.checked) self.off[k.k] = true; else if (k.hide) self.off[k.k] = false; else delete self.off[k.k];
        self.saveView();
        self.applyFilter();
      });
      var label = el('label', 'pat-filter-type pat-filter-' + k.k);
      label.title = (k.tip || '# Turn off to hide the ' + k.label.toLowerCase() + ' tags') + '\n' + (k.hide ? 'Off, ' : '') + '**Select All**, the count on **Apply** and ' +
        '**Apply** itself ' + (k.hide ? '' : 'then ') + 'leave them alone, ticked or not, until they are shown again.' + (k.hide ? COUNT_TIP.replace('((on))', '((off))') : COUNT_TIP);
      label.appendChild(box);
      self.kindCounts[k.k] = { node: label.appendChild(self.countNode('kind ' + k.k, null, k.label + ' (' + n + '/' + n + ')')), text: k.label, total: n };
      bar.appendChild(label);
      // COMPAT: a Core with no `filterTick`, where a filter stays a tick (since GTTxCore 6.82.0); remove when the Core floor is 6.82.0.
      if (C.filterTick) C.filterTick(label, box);
    });
    this.strand(bar, 'all', 'Show All Actions on a Shown Tag', this.allActions, '# Show All Actions on a Shown Tag\nTicked: a performer with a line these filters show has all its lines shown, so ' +
      'every action on it is in view, and the filters only choose the performers. **Select All**, the count on **Apply** and **Apply** itself then take those lines too. ' +
      'The numbers on the buttons leave them out; **Showing ... lines** counts them.\n\nUnticked: only the lines the filters pick.\n---\nDefault: ((ticked)).', function (on) {
      self.allActions = on;
      self.saveView();
      self.applyFilter();
    });
    this.strand(bar, 'remember', 'Remember Choices', this.remember, '# Remember Choices\nTick to keep the filters here and in **Tags**, **Show All Actions** and the open rules for the ' +
      'next audit, in this browser. Untick to forget them: the next audit starts with everything shown.\n---\nDefault: ((unticked)).', function (on) {
      self.remember = on;
      if (on) self.saveView();
      else { try { window.localStorage.removeItem(VIEW_KEY); } catch (e) { /* nothing kept to forget */ } }
    });
    this.applyFilter();
  };

  // A box's numbers, drawn already holding what they last read: Core flashes a text that changes, so one filled in after it is drawn
  // rang on every draw, with the same numbers.
  Run.prototype.countNode = function (key, cls, first) {
    var n = el('span', cls, this.countText[key] || first);
    n._patKey = key;
    return n;
  };

  // One more tick on the Show strip.
  Run.prototype.strand = function (bar, k, text, on, tip, change) {
    var label = bar.appendChild(el('label', 'pat-filter-type pat-filter-' + k));
    var box = label.appendChild(el('input'));
    box.type = 'checkbox';
    box.checked = on;
    box.addEventListener('change', function () { change(box.checked); });
    label.appendChild(el('span', null, text));
    label.title = tip;
  };

  // The strips pick a line when the Show strip shows its kind and the Tags strip ticks its tag. Applied here, as `applyFilter`
  // sets which performers hold a line picked: Show All Actions shows the rest of theirs (the user, 2026-10-31).
  // A review's line by its Show box alone: no tag of the Tags strip hides it, and Show All Actions never shows it.
  Run.prototype.picked = function (f) { return !this.off[f.kind] && (ownBox(f) || !this.hidden[f.c.tag]); };
  Run.prototype.shown = function (f) { return this.picked(f) || (!ownBox(f) && this.allActions && !!f.head._patOn); };

  // Only with Remember Choices ticked (the user, 2026-10-31: "a tickbox that says 'Remember Choices' explicitely instead of silently").
  Run.prototype.saveView = function () {
    if (!this.remember) return;
    try {
      window.localStorage.setItem(VIEW_KEY, JSON.stringify({ remember: true, kinds: this.off, tags: this.hidden, open: this.openRules, all: this.allActions }));
    } catch (e) {
      if (!this.viewLost) this.msg('WARN', 'This browser would not keep these choices, so Remember Choices lasts for this dialog alone.');
      this.viewLost = true;
    }
  };

  // A performer's heading shows while the strips pick any of its lines. A first press was for the lines then shown.
  Run.prototype.applyFilter = function () {
    var self = this;
    this.disarm();
    var showing = 0, kindN = {}, tagN = {}, plus = function (o, k) { o[k] = (o[k] || 0) + 1; };
    this.heads.forEach(function (h) { h._patOn = false; });
    this.found.forEach(function (f) { if (self.picked(f)) f.head._patOn = true; });
    this.found.forEach(function (f) {
      var on = self.shown(f);
      f.row.style.display = on ? '' : 'none';
      if (on) showing++;
      // A group's numbers leave its own ticks out, so a box says what ticking it lists.
      if (ownBox(f) || !self.hidden[f.c.tag]) plus(kindN, f.kind);
      if (!ownBox(f) && !self.off[f.kind]) plus(tagN, f.c.rule + ' ' + f.c.tag);
    });
    this.heads.forEach(function (h) { h.style.display = h._patOn ? '' : 'none'; });
    var put = function (node, t) { if (node.textContent !== t) node.textContent = t; self.countText[node._patKey] = t; };
    var write = function (node, text, n, total) { put(node, text + ' (' + n + '/' + total + ')'); };
    Object.keys(this.kindCounts || {}).forEach(function (k) { var c = self.kindCounts[k]; write(c.node, c.text, kindN[k] || 0, c.total); });
    if (this.tagIx && this.tagIx.countEl) {
      this.tagIx.chips.forEach(function (c) {
        var t = self.tagIx.rules.filter(function (r) { return r.k === c.rule; })[0].tags[c.id];
        write(c.count, '', tagN[c.rule + ' ' + c.id] || 0, t.add + t.remove);
      });
      // A rule lists its ticked tags, or, with none ticked, all of them once ticked.
      this.tagIx.rules.forEach(function (r) {
        var ticked = r.ids.filter(function (id) { return !self.hidden[id]; });
        var n = (ticked.length ? ticked : r.ids).reduce(function (sum, id) { return sum + (tagN[r.k + ' ' + id] || 0); }, 0);
        write(r.count, '', n, r.add + r.remove);
      });
    }
    if (this.tagIx && this.tagIx.countEl) put(this.tagIx.countEl, 'Showing ' + showing + ' of ' + plural(this.found.length, 'line') + '.');
    this.sync();
  };

  Run.prototype.clearList = function () {
    this.heads = [];
    this.marks = [];
    this.reasonMarks = {};   // a range starts on a box of this list
    this.keepMarks = {};
    while (this.listEl.firstChild) this.listEl.removeChild(this.listEl.firstChild);
  };

  // The Tags strip's rules, in the order of the settings, each with the tags its lines add or take off, the commonest first.
  // A tag two rules name has a chip under each, one tick between them.
  Run.prototype.indexTags = function () {
    var self = this, byRule = {};
    this.found.forEach(function (f) {
      if (ownBox(f)) return;
      var r = byRule[f.c.rule] = byRule[f.c.rule] || { add: 0, remove: 0, tags: {} };
      var c = r.tags[f.c.tag] = r.tags[f.c.tag] || { add: 0, remove: 0 };
      r[f.kind]++;
      c[f.kind]++;
    });
    var rules = TAG_RULES.filter(function (x) { return byRule[x.k]; }).map(function (x) {
      var r = byRule[x.k];
      return { k: x.k, label: x.label, add: r.add, remove: r.remove, tags: r.tags, ids: Object.keys(r.tags).sort(function (a, b) {
        var d = (r.tags[b].add + r.tags[b].remove) - (r.tags[a].add + r.tags[a].remove);
        return d || String(self.names[a] || a).localeCompare(String(self.names[b] || b));
      }) };
    });
    this.tagIx = { rules: rules, chips: [], query: '', countEl: null };
  };

  function plusMinus(n) {
    return [n.add ? '+' + n.add : '', n.remove ? '−' + n.remove : ''].filter(function (x) { return x; }).join(' ');
  }

  // Every rule's tick and fold in one row, always in full, and under it the chips of each rule open. The find box narrows
  // the chips and opens the rules holding one; All and None act on the chips it leaves.
  Run.prototype.drawTags = function () {
    var self = this, bar = this.tagsEl, T = this.tagIx;
    while (bar.firstChild) bar.removeChild(bar.firstChild);
    this.show(bar, !!T && this.found.length > 0);
    if (!T || !this.found.length) return;
    var top = bar.appendChild(el('div', 'pat-tags-top'));
    top.appendChild(el('span', 'pat-filter-label', 'Tags:'));
    var find = top.appendChild(el('input', 'pat-tags-find form-control form-control-sm'));
    find.type = 'text';
    find.placeholder = 'Find a tag';
    find.title = '# Show only the tags whose name or an alias holds this, in any case, opening the rules that hold one\nIt narrows the ' +
      'chips, not the list: **All On** and **All Off** then act on the chips it shows.';
    // A filter's pair: All On and All Off, apart from the list's Select All and Unselect All.
    [['All On', 'all', true], ['All Off', 'none', false]].forEach(function (w) {
      var b = top.appendChild(button(w[0], 'pat-tags-' + w[1]));
      b.title = '# Turn ' + (w[2] ? 'on' : 'off') + ' every tag, folded away or not\nOr only the ones the find box shows while it holds anything.';
      b.addEventListener('click', function () { self.tickTags(w[2]); });
    });
    T.countEl = top.appendChild(this.countNode('showing', 'pat-tags-count', 'Showing ' + this.found.length + ' of ' + plural(this.found.length, 'line') + '.'));
    T.countEl.title = '# The lines the **Show** and **Tags** filters leave showing\n**Apply** leaves the others alone until they are shown again.\n---\n' +
      '**Remember Choices** keeps these filters and the open rules for the next audit.';
    var rows = bar.appendChild(el('div', 'pat-tagrules'));
    var panels = bar.appendChild(el('div', 'pat-tagpanels'));
    T.rules.forEach(function (r) {
      r.wrap = rows.appendChild(el('span', 'pat-tagrule'));
      r.box = r.wrap.appendChild(el('input'));
      r.box.type = 'checkbox';
      r.box.title = '# Untick to hide every line of ' + r.label + '\n' + plusMinus(r) + ', over ' + plural(r.ids.length, 'tag') + '. Tick to show them all.' + COUNT_TIP.replace('((on))', '((ticked))');
      r.box.addEventListener('change', function () { self.setTags(r.ids, r.box.checked); });
      r.head = r.wrap.appendChild(el('span', 'gttx-fold'));
      r.twisty = r.head.appendChild(el('span', 'gttx-twisty'));
      r.head.appendChild(el('span', null, r.label));
      r.count = r.head.appendChild(self.countNode('rule ' + r.k, 'pat-chip-n', ' (' + (r.add + r.remove) + '/' + (r.add + r.remove) + ')'));
      r.head.addEventListener('click', function () {
        if (T.query) return;
        if (self.openRules[r.k]) delete self.openRules[r.k]; else self.openRules[r.k] = true;
        self.saveView();
        self.foldTags();
      });
      r.panel = panels.appendChild(el('div', 'pat-tagpanel'));
      r.panel.appendChild(el('span', 'pat-tagpanel-head', r.label + ':'));
      r.ids.forEach(function (id) { self.addChip(r, id); });
    });
    T.noneEl = panels.appendChild(el('div', 'pat-tagpanel', 'No tag here has that in its name or an alias.'));
    find.addEventListener('input', function () {
      T.query = String(find.value || '').trim().toLowerCase();
      self.foldTags();
    });
    this.foldTags();
    this.paintTags();
  };

  Run.prototype.addChip = function (r, id) {
    var self = this, n = r.tags[id];
    var label = r.panel.appendChild(el('label', 'pat-chip'));
    var cb = label.appendChild(el('input'));
    cb.type = 'checkbox';
    var name = label.appendChild(el('span', null, this.names[id] || id));
    var numbers = label.appendChild(this.countNode('chip ' + r.k + ' ' + id, 'pat-chip-n', ' (' + (n.add + n.remove) + '/' + (n.add + n.remove) + ')'));
    label.title = '# Turn off to hide the lines that add or take off this tag\n' + (n.add ? n.add + ' adding it' : '') +
      (n.add && n.remove ? ', ' : '') + (n.remove ? n.remove + ' taking it off' : '') + '.' + COUNT_TIP;
    name.title = label.title;
    entityTip(name, 'tags', String(id));
    cb.addEventListener('change', function () { self.setTags([id], cb.checked); });
    // COMPAT: a Core with no `filterTick`, where a filter stays a tick (since GTTxCore 6.82.0); remove when the Core floor is 6.82.0.
    if (C.filterTick) C.filterTick(label, cb);
    this.tagIx.chips.push({ rule: r.k, id: id, label: label, box: cb, count: numbers, match: true,
      words: [this.names[id] || ''].concat(this.aliases[id] || []).map(function (w) { return String(w).toLowerCase(); }) });
  };

  // What the find box leaves, and which rules are open: while it holds anything it decides, and a press on a fold waits.
  Run.prototype.foldTags = function () {
    var self = this, T = this.tagIx, q = T.query;
    T.chips.forEach(function (c) {
      c.match = !q || c.words.some(function (w) { return w.indexOf(q) !== -1; });
      c.label.style.display = c.match ? '' : 'none';
    });
    var any = false;
    T.rules.forEach(function (r) {
      var hit = T.chips.some(function (c) { return c.rule === r.k && c.match; }), open = q ? hit : !!self.openRules[r.k];
      any = any || hit;
      r.wrap.style.display = hit ? '' : 'none';
      r.panel.style.display = open ? '' : 'none';
      // Only a change: Core flashes what is rewritten.
      if (r.twisty.textContent !== (open ? '▾' : '▸')) r.twisty.textContent = open ? '▾' : '▸';
      foldable(r.head, open, '# ' + r.label + '\n' + (q ? 'The find box decides what is open while it holds anything.'
        : plural(r.ids.length, 'tag') + '.\n---\n' + (open ? 'Click to fold them away.' : 'Click to open them.')));
    });
    T.noneEl.style.display = any ? 'none' : '';
  };

  // Every chip from what is hidden; a rule's tick is on while any of its tags is, and says when only some are.
  Run.prototype.paintTags = function () {
    var self = this, T = this.tagIx;
    T.chips.forEach(function (c) { c.box.checked = !self.hidden[c.id]; });
    T.rules.forEach(function (r) {
      var on = r.ids.filter(function (id) { return !self.hidden[id]; }).length;
      r.box.checked = on > 0;
      r.box.indeterminate = on > 0 && on < r.ids.length;
    });
  };

  Run.prototype.setTags = function (ids, on) {
    var self = this;
    ids.forEach(function (id) { if (on) delete self.hidden[id]; else self.hidden[id] = true; });
    this.paintTags();
    this.saveView();
    this.applyFilter();
  };

  // All On or All Off, on the chips the find box leaves.
  Run.prototype.tickTags = function (on) {
    var T = this.tagIx;
    if (!T || this.state !== 'listing') return;
    this.setTags(T.chips.filter(function (c) { return c.match; }).map(function (c) { return c.id; }), on);
  };

  // Whether the Show or Tags strip hides anything now.
  Run.prototype.filtered = function () {
    var self = this;
    return this.found.some(function (f) { return !self.shown(f); });
  };

  Run.prototype.addPerformer = function (p, a, reviews) {
    this.notesNow = C.notesOf((p.custom_fields || {})[NAMES.notes]).list;   // this performer's notes, for its lines' Reason boxes
    var self = this, head = el('div', 'pat-perf'), text = el('span', 'pat-perftext');
    var link = el('a', 'pat-ent', p.name + (p.disambiguation ? ' (' + p.disambiguation + ')' : ''));
    link.href = '/performers/' + p.id;
    link.target = linkTarget();
    link.rel = 'noopener noreferrer';
    entityTip(link, 'performers', String(p.id));
    text.appendChild(link);
    text.appendChild(el('span', 'pat-id', '[' + p.id + ']'));
    // Core's mark for a performer linked to a stash-box, its links in its tooltip (the user, 2026-12-05: "The stash-box mark: OC, PAT and CFBE: Yes").
    // COMPAT: a Core with no `boxMark`, where no performer gets the mark (since GTTxCore 6.67.0); remove when the Core floor is 6.67.0.
    var sb = C.boxMark ? C.boxMark(p.stash_ids) : null;
    if (sb) text.appendChild(sb);
    this.heads.push(head);
    // A Body Tags section switched off reads nothing of its field, so the heading says nothing of it either.
    var on = (this.rules || {}).on || {};
    text.appendChild(el('span', 'pat-fields', [p.gender || 'no gender', p.ethnicity || 'no ethnicity', p.country || 'no country',
      on.circ && p.circumcised ? 'circumcised ' + p.circumcised : null, on.eye && trim(p.eye_color) ? 'eye color ' + trim(p.eye_color) : null].filter(function (x) { return x; }).join(' · ')));
    if (this.st.e1IgnoreField) {
      var m = { kind: 'ignore', p: p, label: 'Skip This Performer', doneLabel: 'Skipped', done: false };
      m.btn = this.markButton(m, '# Set "' + C.tipEsc(this.st.e1IgnoreField) + '" on this performer\nSo no audit lists anything on it again - ' +
        'its tags are left as they are.\n---\n' + (C.asks('tick') ? 'Asks for a second press; the' : 'The') + ' performer is read again first. Recorded in Undo History; ' +
        'Undo here takes the field back off, locked or not.');
      head.appendChild(m.btn);
    }
    head.appendChild(text);
    this.listEl.appendChild(head);
    a.add.forEach(function (c) { self.addRow('add', p, c, head); });
    a.remove.forEach(function (c) { self.addRow('remove', p, c, head); });
    (reviews || []).forEach(function (rv) { self.addReview(p, rv, head); });
    (a.note || []).forEach(function (c) { self.addNote(p, c, head); });
  };

  // A tag the rules call for, there, with no reason written - or one of this plugin's own saying another value: **Add Reason**,
  // or **Update Reason**, writes it as an annotation on the tag, as Add Tag does with a tag it adds.
  Run.prototype.addNote = function (p, c, head) {
    var self = this, row = el('div', 'pat-change'), name = this.names[c.tag] || c.tag, f = { kind: 'note', p: p, c: c, row: row, head: head };
    var main = this.action(c.was ? 'Update Reason' : 'Add Reason', '# Write why "' + C.tipEsc(name) + '" is on this performer\nAn annotation on the tag, in `' + NAMES.notes +
      '`, where ᝯㄝₓ Annotator shows it: "' + C.tipEsc(c.auto) + '", dated today.' + (c.was ? '\n\nIn place of this plugin\'s own, "' + C.tipEsc(c.was) + '", which says another value.' : '') +
      '\n---\nThe tag stays as it is. A reason written by hand since is left alone. Undo here takes the annotation back.', 'Ticked', function () { self.tickSync(); },
    function () { self.pressLine(f, main.btn, false); });
    main.box.checked = true;
    f.box = main.box;
    f.caption = main.btn;
    row.appendChild(main.slot);
    var text = el('span', 'pat-changetext');
    text.appendChild(tagAnchor(c.tag, name));
    text.appendChild(el('span', 'pat-why', 'from ' + c.why + (c.was ? ' - its reason says "' + c.was + '"' : ' - no reason written')));
    text.appendChild(el('span', 'pat-why', 'Reason: "' + c.auto + '"'));
    row.appendChild(text);
    this.listEl.appendChild(row);
    this.found.push(f);
  };

  // A line's tag: its name, linked to its page, with Core's hover card.
  function tagAnchor(id, name) {
    var a = el('a', 'pat-ent', name);
    a.href = '/tags/' + id;
    a.target = linkTarget();
    a.rel = 'noopener noreferrer';
    a.title = name;
    entityTip(a, 'tags', String(id));
    return a;
  }

  // The note saying why a tag is kept on a performer (`tag:12`) or kept off it (`-tag:"Name"`, its name then an alias, so a rename is
  // followed), among `notes`.
  Run.prototype.reasonNote = function (notes, tag, off) {
    var self = this, key = C.noteKey('tag', tag);
    return (notes || []).filter(function (n) {
      if (!off) return n.key === key;
      var m = /^-tag:"((?:[^"]|"")*)"$/.exec(n.key);
      return !!m && self.tagNamed(m[1].replace(/""/g, '"')) === String(tag);
    })[0];
  };

  // A line's Reason box, as Stash-Box Sync's, at the end of its text: written with the line's Keep as a note on the performer. It
  // starts on the note already there (the user, 2026-11-21: "If a note already exist, use that one by default").
  Run.prototype.reasonBox = function (f, into, off, acts) {
    var self = this, box = into.appendChild(el('input', 'pat-reason text-input')), n = this.reasonNote(this.notesNow, f.c.tag, off);
    // What a keep is kept against, where no person's reason is there: nothing typed, the keep still says why (the user, 2026-11-29:
    // reasons "(a) and (b)"). A note of this plugin's own on the tag - the reason it was added by - is no reason to keep it.
    // **The box shows the reason of the action ticked** (`madeSync`): on a missing line Add Tag's own, `Auto-Tagged from ...`, and
    // Keep Off's once that is the one ticked; a Keep's alone elsewhere. First it held the Keep's from the start, which read as Add
    // Tag's ("I am getting a reason: "Kept off despite 'Eye Color' = 'Brown'" when [v] Add Tag is selected, not Keep Off"), then
    // nothing until the Keep was ticked ("Now PAT shows no reason for all the selected Add. Not what I expected. I thought the
    // pre-selection of Add would provide the right annotation") - the user, 2026-11-29, then: "go ahead with the box showing the
    // ticked action's reason. And when typing in it under a ticked Add Tag: Tick Keep Off. But allow the user to select either and
    // take reason entered." So what is typed stays whichever of the two is then ticked, and is what that action writes.
    var made = f.made = madeReason(off ? KEPT_OFF_HEAD : KEPT_HEAD, f.review ? f.review.from : f.c.from), own = !!n && !off && AUTO_RE.test(n.note);
    f.madeMain = f.kind === 'add' ? madeReason(AUTO_HEAD, f.c.from) : '';
    box.type = 'text';
    box.placeholder = 'Reason (optional)';
    box.setAttribute('maxlength', String(C.NOTE_MAX));
    box.value = n && !own ? n.note : '';
    f.reason = box;
    f.reasonWas = n ? n.note : '';
    this.learn(f.reasonWas);
    box.title = (f.madeMain ? '# The reason written with this line\nAn annotation on the performer, in `' + NAMES.notes + '`, where ᝯㄝₓ Annotator shows it. It shows what the action ticked writes: with **Add Tag**, why ' +
      'the tag is there - "' + C.tipEsc(f.madeMain) + '"; with **Keep Off**, why it is kept off - "' + C.tipEsc(made) + '". Typed here, your words are written instead, with whichever of the two is then ticked. ' +
      'Emptied, none is written.'
      : '# Why this tag is kept ' + (off ? 'off' : 'on') + ' this performer\nWritten with ' + acts + ' as an annotation on the performer, in `' + NAMES.notes + '`, where ' +
      'ᝯㄝₓ Annotator shows it' + (off ? '' : ' on the tag') + '. Optional: emptied, the tag is kept all the same.' +
      (made && !box.value ? '\n\nEmpty until ' + acts + ' is ticked: it then starts on what the tag is kept against, "' + C.tipEsc(made) + '" - change it, or empty it to write none. Unticked again, that reason goes.' : '')) +
      (n ? '\n\nIts annotation now: "' + C.tipEsc(n.note) + '". ' + (own ? 'This plugin\'s own, written as it added the tag: the reason here takes its place.'
        : 'Left as it is, the annotation stays; edited, it becomes the new text; emptied, it is taken off.') : '') +
      '\n\nA reason entered ticks this line\'s ' + acts + '. The same reason entered in another Reason box with Shift held - Shift and a pick from its list, or `Shift+Enter` - ' +
      'gives every one between them it too, each line\'s ' + acts + ' ticked; emptied at both ends, the reasons between are cleared. ' +
      'The other way too: a Shift-click range of ' + acts + ' ticks gives each line it ticks the first line\'s reason.' +
      '\n---\nThe list under the box: the reasons already on the performers read, and those written here.';
    // A first press was for the reason then typed.
    box.addEventListener('input', function () { self.disarm(); });
    box.addEventListener('change', function () { self.reasonPicked(f); });
    f.keep.addEventListener('click', function (ev) { self.keepClick(f, ev); });
    C.suggestBox(box, function (text) {
      var t = trim(text).toLowerCase();
      return Object.keys(self.reasons).filter(function (r) { return !t || r.toLowerCase().indexOf(t) !== -1; }).map(function (r) { return { value: r }; });
    }, true, null, null, 50);
    return box;
  };

  // A line's Reason box as its ticks stand: the reason this plugin makes for the action ticked - Add Tag's on a missing line, the
  // Keep's - or none with neither. Only as the ticks change, and only into a box that is empty or still holds what this put there:
  // what a person typed, or the note the line started on, stays whichever is ticked; a box emptied by hand stays empty until then.
  Run.prototype.madeSync = function (f) {
    if (!f.reason || !f.keep || f.done) return;
    var state = f.keep.checked ? 'keep' : f.box.checked ? 'main' : '', v = trim(f.reason.value);
    if (state === f.madeState) return;
    f.madeState = state;
    if (v && v !== f.madeNow) return;
    f.reason.value = f.madeNow = (state === 'keep' ? f.made : state === 'main' ? f.madeMain : '') || '';
  };

  // A reason for every Reason box's list: never one this plugin made, which is one performer's.
  Run.prototype.learn = function (r) { if (r && !MADE_RE.test(r)) this.reasons[r] = true; };

  // Shift on the press that put a reason in its box - a pick from its list, or Enter in it - as Stash-Box Sync notes it: a Reason
  // range takes it, nothing else.
  var reasonShift = { on: false, at: 0 };
  function noteReasonShift(e) {
    var t = e.target, pick = e.type === 'mousedown' && !!(t && t.closest && t.closest('.gttx-suggest-row'));
    var enter = e.type === 'keydown' && e.key === 'Enter' && !!(t && t.classList && t.classList.contains('pat-reason'));
    if (pick || enter) reasonShift = { on: !!e.shiftKey, at: Date.now() };
  }
  if (document.addEventListener) { document.addEventListener('mousedown', noteReasonShift, true); document.addEventListener('keydown', noteReasonShift, true); }
  // A reason entered (the user, 2026-11-22: "When I enter a reason, it should automatically tick [Keep Off]"): its line's Keep - Keep
  // Tag, Keep Off, or Update Review on a Reviewed line - ticked where it is not, its rival unticked; then a range, with Shift.
  Run.prototype.reasonPicked = function (f) {
    var shift = reasonShift.on && Date.now() - reasonShift.at < 1000, ticked = false;
    reasonShift = { on: false, at: 0 };
    if (trim(f.reason.value) && !f.done && !f.keep.disabled && !f.keep.checked) { f.keep.checked = true; f.box.checked = false; ticked = true; }
    if (this.reasonRange(f, shift) || ticked) { this.disarm(); this.sync(); }
  };
  // A Reason range, as Stash-Box Sync's (the user, 2026-11-22: "Go ahead, with the range"): a reason entered in one Reason box, then
  // the same in another of its kind - missing, erroneous or Reviewed lines - with Shift: every line of that kind shown between them
  // gets it, its Keep ticked where it is not; emptied at both ends, the reasons between cleared, the ticks left.
  Run.prototype.reasonRange = function (f, shift) {
    var self = this, marks = this.reasonMarks = this.reasonMarks || {}, from = marks[f.kind], v = trim(f.reason.value);
    marks[f.kind] = f;
    if (!shift || !from || from === f || trim(from.reason.value) !== v) return false;
    var all = this.found.filter(function (x) { return x.kind === f.kind && x.reason; }), a = all.indexOf(from), b = all.indexOf(f);
    if (a < 0 || b < 0) return false;
    all.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(function (x) {
      if (x.done || x.keep.disabled || !self.shown(x)) return;
      x.reason.value = v;
      if (v && !x.keep.checked) { x.keep.checked = true; x.box.checked = false; }
    });
    return true;
  };

  // The other way, as Stash-Box Sync's `keepClick` (the user, 2026-11-22: "Sure", "go ahead"): a Shift-click range of Keep ticks -
  // ᝯㄝₓ Core's, which ticks that action's boxes between the one clicked and the last one clicked - carries the first line's reason
  // to every line it leaves ticked. Core's own clicks along the range come after this one, on the document: they are no anchor.
  Run.prototype.keepClick = function (f, ev) {
    if (this.keepRanging) return;
    var self = this, marks = this.keepMarks = this.keepMarks || {}, from = marks[f.kind], why = from && from.reason ? trim(from.reason.value) : '';
    marks[f.kind] = f;
    // A reason this plugin made is its own line's: each line of the range keeps the one it started on.
    if (!ev || !ev.shiftKey || !from || from === f || !why || MADE_RE.test(why)) return;
    this.keepRanging = true;
    setTimeout(function () {
      self.keepRanging = false;
      var all = self.found.filter(function (x) { return x.kind === f.kind && x.reason; }), a = all.indexOf(from), b = all.indexOf(f);
      if (a < 0 || b < 0) return;
      all.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(function (x) { if (x !== from && x.keep.checked && !x.done) x.reason.value = why; });
    }, 0);
  };

  // A keep, listed: Drop Review takes its tag's name off the field - ticked to start on a stale one, as Stash-Box Sync's Drop Stale
  // Review (the user, 2026-11-21) - and while it holds, Update Review writes its Reason box again.
  Run.prototype.addReview = function (p, rv, head) {
    var self = this, row = el('div', 'pat-change'), name = this.names[rv.tag] || rv.tag, field = rv.off ? this.st.e4KeepOffField : this.st.e2KeepField;
    var f = { kind: rv.stale ? 'stale' : 'reviewed', p: p, c: { tag: rv.tag, rule: 'review' }, row: row, head: head, review: rv };
    var n = this.reasonNote(this.notesNow, rv.tag, rv.off), said = n ? ' Its reason, "' + C.tipEsc(n.note) + '", ' : '';
    var main = this.action(rv.stale ? 'Drop Stale Review' : 'Drop Review', '# Take "' + C.tipEsc(name) + '" off "' + C.tipEsc(field) + '" on this performer\n' +
      (rv.stale ? 'The tag is ' + (rv.off ? 'on this performer now, so there is nothing left to keep off.' : 'no longer on this performer, so there is nothing left to keep.')
        : 'The next audit lists the tag as ' + (rv.off ? 'missing' : 'erroneous') + ' there again where the rules still call it so, to decide afresh.') +
      (!n ? '' : said + (rv.off || rv.stale ? 'goes with it; Undo History keeps it.' : 'stays, an annotation on the tag in `' + NAMES.notes + '` still saying why it is here.')) +
      '\n---\nUndo here puts the field back.',
    rv.stale ? 'Ticked' : 'Unticked', function () {
      if (main.box.checked && f.keep) f.keep.checked = false;
      self.tickSync();
    }, function () { self.pressLine(f, main.btn, false); });
    main.box.checked = rv.stale;
    f.box = main.box;
    f.caption = main.btn;
    row.appendChild(main.slot);
    var text = el('span', 'pat-changetext');
    text.appendChild(tagAnchor(rv.tag, name));
    text.appendChild(el('span', 'pat-why', (rv.stale ? 'Stale review - kept' : 'Reviewed - kept') + (rv.off ? ' off' : '') +
      (rv.stale ? (rv.off ? ', and now on this performer' : ', and no longer on this performer')
        : rv.why ? (rv.off ? ', from ' : ', against ') + rv.why : '; the rules do not call ' + (rv.off ? 'for it' : 'it erroneous') + ' now')));
    if (!rv.stale) {
      var up = this.action('Update Review', '# Write the Reason box as the reason "' + C.tipEsc(name) + '" is kept ' + (rv.off ? 'off' : 'on') + ' this performer\n' +
        'The annotation in `' + NAMES.notes + '` becomes the box\'s text, dated today; emptied, the annotation is taken off and the tag stays kept. Ticking it unticks **Drop Review**.\n---\n' +
        'Undo here puts the annotation back.',
      'Unticked', function () {
        if (up.box.checked) f.box.checked = false;
        self.tickSync();
      }, function () { self.pressLine(f, up.btn, true); });
      up.slot.className += ' pat-action-keep';
      f.keep = up.box;
      f.keepCaption = up.btn;
      row.appendChild(up.slot);
      this.reasonBox(f, text, rv.off, '**Update Review**');
    } else if (n) {
      this.learn(n.note);
      f.reasonWas = n.note;   // shown in the line's text, the note a drop may take off
      text.appendChild(el('span', 'pat-why', 'Reason: "' + n.note + '"'));
    }
    row.appendChild(text);
    this.listEl.appendChild(row);
    this.found.push(f);
  };

  Run.prototype.addRow = function (kind, p, c, head) {
    var self = this, row = el('div', 'pat-change');
    var ownName = c.under ? this.names[c.under] || c.under : '', name = this.names[c.tag] || c.tag;
    var f = { kind: kind, p: p, c: c, row: row, head: head };
    var main = this.action(kind === 'add' ? 'Add Tag' : 'Remove Tag', kind === 'add' ? '# Add this tag to the performer' +
      (c.from ? '\nWith why, an annotation on the tag: "' + C.tipEsc(madeReason(AUTO_HEAD, c.from)) + '" - or what its **Reason** box holds, where it has one.' : '')
      : c.under ? '# This tag is above "' + C.tipEsc(ownName) + '" in the tree\n**Normalize Parent Tags** is set to prune performers, so its next save of ' +
        'this performer takes the tag off anyway.\n\nTo keep the tag, protect it in that plugin\'s **Exclusion Filters**.'
        : '# Take this tag off the performer\nThe field may be what is wrong - fix it on the performer\'s page instead.',
      kind === 'add' || c.under ? 'Ticked' : 'Unticked', function () {
        if (main.box.checked && f.keep) f.keep.checked = false;
        self.tickSync();
      }, function () { self.pressLine(f, main.btn, false); });
    main.box.checked = kind === 'add' || !!c.under;
    f.box = main.box;
    f.caption = main.btn;
    row.appendChild(main.slot);
    // Keep Tag would only stop the audit asking on a pruned line: the Prune takes it off all the same. A missing line's is Keep Off:
    // the tag declined, in a field of its own (the user, 2026-11-21: "New field, so it can be kept without a reason").
    var off = kind === 'add', keepField = off ? this.st.e4KeepOffField : c.under ? '' : this.st.e2KeepField;
    if (keepField) {
      // The field is a list split at commas and trimmed, so it could not hold or find this name.
      var cannot = name.indexOf(',') !== -1 ? 'holds a comma' : trim(name) !== name ? 'starts or ends with a space' : '';
      var keep = this.action(off ? 'Keep Off' : 'Keep Tag', cannot ? '# This tag\'s name ' + cannot + '\n"' + C.tipEsc(keepField) + '" is a list split at commas and trimmed, so it cannot keep this tag. ' +
        'Rename the tag to keep it.' : '# Add "' + C.tipEsc(name) + '" to "' + C.tipEsc(keepField) + '" on this performer\nSo no audit lists it as ' +
        (off ? 'missing there again - for a tag the rules call for that does not belong on this performer. Ticking it unticks **Add Tag**.'
          : 'erroneous there again - for a tag set by hand that the rules would take off. Ticking it unticks **Remove Tag**.') + ' Its **Reason** box is written with it.\n---\n' +
        'Undo here puts the field back.', 'Unticked', function () {
        if (keep.box.checked) f.box.checked = false;
        self.tickSync();
      }, function () { self.pressLine(f, keep.btn, true); });
      keep.slot.className += ' pat-action-keep';
      f.keep = keep.box;
      f.keepCaption = keep.btn;
      f.keepOff = !!cannot;
      keep.box.disabled = f.keepOff;
      row.appendChild(keep.slot);
    }
    var text = el('span', 'pat-changetext');
    text.appendChild(tagAnchor(c.tag, name));
    text.appendChild(el('span', 'pat-why', (c.rule === 'flag' ? '(flag) ' : '') + (c.under ? 'above ' + ownName + ', and performers are pruned' : (kind === 'add' ? 'from ' : 'against ') + c.why)));
    if (f.keep && !f.keepOff) this.reasonBox(f, text, off, off ? '**Keep Off**' : '**Keep Tag**');
    row.appendChild(text);
    this.listEl.appendChild(row);
    this.found.push(f);
  };

  // A tick for Apply², and a button doing this line alone, now (the user, 2026-10-31 and 2026-11-01: "a button for a one shot action"), as Stash-Box Sync's
  // lines have. The box's class is the action's, so a Shift-click range keeps to that action: Core's ranges join boxes of one class.
  Run.prototype.action = function (caption, tip, start, change, press) {
    var slot = el('span', 'pat-action'), box = slot.appendChild(el('input'));
    box.type = 'checkbox';
    box.className = 'pat-actbox pat-a-' + caption.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    // Laid out (ᝯㄝₓ Core's `# `): the tip's own fine print, where it has some, then how the control behaves.
    var fine = tip.indexOf('\n---\n') === -1 ? '\n---\n' : '\n\n';
    box.title = tip + fine + 'Tick to do this with **Apply²** - Shift-click another **' + caption + '** box to tick every one between. ((' + start.toLowerCase() + ' by default))';
    box.addEventListener('change', change);
    var btn = slot.appendChild(button(caption + C.pressDots('tick'), 'pat-action-btn'));   // it asks twice: the squared sign
    paintButton(btn, PLUGIN_BTN_VARIANT);
    btn.title = tip + fine + 'Press to do this line alone, now: ' + (C.asks('tick') ? 'asks for a second press, ' : '') + 'the performer is read again first, and it is recorded in Undo History.';
    btn.addEventListener('click', press);
    return { slot: slot, box: box, btn: btn };
  };

  // A line's button, beside its ticks (Core's `pressTwice`): the one action pressed on that line, whatever its ticks said, written
  // as Apply writes.
  Run.prototype.pressLine = function (f, btn, keep) {
    if (btn.disabled) return;
    if (!C.pressTwice(this, btn, 'tick')) { this.sync(); return; }
    f.box.checked = !keep;
    if (f.keep) f.keep.checked = keep;
    this.apply([f]);
  };

  // The list out of the way of a long run, the words in its place say why; back before the run's last lines.
  Run.prototype.putAway = function (on) {
    this.show(this.listEl, !on);
    this.show(this.awayEl, on);
  };

  // Each line's two action columns, and a heading's button column so that both texts start together: 8 px is the gap, 19 px what a
  // heading is indented past a line. Read from a stand-in, as a line far down the list is not laid out.
  Run.prototype.sizeColumns = function () {
    var probe = this.listEl.appendChild(el('div', 'pat-probe')), self = this, nothing = function () {};
    // All in before any is read: one layout of the list, not one a caption.
    // A review's wider captions only where the list holds one.
    var has = function (k) { return self.found.some(function (f) { return f.kind === k; }); };
    var slots = ['Remove Tag', 'Keep Tag', 'Press again', has('stale') ? 'Drop Stale Review' : has('note') ? 'Update Reason' : has('reviewed') ? 'Drop Review' : '', has('reviewed') ? 'Update Review' : '']
      .map(function (c) { return c ? probe.appendChild(self.action(c, '', '', nothing, nothing).slot) : { offsetWidth: 0 }; });
    var wide = slots[2].offsetWidth, act = Math.max(slots[0].offsetWidth, wide, slots[3].offsetWidth) + 8, keep = Math.max(slots[1].offsetWidth, wide, slots[4].offsetWidth) + 8;
    this.listEl.removeChild(probe);
    var skip = this.marks[0] ? this.marks[0].btn.offsetWidth + 8 : 0, whole = Math.max(act + keep, skip + 19);
    if (!(act > 8)) return;
    this.listEl.style.setProperty('--pat-actcol', act + 'px');
    this.listEl.style.setProperty('--pat-keepcol', (whole - act) + 'px');
    this.listEl.style.setProperty('--pat-markcol', (whole - 19) + 'px');
  };

  // A line written or decided: its ticks off, dimmed and flashed. `word`: what its button then says - its second button's, the
  // Keep's or Update Review's, with `second`. `field`: what the write changed, which Undo reads to say the line is back.
  Run.prototype.settle = function (f, word, field, second) {
    f.done = true;
    f.wrote = field;
    f.wroteOn = word ? (second ? f.keepCaption : f.caption) : null;   // the button Undo then says Undone on
    f.box.checked = false;
    if (f.keep) f.keep.checked = false;
    if (word) f.wroteOn.textContent = word;
    f.row.style.opacity = '0.6';
    C.updated(f.row);
  };

  // The two performer fields described in Custom Fields Bulk Editor's description store, as Orphan
  // Cleanup's is: only where none is yet, and a failure says nothing.
  var FIELD_DESCRIPTIONS = {
    e1IgnoreField: 'Set to anything, keeps ' + PLUGIN_NAME + ' (PAT) from auditing this performer: no tag is listed as ' +
      'missing or erroneous on it. Read on performers only.\n\nRead by PAT, and written by its Skip This Performer, which ' +
      'says when.',
    e2KeepField: 'Tag names, separated by commas, that ' + PLUGIN_NAME + ' (PAT) never lists as erroneous on this performer ' +
      '- tags set by hand that its rules would take off. Matched by name or alias. Read on performers only.\n\nRead by PAT, ' +
      'and written by its Keep Tag.',
    e4KeepOffField: 'Tag names, separated by commas, that ' + PLUGIN_NAME + ' (PAT) never lists as missing on this performer ' +
      '- tags its rules call for that do not belong on it. Matched by name or alias. Read on performers only.\n\nRead by PAT, ' +
      'and written by its Keep Off.',
  };
  Run.prototype.describeFields = function (st) {
    var self = this, api = (coop().api || {})[CFBE_ID];
    if (!api || typeof api.describeField !== 'function') return;
    Object.keys(FIELD_DESCRIPTIONS).forEach(function (k) {
      var name = st[k];
      if (!name) return;
      api.describeField(name, FIELD_DESCRIPTIONS[k]).then(function (outcome) {
        if (!self.alive) return;
        if (outcome === 'added') self.msg('INFO', 'Described the custom field "' + name + '" in ' + CFBE_NAME + '\'s description store.');
        else if (outcome === 'queued') {
          self.msg('INFO', 'A description of the custom field "' + name + '" is waiting for ' + CFBE_NAME + '\'s description ' +
            'store: open its "Manage Custom Field Descriptions and Locks..." and press Apply to file it.');
        }
      }, function () {});
    });
  };

  // ── The marks: one performer's custom field, written at once ─────────────
  //
  // Skip This Performer sets the Ignore field: a performer's own button, asked as a line's (Core's `pressTwice`); the performer read again first;
  // `custom_fields.partial`, so no other field is touched; one Undo History run per mark. Keep Tag
  // is a tick, which Apply writes.
  Run.prototype.markButton = function (m, tip) {
    var self = this, b = button(m.label + C.pressDots('tick'), 'pat-markbtn');
    paintButton(b, PLUGIN_BTN_VARIANT);
    b.title = tip;
    b.addEventListener('click', function (ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      self.pressMark(m);
    });
    this.marks.push(m);
    return b;
  };
  Run.prototype.pressMark = function (m) {
    if (m.btn.disabled) return;
    if (!C.pressTwice(this, m.btn, 'tick', 'confirm')) { this.sync(); return; }
    this.mark(m);
  };
  // A Keep field's name, as a tag id: by name, then alias, in any case.
  Run.prototype.tagNamed = function (n) {
    var l = String(n).toLowerCase(), t = this.ix ? this.ix.byLower[l] || this.ix.byAlias[l] : null;
    return t ? String(t.id) : null;
  };
  Run.prototype.mark = function (m) {
    var self = this, p = m.p, id = String(p.id), field = this.st.e1IgnoreField;
    var label = 'Performer "' + p.name + '" [' + id + ']', wrote = false;
    this.state = 'marking';
    this.stayPut = true;
    this.sync();
    var lease = C.lease(PLUGIN_ID, 'Performer Auto-Tag (mark)', LEASE_TTL_MS);
    var pass = coop().journal.pass({ plugin: PLUGIN_SHORT_NAME, label: 'Performer marked with "' + field + '"' });
    Promise.resolve().then(function () {
      // Through Core's `readByIds`: a performer deleted since is gone, never a refused lookup (the user, 2026-11-09).
      return C.readByIds([id], function (some) {
        return gqlRequest('query PATMarkRead($ids: [ID!]) { findPerformers(ids: $ids, filter: { per_page: -1 }) { performers { ' +
          'id name custom_fields } } }', { ids: some });
      });
    }).then(function (res) {
      var now = (((res || {}).findPerformers || {}).performers || [])[0];
      // The listed performer, not whatever holds its id now.
      var why = !now ? 'gone already' : now.name !== p.name ? 'renamed since to "' + now.name + '"' : '';
      if (why) { self.msg('SKIP', label + ': not marked - ' + why + '.'); return null; }
      if (hasOwn(now.custom_fields || {}, field)) { m.done = true; self.msg('SKIP', label + ': holds "' + field + '" already.'); return null; }
      var part = {};
      part[field] = 'Ignored by ' + PLUGIN_NAME + ' on ' + today();   // this computer's day, as a note's - never UTC's
      var input = { id: id, custom_fields: { partial: part } };
      return gqlRequest('mutation PATMark($input: PerformerUpdateInput!) { performerUpdate(input: $input) { id } }', { input: input })
        .then(function () {
          wrote = true;
          m.done = true;
          pass.add('performers', id, p.name, input, { id: id, custom_fields: { remove: [field] } });
          // A line written already keeps what wrote it: Undo then says Undone on its own button (the live suite, 2026-12-11: a
          // kept line read Kept after Keep Tag, Skip This Performer and Undo).
          self.found.forEach(function (f) { if (String(f.p.id) === id && !f.wrote) self.settle(f, null, 'custom_fields.' + field); });
          self.msg('MARK', label + ': "' + field + '" set - no audit lists anything on it again.');
        });
    }).then(null, function (e) {
      self.msg('ERROR', label + ' could not be marked: ' + (e && e.message ? e.message : String(e)));
    }).then(function () {
      lease.release();
      if (wrote) self.runs.push(pass.id);
      pass.finish().then(function (line) { if (line && self.alive) self.msg('INFO', line); });
      self.state = 'listing';
      self.sync();
      if (wrote) refreshStashPage();
    });
  };

  Run.prototype.ticked = function () {
    var self = this;
    return this.found.filter(function (f) { return (f.box.checked || (f.keep && f.keep.checked)) && !f.done && self.shown(f); });
  };

  Run.prototype.tickAll = function (on) {
    if (this.state !== 'listing') return;
    var self = this;
    this.disarm();
    // Select All leaves a tag kept kept, and a review alone, as Stash-Box Sync's does; Unselect All clears both ticks.
    this.found.forEach(function (f) {
      if (f.done || !self.shown(f) || (on && f.review)) return;
      if (!on && f.keep) f.keep.checked = false;
      if (!on || !(f.keep && f.keep.checked)) f.box.checked = on;
    });
    this.sync();
  };

  // A tick's redraw of the footer. Along a Shift-click range - Core's, a click per box - one redraw follows the range: each
  // reads every line, and four thousand of them held a tab still for most of a minute (the user, 2026-11-29: "I had a crashed
  // tab after trying to range select the entire 4083 performer on Keep Off").
  Run.prototype.tickSync = function () {
    var self = this;
    this.disarm();
    // COMPAT: a Core with no `ranging`, where every box of a range redraws the footer (since GTTxCore 6.64.0); remove when the Core floor is 6.64.0.
    if (!(C.ranging && C.ranging())) { this.sync(); return; }
    if (this.syncDue) return;
    this.syncDue = true;
    setTimeout(function () { self.syncDue = false; self.sync(); }, 0);
  };

  // One place for the footer: what each control may do now, and why not.
  Run.prototype.sync = function () {
    var busy = this.state === 'scanning' || this.state === 'applying' || this.state === 'undoing' || this.state === 'marking';
    var self = this, n = this.ticked().length;
    this.marks.forEach(function (m) {
      m.btn.disabled = busy || self.stale || m.done;
      if (self.confirming !== m.btn) m.btn.textContent = m.done ? m.doneLabel : m.label + C.pressDots('tick');
    });
    if (busy && !this.spinEl) this.spinEl = this.progressRow.appendChild(C.busyCursor('span', 'pat-spin'));
    else if (!busy && this.spinEl) { if (this.spinEl.parentNode) this.spinEl.parentNode.removeChild(this.spinEl); this.spinEl = null; }
    var open = this.found.filter(function (f) { return !f.done && self.shown(f); }).length;
    var why = this.stale ? 'This page is running an older script than Stash has installed. Reload first.'
      : busy ? 'Not while the dialog is working.'
        : !n ? 'Tick what to change first.' : '';
    this.applyBtn.disabled = !!why;
    if (this.confirming !== this.applyBtn) {
      this.applyBtn.textContent = (n ? 'Apply ' + plural(n, 'Change') : 'Apply') + C.pressDots('write');
      var hides = this.filtered();
      this.applyBtn.title = why || '# Add, take off or keep the ' + plural(n, 'tag') + ' ticked' + (hides ? ' among the lines shown\n' +
        'A ticked line the **Show** or **Tags** strip hides waits.' : '') + '\n---\n' +
        (C.asks('write') ? 'Asks for a second press; each' : 'Each') + ' performer is read again first, and a change already made is left out.';
    }
    this.show(this.stopBtn, this.state === 'applying' || this.state === 'undoing');
    this.stopBtn.disabled = this.stopping;
    this.show(this.undoBtn, this.runs.length > 0);
    this.undoBtn.disabled = busy;
    this.undoBtn.textContent = 'Undo' + C.pressDots('write');
    this.rescanBtn.disabled = busy;
    this.rescanBtn.title = busy ? 'Not while the dialog is working.'
      : '# Read every performer again and list what is missing or erroneous now\n---\n**Undo** for what this dialog changed is kept.';
    // A scan can always be left; an apply or an undo cannot be walked away from halfway.
    this.closeBtn.disabled = this.state === 'applying' || this.state === 'undoing' || this.state === 'marking';
    paintButton(this.closeBtn, !busy && !n && !this.stale ? 'btn-success' : 'btn-secondary');
    // One exit, two words (the UI audit's A3; the user, 2026-11-23: "Cancel"): Cancel while a press of the write button
    // would write, Close once there is nothing to decline.
    var exitWord = this.applyBtn.disabled ? 'Close' : 'Cancel';
    if (this.closeBtn.textContent !== exitWord) this.closeBtn.textContent = exitWord;
    this.closeBtn.title = exitWord === 'Cancel' ? '# Close this dialog without writing what is ticked\nWhat is listed stays as it is in the library.' : 'Close the dialog. Undo History keeps what was changed.';
    this.found.forEach(function (f) {
      self.madeSync(f);
      f.box.disabled = busy || f.done;
      f.caption.disabled = f.box.disabled || self.stale;
      if (f.keep) {
        f.keep.disabled = f.box.disabled || f.keepOff;
        f.keepCaption.disabled = f.keep.disabled || self.stale;
      }
      if (f.reason) f.reason.disabled = f.box.disabled;
    });
    this.selAllBtn.disabled = busy || this.found.every(function (f) { return f.done || f.review || f.box.checked || (f.keep && f.keep.checked) || !self.shown(f); });
    this.unselAllBtn.disabled = busy || !n;
    this.show(this.selAllBtn, open > 0);
    var boxes = this.filterEl.getElementsByTagName ? this.filterEl.getElementsByTagName('input') : [];
    for (var i = 0; i < boxes.length; i++) boxes[i].disabled = busy;
    // The Tags strip's ticks and its All and None, never its find box or folds: those only change the view.
    var tagInputs = this.tagsEl.getElementsByTagName ? this.tagsEl.getElementsByTagName('input') : [];
    for (var j = 0; j < tagInputs.length; j++) if (tagInputs[j].type === 'checkbox') tagInputs[j].disabled = busy;
    var tagBtns = this.tagsEl.getElementsByTagName ? this.tagsEl.getElementsByTagName('button') : [];
    for (var b = 0; b < tagBtns.length; b++) tagBtns[b].disabled = busy;
    this.show(this.unselAllBtn, open > 0);
  };

  // Apply, an other write (Core's `pressTwice`): where those ask, the first press asks and the second writes.
  Run.prototype.pressApply = function () {
    if (this.applyBtn.disabled) return;
    if (C.pressTwice(this, this.applyBtn, 'write', 'apply')) this.apply();
  };

  // A first press counts for the list it was made on: a scan, an undo, a write, a tick or a filter takes it back.
  Run.prototype.disarm = function () { C.pressDisarm(this); };

  // A batch of performers at a time: read again by id, the ticked changes applied to the tags they
  // hold now - an add already there and a removal already gone dropped - and each performer written
  // whole with `performerUpdate`, whose `tag_ids` replaces the list. A kept tag joins what the Keep
  // field holds now, a tag kept off what the Keep Off field does, and a reason the notes just read - set on its own key alone, so
  // another writer's note stays - all in that same write, which Stash makes in one transaction (read: `withTxn` in
  // `internal/api/resolver_mutation_performer.go`, `SetCustomFields` in `pkg/sqlite/custom_fields.go`, which takes `partial` and
  // `remove` together): a performer is never half done, nor a keep without its reason. One Undo History run.
  Run.prototype.apply = function (only) {
    var self = this, rows = only || this.ticked(), byPerf = {}, order = [], keepField = this.st.e2KeepField, offField = this.st.e4KeepOffField, NOTES = NAMES.notes;
    this.stayPut = !!only;
    rows.forEach(function (f) {
      var id = String(f.p.id);
      if (!hasOwn(byPerf, id)) { byPerf[id] = []; order.push(id); }
      byPerf[id].push(f);
    });
    this.disarm();
    this.state = 'applying';
    this.stopping = false;
    if (order.length >= PUT_AWAY_AT) this.putAway(true);
    this.sync();
    var lease = C.lease(PLUGIN_ID, 'Performer Auto-Tag', LEASE_TTL_MS);
    var since = Date.now(), lastDrawn = 0, trailing = null;
    var renewing = setInterval(function () { if (Date.now() - since < LEASE_CAP_MS) lease.renew(); else clearInterval(renewing); }, LEASE_TTL_MS / 3);
    var pass = coop().journal.pass({ plugin: PLUGIN_SHORT_NAME, label: 'Performer tags audited' });
    // Performers: written, left alone, failed, and `handled` - every one decided, so the rest of a
    // batch a Stop cut short counts as not reached. `already`: changes found made already.
    var written = 0, left = 0, failed = 0, handled = 0, already = 0, at = 0, added = 0;
    this.msg('INFO', 'Applying ' + plural(rows.length, 'change') + ' to ' + plural(order.length, 'performer') + '.');
    // The count four times a second, not at every write, as each new text lays the dialog out again.
    function drawn(force) {
      if (order.length < 2) return;
      if (!force && Date.now() - lastDrawn < 250) {
        if (!trailing) trailing = setTimeout(function () { trailing = null; if (self.state === 'applying') drawn(true); }, 250 - (Date.now() - lastDrawn));
        return;
      }
      self.progressEl.textContent = 'Applying: ' + handled + ' of ' + plural(order.length, 'performer') +
        (handled ? ' - ' + aboutLeft((Date.now() - since) / handled * (order.length - handled)) : '') + '…';
      lastDrawn = Date.now();
    }
    var chunks = [];
    for (var i = 0; i < order.length; i += WRITE_CHUNK) chunks.push(order.slice(i, i + WRITE_CHUNK));
    function finish() {
      clearInterval(renewing);
      clearTimeout(trailing);
      lease.release();
      var notReached = order.length - handled;
      self.putAway(false);
      self.state = 'listing';
      self.stopping = false;
      if (written) self.runs.push(pass.id);
      pass.finish().then(function (line) { if (line && self.alive) self.msg('INFO', line); });
      self.msg('INFO', 'Apply ' + (notReached ? 'stopped: ' : 'finished: ') + plural(written, 'performer') + ' written' +
        (left ? ', ' + left + ' left alone' : '') + (notReached ? ', ' + notReached + ' not reached' : '') +
        (failed ? ', ' + plural(failed, 'failure') : '') + (already ? '; ' + plural(already, 'change was', 'changes were') +
        ' made already' : '') + '.');
      if (added) {
        self.msg('INFO', 'The tags added are on the performers only. To carry them to their scenes, use ᝯㄝₓ Propagate ' +
          'Tags and Performers on these performers.');
      }
      self.progressEl.textContent = plural(written, 'performer') + ' written.' + (self.runs.length
        ? ' Undo puts their tags back from Undo History, as the ↶ button in Stash\'s top bar does.' : '');
      self.sync();
      if (written) refreshStashPage();
    }
    function next() {
      if (at >= chunks.length || self.stopping) { finish(); return; }
      lease.renew();
      drawn(true);
      var ids = chunks[at++];
      C.readByIds(ids, function (some) {
        return gqlRequest('query PATRecheck($ids: [ID!]) { findPerformers(ids: $ids, filter: { per_page: -1 }) { performers { id name tags { id } custom_fields } } }',
          { ids: some });
      }).then(function (res) {
        var now = {};
        (((res || {}).findPerformers || {}).performers || []).forEach(function (p) { now[String(p.id)] = p; });
        return ids.reduce(function (pr, id) {
          return pr.then(function () {
            if (self.stopping) return null;
            handled++;
            drawn(false);
            var fs = byPerf[id], p = now[id], label = 'Performer "' + fs[0].p.name + '" [' + id + ']';
            // The listed performer, not whatever holds its id now.
            var why = !p ? 'gone already' : p.name !== fs[0].p.name ? 'renamed since to "' + p.name + '"' : '';
            if (why) { left++; self.msg('SKIP', label + ': left alone - ' + why + '.'); return null; }
            var before = (p.tags || []).map(function (t) { return String(t.id); }).sort();
            var after = before.slice(), did = [], kept = [];
            // The custom fields as just read: each list of names this write changes, and the notes.
            var cf = p.custom_fields || {}, lists = {}, parsed = C.notesOf(cf[NOTES]), notes = parsed.list, notesChanged = false, keptIds = {}, offIds = {}, decided = {};
            var listOf = function (field) {
              if (!lists[field]) lists[field] = { had: hasOwn(cf, field), names: keptNames(hasOwn(cf, field) ? cf[field] : ''), changed: false };
              return lists[field];
            };
            // A keep, a keep off, or a review's update or drop: the tag's name in its field and its reason in the notes. A field
            // Custom Fields Bulk Editor locks is written like any other: a lock stops edits by hand, never a plugin's own write (the
            // user, 2026-11-22: "any GTTx plugin should be allowed to change them").
            var keepLine = function (f, tagName) {
              var rv = f.review, off = rv ? rv.off : f.kind === 'add', field = off ? offField : keepField, L = listOf(field), said = (off ? 'off ' : 'on ') + f.c.tag;
              var drop = !!rv && f.box.checked, update = !!rv && !drop, word = drop ? 'Dropped' : update ? 'Updated' : off ? 'Kept Off' : 'Kept';
              // A tag two rules call erroneous, or missing, has two lines: kept on one, it is kept.
              if (!rv && decided[said]) { kept.push({ f: f, word: word, field: decided[said].field, text: decided[said].text }); return; }
              var inList = L.names.some(function (n) { return self.tagNamed(n) === f.c.tag; });
              var note = self.reasonNote(notes, f.c.tag, off), cur = note ? note.note : '', t = f.reason ? trim(f.reason.value).replace(/\s+/g, ' ') : '';
              // The reason to write: `undefined` leaves the note alone, '' takes it off. A box emptied takes its note off; a review dropped
              // takes its reason with it, but a tag kept on and still there, whose note still says why it is here (as Stash-Box Sync's Keep).
              var want = drop ? (cur && (off || after.indexOf(f.c.tag) === -1) ? '' : undefined)
                : t && t !== cur ? t : !t && cur && (update || f.reasonWas) ? '' : undefined;
              var toList = drop ? inList : !update && !inList, kind = off ? 'kept off' : 'kept';
              if (rv && !inList) {
                f.done = true;
                already++;
                self.msg('SKIP', label + ': "' + field + '" does not name "' + tagName + '" any more, so there is no review to ' + (drop ? 'drop' : 'update') + '.');
                return;
              }
              if (!toList && want === undefined) {
                f.done = true;
                already++;
                self.msg('SKIP', label + ': "' + field + '" keeps "' + tagName + '"' + (off ? ' off' : '') + ' already' + (cur ? ', with that reason' : '') + '.');
                return;
              }
              // A note is overwritten or taken off only as its line showed it (the user, 2026-11-22: "Make sure the exiting note is displayed
              // before removal, or offered as default before editing"): one written since the list was read is left, and said.
              if (want !== undefined && cur && cur !== (f.reasonWas || '')) {
                self.msg('SKIP', label + ': "' + tagName + '" left as it is - its annotation is now "' + cur + '", written since this list was read. Rescan to see it first.');
                return;
              }
              if (toList) {
                if (drop) L.names = L.names.filter(function (n) { return self.tagNamed(n) !== f.c.tag; });
                else L.names.push(tagName);
                L.changed = true;
              }
              if (want !== undefined) {
                // A kept-off tag's note is keyed by its name: one under an older name goes as the new one is written.
                var key = off ? C.noteKey('-tag', tagName) : C.noteKey('tag', f.c.tag);
                if (note && note.key !== key) notes = C.noteSet(notes, note.key, '');
                notes = C.noteSet(notes, key, want, today(), tagName);
                notesChanged = true;
                self.learn(want);
              }
              var reason = want ? ' Reason: "' + want + '".' : want === '' ? ' Its reason, "' + cur + '", is taken off.' : '';
              var text = drop ? '"' + tagName + '" taken off "' + field + '" - the next audit decides afresh.' + reason
                : update ? 'the reason "' + tagName + '" is ' + kind + ' is ' + (want ? 'now "' + want + '"' + (cur ? ', where it was "' + cur + '".' : '.') : 'taken off: it was "' + cur + '".')
                  : !toList ? '"' + tagName + '" is ' + kind + ' in "' + field + '" already.' + reason
                    : '"' + tagName + '" ' + kind + ' in "' + field + '" - no audit lists it as ' + (off ? 'missing' : 'erroneous') + ' there again.' + reason;
              decided[said] = { field: toList ? field : NOTES, text: text };
              kept.push({ f: f, word: word, field: decided[said].field, text: text });
            };
            fs.forEach(function (f) { if (!f.review && f.keep && f.keep.checked) (f.kind === 'add' ? offIds : keptIds)[f.c.tag] = true; });
            // This plugin's own reason on a tag (`AUTO_RE`), in the notes just read: written with a tag added or for a Reason Missing
            // line, taken off with a tag removed. A note a person wrote is never replaced nor taken off here.
            var autoNote = function (f, tagName, text) {
              var n = self.reasonNote(notes, f.c.tag, false);
              if (n && (!AUTO_RE.test(n.note) || n.note === text)) return false;
              if (!n && !text) return false;
              notes = C.noteSet(notes, C.noteKey('tag', f.c.tag), text, today(), tagName);
              notesChanged = true;
              return true;
            };
            fs.forEach(function (f) {
              var tagName = self.names[f.c.tag] || f.c.tag;
              if (f.review || (f.keep && f.keep.checked)) { keepLine(f, tagName); return; }
              if (f.kind === 'note') {
                var nowNote = self.reasonNote(notes, f.c.tag, false), cur = nowNote ? nowNote.note : '';
                var whyNot = after.indexOf(f.c.tag) === -1 ? 'is no longer on the performer, so no reason is written'
                  : cur === f.c.auto ? 'has that reason already'
                    : cur && cur !== f.c.was ? 'left as it is - its annotation is now "' + cur + '", written since this list was read' : '';
                if (whyNot) { f.done = true; already++; self.msg('SKIP', label + ': "' + tagName + '" ' + whyNot + '.'); return; }
                autoNote(f, tagName, f.c.auto);
                kept.push({ f: f, word: f.c.was ? 'Updated' : 'Added', field: NOTES, main: true, text: 'the reason "' + tagName + '" is here: "' + f.c.auto + '"' + (f.c.was ? ', where it was "' + f.c.was + '".' : '.') });
                return;
              }
              if (f.kind === 'remove' && keptIds[f.c.tag]) {
                self.msg('SKIP', label + ': "' + tagName + '" is not taken off, as another of its lines keeps it.');
                return;
              }
              if (f.kind === 'add' && offIds[f.c.tag]) {
                self.msg('SKIP', label + ': "' + tagName + '" is not added, as another of its lines keeps it off.');
                return;
              }
              // Above the performer's own tag, it contradicts nothing only while that tag is there: without it, this would leave no origin at all.
              if (f.c.under && after.indexOf(f.c.under) === -1) {
                self.msg('SKIP', label + ': "' + tagName + '" is not taken off, as "' + (self.names[f.c.under] || f.c.under) + '", under it, is neither on the performer nor being added.');
                return;
              }
              var pos = after.indexOf(f.c.tag);
              if (f.kind === 'add' && pos === -1) {
                // What its Reason box holds - this plugin's own, a person's words, or nothing; without a box, this plugin's own.
                var words = f.reason ? trim(f.reason.value).replace(/\s+/g, ' ') : madeReason(AUTO_HEAD, f.c.from);
                after.push(f.c.tag);
                did.push(f);
                f.noted = autoNote(f, tagName, words) ? words : '';
                if (f.noted) self.learn(words);
              }
              else if (f.kind === 'remove' && pos !== -1) { after.splice(pos, 1); did.push(f); f.unnoted = autoNote(f, tagName, ''); }
              else { f.done = true; already++; self.msg('SKIP', label + ': "' + (self.names[f.c.tag] || f.c.tag) + '" ' + (f.kind === 'add' ? 'carried' : 'gone') + ' already.'); }
            });
            if (!did.length && !kept.length) { left++; return null; }
            var input = { id: id }, back = { id: id };
            if (did.length) {
              after.sort();
              input.tag_ids = after;
              back.tag_ids = before;
            }
            // Each field changed, and the undo of it: a list emptied, or the notes, is taken off; one that was not there is taken off again.
            var inCf = {}, backCf = {}, into = function (o, field, v) { if (v === undefined) (o.remove = o.remove || []).push(field); else (o.partial = o.partial || {})[field] = v; };
            Object.keys(lists).forEach(function (field) {
              var L = lists[field];
              if (!L.changed) return;
              into(inCf, field, L.names.length ? L.names.join(', ') : undefined);
              into(backCf, field, L.had ? cf[field] : undefined);
            });
            if (notesChanged) {
              var noteText = C.notesText(notes, parsed.rest), hadNotes = hasOwn(cf, NOTES);
              if (noteText || hadNotes) { into(inCf, NOTES, noteText || undefined); into(backCf, NOTES, hadNotes ? cf[NOTES] : undefined); }
            }
            if (inCf.partial || inCf.remove) {
              input.custom_fields = inCf;
              back.custom_fields = backCf;
            }
            return gqlRequest('mutation PATWrite($input: PerformerUpdateInput!) { performerUpdate(input: $input) { id } }', { input: input })
              .then(function () {
                written++;
                pass.add('performers', id, p.name, input, back);
                did.forEach(function (f) {
                  self.settle(f, f.kind === 'add' ? 'Added' : 'Removed', 'tag_ids');
                  if (f.kind === 'add') added++;
                  self.msg(f.kind === 'add' ? 'ADD' : 'REMOVE', label + ': "' + (self.names[f.c.tag] || f.c.tag) + '"' +
                    (f.noted ? ' - reason: "' + f.noted + '"' : f.unnoted ? ' - with the reason it was added by' : ''));
                });
                kept.forEach(function (k) {
                  self.settle(k.f, k.word, 'custom_fields.' + k.field, !k.main && k.word !== 'Dropped');
                  self.msg('MARK', label + ': ' + k.text);
                });
              }, function (e) {
                failed++;
                self.msg('ERROR', label + ' could not be written: ' + (e && e.message ? e.message : String(e)));
              });
          });
        }, Promise.resolve()).then(function () { self.sync(); });
      }, function (e) {
        failed += ids.length;
        handled += ids.length;
        self.msg('ERROR', 'Reading a batch again failed, so none of it was written: ' + (e && e.message ? e.message : String(e)));
      })
        // A slip in the handlers above is said and the loop goes on, so the dialog never sticks.
        .then(next, function (e) {
          self.msg('ERROR', 'A batch went wrong after its writes: ' + (e && e.message ? e.message : String(e)));
          next();
        });
    }
    Promise.resolve().then(next).then(null, function (e) {
      self.msg('ERROR', 'The run stopped on an error: ' + (e && e.message ? e.message : String(e)));
      finish();
    });
  };

  // Undo, an other write (Core's `pressTwice`).
  Run.prototype.pressUndo = function () {
    if (this.undoBtn.disabled || !this.runs.length) return;
    if (C.pressTwice(this, this.undoBtn, 'write', 'undo')) this.undo();
  };

  // Every run this dialog recorded, newest first, through Undo History's own undo. Stop ends it after the performer in flight; what is
  // left stays for the next Undo. A line whose write is back says so, here and in the logs, while the dialog still lists it.
  Run.prototype.undo = function () {
    if (this.undoBtn.disabled || !this.runs.length) return;
    var self = this, runs = this.runs.slice().reverse();
    this.runs = [];
    this.disarm();
    this.state = 'undoing';
    this.stopping = false;
    this.stayPut = false;
    this.sync();
    this.msg('INFO', 'Undoing ' + plural(runs.length, 'run') + ' of this dialog from Undo History.');
    var made = 0, failed = 0, left = 0, J = coop().journal, back = {}, said = {}, total = 0, ended = 0, since = Date.now(), lastDrawn = 0;
    var who = function (type, id, name) { return type === 'performers' ? 'Performer "' + (name || '') + '" [' + id + ']: ' : ''; };
    function drawn() {
      if (total < 2 || Date.now() - lastDrawn < 250) return;
      self.progressEl.textContent = 'Undoing: ' + ended + ' of ' + plural(total, 'performer') + (ended ? ' - ' + aboutLeft((Date.now() - since) / ended * (total - ended)) : '') + '…';
      lastDrawn = Date.now();
    }
    runs.reduce(function (p, id) {
      return p.then(function () {
        // Stopped before this run began: it stays whole.
        if (self.stopping) { self.runs.unshift(id); return null; }
        var mine = {};
        return J.entries(id).then(J.plan).then(function (plan) {
          total += (plan.writes || []).length;
          if (total >= PUT_AWAY_AT) self.putAway(true);
          drawn();
          plan.items.forEach(function (it) {
            if (it.status === 'ok') return;
            // Undone by an earlier press: back, though no write says so now.
            if (it.status === 'undone') { mine[it.entry.eid + ' ' + it.entry.field] = true; return; }
            left++;
            said[who(it.entry.type, it.entry.eid, it.entry.name) + it.reason] = true;
            self.msg('SKIP', who(it.entry.type, it.entry.eid, it.entry.name) + 'not undone - ' + it.reason + '.');
          });
          return J.undo(plan, function (kind, text, w) {
            // The plan's "ok" is checked again at the write, so only what Core says it put back reads as back.
            if (kind === 'UNDO') (w.entries || []).forEach(function (e) { mine[w.id + ' ' + e.field] = true; });
            if (kind === 'UNDO' || kind === 'ERROR') { ended++; drawn(); }
            // Core says a refused item again as it writes: said once, while one newly refused still shows, and counts.
            if (kind === 'SKIP' && said[who(w.type, w.id, w.name) + text]) return;
            if (kind === 'SKIP') left++;
            self.msg(kind, (w ? who(w.type, w.id, w.name) : '') + text);
          }, { stop: function () { return self.stopping; } });
        }).then(function (res) {
          made += (res && res.written) || 0;
          failed += (res && res.failed) || 0;
          // Part of it failed or was stopped: kept, so Undo here tries again what is not undone yet.
          if (res && (res.failed || res.stopped)) self.runs.unshift(id);
          else Object.keys(mine).forEach(function (k) { back[k] = true; });
        }, function (e) {
          failed++;
          self.runs.unshift(id);
          self.msg('ERROR', 'An undo failed: ' + (e && e.message ? e.message : String(e)));
        });
      });
    }, Promise.resolve()).then(function () {
      var stopped = self.stopping;
      self.putAway(false);
      self.state = 'listing';
      self.stopping = false;
      self.found.forEach(function (f) {
        if (!f.wrote || !back[f.p.id + ' ' + f.wrote]) return;
        f.undone = true;
        if (f.wroteOn) f.wroteOn.textContent = 'Undone';
      });
      self.marks.forEach(function (m) { if (m.done && back[m.p.id + ' custom_fields.' + self.st.e1IgnoreField]) m.doneLabel = 'Undone'; });
      self.msg('INFO', 'Undo ' + (stopped ? 'stopped' : 'finished') + ': ' + plural(made, 'performer') + ' put back' +
        (left ? ', ' + plural(left, 'change') + ' not undone' : '') + (failed ? ', ' + plural(failed, 'failure') : '') +
        '. Rescan to list what is missing or erroneous now.');
      self.progressEl.textContent = (stopped ? 'Undo stopped: ' : 'Undone: ') + plural(made, 'performer') + ' put back' +
        (left ? '; ' + plural(left, 'change') + ' not undone, the log says why' : '') + '.';
      self.sync();
      if (made) refreshStashPage();
    });
  };

  // While a run writes, its lines join the list once a second, together, as Stash-Box Sync's do: scrolling to each one laid the whole list out again.
  Run.prototype.msg = function (kind, message) {
    var line = el('div', 'pat-line pat-' + kind), self = this;
    line.textContent = '[' + kind + '] ' + message;
    idMarks(line);
    (this._logWait = this._logWait || []).push(line);
    if (this.state !== 'applying' && this.state !== 'undoing') this.flushLog();
    else if (!this._logTimer) this._logTimer = setTimeout(function () { self.flushLog(); }, 1000);
    this.logText.push('[' + kind + '] ' + message);
    this.logDropped += keepLog(this.logText);
    return line;
  };
  Run.prototype.flushLog = function () {
    var list = this.listEl;
    clearTimeout(this._logTimer);
    this._logTimer = null;
    (this._logWait || []).forEach(function (n) { list.appendChild(n); });
    this._logWait = null;
    // A button on a line leaves the list where it is: the next line to press is beside it, and the log is at the far end.
    if (list.scrollTop != null && !this.stayPut) list.scrollTop = list.scrollHeight;
  };

  Run.prototype.logLines = function () {
    var lines = [this.progressEl.textContent, ''], self = this, last = null;
    this.found.forEach(function (f) {
      if (f.p !== last) { last = f.p; lines.push('Performer "' + f.p.name + '" [' + f.p.id + ']'); }
      var rv = f.review, name = self.names[f.c.tag] ? tagQuoted(self.names[f.c.tag], f.c.tag) : '"' + f.c.tag + '"';
      var why = f.reason ? trim(f.reason.value) : f.reasonWas || '';
      // A review is said as one - the tag kept or kept off, with its reason - never as a line taking a tag off.
      lines.push('  ' + (f.undone ? '[undone] ' : f.done ? '[done] ' : f.keep && f.keep.checked ? (rv ? '[update] ' : '[keep] ') : f.box.checked ? (rv ? '[drop] ' : '[x] ') : '[ ] ') +
        (rv ? (rv.stale ? 'stale review ' : 'review ') + name + ' kept' + (rv.off ? ' off' : '') + (why ? ' - Reason: "' + why + '"' : '')
          : (f.kind === 'add' ? '+ ' : '- ') + name + ' ' + (f.kind === 'add' ? 'from ' : 'against ') + f.c.why));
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
    if (this.closeBtn.disabled) return;
    this.alive = false;
    C.pressDisarm(this);
    C.unwireEscape(this);
    if (this.backdrop && this.backdrop.parentNode) this.backdrop.parentNode.removeChild(this.backdrop);
    _active = null;
  };

  // ── The Country Map ───────────────────────────────────────────────────────
  //
  // Read-only: what each country decides, from the settings and the tags as they read now. The
  // countries are the ones Stash lists, spelled as the performer page spells them, and any code a
  // row or region names besides. Not the browser's list: that also names retired codes after today's
  // country - DD as Germany, ZR as Congo - which have no flag.
  var countryNames = C.countryTable;
  // A code outside that list, as a row or region may hold one: the browser's name for it, EU's say.
  function codeName(c) {
    try {
      var n = new Intl.DisplayNames(['en'], { type: 'region' }).of(c);
      if (n && n !== c && !/unknown/i.test(n)) return n;
    } catch (e) { /* no such name */ }
    return '(a code no country has)';
  }
  // The map as data, which the text and the drawing both read. Each region row whose tag no other row's is above, its
  // sub-regions under it - a row whose tag is under another row's in the tree - with the country tags under each and the
  // codes taking the region's tag, having none of their own; then every code by country, with why it gets what it gets.
  function countryMapData(st, ix, ids, parents, countries, planner) {
    var R = rulesOf(st, ids, countries), names = countryNames(), c;
    function tagName(id) { return ix.byId[id] ? ix.byId[id].name : id; }
    var byCode = (countries || {}).byCode || {}, rowOf = {}, codeOf = {};
    R.regions.forEach(function (g) { if (!rowOf[g.id]) rowOf[g.id] = g; });
    Object.keys(byCode).forEach(function (k) { if (byCode[k]) codeOf[byCode[k]] = k; });
    // The nearest region row above a tag, through any tags between.
    function upper(id) {
      var seen = {}, queue = (parents[id] || []).slice();
      while (queue.length) {
        var x = queue.shift();
        if (seen[x]) continue;
        seen[x] = true;
        if (rowOf[x]) return rowOf[x];
        queue = queue.concat(parents[x] || []);
      }
      return null;
    }
    var subs = {}, tops = [];
    R.regions.forEach(function (g) {
      if (rowOf[g.id] !== g) return;
      var up = upper(g.id);
      if (up && up !== g) (subs[up.id] = subs[up.id] || []).push(g); else tops.push(g);
    });
    var kids = {};
    Object.keys(parents).forEach(function (id) { parents[id].forEach(function (pid) { (kids[pid] = kids[pid] || []).push(id); }); });
    var nameOf = function (k) { return hasOwn(names, k) ? names[k] : codeName(k); };
    function node(g, depth) {
      return { id: g.id, name: tagName(g.id), n: g.n, depth: depth,
        flags: (kids[g.id] || []).filter(function (k) { return hasOwn(codeOf, k); }).sort(function (x, y) { return codeOf[x] < codeOf[y] ? -1 : 1; })
          .map(function (k) { return { code: codeOf[k], country: nameOf(codeOf[k]), id: k, name: tagName(k) }; }),
        takes: g.codes.filter(function (k) { return R.from[k] === 'its region' && R.origin[k].indexOf(g.id) !== -1; })
          .map(function (k) { return { code: k, country: nameOf(k) }; }),
        subs: (subs[g.id] || []).map(function (x) { return node(x, depth + 1); }) };
    }
    var all = {};
    for (c in names) if (hasOwn(names, c)) all[c] = true;
    for (c in R.origin) if (hasOwn(R.origin, c)) all[c] = true;
    var withOrigin = 0;
    var rows = Object.keys(all).map(function (k) {
      var got = hasOwn(R.origin, k) ? R.origin[k] : [], from = R.from[k] || '', country = nameOf(k), excepted = /^Exception /.test(from);
      // What a performer ends up with: a tag Prune would take straight off is not added (`dropPruned`).
      var off = planner && got.length > 1 ? planner.plan({ mode: 'prune', tagIds: got }).remove : [];
      var kept = got.filter(function (id) { return off.indexOf(id) === -1; });
      if (kept.length) withOrigin++;
      var named = kept.map(tagName).join(' and ');
      var lists = R.regions.filter(function (g) { return got.indexOf(g.id) !== -1 && g.codes.indexOf(k) !== -1; }).map(function (g) { return g.n; });
      var NONE = ', so a performer from here gets no origin tag, and one they carry is not checked.';
      return { code: k, country: country, none: !kept.length,
        tags: kept.map(function (id) { return { id: id, name: tagName(id), from: excepted ? from : from === 'its flag' && id === got[0] ? 'its flag' : 'its region' }; }),
        why: country + ' (' + k + '): ' + (
          !kept.length && from ? from + ' claims it and names no tag there is' + NONE
            : !kept.length && hasOwn(R.listed, k) ? 'a region lists it, but no tag has that region\'s name' + NONE
              : !kept.length ? 'no tag holds this flag, no region lists it and no exception names it' + NONE
                : excepted ? from + ' names it, which beats a flag and a region, so ' + named + ' goes on a performer from here.'
                  : (from === 'its flag' ? tagName(got[0]) + ' holds its flag' : 'no tag holds its flag') +
                    (lists.length ? ' and Region' + (lists.length > 1 ? 's ' : ' ') + lists.join(' and ') + (lists.length > 1 ? ' list it' : ' lists it') : '') +
                    ', so ' + named + (kept.length > 1 ? ' go' : ' goes') + ' on a performer from here.' +
                    (off.length ? ' Prune would take ' + off.map(tagName).join(' and ') + ' straight off, the country\'s tag being under ' +
                      (off.length > 1 ? 'them, so they are' : 'it, so it is') + ' not added.' : '')) };
    }).sort(function (x, y) { return x.country.localeCompare(y.country); });
    // A country in more than one region: listed in two boxes, or its own tag under two regions' in the tree.
    function regionsAbove(id) {
      var out = [], seen = {};
      (function walk(x) {
        (parents[x] || []).forEach(function (pid) {
          if (seen[pid]) return;
          seen[pid] = true;
          if (rowOf[pid]) out.push(rowOf[pid]); else walk(pid);
        });
      }(id));
      return out;
    }
    var rowByCode = {};
    rows.forEach(function (r) { rowByCode[r.code] = r; });
    var multi = Object.keys(all).map(function (k) {
      var held = {}, list = [], excepted = /^Exception /.test(R.from[k] || '');
      // An exception beats the regions: such a place goes by the tag it names, and is in none of them for the list below.
      var own = excepted ? (R.origin[k] || [])[0] : byCode[k];
      if (excepted && rowOf[own]) { held[own] = true; list.push({ id: own, name: tagName(own), n: rowOf[own].n, listed: false }); }
      if (!excepted) R.regions.forEach(function (g) { if (g.codes.indexOf(k) !== -1 && !held[g.id]) { held[g.id] = true; list.push({ id: g.id, name: tagName(g.id), n: g.n, listed: true }); } });
      if (own) regionsAbove(own).forEach(function (g) { if (!held[g.id]) { held[g.id] = true; list.push({ id: g.id, name: tagName(g.id), n: g.n, listed: false }); } });
      rowByCode[k].regions = list;
      return !excepted && list.length > 1 ? { code: k, country: nameOf(k), regions: list } : null;
    }).filter(Boolean).sort(function (x, y) { return x.country.localeCompare(y.country); });
    return { tops: tops.map(function (g) { return node(g, 1); }), regions: R.regions.length, rows: rows, multi: multi, withOrigin: withOrigin, none: rows.length - withOrigin };
  }
  var MAP_TAKES = 'Take the region\'s tag, having no tag of their own', MAP_NONE = 'no origin tag', MAP_MULTI = 'In more than one region';
  var MAP_KINDS = [{ key: 'withOrigin', tagged: true, label: 'With an origin tag', tip: '# The countries giving a performer an origin tag, and which\nHover a line for why.' },
    { key: 'noOrigin', tagged: false, label: 'No origin tag', tip: '# The countries giving a performer no origin tag\nHover a line for why.' }];
  // A country's why, "Country (XX): ...", laid out (ᝯㄝₓ Core's `# `): the country the lead, the why under it. The map's line keeps it plain.
  function whyTip(why) {
    var at = why.indexOf(': ');
    return at === -1 ? '# ' + C.tipEsc(why.replace(/\.$/, '')) : '# ' + C.tipEsc(why.slice(0, at)) + '\n' + C.tipEsc(why.charAt(at + 2).toUpperCase() + why.slice(at + 3));
  }
  function mapRegionHead(D) { return 'By region: ' + plural(D.tops.length, 'region') + ', ' + plural(D.regions - D.tops.length, 'sub-region'); }
  function mapCountryHead(D) { return 'By country: ' + plural(D.rows.length, 'code') + ' - ' + D.withOrigin + ' with an origin tag, ' + D.none + ' with none'; }
  // The map as plain text, for Copy: `[text, kind]`, kind 'head', 'none' (no origin tag) or ''.
  function countryMapText(D) {
    var lines = [[mapRegionHead(D), 'head']];
    (function walk(list) {
      list.forEach(function (g) {
        var pad = new Array(g.depth + 1).join('  ');
        lines.push([pad + tagText(g.name, g.id) + (g.depth > 1 ? ' (a sub-region)' : ''), '']);
        g.flags.forEach(function (x) { lines.push([pad + '  ' + tagText(x.name, x.id) + ': ' + x.code, '']); });
        if (g.takes.length) lines.push([pad + '  ' + MAP_TAKES + ': ' + g.takes.map(function (x) { return x.code; }).join(' '), '']);
        walk(g.subs);
      });
    }(D.tops));
    if (D.multi.length) {
      lines.push([MAP_MULTI + ': ' + plural(D.multi.length, 'code'), 'head']);
      D.multi.forEach(function (m) { lines.push([m.code + '  ' + m.country + ': ' + m.regions.map(function (g) { return tagText(g.name, g.id); }).join(', '), '']); });
    }
    lines.push([mapCountryHead(D), 'head']);
    MAP_KINDS.forEach(function (K) {
      var rows = D.rows.filter(function (r) { return !r.none === K.tagged; });
      if (!rows.length) return;
      lines.push([K.label + ': ' + plural(rows.length, 'code'), 'head']);
      rows.forEach(function (r) {
        lines.push([r.code + '  ' + r.country + ': ' + (r.none ? MAP_NONE : r.tags.map(function (x) { return tagText(x.name, x.id) + ' (' + x.from + ')'; }).join(', ')), r.none ? 'none' : '']);
      });
    });
    return lines;
  }
  function countryMapLines(st, ix, ids, parents, countries, planner) { return countryMapText(countryMapData(st, ix, ids, parents, countries, planner)); }

  // Which folds are open, in this browser, so the map opens as it was left.
  var MAP_FOLDS = 'pat-map-folds';
  function mapFolds() {
    try { return storedBag(JSON.parse(window.localStorage.getItem(MAP_FOLDS))); } catch (e) { return {}; }
  }
  // Returns its rows by code, a country's in every fold.
  function drawCountryMap(list, D) {
    var folds = mapFolds(), why = {}, byCode = {};
    D.rows.forEach(function (r) { why[r.code] = r.why; });
    // A link in a fold's heading opens the tag, by mouse and by key, and leaves the fold as it is.
    function tagLink(id, name, inHead) {
      var a = el('a', 'pat-ent', name);
      a.href = '/tags/' + id;
      a.target = linkTarget();
      a.rel = 'noopener noreferrer';
      a.title = name;
      entityTip(a, 'tags', String(id));
      if (inHead) ['click', 'keydown'].forEach(function (ev) { a.addEventListener(ev, function (e) { e.stopPropagation(); }); });
      return a;
    }
    function fold(parent, key, startOpen, tip, fill) {
      var open = hasOwn(folds, key) ? !!folds[key] : startOpen;
      var head = parent.appendChild(el('div', 'pat-map-fold gttx-fold'));
      var twisty = head.appendChild(el('span', 'gttx-twisty', open ? '▾' : '▸'));
      fill(head);
      var body = parent.appendChild(el('div', 'pat-map-body'));
      function show() {
        twisty.textContent = open ? '▾' : '▸';
        body.style.display = open ? '' : 'none';
        foldable(head, open, tip + '\n---\n' + (open ? 'Click to fold it away.' : 'Click to open it.'));
      }
      head.addEventListener('click', function () {
        open = !open;
        folds[key] = open;
        try { window.localStorage.setItem(MAP_FOLDS, JSON.stringify(folds)); } catch (e) { /* kept for this dialog alone */ }
        show();
      });
      show();
      return body;
    }
    function countryRow(parent, x, tip) {
      var row = parent.appendChild(el('div', 'pat-map-row' + (x.none ? ' pat-map-none' : '')));
      row.appendChild(el('span', null, flagOf(x.code)));
      row.appendChild(el('span', null, x.country));
      row.appendChild(el('span', 'pat-map-code', x.code));
      // Its performer count, drawn while Performer Count is on.
      var perfs = row.appendChild(el('span', 'pat-map-perfs pat-hidden'));
      perfs.appendChild(el('i'));
      perfs.appendChild(el('span'));
      row.title = tip && whyTip(tip);
      (byCode[x.code] = byCode[x.code] || []).push(row);
      return row;
    }
    function region(parent, g) {
      var held = (function total(x) { return x.flags.length + x.takes.length + x.subs.reduce(function (sum, y) { return sum + total(y); }, 0); }(g));
      var body = fold(parent, 'region' + g.id, false, '# Region ' + g.n + '\nThe countries whose tags are under ' + C.tipEsc(g.name) + ', and those taking its tag.', function (head) {
        head.appendChild(tagLink(g.id, g.name, true));
        head.appendChild(el('span', 'pat-map-count', plural(held, 'country', 'countries') + (g.depth > 1 ? ', a sub-region' : '')));
      });
      if (g.flags.length) {
        var flags = body.appendChild(el('div', 'pat-map-cols'));
        g.flags.forEach(function (x) { countryRow(flags, { code: x.code, country: x.country }, why[x.code] || '').appendChild(tagLink(x.id, x.name)); });
      }
      if (g.takes.length) {
        body.appendChild(el('div', 'pat-map-sub', MAP_TAKES + ':'));
        var takes = body.appendChild(el('div', 'pat-map-cols'));
        g.takes.forEach(function (x) { countryRow(takes, x, why[x.code] || ''); });
      }
      g.subs.forEach(function (x) { region(body, x); });
    }
    var regions = fold(list, 'byRegion', true, '# Each region, the countries whose tags are under it and those taking its tag', function (head) {
      head.appendChild(el('span', null, mapRegionHead(D)));
    });
    D.tops.forEach(function (g) { region(regions, g); });
    if (D.multi.length) {
      var multi = fold(list, 'multi', true, '# The countries a region\'s box lists together with another\nOr whose own tag is under more than one region in the tree.', function (head) {
        head.appendChild(el('span', 'pat-MARK', MAP_MULTI));
        head.appendChild(el('span', 'pat-map-count', plural(D.multi.length, 'code')));
      }).appendChild(el('div', 'pat-map-cols3'));
      D.multi.forEach(function (m) {
        var row = countryRow(multi, m, m.country + ' (' + m.code + '): ' + m.regions.map(function (g) {
          return g.listed ? 'Region ' + g.n + ' lists it' : 'its tag is under ' + g.name;
        }).join('; ') + '.');
        m.regions.forEach(function (g) { row.appendChild(tagLink(g.id, g.name)); });
      });
    }
    var byCountry = fold(list, 'byCountry', true, '# Every country and the origin tag a performer from there gets, by name', function (head) {
      head.appendChild(el('span', null, mapCountryHead(D)));
    });
    MAP_KINDS.forEach(function (K) {
      var rows = D.rows.filter(function (r) { return !r.none === K.tagged; });
      if (!rows.length) return;
      var cols = fold(byCountry, K.key, true, K.tip, function (head) {
        head.appendChild(el('span', null, K.label));
        head.appendChild(el('span', 'pat-map-count', plural(rows.length, 'code')));
      }).appendChild(el('div', 'pat-map-cols3'));
      rows.forEach(function (r) {
        var row = countryRow(cols, r, r.why);
        r.tags.forEach(function (x) {
          row.appendChild(tagLink(x.id, x.name));
          row.appendChild(el('span', 'pat-map-code', '(' + x.from + ')'));
        });
      });
    });
    return byCode;
  }

  // ── Pick Countries: a region's codes ticked off a list ─────────────────────
  //
  // The user, 2026-10-30: codes in a box are no names. Every country Stash lists, with its flag, name and code, ticked where
  // the box lists it, in groups as the list opens (2026-10-31): this region's, the free, and those in another region or an
  // exception, by which. A row stays where it is as it is ticked, so nothing moves under the pointer; pressing List sorts the groups
  // again (the user, 2026-11-01: a country clicked on the map was still under Free), the pointer on no row then. Done puts the ticked
  // codes in the box, the ones it held first in their order, and Save writes them as any change in the dialog. Escape closes this alone.
  function flagOf(code) { return !/^[A-Za-z]{2}$/.test(code) ? '' : String.fromCodePoint(0x1F1E6 + code.charCodeAt(0) - 65, 0x1F1E6 + code.charCodeAt(1) - 65); }
  // List or Map, by two buttons, remembered in this browser under `key`; `show(view)` draws the one chosen.
  function viewChooser(parent, key, show) {
    var bar = parent.appendChild(el('div', 'pat-views')), now = 'list', btns = {};
    try { if (window.localStorage.getItem(key) === 'map') now = 'map'; } catch (e) { /* the list, then */ }
    function draw() {
      Object.keys(btns).forEach(function (k) { paintButton(btns[k], k === now ? 'btn-primary' : 'btn-secondary'); btns[k].setAttribute('aria-pressed', k === now ? 'true' : 'false'); });
      show(now);
    }
    [['list', 'List', '# Show the countries as a list\nIt holds everything the map shows, and works by keyboard.'],
      ['map', 'Map', '# Show the countries on a world map\nA place too small to press has a dot as well.']].forEach(function (v) {
      var b = btns[v[0]] = bar.appendChild(button(v[1], 'pat-view-' + v[0]));
      b.title = v[2];
      b.addEventListener('click', function () {
        now = v[0];
        try { window.localStorage.setItem(key, now); } catch (e) { /* kept for this dialog alone */ }
        draw();
      });
    });
    draw();
    return bar;
  }

  // The world map: one SVG file of this plugin's (`.tools/make-world-map.js`), read when a map first opens - the browser caches
  // it, and nothing stays once the dialog closes - and drawn inline, so a country, by its `data-code`, can be painted and pressed.
  // `o`: `hint`, the line under the map at rest; `info(code)`, the line while over a country; `click(code)`, if pressing does anything.
  var WORLD_URL = '/plugin/' + PLUGIN_ID + '/assets/map/world.svg', WORLD_MIN = 40, WORLD_BAND = 4, WORLD_BAND_LIGHT = 8;
  function worldView(parent, o) {
    var stage = parent.appendChild(el('div', 'pat-worldstage'));
    var bar = parent.appendChild(el('div', 'pat-worldbar'));
    var info = parent.appendChild(el('div', 'pat-worldinfo', o.hint));
    var api = { nodes: {}, hits: {}, svg: null, bar: bar, paint: function (fn) { api.painter = fn; if (!api.svg) return; paintAll(); } };
    // The line under the map at rest, changed - and shown now unless a place is under the pointer.
    api.hint = function (t) { o.hint = t; if (!hovered) info.textContent = t; };
    var hovered = null;
    function paintAll() {
      Object.keys(api.nodes).forEach(function (c) {
        var look = api.painter(c) || {};
        api.nodes[c].forEach(function (n) {
          n.setAttribute('class', (look.cls || '') + (c === hovered ? ' pat-w-hover' : ''));
          n.style.fill = look.mix ? 'url(#' + bandsOf(look.mix) + ')' : look.fill || '';
          var edge = look.mix ? look.mix[0] : look.fill;
          if (n.hasAttribute('data-isle')) { if (edge) n.style.setProperty('--pat-isle', edge); else n.style.removeProperty('--pat-isle'); }
        });
      });
    }
    // Diagonal bands of several colors, each `WORLD_BAND` pixels wide at any zoom (the user, 2026-10-31), and wider where every color is
    // light, as those are the hardest to tell apart: one repeating gradient per set of colors, in screen pixels through its transform, which
    // `fit` keeps current. Not a pattern: its tiles let the map's background through at every edge, which dulled white and yellow to one
    // gray (seen 2026-10-31).
    var bands = {}, NS = 'http://www.w3.org/2000/svg';
    function isLight(hex) {
      var n = parseInt(hex.slice(1), 16);
      return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255 > 0.6;
    }
    function bandsOf(colors) {
      var key = colors.join();
      if (bands[key]) return bands[key].id;
      var defs = svg.querySelector('defs') || svg.insertBefore(document.createElementNS(NS, 'defs'), svg.firstChild);
      var band = defs.appendChild(document.createElementNS(NS, 'linearGradient'));
      band.id = 'pat-w-bands-' + Object.keys(bands).length;
      band.setAttribute('gradientUnits', 'userSpaceOnUse');
      band.setAttribute('spreadMethod', 'repeat');
      ['x1', 'y1', 'y2'].forEach(function (a) { band.setAttribute(a, '0'); });
      band.setAttribute('x2', String((colors.every(isLight) ? WORLD_BAND_LIGHT : WORLD_BAND) * colors.length));
      colors.forEach(function (c, i) {
        [i, i + 1].forEach(function (at) {
          var stop = band.appendChild(document.createElementNS(NS, 'stop'));
          stop.setAttribute('offset', String(at / colors.length));
          stop.setAttribute('stop-color', c);
        });
      });
      bands[key] = band;
      scaleBands(band);
      return band.id;
    }
    function scaleBands(band) {
      var m = svg.getScreenCTM && svg.getScreenCTM(), rect = stage.getBoundingClientRect ? stage.getBoundingClientRect() : null;
      var perUnit = m && m.a ? m.a : rect && rect.width ? rect.width / b.w : w0 / b.w;
      band.setAttribute('gradientTransform', 'rotate(45) scale(' + (Math.round(1e4 / perUnit) / 1e4) + ')');
    }
    function flashPlace(c) {
      // Core's own flash cannot take a shape, whose className is no string; a stray span asks it whether flashes are on.
      if (!/gttx-updated/.test(C.updated(el('span')).className)) return;
      api.nodes[c].forEach(function (n) {
        n.classList.add('pat-w-changed');
        setTimeout(function () { n.classList.remove('pat-w-changed'); }, 2500);
      });
    }
    // The place under the pointer, ringed, shape and dot alike: from a dot's wider press area too.
    function hover(c) {
      [[hovered, 'remove'], [c, 'add']].forEach(function (h) {
        if (h[0] && api.nodes[h[0]]) api.nodes[h[0]].forEach(function (n) { n.classList[h[1]]('pat-w-hover'); });
      });
      hovered = c;
    }
    var svg = null, w0 = 1000, h0 = 500, b = { x: 0, y: 0, w: 1000 }, dots = [], hitDots = [], dragged = false;
    // The zoom slider: 0 the whole map, each step the same factor, so a step looks alike anywhere along it.
    bar.appendChild(el('span', 'pat-worldend', 'Whole map'));
    var slider = bar.appendChild(el('input', 'pat-worldzoom'));
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.value = '0';
    slider.disabled = true;
    slider.title = 'Not until the map is read.';
    function fit() {
      b.w = Math.max(WORLD_MIN, Math.min(w0, b.w));
      var h = b.w * h0 / w0;
      // Sideways the map wraps (the user, 2026-11-02): its copy, a map's width to the right, shows past the edge.
      b.x = ((b.x % w0) + w0) % w0;
      b.y = Math.max(0, Math.min(h0 - h, b.y));
      svg.setAttribute('viewBox', [b.x, b.y, b.w, h].join(' '));
      // A dot keeps its size on the screen as the map zooms.
      dots.forEach(function (d) { d.setAttribute('r', String(Math.round(220 * b.w / w0) / 100)); });
      hitDots.forEach(function (d) { d.setAttribute('r', String(Math.round(440 * b.w / w0) / 100)); });
      slider.value = String(Math.round(100 * Math.log(w0 / b.w) / Math.log(w0 / WORLD_MIN)));
      stage.classList.toggle('pat-whole', b.w >= w0);
      Object.keys(bands).forEach(function (k) { scaleBands(bands[k]); });
    }
    // Band widths need the map on the screen: drawn hidden, or after the window changed size, they are read again.
    if (window.ResizeObserver) new window.ResizeObserver(function () { Object.keys(bands).forEach(function (k) { scaleBands(bands[k]); }); }).observe(stage);
    function zoom(f, px, py) {
      var x = px === undefined ? b.x + b.w / 2 : px, y = py === undefined ? b.y + b.w * h0 / w0 / 2 : py;
      var to = Math.max(WORLD_MIN, Math.min(w0, b.w * f)), k = to / b.w;
      b.x = x - (x - b.x) * k;
      b.y = y - (y - b.y) * k;
      b.w = to;
      fit();
    }
    slider.addEventListener('input', function () {
      zoom(w0 * Math.pow(WORLD_MIN / w0, Number(slider.value) / 100) / b.w);
    });
    api.key = function (rows) {
      var keys = api.keyBar || (api.keyBar = parent.appendChild(el('div', 'pat-worldbar')));
      while (keys.firstChild) keys.removeChild(keys.firstChild);
      rows.forEach(function (r) {
        var k = keys.appendChild(el('span', 'pat-worldkey'));
        k.title = r.tip || r.label;
        // A scale: a bar of its colors, its values under it where each falls.
        if (r.scale) {
          var strip = k.appendChild(el('span', 'pat-worldscale'));
          // None first: a rectangle marked 0 joined to the bar before its lowest value (the user, 2026-11-03).
          if (r.zero) {
            strip.classList.add('pat-haszero');
            var zero = strip.appendChild(el('span', 'pat-worldzero'));
            zero.style.background = r.zero.fill;
            zero.title = r.zero.tip;
            zero.appendChild(el('span', 'pat-worldtick', '0')).style.left = '50%';
          }
          strip.style.background = 'linear-gradient(to right,' + r.scale.stops.join(',') + ')';
          r.scale.ticks.forEach(function (t) {
            var at = strip.appendChild(el('span', 'pat-worldtick', t.label));
            at.style.left = t.at + '%';
            at.title = t.tip;
          });
          k.appendChild(el('span', null, r.label));
          return;
        }
        var sw = k.appendChild(el('span', 'pat-worldswatch'));
        sw.style.background = r.fill || r.swatch;
        if (r.edge) sw.style.border = r.edge;
        k.appendChild(el('span', null, r.label));
      });
    };
    api.ready = window.fetch(WORLD_URL).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }).then(function (text) {
      var parsed = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
      if (!parsed || parsed.nodeName !== 'svg') throw new Error('world.svg is not an SVG');
      svg = api.svg = document.importNode(parsed, true);
      var box = String(svg.getAttribute('viewBox')).split(' ');
      w0 = Number(box[2]);
      h0 = Number(box[3]);
      b.w = w0;
      // A dot takes the pointer over twice its size: a clear circle of the code's, under every dot, so a dot drawn there still wins.
      var first = svg.querySelector('circle[data-code]');
      Array.prototype.forEach.call(svg.querySelectorAll('circle[data-code]'), function (d) {
        var hit = d.cloneNode(false);
        hit.setAttribute('class', 'pat-worldhit');
        d.parentNode.insertBefore(hit, first);
      });
      // The map, then a copy a map's width to each side, for the wrap: a stage wider than the map shows past both edges of the
      // view, so one copy alone left a blank strip on one side (seen 2026-11-02). Each place's shapes, dots and press areas in all three.
      var whole = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      while (svg.firstChild) whole.appendChild(svg.firstChild);
      svg.appendChild(whole);
      [w0, -w0].forEach(function (dx) { svg.appendChild(whole.cloneNode(true)).setAttribute('transform', 'translate(' + dx + ' 0)'); });
      Array.prototype.forEach.call(svg.querySelectorAll('[data-code]'), function (n) {
        var c = n.getAttribute('data-code');
        if (n.getAttribute('class') === 'pat-worldhit') { hitDots.push(n); (api.hits[c] = api.hits[c] || []).push(n); return; }
        (api.nodes[c] = api.nodes[c] || []).push(n);
        if (n.nodeName === 'circle') dots.push(n);
      });
      svg.addEventListener('mouseover', function (e) {
        var t = e.target, c = t.getAttribute ? t.getAttribute('data-code') : null, name = t.getAttribute ? t.getAttribute('data-name') : null;
        info.textContent = c ? o.info(c) : name ? name + ': Stash lists no country code for this place.' : o.hint;
        hover(c);
      });
      svg.addEventListener('mouseleave', function () { info.textContent = o.hint; hover(null); });
      svg.addEventListener('wheel', function (e) {
        var m = svg.getScreenCTM && svg.getScreenCTM();
        if (!m) return;
        e.preventDefault();
        if (stage.classList.contains('pat-dragging')) return;   // a drag keeps the scale it began at
        zoom(e.deltaY < 0 ? 0.8 : 1.25, (e.clientX - m.e) / m.a, (e.clientY - m.f) / m.d);
        C.updated(slider);
      }, { passive: false });
      svg.addEventListener('pointerdown', function (e) {
        var m = svg.getScreenCTM && svg.getScreenCTM();
        if (!m) return;
        var sx = e.clientX, sy = e.clientY, bx = b.x, by = b.y;
        dragged = false;
        function move(ev) {
          if (!ev.buttons) { up(); return; }   // the release went elsewhere
          var dx = ev.clientX - sx, dy = ev.clientY - sy;
          if (!dragged && Math.abs(dx) + Math.abs(dy) < 5) return;
          dragged = true;
          if (b.w < w0) stage.classList.add('pat-dragging');
          b.x = bx - dx / m.a;
          b.y = by - dy / m.d;
          fit();
        }
        function up() {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          window.removeEventListener('pointercancel', up);
          stage.classList.remove('pat-dragging');
        }
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
      });
      if (o.click) {
        svg.addEventListener('click', function (e) {
          // The press that ends a drag moved the map; it ticks nothing.
          if (dragged) { dragged = false; return; }
          var c = e.target.getAttribute ? e.target.getAttribute('data-code') : null;
          if (c) { o.click(c); info.textContent = o.info(c); flashPlace(c); }
        });
      }
      stage.appendChild(svg);
      bar.insertBefore(el('span', 'pat-worldend', Math.round(w0 / WORLD_MIN) + 'x'), slider.nextSibling);
      slider.disabled = false;
      slider.title = '# Zoom the map, around its middle\nAll the way left is the whole map. The mouse wheel zooms too, around the pointer, and the arrow keys move this slider.';
      fit();
      if (api.painter) paintAll();
    }).then(null, function (e) {
      stage.appendChild(el('div', 'pat-warn', 'The map could not be read: ' + (e && e.message ? e.message : String(e)) + '. The list still holds every country.'));
    });
    return api;
  }

  // A place's card on the map, opening with the place itself (the user, 2026-10-31): the tag below it may be its region's, which
  // names no country. On hover alone, as no country joins the keyboard's way through the dialog, which the list serves.
  // `alt()`: another card in its place, while it returns one - `{ text, cards }`.
  // By the pointer and inside the dialog (the user, 2026-11-03): a place across the 180° line - Russia, the US, Fiji, Kiribati,
  // New Zealand - has a box the map's width, which put its card on the map's far side, and past the dialog's edge once moved.
  function placeCard(node, r, alt) {
    var tag = r.tags[0], on = false;
    var lead = r.country + ' (' + r.code + ')' + (!tag ? ': no origin tag.' : tag.from === 'its flag' ? '' : tag.from === 'its region' ? ', no tag of its own:' : ', by ' + tag.from + ':');
    node.addEventListener('mouseenter', function (e) {
      on = true;
      var at = { x: e.clientX, y: e.clientY }, within = node.closest('.pat-modal'), other = alt && alt();
      if (other) { C.tipOpen(node, other.text, null, { cards: other.cards, at: at, within: within }); return; }
      if (!tag) { C.tipOpen(node, lead, null, { at: at, within: within }); return; }
      C.entityTipDetail('tags', String(tag.id)).then(function (d) {
        var x = { at: at, within: within };
        Object.keys(d || {}).forEach(function (k) { x[k] = d[k]; });
        if (on && node.isConnected) C.tipOpen(node, lead + '\n' + (d ? d.text : tag.name), d ? d.img : null, x);
      });
    });
    node.addEventListener('mouseleave', function () { on = false; C.tipClose(); });
  }

  // A region's color: the color dot its tag's name holds, as the user's tree names them (👫🌐⚪Euro), else one no region's dot
  // has taken. Checked with `dataviz`'s validator over the regions that touch on the map: red and green, and brown and red for
  // colorblind readers, are close, so the legend and the line under the map name each country's region as well.
  var WORLD_DOTS = { '⚪': '#e6e6e6', '⚫': '#3d4349', '🔴': '#d93f34', '🟠': '#f7a13d', '🟡': '#f6e05e', '🟢': '#2f9e5b', '🔵': '#2f7fd6', '🟣': '#d29bff', '🟤': '#9a6a3f' };
  var WORLD_DOT = /[⚪⚫🔴🟠🟡🟢🔵🟣🟤]/u, WORLD_OTHER = '#c9a0a0', WORLD_ELSE = '#56636d';
  function regionFills(D) {
    var seen = {}, legend = [], used = {};
    D.rows.forEach(function (r) {
      if (r.none) return;
      (r.regions || []).forEach(function (g) { if (!seen[g.id]) legend.push(seen[g.id] = { id: g.id, label: g.name, n: g.n }); });
    });
    legend.sort(function (x, y) { return x.n - y.n; });
    legend.forEach(function (x) { var m = WORLD_DOT.exec(x.label); if (m) { x.fill = WORLD_DOTS[m[0]]; used[x.fill] = true; } });
    var spare = Object.keys(WORLD_DOTS).map(function (k) { return WORLD_DOTS[k]; }).filter(function (c) { return !used[c]; });
    legend.forEach(function (x) { if (!x.fill) x.fill = spare.shift() || WORLD_OTHER; });
    return { legend: legend, byId: seen };
  }

  function pickCountries(n, box, boxes) {
    injectStyle();
    var names = countryNames(), had = codesOf(box.value), on = {}, listers = {}, excepted = {}, regionTag = {}, exceptionTag = {};
    had.forEach(function (c) { on[c] = true; if (!hasOwn(names, c)) names[c] = codeName(c); });
    var byNumber = function (x, y) { return x - y; }, regionNos = [], exceptionNos = [];
    Object.keys(boxes).forEach(function (k) {
      var m = REGION_KEY.exec(k), r = m ? Number(m[1]) : 0;
      if (!m || m[2] !== 'Codes' || r === n) return;
      regionNos.push(r);
      regionTag[r] = trim((boxes[regionTagKey(r)] || {}).value) || 'no tag';
      codesOf(boxes[k].value).forEach(function (c) { (listers[c] = listers[c] || []).push(r); });
    });
    Object.keys(boxes).forEach(function (k) {
      var m = EXCEPTION_KEY.exec(k), x = m ? Number(m[1]) : 0;
      if (!m) return;
      var row = originOf(boxes[k].value);
      exceptionNos.push(x);
      exceptionTag[x] = row.tag || 'no tag';
      row.codes.forEach(function (c) { if (!excepted[c] || x < excepted[c]) excepted[c] = x; });
    });
    regionNos.sort(byNumber);
    exceptionNos.sort(byNumber);
    var firstLister = function (c) { return listers[c] ? listers[c].slice().sort(byNumber)[0] : 0; };
    var run = { backdrop: el('div', 'pat-backdrop') };
    var modal = run.backdrop.appendChild(el('div', 'pat-modal pat-tall pat-pickmodal'));
    var head = modal.appendChild(el('div', 'pat-head'));
    head.appendChild(el('div', 'pat-title', PLUGIN_SHORT_NAME + ' - Pick Countries for Region ' + n));
    head.appendChild(el('div', 'pat-note', 'Tick the countries that take the region\'s tag, ' + (trim((boxes[regionTagKey(n)] || {}).value) || 'no tag yet') +
      '. A country in several regions takes each one\'s tag; where it has its own tag, a region\'s tag above that is not added.'));
    var find = head.appendChild(el('input', 'pat-pickfind'));
    find.type = 'text';
    find.placeholder = 'Find a country or code';
    find.title = '# Shows only the countries whose name or code holds what you type\nTicks are kept as the list narrows.';
    var tally = head.appendChild(el('div', 'pat-note'));
    // The scroller holds the columns, which only balance without a height of their own: they read down, never off to the right.
    var scroller = modal.appendChild(el('div', 'pat-log pat-pickscroll'));
    var sorted = Object.keys(names).sort(function (a, b) { return names[a].localeCompare(names[b]); });
    var groups = [], rows = [], rowOf = {}, drawnOn = {};
    function pickRow(list, c) {
      var row = list.appendChild(el('label', 'pat-pickrow'));
      var pick = row.appendChild(el('input'));
      pick.type = 'checkbox';
      pick.checked = !!on[c];
      pick.addEventListener('change', function () { on[c] = pick.checked; counted(); });
      row.appendChild(el('span', 'pat-pickflag', flagOf(c)));
      var text = row.appendChild(el('span', 'pat-picktext'));
      text.appendChild(el('span', null, names[c] + ' '));
      text.appendChild(el('span', 'pat-pickcode', c));
      var x = excepted[c], also = (listers[c] || []).slice().sort(byNumber);
      // Under its own heading an exception needs no saying; in this region's list nothing else says it.
      if (x && on[c]) text.appendChild(el('span', 'pat-MARK', ' - Exception ' + x + ', ' + exceptionTag[x] + ', beats this region'));
      var why = names[c] + ' (' + c + ')' + (x ? ': Exception ' + x + ', ' + exceptionTag[x] + ', names it, and an exception beats a region, so ticking it here changes nothing.'
        : also.length ? ': ' + also.map(function (r) { return 'Region ' + r + ', ' + regionTag[r]; }).join(', and ') + ', ' + (also.length > 1 ? 'list' : 'lists') + ' it too, and it takes each one\'s tag.' : '.');
      row.title = whyTip(why);
      var r = rowOf[c] = { c: c, row: row, text: text, pick: pick, words: (names[c] + ' ' + c).toLowerCase(), why: why };
      return r;
    }
    function group(label, tip, codes, cls) {
      if (!codes.length) return null;
      var g = { head: scroller.appendChild(el('div', 'pat-pickgroup' + (cls || ''), label)) };
      g.head.title = tip;
      var list = scroller.appendChild(el('div', 'pat-picklist'));
      g.rows = codes.map(function (c) { return pickRow(list, c); });
      rows = rows.concat(g.rows);
      groups.push(g);
      return g;
    }
    var howMany = function (codes) { return plural(codes.length, 'country', 'countries'); };
    function drawGroups() {
      scroller.textContent = '';
      groups = [];
      rows = [];
      rowOf = {};
      drawnOn = {};
      sorted.forEach(function (c) { if (on[c]) drawnOn[c] = true; });
      var mine = sorted.filter(function (c) { return on[c]; });
      var free = sorted.filter(function (c) { return !on[c] && !listers[c] && !excepted[c]; });
      var elsewhere = sorted.filter(function (c) { return !on[c] && (listers[c] || excepted[c]); });
      group('In this region: ' + howMany(mine), '# The countries ticked for this region when the list was last sorted\nAs it opened, or when **List** was last pressed.', mine);
      group('Free: ' + howMany(free), 'The countries no other region lists and no exception names.', free);
      if (elsewhere.length) {
        var any = exceptionNos.some(function (x) { return elsewhere.some(function (c) { return excepted[c] === x; }); });
        var outer = { head: scroller.appendChild(el('div', 'pat-pickgroup', (any ? 'In another region or an exception: ' : 'In another region: ') + howMany(elsewhere))), rows: [] };
        outer.head.title = '# The countries another region lists' + (any ? ' or an exception names' : '') + ', by which';
        groups.push(outer);
        exceptionNos.forEach(function (x) {
          var codes = elsewhere.filter(function (c) { return excepted[c] === x; });
          var g = group('Exception ' + x + ', ' + exceptionTag[x] + ': ' + howMany(codes) + ', ticking here changes nothing',
            '# An exception beats a region\nSo ticking one of these in this region changes nothing while the exception names it.', codes, ' pat-picksub');
          if (g) outer.rows = outer.rows.concat(g.rows);
        });
        regionNos.forEach(function (r) {
          var codes = elsewhere.filter(function (c) { return !excepted[c] && firstLister(c) === r; });
          var g = group('Region ' + r + ', ' + regionTag[r] + ': ' + howMany(codes), '# The countries Region ' + r + ' lists\nTicking one here gives it this region\'s tag as well.', codes, ' pat-picksub');
          if (g) outer.rows = outer.rows.concat(g.rows);
        });
      }
    }
    drawGroups();
    var world = null, holder = modal.appendChild(el('div', 'pat-mapholder pat-hidden'));
    // Ticked, and another region's or an exception's too: bands of the two (the user, 2026-11-02), the blue read off the theme as
    // the map draws, since a gradient's stop takes no CSS variable.
    var tickedBlue = '#7cc4ff';
    function paintMap() {
      if (!world) return;
      var q = trim(find.value).toLowerCase();
      world.paint(function (c) {
        var r = rowOf[c], dim = q && (!r || r.words.indexOf(q) === -1) ? ' pat-w-dim' : '', other = listers[c] || excepted[c];
        if (on[c] && other) return { cls: 'pat-w-on pat-w-also' + dim, mix: [tickedBlue, WORLD_ELSE] };
        return { cls: (on[c] ? 'pat-w-on' : other ? 'pat-w-other' : 'pat-w-free') + dim };
      });
    }
    function counted() {
      tally.textContent = plural(Object.keys(on).filter(function (c) { return on[c]; }).length, 'country', 'countries') + ' ticked.';
      paintMap();
    }
    counted();
    function filterRows() {
      var q = trim(find.value).toLowerCase();
      rows.forEach(function (r) { r.row.style.display = !q || r.words.indexOf(q) !== -1 ? '' : 'none'; });
      groups.forEach(function (g) { g.head.style.display = g.rows.some(function (r) { return r.row.style.display !== 'none'; }) ? '' : 'none'; });
    }
    find.addEventListener('input', function () { filterRows(); paintMap(); });
    // The groups as Done and opening the list again would show them, what moved flashing; with nothing changed the list stays as it is, scroll and all.
    function sortAgain() {
      var moved = sorted.filter(function (c) { return !!on[c] !== !!drawnOn[c]; });
      if (!moved.length) return;
      var said = groups.map(function (g) { return g.head.textContent; });
      drawGroups();
      filterRows();
      markAlso();
      moved.forEach(function (c) { C.updated(rowOf[c].row); });
      groups.forEach(function (g) { if (said.indexOf(g.head.textContent) === -1) C.updated(g.head); });
      scroller.scrollTop = 0;
    }
    viewChooser(head, 'pat-pick-view', function (view) {
      scroller.style.display = view === 'map' ? 'none' : '';
      holder.className = 'pat-mapholder' + (view === 'map' ? '' : ' pat-hidden');
      if (view !== 'map') sortAgain();
      if (view !== 'map' || world) return;
      world = worldView(holder, {
        hint: 'Click a country to tick or untick it. The wheel zooms, and dragging moves the map.',
        info: function (c) { return rowOf[c] ? (on[c] ? 'Ticked. ' : '') + rowOf[c].why : c; },
        click: function (c) {
          var r = rowOf[c];
          if (!r) return;
          r.pick.checked = !r.pick.checked;
          on[c] = r.pick.checked;
          counted();
        },
      });
      try { tickedBlue = window.getComputedStyle(holder).getPropertyValue('--gttx-accent').trim() || tickedBlue; } catch (e) { /* the default blue */ }
      world.key([{ label: 'Ticked', swatch: 'var(--gttx-accent,#7cc4ff)', tip: 'In this region\'s box, once you press Done.' },
        { label: 'Ticked, and in another region or an exception', swatch: 'repeating-linear-gradient(135deg,' + tickedBlue + ' 0 3px,' + WORLD_ELSE + ' 3px 6px)',
          tip: '# Diagonal bands of both\nTicked here, and another region lists it too or an exception names it. Hovering it says which.' },
        { label: 'Free', swatch: '#8a949c', tip: 'No other region lists it and no exception names it.' },
        { label: 'In another region or an exception', swatch: WORLD_ELSE, tip: '# Ticking one here gives it this region\'s tag as well\nAn exception beats a region.' }]);
      paintMap();
    });
    // A country in more than one region, marked: from the boxes as they stand, this one as the list was last sorted, and the tree, read once the list is up.
    var treeTags = null;
    function markAlso() {
      if (!treeTags) return;
      var ix = tagIndex(treeTags), st = {}, stored = storedSettings();
      Object.keys(stored).forEach(function (k) { if (!REGION_KEY.test(k) && !EXCEPTION_KEY.test(k)) st[k] = stored[k]; });
      Object.keys(boxes).forEach(function (k) { if (REGION_KEY.test(k) || EXCEPTION_KEY.test(k)) st[k] = boxes[k] === box ? Object.keys(drawnOn).join(' ') : boxes[k].value; });
      countryMapData(st, ix, resolveAll(st, ix).ids, parentsOf(treeTags), countryTags(treeTags)).multi.forEach(function (m) {
        var r = rowOf[m.code];
        if (!r) return;
        var shown = drawnOn[m.code] ? n : firstLister(m.code);
        var others = m.regions.filter(function (g) { return g.n !== shown; });
        if (others.length) r.text.appendChild(el('span', 'pat-MARK', ' - also ' + others.map(function (g) { return (g.listed ? 'Region ' + g.n + ', ' : 'under ') + g.name; }).join(' and ')));
      });
    }
    gqlRequest(MAP_TAGS, null).then(function (d) {
      if (!run.backdrop.parentNode) return;
      treeTags = ((d || {}).findTags || {}).tags || [];
      markAlso();
    }, function (e) {
      if (run.backdrop.parentNode) head.appendChild(el('div', 'pat-warn', 'The tags could not be read, so a country in more than one region is not marked: ' + (e && e.message ? e.message : String(e))));
    });
    var foot = modal.appendChild(el('div', 'pat-foot'));
    var done = foot.appendChild(button('Use Ticked Codes', 'pat-pickdone'));
    paintButton(done, 'btn-primary');
    done.title = '# Put the ticked codes in **Region ' + n + ' Countries**\nThe ones it held first in their order, the new ones after.\n---\n' +
      'Nothing is written until you press **Save**.';
    var cancel = run.closeBtn = foot.appendChild(button('Cancel', 'pat-pickcancel'));
    cancel.title = 'Close the list and leave the box as it was.';
    function close() {
      window.removeEventListener('keydown', onKey, true);
      if (run.backdrop.parentNode) run.backdrop.parentNode.removeChild(run.backdrop);
    }
    // Before the settings dialog's own Escape, which would close it too.
    function onKey(e) {
      if (e.key !== 'Escape' && e.keyCode !== 27) return;
      if (e.stopPropagation) e.stopPropagation();
      if (e.preventDefault) e.preventDefault();
      close();
    }
    done.addEventListener('click', function () {
      var kept = had.filter(function (c) { return on[c]; });
      var added = Object.keys(on).filter(function (c) { return on[c] && kept.indexOf(c) === -1; }).sort();
      var said = box.value;
      box.value = kept.concat(added).join(' ');
      if (box.value !== said) C.updated(box);
      var ev;
      try { ev = new Event('input', { bubbles: true }); } catch (e) { ev = document.createEvent('Event'); ev.initEvent('input', true, true); }
      box.dispatchEvent(ev);
      close();
    });
    cancel.addEventListener('click', close);
    window.addEventListener('keydown', onKey, true);
    document.body.appendChild(run.backdrop);
    if (find.focus) find.focus();
    return run;
  }

  var MAP_TAGS = 'query PATMapTags { findTags(filter: { per_page: -1 }) { tags { id name aliases custom_fields parents { id } } } }';
  function parentsOf(tags) {
    var parents = {};
    tags.forEach(function (t) { parents[String(t.id)] = (t.parents || []).map(function (p) { return String(p.id); }); });
    return parents;
  }
  // A page at a time, so the map and the list fill in as they come (the user, 2026-11-02: the whole library takes a while).
  var MAP_PERFORMERS = 'query PATMapPerformers($page: Int!) { findPerformers(filter: { page: $page, per_page: 500, sort: "id", direction: ASC }) ' +
    '{ count performers { id name country scene_count image_path } } }';
  // Each country code's performer count and its ten with the most scenes; `off`, those whose country is none the map knows.
  function performerCounts(perfs, known) {
    var by = {}, off = 0, max = 0;
    perfs.forEach(function (p) {
      var c = String(p.country || '').toUpperCase();
      if (!hasOwn(known, c)) { off++; return; }
      (by[c] = by[c] || { n: 0, top: [] }).n++;
      by[c].top.push(p);
    });
    Object.keys(by).forEach(function (c) {
      max = Math.max(max, by[c].n);
      by[c].top = by[c].top.sort(function (x, y) { return (y.scene_count || 0) - (x.scene_count || 0) || String(x.name).localeCompare(String(y.name)); }).slice(0, 10);
    });
    return { by: by, off: off, max: max };
  }
  // Yellow the fewest, orange the middle, red the most (the user, 2026-11-02), on a log scale: a library's countries run from one
  // performer to thousands.
  var HEAT = ['#f6e05e', '#f7a13d', '#d93f34'];
  function heatOf(n, max) {
    var t = max > 1 ? Math.log(n) / Math.log(max) : 1, lo = t < 0.5 ? 0 : 1, f = t < 0.5 ? t * 2 : t * 2 - 1;
    var a = parseInt(HEAT[lo].slice(1), 16), z = parseInt(HEAT[lo + 1].slice(1), 16), out = '#';
    [16, 8, 0].forEach(function (s) {
      var x = Math.round(((a >> s) & 255) + (((z >> s) & 255) - ((a >> s) & 255)) * f);
      out += (x < 16 ? '0' : '') + x.toString(16);
    });
    return out;
  }
  // The legend's bar from one performer to the most (the user, 2026-11-03): its colors as `heatOf` makes them, and seven
  // values under it, log-spaced, the middle one the square root of the most; from 100 up to two figures, the most as it is.
  function heatScale(max) {
    var ticks = [], seen = {}, tips = { 0: 'The fewest.', 3: 'The middle of the scale, which is a log scale.', 6: 'The most.' };   // under the count as a lead, laid out
    for (var i = 0; i <= 6; i++) {
      var x = Math.pow(Math.max(max, 1), i / 6), n = i === 6 ? max : x < 100 ? Math.round(x) : Number(x.toPrecision(2));
      if (n < 1 || seen[n]) continue;
      seen[n] = true;
      ticks.push({ n: n, label: String(n), at: max > 1 ? Math.round(Math.log(n) / Math.log(max) * 1000) / 10 : 50,
        tip: tips[i] ? '# ' + plural(n, 'performer') + '\n' + tips[i] : plural(n, 'performer') + '.' });
    }
    return { stops: [HEAT[0] + ' 0%', HEAT[1] + ' 50%', HEAT[2] + ' 100%'], ticks: ticks };
  }
  // The Origin Tags dialog's boxes as they stand, over a copy of what is stored: its regions and exceptions all the boxes', so a
  // row deleted there is gone here too. Laid over after following renames, which writes: the map never stores an unsaved value.
  function asTheyStand(st, boxes) {
    var out = {};
    Object.keys(st).forEach(function (k) { if (!REGION_KEY.test(k) && !EXCEPTION_KEY.test(k)) out[k] = st[k]; });
    Object.keys(boxes).forEach(function (k) { out[k] = boxes[k].type === 'checkbox' ? boxes[k].checked : boxes[k].value; });
    return out;
  }
  var _map = null;
  // `boxes`: opened from the Origin Tags dialog, its boxes - the map shows them as they stand, unsaved changes included.
  function openCountryMap(boxes) {
    if (_map) return;
    injectStyle();
    var run = _map = {};
    run.backdrop = el('div', 'pat-backdrop');
    // A tool, not settings: `pat-mapmodal` tells the settings inventory so.
    var modal = el('div', 'pat-modal pat-tall pat-mapmodal');
    run.backdrop.appendChild(modal);
    var head = el('div', 'pat-head');
    head.appendChild(el('div', 'pat-title', PLUGIN_SHORT_NAME + ' - Country Map'));
    var note = el('div', 'pat-note', 'Reading the settings and the tags…');
    head.appendChild(note);
    modal.appendChild(head);
    var list = el('div', 'pat-log pat-map');
    modal.appendChild(list);
    var foot = el('div', 'pat-foot');
    var text = [];
    run.copyBtn = button('Copy', 'pat-copy');
    run.copyBtn.title = 'Copy the map as plain text.';
    run.copyBtn.disabled = true;
    run.closeBtn = button('Close', 'pat-close');
    run.closeBtn.title = 'Close the map. It changes nothing.';
    run.copyBtn.addEventListener('click', function () {
      copyToClipboard(text.join('\n'), function (ok) {
        holdWidth(run.copyBtn);
        run.copyBtn.textContent = ok ? 'Copied' : 'Failed';
        setTimeout(function () { run.copyBtn.textContent = 'Copy'; }, 2000);
      });
    });
    run.closeBtn.addEventListener('click', function () {
      C.unwireEscape(run);
      window.removeEventListener('keydown', run.onKey, true);
      if (run.backdrop.parentNode) run.backdrop.parentNode.removeChild(run.backdrop);
      _map = null;
      // No mouseleave comes from a node taken away.
      C.tipClose();
    });
    // Nothing here writes: the way out leads (dialog-chrome.md, rule 2).
    foot.appendChild(run.closeBtn);
    foot.appendChild(run.copyBtn);
    modal.appendChild(foot);
    C.wireEscape(run, 'pat');
    // Before the settings dialog's own Escape, which would close it too, unsaved changes and all.
    run.onKey = function (e) {
      if (e.key !== 'Escape' && e.keyCode !== 27) return;
      if (e.stopPropagation) e.stopPropagation();
      if (e.preventDefault) e.preventDefault();
      run.closeBtn.click();
    };
    window.addEventListener('keydown', run.onKey, true);
    document.body.appendChild(run.backdrop);
    loadSettings(true).then(function (st) {
      return gqlRequest(MAP_TAGS, null)
        .then(function (d) {
          var tags = ((d || {}).findTags || {}).tags || [], ix = tagIndex(tags), parents = parentsOf(tags);
          return follow(st, ix, null, function () {}).then(function (st2) {
            if (boxes) st2 = asTheyStand(st2, boxes);
            // Read-only, so the map still draws: it then shows every tag, and says why.
            return prunePlanner().then(null, function (e) { head.appendChild(el('div', 'pat-warn', e.message)); return null; }).then(function (planner) {
              return countryMapData(st2, ix, resolveAll(st2, ix).ids, parents, countryTags(tags), planner);
            });
          });
        });
    }).then(function (D) {
      if (_map !== run) return;
      note.textContent = (boxes ? 'From the Origin Tags boxes as they stand, unsaved changes included. ' : '') +
        'A country\'s tag is the one holding its flag. Every region listing a country gives its tag as well, which Prune takes ' +
        'off where the country\'s tag is under it. An exception beats both. In the list, gray is no origin tag, and hovering a line says why.';
      text = countryMapText(D).map(function (l) { return l[0]; });
      var mapRows = drawCountryMap(list, D);
      run.copyBtn.disabled = false;
      var world = null, holder = el('div', 'pat-mapholder pat-hidden');
      modal.insertBefore(holder, foot);
      var rowBy = {}, fills = regionFills(D), byCount = false, counts = null, reading = false;
      D.rows.forEach(function (r) { rowBy[r.code] = r; });
      var REGION_HINT = 'Hover a country for what it gets and why, and its tag. The wheel zooms, and dragging moves the map.';
      // With Performer Count on: the country's count, and its performers with the most scenes.
      var countCard = function (c) {
        var x = counts.by[c] || { n: 0, top: [] };
        return { text: rowBy[c].country + ' (' + c + '): ' + plural(x.n, 'performer') + (x.n ? '. The most scenes:' : '.'),
          cards: x.top.map(function (p) { return { img: p.image_path, text: p.name }; }) };
      };
      var fillsOf = function (r) {
        var out = [];
        (r.regions || []).forEach(function (g) { var f = fills.byId[g.id] && fills.byId[g.id].fill; if (f && out.indexOf(f) === -1) out.push(f); });
        return out;
      };
      var mixed = D.rows.map(function (r) { return r.none ? [] : fillsOf(r); }).filter(function (f) { return f.length > 1; })[0];
      var regionKey = fills.legend.concat(mixed ? [{ label: 'More than one region', swatch: 'repeating-linear-gradient(135deg,' + mixed[0] + ' 0 3px,' + mixed[1] + ' 3px 6px)', tip: '# Diagonal bands of each region\'s color\nMore than one region lists it or holds its tag. The line under the map names them.' }] : [],
        [{ label: 'Own tag, no region', swatch: '#8a949c', tip: 'It gets an origin tag that no region holds.' },
        { label: 'No origin tag', swatch: '#2f3b44', edge: '1px dashed #8a949c', tip: '# No tag holds its flag, no region gives it a tag and no exception names one' }]);
      var regionPaint = function (c) {
        var r = rowBy[c];
        if (!r || r.none) return { cls: 'pat-w-none' };
        var f = fillsOf(r);
        return f.length > 1 ? { mix: f } : { cls: f.length ? '' : 'pat-w-free', fill: f[0] || '' };
      };
      // Performer Count (the user, 2026-11-02): each country by how many performers have it as their country, its card their
      // ten with the most scenes, five to a line; in the list, each country's count. Read once, the first time it is on. Off each
      // time the map opens (the user, 2026-11-02: "Always start with Perf counter off"). Beside List and Map, as it serves both.
      var swWrap = el('div', 'custom-control custom-switch pat-worldswitch');
      var sw = swWrap.appendChild(el('input', 'custom-control-input'));
      sw.type = 'checkbox';
      sw.id = 'pat-countrymap-count';
      sw.checked = byCount;
      swWrap.appendChild(el('label', 'custom-control-label', 'Performer Count')).htmlFor = sw.id;
      swWrap.title = '# Performer Count ((off each time the map opens))\n' +
        'On: each country on the map colored by how many performers have it as their country, and in the list given its count; ' +
        'hovering one shows up to ten of its performers with the most scenes.\n' +
        '## On a log scale\n' +
        'Red :: the most\n' +
        'Orange :: the middle\n' +
        'Yellow :: the fewest\n' +
        'Black :: none\n' +
        'The colors fill in as the performers are read.\n\n' +
        'Off: by region.';
      var state = el('span', 'pat-countstate');
      var paintCounts = function () {
        var max = counts.max;
        world.key([{ label: 'performers', scale: heatScale(max), zero: { fill: '#000', tip: 'No performers: no performer has it as their country.' }, tip: '# Each country\'s color by its performers, on a log scale\nEach step along the bar ' +
            'multiplies the count by the same amount, its middle the square root of the most.' }]);
        world.paint(function (c) { var n = (counts.by[c] || {}).n || 0; return n ? { fill: heatOf(n, max) } : { cls: 'pat-w-zero' }; });
        world.hint('Hover a country for its performers. ' + (counts.off && !reading ? plural(counts.off, 'performer') + ' with no country, or one with no ' +
          'place on the map, ' + (counts.off === 1 ? 'is' : 'are') + ' not counted. ' : '') + 'The wheel zooms, and dragging moves the map.');
      };
      // The list's rows: the count, after a swatch of the country's color on the map.
      var paintList = function () {
        var on = !!(byCount && counts);
        Object.keys(mapRows).forEach(function (c) {
          var n = on ? (counts.by[c] || {}).n || 0 : 0;
          mapRows[c].forEach(function (row) {
            var box = row.querySelector('.pat-map-perfs');
            box.className = 'pat-map-perfs' + (on ? '' : ' pat-hidden');
            if (!on) return;
            box.firstChild.style.background = n ? heatOf(n, counts.max) : '#000';
            box.lastChild.textContent = String(n);
          });
        });
      };
      var show = function () {
        state.textContent = !byCount || !reading ? '' : counts ? 'Read ' + counts.read + ' of ' + plural(counts.of, 'performer') + '…' : 'Reading the performers…';
        paintList();
        if (world) {
          if (!byCount) { world.key(regionKey); world.paint(regionPaint); world.hint(REGION_HINT); }
          else if (counts) paintCounts();
        }
        if (byCount && !counts && !reading) read();
      };
      // A page at a time, the map and the list redrawn as each comes. Closing the map stops it.
      var read = function () {
        var perfs = [];
        reading = true;
        (function next(page) {
          gqlRequest(MAP_PERFORMERS, { page: page }).then(function (d) {
            if (_map !== run) return;
            var f = (d || {}).findPerformers || {}, got = f.performers || [];
            perfs = perfs.concat(got);
            reading = got.length > 0 && perfs.length < (f.count || 0);
            counts = performerCounts(perfs, rowBy);
            counts.read = perfs.length;
            counts.of = f.count || perfs.length;
            show();
            if (reading) next(page + 1);
          }, function (e) {
            if (_map !== run) return;
            reading = false;
            counts = null;
            byCount = sw.checked = false;
            show();
            state.textContent = 'The performers could not be read: ' + (e && e.message ? e.message : String(e));
          });
        }(1));
      };
      // In the list, too, hovering a country shows its card while the counts are on; its own line, why it gets what it does, else.
      Object.keys(mapRows).forEach(function (c) {
        if (!rowBy[c]) return;
        mapRows[c].forEach(function (row) {
          var why = row.title;
          row.addEventListener('mouseenter', function () {
            if (!byCount || !counts) { row.title = why; return; }
            row.title = '';
            var k = countCard(c);
            C.tipOpen(row, k.text, null, { cards: k.cards });
          });
          row.addEventListener('mouseleave', function () { C.tipClose(); });
        });
      });
      var bar = viewChooser(head, 'pat-countrymap-view', function (view) {
        list.style.display = view === 'map' ? 'none' : '';
        holder.className = 'pat-mapholder' + (view === 'map' ? '' : ' pat-hidden');
        if (view !== 'map' || world) return;
        world = worldView(holder, {
          hint: REGION_HINT,
          info: function (c) { return !rowBy[c] ? c : byCount && counts ? countCard(c).text.replace(/ The most scenes:$/, '') : rowBy[c].why; },
        });
        world.ready.then(function () {
          Object.keys(world.nodes).forEach(function (c) {
            if (rowBy[c]) world.nodes[c].concat(world.hits[c] || []).forEach(function (x) { placeCard(x, rowBy[c], function () { return byCount && counts ? countCard(c) : null; }); });
          });
        });
        show();
      });
      bar.appendChild(swWrap);
      bar.appendChild(state);
      sw.addEventListener('change', function () {
        byCount = sw.checked;
        show();
      });
      show();
    }, function (e) {
      if (_map !== run) return;
      note.textContent = 'The map could not be read: ' + (e && e.message ? e.message : String(e));
    });
  }

  // ── The settings page ─────────────────────────────────────────────────────
  //
  // The siblings' description treatment and stale-script banner from Core's `settingsPage`, and four
  // rows of its own, each Core's `settingsDialog`. Every tag box shows its 🔗, or a red ? where no tag
  // has the name or alias.
  var PAGE = C.settingsPage({
    id: PLUGIN_ID, name: PLUGIN_NAME, shortName: PLUGIN_SHORT_NAME, version: PLUGIN_VERSION,
    prefix: 'pat', keys: [], tasks: TASKS,
    readmeUrl: README_URL, readmeLabel: 'GTTx-PerformerAutoTag/README.md', injectStyle: injectStyle,
  });

  // Under the box the first two paragraphs show; the third, how the box is matched, on hover.
  var FOLLOW_TIP = '\n\nEmpty, the rule is off.\n---\nMatched by the tag\'s name, then by an alias; a tag renamed since, or ' +
    'one named here by an alias, puts its name in this box the next time the audit runs or this dialog opens. 🔗 beside ' +
    'the box opens the tag; a red ? says no tag has that name or alias.';
  function tagField(key, label, tip) {
    return { key: key, label: label, warn: 'semi', text: true, wide: true, tag: true,
      mark: function (v) { return C.tagMark(v); }, tip: '# ' + C.tipEsc(label) + '\n' + tip + FOLLOW_TIP };
  }

  // A dropdown of the gender rows as stored now, by id: a row deleted since is no choice, and a rule naming it shows none.
  function genderChoices() {
    return [['', '(none)']].concat(gendersOf(storedSettings()).map(function (G) { return [G.id, G.label]; }));
  }
  var GENDER_FIELDS = [C.fieldHeading('Genders and Gender Groups', 'Each row: a name, the genders Stash records that it ' +
    'covers, its tag, and whether other gender tags may stay. A row covering more than one gender is a group - "Female (Cis ' +
    'and Trans)" - for the tags meant for either. A performer carries the tag of every row covering its gender.\n\nThe other ' +
    'dialogs name a row by its name here: the Ethnicity Tags dialog has a box per row, in this order, and Body Tags\' height ' +
    'brackets, checked tags and surgery rule each pick rows. A row moved or renamed keeps those; one deleted leaves them naming ' +
    'nothing.')];
  GENDER_FIELDS.push({ warn: 'semi', list: { keys: GENDER_KEY, add: '+ New Gender', item: function (n) { return 'Gender ' + n; },
    addTip: '# Add an empty gender row at the end\nIts name, the genders it covers, its tag.\n---\nNothing is written until you press **Save**.',
    fields: function (n) {
      return [{ key: qk(n, 'Label'), label: 'Gender ' + n, warn: 'semi', text: true, wide: true,
        tip: '# Gender ' + n + '\nThe row\'s name, as the other dialogs show it: "Cisgender Female", "Female (Cis and Trans)". Empty, it is no row.' }]
        .concat(STASH_GENDERS.map(function (S) {
          return { key: coversKey(n, S), label: 'Gender ' + n + ' Covers ' + S.label, warn: 'semi', half: true,
            tip: '# Gender ' + n + ' Covers ' + S.label + '\nOn: a performer whose gender Stash records as ' + S.label + ' is covered by this row - it carries the row\'s tag, ' +
              'and the row\'s ethnicity tags and height brackets are its.' };
        }))
        .concat([tagField(qk(n, 'Tag'), 'Gender ' + n + ' Tag', 'A performer whose gender this row covers carries this tag. The ' +
          'tag of a row not covering it is listed as erroneous on it, unless a row covering it keeps other gender tags.'),
        { key: qk(n, 'Keep'), label: 'Gender ' + n + ': Keep Other Gender Tags', warn: 'semi',
          tip: '# Gender ' + n + ': Keep Other Gender Tags\nOn: a performer this row covers may carry other gender tags too - only a missing one is listed.\n\nOff: any other ' +
            'gender tag on it is listed as erroneous, unless another row covering it keeps them.' },
        { key: qk(n, 'Id'), hidden: true, fresh: function (boxes) { return nextId(boxes, 'gender'); } }]);
    } } });

  var RACE_FIELDS = [C.fieldHeading('Ethnicities', 'Each row: a name, the words read from Stash\'s free-text ethnicity as ' +
    'it, the ethnicity\'s own tag, then its tag for each gender row of the Gender Tags dialog, in that order - "Latina Woman". ' +
    'The ethnicity is split on commas, each word matched whole in any case; a word two rows name is the first one\'s. An ' +
    'ethnicity with no word known adds nothing and checks nothing.\n\nThe tags only checked, in Body Tags, name a row by its name here.')];
  RACE_FIELDS.push({ warn: 'semi', list: { keys: ETHNICITY_KEY, add: '+ New Ethnicity', item: function (n) { return 'Ethnicity ' + n; },
    addTip: '# Add an empty ethnicity row at the end\nIts name, its words, its tags.\n---\nNothing is written until you press **Save**.',
    fields: function (n) {
      return [{ key: tk(n, 'Label'), label: 'Ethnicity ' + n, warn: 'semi', text: true, wide: true,
        tip: '# Ethnicity ' + n + '\nThe row\'s name, as the **Body Tags** dialog shows it: "Latin". Empty, it is no row.' },
      { key: tk(n, 'Words'), label: 'Ethnicity ' + n + ' Words', warn: 'semi', text: true, wide: true,
        tip: '# Ethnicity ' + n + ' Words\nWords in the ethnicity read as this one, separated by commas, matched whole in any case: "Latin, Latina, Hispanic".' },
      tagField(tk(n, 'Tag'), 'Ethnicity ' + n + ' Tag', 'A performer, of any gender, whose ethnicity field names this ethnicity ' +
        'carries this tag while **Separate Gender and Ethnicity Tags** is on.')]
        .concat(gendersOf(storedSettings()).map(function (G) {
          return tagField(withKey(n, G.id), 'Ethnicity ' + n + ' · ' + G.label, 'A performer the gender row "' + C.tipEsc(G.label) + '" ' +
            'covers whose ethnicity field names this ethnicity carries this tag while **Combined Tags** is on; with two ethnicities ' +
            'named, both tags and the Mixed tag.');
        }))
        .concat([{ key: tk(n, 'Id'), hidden: true, fresh: function (boxes) { return nextId(boxes, 'ethnicity'); } }]);
    } } });
  RACE_FIELDS.push(C.fieldHeading('Which Tags', 'The ethnicity\'s own tag and its tag for each gender, each on or off.'));
  RACE_FIELDS.push({ key: 'b8SeparateTags', label: 'Separate Gender and Ethnicity Tags', warn: 'semi',
    tip: '# Separate Gender and Ethnicity Tags\n' +
      'On: a performer carries each named ethnicity\'s own tag, its gender\'s tag coming from **Gender Tags** - unless a tag ' +
      'under it is on the performer, or listed for it, and **Prune** in Normalize Parent Tags would take it straight off.\n\n' +
      'Off: the ethnicities\' own tags are neither added nor checked.' });
  RACE_FIELDS.push({ key: 'b9CombinedTags', label: 'Combined Tags', warn: 'semi',
    tip: '# Combined Tags\nOn: a performer carries each named ethnicity\'s tag for every gender row covering it - "Latina Woman".\n\nOff: those ' +
      'tags are neither added nor checked.' });
  RACE_FIELDS.push(C.fieldHeading('Mixed', 'A performer of two named ethnicities, or one opening with a Mixed word.'));
  RACE_FIELDS.push(tagField('b5MixedTag', 'Mixed Tag', 'A performer whose ethnicity field names two ethnicities, or opens ' +
    'with a Mixed word, carries this tag beside each one\'s.'));
  RACE_FIELDS.push({ key: 'b7MixedWords', label: 'Mixed Words', warn: 'semi', text: true, wide: true,
    tip: '# Mixed Words\nWords that, first in the ethnicity, say mixed - "Mixed, Latin, Black". Separated by commas.' });

  var ORIGIN_FIELDS = [C.fieldHeading('Regions', 'A country\'s tag is the one whose name holds its flag. Each region: its tag, ' +
    'and the country codes that take it. A country in several regions takes each one\'s tag, and Prune in Normalize Parent Tags ' +
    'takes a region\'s tag off where the country\'s tag is under it. A region whose tag is under another region\'s in the tree ' +
    'is its sub-region, as the Country Map shows.')];
  ORIGIN_FIELDS.push({ warn: 'semi', list: { keys: REGION_KEY, add: '+ New Region', item: function (n) { return 'Region ' + n; },
    addTip: '# Add an empty region at the end\nIts tag, then its country codes.\n---\nNothing is written until you press **Save**.',
    fields: function (n) {
      return [tagField(regionTagKey(n), 'Region ' + n, 'The region\'s tag. A performer from a country listed below carries it, and ' +
        'an origin tag that neither the country\'s flag nor a region listing it gives, and that is not above one of those in the tree, ' +
        'is erroneous.'),
        { key: regionCodesKey(n), label: 'Region ' + n + ' Countries', warn: 'semi', text: true, wide: true,
          tip: '# Region ' + n + ' Countries\nTwo-letter country codes, separated by spaces, of the countries that take the region\'s tag. A country may be in ' +
            'several regions. **Pick Countries...** ticks them off a list.',
          buttons: function (box, boxes) {
            return [{ label: 'Pick Countries...', title: '# Tick this region\'s countries off a list of every country\nIts flag, name ' +
              'and code - by the region already listing it.\n---\n**Use Ticked Codes** puts the codes in the box; **Save** writes them.',
            click: function () { pickCountries(n, box, boxes); } }];
          } }];
    } } });
  ORIGIN_FIELDS.push({ key: 'f1RegionOnlyWithoutCountryTag', label: 'Region Tags Only Without a Country Tag', warn: 'semi',
    tip: '# Region Tags Only Without a Country Tag\n' +
      'On: a region\'s tag goes only on a performer from a country no tag holds the flag of, and beside a country\'s own tag ' +
      'it is erroneous - for a library without Normalize Parent Tags.\n\n' +
      'Off: every region listing a country gives its tag, and the **Prune** of that plugin takes it off where the country\'s ' +
      'tag is under it.' });
  ORIGIN_FIELDS.push(C.fieldHeading('Exceptions', 'Each row: country codes, " = ", then the tag a performer from any of them ' +
    'carries instead of the ones its flag and regions give. None to start with.\n\nA territory with a tag of its own needs none: ' +
    'Puerto Rico\'s performers take the tag holding 🇵🇷, and that tag can sit under the US tag in the tree, so the US tag ' +
    'with its sub-tags finds them too.\n\nOne is for:\n- a territory with no tag of its own, to take its country\'s tag rather ' +
    'than its region\'s: "PR VI GU = 👫🌐🟠🗽US🇺🇸";\n- a country folded into another\'s tag, its own tag left alone;\n' +
    '- countries switched off: "EU =" with no tag after it, and those countries get no origin tag.'));
  ORIGIN_FIELDS.push({ warn: 'semi', list: { keys: EXCEPTION_KEY, add: '+ New Exception', item: function (n) { return 'Exception ' + n; },
    addTip: '# Add an empty exception at the end\n"CODES = Tag".\n---\nNothing is written until you press **Save**.',
    fields: function (n) {
      return [{ key: exceptionKey(n), label: 'Exception ' + n, warn: 'semi', text: true, wide: true,
        mark: function (v) { var t = originOf(v).tag; return t ? C.tagMark(t) : null; },
        tip: '# Exception\n' +
          'Country codes separated by spaces, " = ", then a tag: `PR = 👫🌐🟠🗽US🇺🇸`.\n' +
          '- The first exception naming a code wins, over the tag holding its flag and any region listing it.\n' +
          '- No tag after " = ": those countries get no origin tag.' +
          FOLLOW_TIP.replace('the rule is off', 'the row is off') }];
    } } });

  var BODY_FIELDS = [
    C.fieldHeading('Sections', 'Each section of this dialog, behind its switch. Off: none of its tags is added or listed as ' +
      'erroneous, and its settings are put away, kept as they are.'),
  ].concat(BODY_SECTIONS.map(function (s) {
    return { key: s.key, label: s.label + ' Tags', warn: 'semi', half: true,
      tip: '# ' + s.label + ' Tags ((default Off))\nOn: the **' + s.label + '** section below decides its tags.\n\nOff: none of its tags is added or listed ' +
        'as erroneous - one already on a performer stays - and the section is put away, what it holds kept as it is.' };
  }), [
    C.fieldHeading('Height', 'Each bracket: a gender row or group, its tag, and the tallest height it holds. A performer takes, ' +
      'for each row covering its gender, the first of that row\'s brackets, in this order, whose Up To holds its height. No ' +
      'height, or a gender no bracket names, adds nothing and checks nothing.', null, 'd11HeightOn'),
  ]);
  BODY_FIELDS.push({ warn: 'semi', list: { keys: HEIGHT_KEY, add: '+ New Bracket', item: function (n) { return 'Bracket ' + n; },
    addTip: '# Add an empty height bracket at the end\nIts gender row, its tag, its **Up To**.\n---\nNothing is written until you press **Save**.',
    fields: function (n) {
      return [{ key: vk(n, 'Gender'), label: 'Bracket ' + n + ' Gender', warn: 'semi', choices: genderChoices,
        tip: '# Bracket ' + n + ' Gender\nThe gender row or group whose performers this bracket sorts. `(none)`: it is no bracket.' },
      tagField(vk(n, 'Tag'), 'Bracket ' + n + ' Tag', 'Carried by a performer of the bracket\'s gender whose height this ' +
        'bracket is the first to hold. Any other height tag on such a performer is listed as erroneous.'),
      { key: vk(n, 'UpTo'), label: 'Bracket ' + n + ' Up To (cm)', warn: 'semi', text: true, number: true,
        tip: '# Bracket ' + n + ' Up To (cm)\nThe tallest height, in whole cm, this bracket holds. Empty: every height - the tallest bracket.\n\nA shorter ' +
          'bracket of the same gender comes before it.' }];
    } } });
  BODY_FIELDS.push(C.fieldHeading('Eye Color', 'Each row: the values of Stash\'s free-text eye color it stands for, and its tag. ' +
    'The whole value is matched, in any case; a value two rows name is the first one\'s. Any other row\'s tag on the performer ' +
    'is listed as erroneous. An empty eye color, or one no row names, adds nothing and checks nothing - the audit\'s log ' +
    'names those.', null, 'd12EyeOn'));
  BODY_FIELDS.push({ warn: 'semi', list: { keys: EYE_KEY, add: '+ New Eye Color', item: function (n) { return 'Eye Color ' + n; },
    addTip: '# Add an empty eye color row at the end\nIts words, its tag.\n---\nNothing is written until you press **Save**.',
    fields: function (n) {
      return [{ key: yk(n, 'Words'), label: 'Eye Color ' + n + ' Words', warn: 'semi', text: true, wide: true,
        tip: '# Eye Color ' + n + ' Words\nValues of the eye color field read as this row, separated by commas, each matched whole in any case: ' +
          '"Grey, Gray". Empty, it is no row.' },
      tagField(yk(n, 'Tag'), 'Eye Color ' + n + ' Tag', 'A performer whose eye color is one of this row\'s words carries this tag. ' +
        'Any other eye color tag on it is listed as erroneous.')];
    } } });
  BODY_FIELDS.push(C.fieldHeading('Checked, Never Added', 'Tags only listed as erroneous where the fields contradict them: ' +
    'on a performer whose recorded gender no ticked gender row covers, or whose ethnicity field names known ethnicities, none ' +
    'of them ticked. A side with nothing ticked checks nothing.', null, 'd13CheckedOn'));
  BODY_FIELDS.push({ warn: 'semi', list: { keys: CHECK_KEY, add: '+ New Checked Tag', item: function (n) { return 'Checked Tag ' + n; },
    addTip: '# Add an empty checked tag at the end\nIts tag, then the gender rows and ethnicities it belongs to.\n---\nNothing is ' +
      'written until you press **Save**.',
    fields: function (n) {
      var st = storedSettings();
      return [tagField(wk(n, 'Tag'), 'Checked Tag ' + n, 'Never added; listed as erroneous on a performer outside what is ' +
        'ticked below.')]
        .concat(gendersOf(st).map(function (G) {
          return { key: wk(n, 'G' + G.id), label: 'Checked Tag ' + n + ' for ' + G.label, warn: 'semi', half: true,
            tip: '# Checked Tag ' + n + ' for ' + C.tipEsc(G.label) + '\nOn: the tag belongs on a performer the gender row "' + C.tipEsc(G.label) + '" covers. With no gender ticked, gender ' +
              'checks nothing.' };
        }))
        .concat(ethnicitiesOf(st).map(function (E) {
          return { key: wk(n, 'E' + E.id), label: 'Checked Tag ' + n + ' for ' + E.label, warn: 'semi', half: true,
            tip: '# Checked Tag ' + n + ' for ' + C.tipEsc(E.label) + '\nOn: the tag belongs on a performer whose ethnicity field names ' + C.tipEsc(E.label) + '. With no ethnicity ticked, ' +
              'ethnicity checks nothing.' };
        }));
    } } });
  BODY_FIELDS.push(
    C.fieldHeading('Circumcised', 'The tag each circumcised value Stash records implies.', null, 'd14CircOn'),
    tagField('d1CutTag', 'Cut Tag', 'A performer recorded Cut carries this tag, and not the Uncut one.'),
    tagField('d2UncutTag', 'Uncut Tag', 'A performer recorded Uncut carries this tag, and not the Cut one.'),
    C.fieldHeading('Surgery', 'A custom field saying when bottom surgery happened, read on the performers of one gender row.', null, 'd15OpOn'),
    { key: 'd10OpGender', label: 'Surgery Gender', warn: 'semi', choices: genderChoices,
      tip: '# Surgery Gender ((default Transgender Female))\nThe gender row whose performers the surgery field is read on. `(none)`: the rule is off.' },
    { key: 'd3OpField', label: 'Surgery Custom Field', warn: 'semi', text: true, wide: true, cf: true,
      mark: function (v) { return v ? C.cfTipMark(v) : null; },
      tip: '# Surgery Custom Field\nThe custom field read: absent, nothing is decided.\n\nA field renamed since - no performer holds it, and its old ' +
        'holders all hold one new field - is followed into this box the next time the audit runs.' },
    { key: 'd4OpFromStartValue', label: 'Value Meaning From the Start', warn: 'semi', text: true,
      tip: '# Value Meaning From the Start\nThis value, in any case, means the surgery came before the career: the Post-Op tag.\n\nAny other value - a date - ' +
        'means during it: the Pre and Post-Op tag.' },
    tagField('d5PostOpTag', 'Post-Op Tag', 'Carried when the field holds the From the Start value.'),
    tagField('d6PrePostOpTag', 'Pre and Post-Op Tag', 'Carried when the field holds any other value.'));

  var PERF_FIELDS = [
    C.fieldHeading('Custom Fields on Performers', 'Fields that leave a performer, or a tag on one, out of the audit. The ' +
      'dialog\'s buttons write them; ' + CFBE_NAME + ' locks all three by default, against edits by hand - never these buttons.'),
    { key: 'e1IgnoreField', label: 'Ignore Auto Tags Field', warn: 'semi', text: true, wide: true, cf: true,
      mark: function (v) { return v ? C.cfTipMark(v) : null; },
      tip: '# Ignore Auto Tags Field\n' +
        'A performer holding this custom field, whatever its value, is **not audited**: nothing is listed on it.\n\n' +
        '**Skip This Performer** on a performer in the dialog sets it. Empty, no performer is left out.\n' +
        '---\n' +
        'A field renamed since is followed into this box the next time the audit runs.' },
    { key: 'e2KeepField', label: 'Keep Manual Tags Field', warn: 'semi', text: true, wide: true, cf: true,
      mark: function (v) { return v ? C.cfTipMark(v) : null; },
      tip: '# Keep Manual Tags Field\n' +
        'Tag names, separated by commas, in this custom field on a performer are **never listed as erroneous** on it - tags ' +
        'set by hand that the rules would take off.\n\n' +
        '**Keep Tag** on an erroneous line adds its tag, with the reason typed there as an annotation on the performer; **Drop Review** on its ' +
        '**Reviewed** line takes it off again. Empty, nothing is kept.\n' +
        '---\n' +
        'Matched by name or alias; a name no tag has is warned of. A field renamed since is followed into this box the next ' +
        'time the audit runs.' },
    { key: 'e4KeepOffField', label: 'Keep Off Auto Tags Field', warn: 'semi', text: true, wide: true, cf: true,
      mark: function (v) { return v ? C.cfTipMark(v) : null; },
      tip: '# Keep Off Auto Tags Field\n' +
        'Tag names, separated by commas, in this custom field on a performer are **never listed as missing** on it, nor put in by the ' +
        'page\'s **Performer Auto-Tag** button - tags the rules call for that do not belong on that performer.\n\n' +
        '**Keep Off** on a missing line adds its tag, with the reason typed there as an annotation on the performer; **Drop Review** on its ' +
        '**Reviewed** line takes it off again. Empty, nothing is kept off and no line offers it.\n' +
        '---\n' +
        'Matched by name or alias; a name no tag has is warned of. A field renamed since is followed into this box the next ' +
        'time the audit runs.' },
    C.fieldHeading('On the Performer Page', 'A button beside the page\'s own.'),
    // Named by its caption, drawn as the button here and in the row's summary (the user, 2026-11-17: "For PAT: Rename with exact button
    // name, and show in summary (like NPT)").
    { key: 'e3PageButton', label: 'Performer Auto-Tag... Button on the Performer Page', btn: PAGE_BTN_CAPTION,
      tip: '# Performer Auto-Tag... Button on the Performer Page\n' +
        'On: a performer\'s page has a **Performer Auto-Tag...** button. Off: no button.\n' +
        'Viewing the performer :: **Performer Auto-Tag...** opens this audit for that performer alone\n' +
        'Editing it :: **Performer Auto-Tag** puts the tags its fields call for - gender, ethnicity, country, height, eye color and circumcised as typed ' +
        'in the form, the surgery field as saved - into the form\'s Tags box: **Save** writes them' },
  ];

  var _stored = null;
  function storedSettings() {
    if (!_stored) _stored = settingsOf(null);
    loadSettings(false).then(function (st) { _stored = st; }, function () {});
    return _stored;
  }
  // Opening a dialog follows renames first, so its boxes read the tags' names as they are now.
  function loadFollowing() {
    return loadSettings(true).then(function (st) {
      return gqlRequest('query PATTags { findTags(filter: { per_page: -1 }) { tags { id name aliases custom_fields } } }', null)
        .then(function (d) { return follow(st, tagIndex(((d || {}).findTags || {}).tags || []), null, function () {}); },
          function () { return st; });
    });
  }
  function quoted(v, tag) {
    return { text: '"' + v + '"', hl: 'semi', tag: !!tag, mark: tag ? function () { return C.tagMark(v); } : undefined };
  }
  // "Female "tag", Male "tag"": each label and its tag in quotes with its mark, or "none".
  function tagList(pairs) {
    var out = [];
    pairs.forEach(function (p, i) {
      out.push((i ? ', ' : '') + p[0] + ' ');
      out.push(trim(p[1]) ? quoted(trim(p[1]), true) : 'none');
    });
    return out;
  }
  function count(keys, st) { return keys.filter(function (k) { return trim(st[k]); }).length; }

  function dialogRow(key, title, line, fields, summary, corner) {
    return C.settingsDialog({
      id: PLUGIN_ID, shortName: PLUGIN_SHORT_NAME, prefix: 'pat', key: key, title: title, line: line,
      fields: fields, summary: summary, settings: storedSettings, load: loadFollowing, corner: corner,
      saved: function (patch) { var c = storedSettings(); for (var k in patch) if (hasOwn(patch, k)) c[k] = patch[k]; },
    });
  }
  // The Country Map is a view of what Origin Tags decides: a picture button at the top right of that dialog (the user, 2026-11-02).
  var MAP_CORNER = { label: 'Country Map', img: WORLD_URL, open: openCountryMap,
    title: '# Open the Country Map\n' +
      'From the boxes here as they stand, unsaved changes included:\n' +
      '- every region with its sub-regions and country tags\n' +
      '- then every country code and the origin tag it decides\n' +
      '---\n' +
      'Nothing is written there.' };
  var ROWS = [
    // First of the rows (the user, 2026-11-29: "'Performer Fields and Page Button' should move to the top row, above 'Gender Tags'").
    // Named for its button too (the user, 2026-11-17: "Rename the setting PAT-Performer Fields to 'Performer Fields and button' or something like that").
    dialogRow('fields', 'Performer Fields and Page Button', 'The custom fields that leave a performer out of the audit, or keep tags set by ' +
      'hand on it, and the Performer Auto-Tag... button on a performer\'s page. In a dialog.', PERF_FIELDS, function (st) {
      var out = ['Ignore: '].concat(trim(st.e1IgnoreField) ? [{ cf: st.e1IgnoreField, hl: 'semi' }] : ['none'], ['; keep: ']);
      return out.concat(trim(st.e2KeepField) ? [{ cf: st.e2KeepField, hl: 'semi' }] : ['none'], ['; keep off: '],
        trim(st.e4KeepOffField) ? [{ cf: st.e4KeepOffField, hl: 'semi' }] : ['none'],
        ['; ', { btn: PAGE_BTN_CAPTION }, ' on a performer\'s page: ' + (truthy(st.e3PageButton) ? 'On' : 'Off') + '.']);
    }),
    dialogRow('gender', 'Gender Tags', 'The gender rows and groups: the genders each covers, its tag, and where other gender ' +
      'tags may stay. In a dialog.', GENDER_FIELDS, function (st) {
        var rows = gendersOf(st), keep = rows.filter(function (G) { return G.keep; }).map(function (G) { return G.label; });
        return tagList(rows.map(function (G) { return [G.label, st[G.tagKey]]; }))
          .concat(keep.length ? ['; other gender tags kept on ' + keep.join(', ') + '.'] : ['.']);
      }),
    dialogRow('race', 'Ethnicity Tags', 'The ethnicity rows: the words read from the ethnicity field, each one\'s own tag and its ' +
      'tag for each gender row; the Mixed tag. In a dialog.', RACE_FIELDS, function (st) {
      var keys = [], rows = ethnicitiesOf(st), genders = gendersOf(st);
      rows.forEach(function (E) { keys.push(E.tagKey); genders.forEach(function (G) { keys.push(withKey(E.n, G.id)); }); });
      return [plural(rows.length, 'ethnicity', 'ethnicities') + ', ' + plural(count(keys, st), 'tag') + ' set; mixed: ']
        .concat(trim(st.b5MixedTag) ? [quoted(st.b5MixedTag, true)] : ['none'], ['.']);
    }),
    dialogRow('origin', 'Origin Tags', 'The tag a performer from each country carries: the one holding its flag, otherwise its ' +
      'region\'s - the regions, each a tag and its countries, and exceptions beating both. In a dialog.', ORIGIN_FIELDS, function (st) {
      var regions = listRows(st, REGION_KEY).filter(function (n) { return trim(st[regionTagKey(n)]); }).length;
      var exceptions = listRows(st, EXCEPTION_KEY).filter(function (n) { return originOf(st[exceptionKey(n)]).tag; }).length;
      return 'Country tags by their flags; ' + plural(regions, 'region') + ', ' + plural(exceptions, 'exception') + '.';
    }, MAP_CORNER),
    dialogRow('body', 'Body Tags', 'The height brackets, the eye colors, the tags only checked, Cut and Uncut, and the surgery ' +
      'custom field with its gender row and its two tags - each section behind a switch, off to start with. In a dialog.', BODY_FIELDS, function (st) {
      var heights = heightsOf(st).filter(function (H) { return trim(st[H.tagKey]); }).length;
      var eyes = eyesOf(st).filter(function (E) { return trim(st[E.tagKey]); }).length;
      var checked = checksOf(st).filter(function (c) { return trim(st[c.tagKey]); }).length;
      // The sections that are on, in the dialog's order.
      var on = bodyOn(st), parts = [], out = [];
      if (on.height) parts.push([plural(heights, 'height bracket')]);
      if (on.eye) parts.push([plural(eyes, 'eye color')]);
      if (on.flag) parts.push([plural(checked, 'tag') + ' only checked']);
      if (on.circ) parts.push(tagList([['Cut', st.d1CutTag], ['Uncut', st.d2UncutTag]]));
      if (on.op) {
        parts.push(['surgery field '].concat(trim(st.d3OpField) ? [{ cf: st.d3OpField, hl: 'semi' }] : ['none'], [': '],
          tagList([['Post-Op', st.d5PostOpTag], ['Pre and Post-Op', st.d6PrePostOpTag]])));
      }
      if (!parts.length) return 'Every section is off.';
      parts.forEach(function (x, i) { out = out.concat(i ? ['; '] : [], x); });
      return out.concat(['.']);
    }),
  ];

  // ── A performer's page: Auto-Tag ──────────────────────────────────────────
  //
  // The user, 2026-11-07: "Add button in Performer card to do PAT on the current performer. If in edit mode, the button only
  // add the tags to be saved. The button should be added if on in settings (default on)". Viewing, "Performer Auto-Tag..." opens the
  // audit for that performer alone - a write asks first, as a page button of MergePerformerTagsToScenes does. Editing,
  // "Performer Auto-Tag" puts what the fields call for into the form's Tags box through the box's own `onSelect`, as that plugin
  // stages tags: nothing is written but by Save. Disabled, saying why, on a performer the Ignore field leaves out; on where it would
  // change nothing, the dialog being where a line is unticked or kept by hand (the user, 2026-11-15: "user initiated updates ... are
  // still occasionally needed"), with a count where something waits: viewing, the lines the audit ticks; editing, the tags it would
  // put into the form's Tags box ("put a number in [a] rounded square at the end of the button text similar to the Variants Tab").
  var PAGE_BTN_CLASS = 'pat-page-btn';
  var _here = { id: null, info: null, asked: false };   // the performer on the page: { name, ignored, tagIds, all, ticked } once read
  var _tagBoxes = [], _countryBoxes = [];               // the page's tag and country boxes as last drawn, newest last
  // Stash's page asked again after a write here, so a performer's page behind the dialog shows its tags and fields as they are
  // now (the user, 2026-11-07: "After an Auto-Tag in detail mode, refresh card to show new tags"): every query on screen
  // refetched through Apollo, as Core does after an undo - `refetchQueries` in Apollo 3.4, `reFetchObservableQueries` before.
  // Without Apollo the page stays as it is until the next navigation.
  // The page button's count is read again after any write to the performer in view, another plugin's or another tab's (audit ui-audit-2026-11-19.md, F1).
  if (typeof C.onWritten === 'function') C.onWritten(function (w) {
    if (_here.id && w.types.indexOf('Performer') !== -1 && w.ids.indexOf(String(_here.id)) !== -1) _here.asked = false;
  });
  function refreshStashPage() {
    if (!performerOnPage()) return;
    _here.asked = false;   // and the page button asks again what is left to change
    var client = window.__APOLLO_CLIENT__;
    try {
      var p = client && typeof client.refetchQueries === 'function' ? client.refetchQueries({ include: 'active' })
        : client && typeof client.reFetchObservableQueries === 'function' ? client.reFetchObservableQueries() : null;
      if (p && typeof p.then === 'function') p.then(null, function () {});
    } catch (e) {
      console.error('[pat] refreshing the performer page after a write:', e);
    }
  }
  function performerOnPage() {
    var m = String((window.location || {}).pathname || '').match(/^\/performers\/(\d+)(?:\/|$)/);
    return m ? m[1] : null;
  }
  // Stash's components drawn through PluginApi, read as they render: the Tags box's own `onSelect` - what Stash's form keeps
  // its tags by - and the country typed. Installed at load: a patch only reaches renders after it.
  function installPagePatches() {
    var api = window.PluginApi;
    if (!api || !api.patch || typeof api.patch.before !== 'function') return false;
    var keep = function (list, item) { list.push(item); if (list.length > 10) list.shift(); };
    try {
      api.patch.before('TagSelect', function (props) {
        var id = performerOnPage();
        if (id && props && props.isMulti && typeof props.onSelect === 'function') keep(_tagBoxes, { props: props, performerId: id, values: props.values || [] });
        return [props];
      });
      api.patch.before('CountrySelect', function (props) {
        var id = performerOnPage();
        if (id && props && typeof props.onChange === 'function') keep(_countryBoxes, { performerId: id, value: props.value });
        return [props];
      });
      return true;
    } catch (e) {
      console.warn('[pat] the Tags and country boxes could not be read, so Auto-Tag cannot fill the form:', e);
      return false;
    }
  }
  if (!installPagePatches() && window.addEventListener) window.addEventListener('load', function () { installPagePatches(); });
  // The detail view's row holds Delete; the edit form's, Save. Found by id and one class at a time.
  function pageRoot() { return document.getElementById('performer-page'); }
  function viewRow() {
    var root = pageRoot(), c = root ? root.querySelectorAll('.details-edit') : [];
    for (var i = 0; i < c.length; i++) if (c[i].querySelector('button.delete')) return c[i];
    return null;
  }
  function editRow() {
    var root = pageRoot(), c = root ? C.findEditContainer() : null;
    for (var n = c; n; n = n.parentNode) if (n === root) return c;
    return null;
  }
  function readHere(id) {
    var st = storedSettings();
    gqlRequest('query PATPage($id: ID!) { findPerformer(id: $id) { id name tags { id } custom_fields } }', { id: id }).then(function (d) {
      var p = (d || {}).findPerformer;
      if (_here.id !== id || !p) return;
      var cf = p.custom_fields || {}, info = { name: p.name, ignored: !!st.e1IgnoreField && hasOwn(cf, st.e1IgnoreField),
        tagIds: (p.tags || []).map(function (t) { return String(t.id); }), all: null, ticked: null };
      _here.info = info;
      var btn = document.querySelector('.' + PAGE_BTN_CLASS);
      if (btn) paintPageButton(btn);   // on at once, not at the next tick
      if (info.ignored) return;
      // What the audit would tick, read as the dialog reads it - once, writing nothing. Unknown, no count.
      readAll(function () {}, id, true).then(function (all) {
        var q = all.performers[0];
        if (_here.info !== info || !q) return;
        var r = auditOne(q, all, rulesOf(all.st, all.ids, all.countries, all.parents)), a = r.a;
        info.all = all;
        // As `addRow` and `addReview` tick them: a tag kept off is no line, a stale review one.
        info.ticked = a.add.length + a.remove.filter(function (x) { return x.under; }).length + r.reviews.filter(function (x) { return x.stale; }).length;
        var b = document.querySelector('.' + PAGE_BTN_CLASS);
        if (b) paintPageButton(b);
      }, function (e) { console.warn('[pat] could not count what Auto-Tag would change on this performer:', e); });
    }, function () { if (_here.id === id) _here.asked = false; });   // asked again on the next tick
  }
  // What waits, known: viewing, the lines the audit ticks; editing, the tags the typed fields call for and the Tags box lacks.
  // Null while unknown.
  function waitingHere(btn) {
    var info = _here.info;
    if (!info || !info.all || info.ignored || btn._busy) return null;
    if (btn._mode !== 'edit') return info.ticked;
    try { return toAdd(btn._for, info.all).added.length; } catch (e) { return null; }
  }
  function pageTip(btn, n) {
    var st = storedSettings(), info = _here.info;
    if (btn._busy) return 'Working…';
    if (!info) return 'Reading this performer…';
    if (info.ignored) return '# This performer holds "' + C.tipEsc(st.e1IgnoreField) + '", so ' + PLUGIN_SHORT_NAME + ' leaves it out\nTake the field off ' +
      'to audit it again.';
    return btn._mode === 'edit'
      ? '# Put the tags this performer\'s fields call for into the Tags box\nGender, ethnicity, country, height, eye color and circumcised as typed in this form, the ' +
        'surgery field as saved.' + (n ? ' The number on the button: the tags it would put in.' : '') + '\n\nNothing is written: **Save** does. ' +
        'Tags the fields contradict stay; **Performer Auto-Tag...** outside the form lists them.'
      : '# Audit this performer alone\nThe tags its fields call for and it lacks, ticked, and those they contradict.' +
        (n ? ' The number on the button: the lines ticked for you.' : '') + '\n---\nOpens the ' +
        'dialog; nothing is written until you **Apply**, and this page then shows what was written.';
  }
  function paintPageButton(btn) {
    var n = waitingHere(btn), off = !_here.info || _here.info.ignored || !!btn._busy, tip = pageTip(btn, n);
    if (btn.disabled !== off) btn.disabled = off;
    if (btn.title !== tip) btn.title = tip;
    // Its text set after it is in, so Core's update flash rings it as it comes and as it changes.
    var c = btn._count && btn._count.parentNode === btn ? btn._count : null;
    if (!n) { if (c) btn.removeChild(c); return; }
    if (!c) c = btn._count = btn.appendChild(el('span', 'badge pat-page-count'));
    if (c.textContent !== String(n)) c.textContent = String(n);
  }
  function pageTick() {
    var id = performerOnPage(), old = document.querySelector('.' + PAGE_BTN_CLASS);
    var on = !!id && truthy(storedSettings().e3PageButton) && typeof C.insertBeforeImportantAction === 'function';
    var edit = on ? editRow() : null, row = edit || (on ? viewRow() : null), mode = edit ? 'edit' : 'view';
    if (!row) { if (old && old.parentNode) old.parentNode.removeChild(old); return; }
    if (_here.id !== id || (old && old._mode !== mode && !old._busy)) _here = { id: id, info: _here.id === id ? _here.info : null, asked: false };
    if (!_here.asked) { _here.asked = true; readHere(id); }
    if (old && old.parentNode === row && old._mode === mode && old._for === id) { paintPageButton(old); return; }
    if (old && old.parentNode) old.parentNode.removeChild(old);
    // "Performer Auto-Tag...", not "Auto-Tag...": Stash's own "Auto Tag..." is in the same row (the user, 2026-11-07); editing, the
    // same name without the dots, as it opens nothing (the user, 2026-11-13: "is still named [Auto-Tag] in edit mode").
    var btn = el('button', 'btn ' + PLUGIN_BTN_VARIANT + ' ' + PAGE_BTN_CLASS, mode === 'edit' ? 'Performer Auto-Tag' : 'Performer Auto-Tag...');
    btn.type = 'button';
    btn._coopOwner = PLUGIN_ID;   // read by Core's `insertOrdered`
    btn._mode = mode;
    btn._for = id;
    injectStyle();   // the count's look
    btn.addEventListener('click', function (event) { if (event && event.preventDefault) event.preventDefault(); pressPage(btn); });
    C.insertBeforeImportantAction(row, btn);
    paintPageButton(btn);
  }
  function pressPage(btn) {
    var info = _here.info, id = btn._for;
    if (btn.disabled || btn._busy || !info || info.ignored || id !== performerOnPage()) return;
    if (btn._mode !== 'edit') { startRun({ id: id, name: info.name }); return; }
    btn._busy = true;
    btn.textContent = 'Working…';
    paintPageButton(btn);
    var done = function (text) {
      btn.textContent = text;
      setTimeout(function () { btn._busy = false; btn.textContent = 'Performer Auto-Tag'; paintPageButton(btn); }, 2500);
    };
    stageHere(id).then(function (n) { done(n ? 'Added ' + plural(n, 'tag') : 'Nothing to add'); }, function (e) {
      console.warn('[pat] Auto-Tag could not fill the form:', e);
      done('Could not add');
      btn.title = 'Could not add: ' + (e && e.message ? e.message : String(e)) + '.';
    });
  }
  // The fields as typed in the form; one the form does not draw is the performer's as saved.
  function typedFields(id) {
    var out = {}, root = pageRoot() || document;
    var val = function (name) {
      var lists = [root.querySelectorAll('select'), root.querySelectorAll('input')];
      for (var a = 0; a < lists.length; a++) {
        for (var i = 0; i < lists[a].length; i++) {
          var n = lists[a][i];
          if ((n.name || (n.getAttribute && n.getAttribute('name'))) === name) return n.value;
        }
      }
      return undefined;
    };
    var g = val('gender'), e = val('ethnicity'), h = val('height_cm'), c = val('circumcised'), y = val('eye_color');
    if (g !== undefined) out.gender = g || null;
    if (e !== undefined) out.ethnicity = e;
    if (h !== undefined) out.height_cm = h === '' ? null : Number(h);
    if (c !== undefined) out.circumcised = c || null;
    if (y !== undefined) out.eye_color = y;
    var cc = _countryBoxes.filter(function (x) { return x.performerId === id; }).pop();
    if (cc) out.country = cc.value || '';
    return out;
  }
  // The tags the fields as typed call for and the form's Tags box lacks, as the audit's Add lines (Normalize Parent Tags' prune
  // heeded): `{ box, added }`. Throws where the performer or its Tags box is not found.
  function toAdd(id, all) {
    var p = all.performers[0];
    if (!p) throw new Error('performer ' + id + ' was not found');
    if (all.st.e1IgnoreField && hasOwn(p.custom_fields || {}, all.st.e1IgnoreField)) return { box: null, added: [] };
    var box = C.pickControl(_tagBoxes, function (c) { return c.performerId === id; }, (p.tags || []).map(function (t) { return String(t.id); }));
    if (!box) throw new Error('the Tags box was not found - is the edit form open?');
    var current = box.values || [], have = {}, added = [];
    current.forEach(function (t) { have[String(t.id)] = true; });
    var q = Object.assign({}, p, typedFields(id), { tags: current.map(function (t) { return { id: String(t.id) }; }) });
    var a = audit(q, rulesOf(all.st, all.ids, all.countries, all.parents));
    dropPruned(q, a, all.prune);
    // A tag kept off this performer is never put in, as the audit never lists it: its Keep Off field as saved.
    var keptOff = keptIn(p, all.st.e4KeepOffField, all);
    a.add.forEach(function (x) {
      if (have[x.tag] || keptOff[x.tag]) return;
      have[x.tag] = true;
      var t = all.ix.byId[x.tag];
      added.push({ id: x.tag, name: t ? t.name : x.tag, aliases: (t && t.aliases) || [], image_path: null });
    });
    return { box: box, added: added };
  }
  // Into the form's Tags box, after what it holds now. Resolves to how many it put in.
  function stageHere(id) {
    return readAll(function () {}, id).then(function (all) {
      var r = toAdd(id, all);
      if (!r.added.length) return 0;
      var next = (r.box.values || []).concat(r.added);
      r.box.props.onSelect(next);
      r.box.values = next;   // the count right before React draws the box again
      return r.added.length;
    });
  }

  // A field's default description - and its default lock - is filed as the plugin loads, as a default setting is seeded (the
  // user, 2026-11-23: "This is a default setting", initialized when default settings are), not as a dialog opens: once the
  // settings are read and Custom Fields Bulk Editor answers, once a page load. Quietly: there is no log to say it in.
  var _describeAsked = false, QUIET_RUN = { alive: false, msg: function () {} };
  function describeAtLoad() {
    if (_describeAsked) return;
    var api = (coop().api || {})[CFBE_ID];
    if (!api || typeof api.describeField !== 'function') return;
    _describeAsked = true;
    loadSettings(false).then(function (st) { Run.prototype.describeFields.call(QUIET_RUN, st); }, function () { _describeAsked = false; });
  }

  function tick() {
    try { describeAtLoad(); } catch (e) { console.error('[pat] describing the custom fields failed', e); }
    try { pageTick(); } catch (e) { console.error('[pat] performer page tick failed', e); }
    try {
      var group = PAGE.group();
      PAGE.decorate(group);
      if (group) ROWS.forEach(function (r) { r.tick(group); });
    } catch (e) { console.error('[pat] settings tick failed', e); }
    try {
      C.paintTaskButtons(PLUGIN_NAME, TASKS, function () { return PLUGIN_BTN_VARIANT; });
    } catch (e) { console.error('[pat] task paint failed', e); }
  }

  if (window.addEventListener) {
    window.addEventListener('load', function () { tick(); });
    window.addEventListener('popstate', function () { setTimeout(tick, 300); });
  }
  C.pageTick(tick, { mutations: true });
  tick();

  coop();
  window.__GTTx__.pat = {
    audit: audit,
    rulesOf: rulesOf,
    racesOf: racesOf,
    eyesOf: eyesOf,
    resolveAll: resolveAll,
    tagIndex: tagIndex,
    renamedField: renamedField,
    fieldPrintOf: fieldPrintOf,
    settingsOf: settingsOf,
    rowsFrom: rowsFrom,
    countryMapLines: countryMapLines,
    countryMapData: countryMapData,
    dropPruned: dropPruned,
    typedFields: typedFields,
    regionFills: regionFills,
    heatOf: heatOf,
    heatScale: heatScale,
    performerCounts: performerCounts,
    oldDefaults: oldDefaults,
    countryTags: countryTags,
    openCountryMap: openCountryMap,
    pickCountries: pickCountries,
    flagOf: flagOf,
    rows: ROWS,
    DEFAULTS: DEFAULTS,
    open: startRun,
    dialog: function () { return _active; },
  };
}());
