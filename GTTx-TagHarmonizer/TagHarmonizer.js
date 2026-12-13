// Tag Harmonizer
//
// Requires Stash 0.31.0 or newer.
//
// Checks the tag tree against the author's naming conventions - the marks a name carries for its
// parents and children, the important and personal marks, namespaces, the hierarchy, clashing names
// and mutually exclusive tags carried together - lists each finding under its rule, and renames the
// tags whose fix is clear-cut and ticked, each write recorded in ᝯㄝₓ Core's Undo History under this
// plugin's name. Every mark and rule is a setting, prefilled with the author's.
//
// The rules are in AGENTS.md next to this file, and the argument for them in NOTES.md.
(function () {
  'use strict';

  // ── The shared blocks, from ᝯㄝₓ Core ─────────────────────────────────────
  var C = (window.__GTTx__ || {}).core;
  // The Core floor, ᝯㄝₓ Core 6.61.6 or newer, told by the newest export it binds (`pressTwice`, a button that asks twice).
  // Below it nothing else in this file can run, and no shared code is left to say so.
  if (!C || typeof C.pressTwice !== 'function') {
    var NAME = 'ᝯㄝₓ Tag Harmonizer', NO_CORE = NAME + ' cannot start: it needs ᝯㄝₓ Core 6.61.6 or newer, installed and '
      + 'enabled. Install or update it from the same source and reload the page.';
    if (window.console && console.error) console.error('[thm] ' + NO_CORE);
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
  var idTag = C.idTag || function (id) { return ' [' + id + ']'; }, idMarks = C.idMarks || function (n) { return n; };
  // Shared with every ᝯㄝₓ plugin, from Core.
  var trim = C.trim, truthy = C.truthy, button = C.button;
  var coop = C.coop, plural = C.plural, linkTarget = C.linkTarget, copyToClipboard = C.copyToClipboard,
    saveLogFile = C.saveLogFile, keepLog = C.keepLog, droppedLine = C.droppedLine, holdWidth = C.holdWidth,
    entityTip = C.entityTip, staleReloadButton = C.staleReloadButton, gqlRequest = C.gqlRequest,
    el = C.el, paintButton = C.paintButton, hasOwn = C.hasOwn, tagIndex = C.tagIndex;

  var PLUGIN_ID = 'TagHarmonizer';
  // The settings that name tags, which Tag Harmonizer's renames follow and nothing else of ours (Core's `tagSettings`; the
  // user, 2026-11-03, review 2026-11-02 #57).
  C.tagSettings(PLUGIN_ID, { names: function (key) { return MUTEX_KEY.test(key) || /^f\d+RequiredSet$/.test(key); } });
  var PLUGIN_NAME = 'ᝯㄝₓ Tag Harmonizer';
  var PLUGIN_SHORT_NAME = 'ᝯㄝₓ Tag Harmonizer';
  // The one version that proves anything: the settings page reads the manifest, which can be
  // newer than the script the browser has cached.
  var PLUGIN_VERSION = '1.0.0';

  function thm(message) {
    if (typeof console !== 'undefined' && (console.info || console.log)) {
      (console.info || console.log).call(console, message);
    }
  }
  thm('[thm] TagHarmonizer.js ' + PLUGIN_VERSION + ' loaded. This is the running ' +
    'script\'s own version - the settings page reads the manifest instead, which can be ' +
    'newer than the script your browser has cached.');

  var README_URL = 'https://github.com/gregttx/GTTxStashPluginsRelease/blob/main/GTTx-TagHarmonizer/README.md';
  var STYLE_ID = 'thm-style';
  var PLUGIN_BTN_VARIANT = 'btn-warning';
  var LEASE_TTL_MS = 60000;
  var BATCH_MS = 200;      // how long a change to the list waits to be made with the others
  var READ_AHEAD = 50;     // tags read again in one request before their writes
  var ENTITY_SHOWN = 200;  // entity lines per required set and type, per mutually exclusive pair and type
  // A set's keys, its number first: as many sets as are stored (the user, 2026-10-19), no fixed number of rows.
  var MUTEX_KEY = /^c(\d+)MutexSet$/, REQUIRED_KEY = /^f(\d+)(?:RequiredSet|Scenes|Groups|Galleries)$/;
  function lastSet(st, re) {
    var n = 0, m;
    for (var k in st) if (hasOwn(st, k) && (m = re.exec(k)) && Number(m[1]) > n) n = Number(m[1]);
    return n;
  }
  // The types a required set may be asked of, each its own switch on the set's row.
  var REQUIRED_TYPES = [
    { key: 'Scenes', type: 'scenes', find: 'findScenes', filter: 'scene_filter', list: 'scenes', label: 'scene', one: 'findScene',
      update: 'sceneUpdate', input: 'SceneUpdateInput', sel: 'id title files { basename } paths { screenshot }', route: '/scenes/' },
    { key: 'Groups', type: 'groups', find: 'findGroups', filter: 'group_filter', list: 'groups', label: 'group', one: 'findGroup',
      update: 'groupUpdate', input: 'GroupUpdateInput', sel: 'id name front_image_path', route: '/groups/' },
    { key: 'Galleries', type: 'galleries', find: 'findGalleries', filter: 'gallery_filter', list: 'galleries', label: 'gallery', one: 'findGallery',
      update: 'galleryUpdate', input: 'GalleryUpdateInput', sel: 'id title paths { cover }', route: '/galleries/' },
  ];
  var CFBE_ID = 'CustomFieldsBulkEditor', CFBE_NAME = 'ᝯㄝₓ Custom Fields Bulk Editor';

  // ── The settings: the marks, a switch per rule, the mutually exclusive sets ──
  //
  // `fix`: the rule's finding has a clear-cut rename, offered ticked.
  var RULES = [
    { k: 'ParentMark', key: 'b1ParentMark', label: 'Parent Mark', fix: true,
      allow: 'Keep This Name',
      tip: 'The parent mark on a tag with fewer than two parents, or missing on one with two or more.' },
    { k: 'ChildMark', key: 'b2ChildMark', label: 'Child Mark', fix: true,
      allow: 'Keep This Name',
      tip: 'The child mark on a tag with fewer than two children, or missing on one with two or more.' },
    { k: 'MarkOrder', key: 'b4MarkOrder', label: 'Mark Order', fix: true,
      allow: 'Keep This Name',
      tip: 'A mark at either end of the name out of its side or position, as Marks sets them - the important mark not first, the ' +
        'child mark before the parent mark, a prefix at the end.\n\nA **Keep In Name** mark is never moved.' },
    { k: 'PersonalMark', key: 'b5PersonalMark', label: 'Personal Mark',
      allow: 'Allow Without Mark',
      tip: 'A tag with no stash-box id whose name does not end in the personal mark, checked only while Strip ' +
        'Personal Mark from Name is off.\n\nApplies where it is meant to, so never fixed.' },
    { k: 'StashIdPersonal', key: 'b6StashIdPersonal', label: 'Stash-Box Tag Marked Personal', fix: true, unticked: true,
      allow: 'Allow Marked Personal',
      tip: 'A tag with a stash-box id whose name ends in the personal mark, or whose description opens with the personal marker.\n\n' +
        'The fix takes its stash-ids off, keeping it personal; starts ((unticked)), since the mark may be the mistake instead.' },
    { k: 'NamespaceUsed', key: 'b7NamespaceUsed', label: 'Namespace Tag Carried', fix: true, unticked: true,
      allow: 'Allow Its Use',
      tip: 'A namespace tag carried by a scene, image, gallery, performer, studio, group or marker: namespaces are never assigned.\n\n' +
        'A line per entity:\n- **Take Tag Off**\n- or **Allow Its Use** on that entity alone, the rule standing for the rest\n' +
        'Both start ((unticked)).' },
    { k: 'DoNotUseCarried', key: 'b19DoNotUseCarried', label: 'Do Not Use Tag Carried', fix: true, unticked: true,
      allow: 'Allow Its Use',
      tip: 'A tag holding the Do Not Use Tag Mark at either end of its name, carried by a scene, image, gallery, performer, studio, ' +
        'group or marker - a namespace is Namespace Tag Carried\'s.\n\nA line per entity:\n- **Take Tag Off**\n' +
        '- or **Allow Its Use** on that entity alone\nBoth start ((unticked)). The mark stays in the name: no rename is offered.' },
    { k: 'NamespaceAllowed', key: 'b18NamespaceAllowed', label: 'Allowed Tag Not Carried', fix: true, unticked: true,
      tip: 'A scene, image, gallery, performer, studio or group whose exceptions field allows a namespace or a Do Not Use tag it ' +
        'carries no more.\n\nThe fix, **Remove Allowance**, takes that one off the field; starts ((unticked)).' },
    { k: 'NamespaceRecorded', key: 'b20NamespaceRecorded', label: 'Namespace Not Recorded', fix: true,
      allow: 'Keep As It Is',
      tip: 'A tag holding the namespace mark whose Namespace custom field is not set.\n\nThe fix sets it, so the mark can be drawn ' +
        'from the field - its depth in the tree a superscript - and stripped from the name.' },
    { k: 'MutexRecorded', key: 'b21MutexRecorded', label: 'Mutually Exclusive Not Recorded', fix: true,
      allow: 'Keep As It Is',
      tip: 'A tag holding the Mutually Exclusive Tag Parent Mark whose Mutually Exclusive custom field is not set.\n\nThe fix sets it, so ' +
        'the mark can be drawn from the field and stripped from the name.' },
    { k: 'StripNamespace', key: 'b22StripNamespace', label: 'Strip Namespace Mark from Name', fix: true, unticked: true,
      allow: 'Keep This Name',
      tip: 'Every namespace mark at either end of a name whose Namespace custom field is set already - drawn from the field instead, ' +
        'its depth in the tree a superscript (ꗈ²).\n\nOnly while **Show Synthetic Marks** is on.\n' +
        '!! Starts unticked: it renames every namespace.' },
    { k: 'StripMutex', key: 'b23StripMutex', label: 'Strip Mutually Exclusive Mark from Name', fix: true, unticked: true,
      allow: 'Keep This Name',
      tip: 'The Mutually Exclusive Tag Parent Mark at either end of a name whose custom field is set already - drawn from the field ' +
        'instead.\n\nOnly while **Show Synthetic Marks** is on. Starts ((unticked)).' },
    { k: 'NamespaceAutoTag', key: 'b8NamespaceAutoTag', label: 'Namespace Auto-Tagged', fix: true,
      allow: 'Allow Auto-Tag',
      tip: 'A namespace tag without Ignore Auto Tag: Stash\'s auto-tag could put it on scenes.\n\nThe fix turns **Ignore Auto Tag** on.' },
    { k: 'NewFromTagger', key: 'b16NewFromTagger', label: 'New From Tagger', fix: true, unticked: true,
      allow: 'Allow Auto-Tag',
      tip: 'A tag that is not a namespace with Ignore Auto Tag off: one a tagger made, or not reviewed yet, where every reviewed ' +
        'tag has it on.\n\nThe fix turns it on - ticking it says the tag is reviewed; starts ((unticked)).' },
    { k: 'NoParent', key: 'b9NoParent', label: 'No Parent',
      allow: 'Allow Without Parent',
      tip: 'A tag that is not a namespace and has no parent: outside the hierarchy, often made by a tagger.' },
    { k: 'NameClash', key: 'b10NameClash', label: 'Name Clash',
      allow: 'Allow Clash',
      tip: 'One name or alias on two tags, ignoring case, spaces and !.' },
    { k: 'Mutex', key: 'b11Mutex', label: 'Mutually Exclusive Tags Found Together',
      allow: 'Allow Together',
      tip: 'Two tags of one mutually exclusive set on one scene, image, gallery or performer - a tag\'s descendants counting as it.\n\n' +
        'A line per entity and pair: **Allow Together** keeps that entity out of that pair alone, the rule standing for the rest.' },
    { k: 'StripFanMarks', key: 'b13StripFanMarks', label: 'Strip Parent and Child Fanout Marks from Name', fix: true,
      allow: 'Keep This Name',
      tip: 'A parent or child mark among the glyphs after a name\'s last letter or digit.\n\n**Show Synthetic Marks** draws them from the ' +
        'tag\'s own parents and children, so the fix takes them off the name.\n' +
        '!! While on: **Parent Mark**, **Child Mark** and **Mark Order** are not checked.' },
    { k: 'StripMarker', key: 'b14StripMarker', label: 'Strip Personal Tag from Description', fix: true,
      allow: 'Keep This Description',
      tip: 'A description opening with the personal description marker.\n\n**Show Synthetic Marks** draws it on a tag with no stash-box id, so ' +
        'the fix takes it off the description.' },
    { k: 'StripPersonal', key: 'b15StripPersonal', label: 'Strip Personal Mark from Name', fix: true,
      allow: 'Keep This Name',
      tip: 'The personal mark among the glyphs after a name\'s last letter or digit.\n\n**Show Synthetic Marks** draws it on a tag with ' +
        'no stash-box id, so the fix takes it off the name.\n!! While on: **Personal Mark** is not checked.' },
    { k: 'RequiredMissing', key: 'b17RequiredMissing', label: 'Required Tag Missing',
      tip: 'A scene, group or gallery carrying no tag of a required set, nor a descendant of one - each set and the types it is ' +
        'asked of set on this plugin\'s settings.\n\nA line per entity, with its picture: pick its tag - the set\'s or one under them - ' +
        'and press **Apply Now**, or pick several and **Apply**.\n\nNothing is picked for you: which is right is yours to see.' },
    { k: 'MissingCountry', key: 'b12MissingCountry', label: 'Missing Country Tag', fix: true,
      tip: 'A country set on performers that no tag\'s flag names.\n\nThe fix creates its tag, 👫🌐 with the region\'s dot, the code and ' +
        'the flag:\n- under the tag of the ᝯㄝₓ Performer Auto-Tag region listing the code\n- with the country and demonym as aliases\n' +
        '- a description\n- and the country\'s flag as its image\nA code no region lists is said in the log, with no fix.' },
  ];
  // A rule's tooltip, laid out (ᝯㄝₓ Core's `# `): its name, then what it finds - the first sentence alone, the heading's help line.
  function ruleTip(R) { return '# ' + R.label + '\n' + R.tip; }

  // ── The countries: ISO code | English name | demonym | Commons flag file (where not "Flag of <name>.svg") |
  // tag name (where the demonym is shared) ──
  // The flag files were each checked against Wikimedia Commons on 2026-10-16, and `.tools/fetch-flags.js`
  // downloads their 330 px renders into this plugin's flags/flags.zip: Stash serves it (the .yml's
  // `assets`), so nothing is asked of Wikimedia at run time. Afghanistan's is the Islamic Republic's,
  // whose government holds the UN seat; Commons now redirects its name elsewhere.
  var COUNTRY_ROWS = [
    'AD|Andorra|Andorran', 'AE|United Arab Emirates|Emirati|Flag of the United Arab Emirates.svg', 'AF|Afghanistan|Afghan|Flag of the Islamic Republic of Afghanistan.svg',
    'AG|Antigua and Barbuda|Antiguan', 'AI|Anguilla|Anguillan', 'AL|Albania|Albanian',
    'AM|Armenia|Armenian', 'AO|Angola|Angolan', 'AR|Argentina|Argentinian',
    'AS|American Samoa|American Samoan', 'AT|Austria|Austrian', 'AU|Australia|Australian',
    'AW|Aruba|Aruban', 'AX|Åland Islands|Ålander|Flag of Åland.svg', 'AZ|Azerbaijan|Azerbaijani',
    'BA|Bosnia and Herzegovina|Bosnian', 'BB|Barbados|Barbadian', 'BD|Bangladesh|Bangladeshi',
    'BE|Belgium|Belgian', 'BF|Burkina Faso|Burkinabe', 'BG|Bulgaria|Bulgarian',
    'BH|Bahrain|Bahraini', 'BI|Burundi|Burundian', 'BJ|Benin|Beninese',
    'BL|Saint Barthélemy|Barthélemois|Flag of Saint Barthélemy (local).svg', 'BM|Bermuda|Bermudian', 'BN|Brunei|Bruneian',
    'BO|Bolivia|Bolivian', 'BQ|Caribbean Netherlands|Caribbean Dutch|Flag of the Netherlands.svg', 'BR|Brazil|Brazilian',
    'BS|Bahamas|Bahamian|Flag of the Bahamas.svg', 'BT|Bhutan|Bhutanese', 'BW|Botswana|Motswana',
    'BY|Belarus|Belarusian', 'BZ|Belize|Belizean', 'CA|Canada|Canadian',
    'CD|Democratic Republic of the Congo|Congolese|Flag of the Democratic Republic of the Congo.svg|CongoleseDRC', 'CF|Central African Republic|Central African|Flag of the Central African Republic.svg', 'CG|Republic of the Congo|Congolese|Flag of the Republic of the Congo.svg|CongoleseRC',
    'CH|Switzerland|Swiss', 'CI|Côte d\'Ivoire|Ivorian', 'CK|Cook Islands|Cook Islander|Flag of the Cook Islands.svg',
    'CL|Chile|Chilean', 'CM|Cameroon|Cameroonian', 'CN|China|Chinese|Flag of the People\'s Republic of China.svg',
    'CO|Colombia|Colombian', 'CR|Costa Rica|Costa Rican', 'CU|Cuba|Cuban',
    'CV|Cape Verde|Cape Verdean|Flag of Cape Verde (3-2).svg', 'CW|Curaçao|Curaçaoan', 'CY|Cyprus|Cypriot',
    'CZ|Czech Republic|Czech|Flag of the Czech Republic.svg', 'DE|Germany|German', 'DJ|Djibouti|Djiboutian',
    'DK|Denmark|Danish', 'DM|Dominica|Dominican||DominicanDM', 'DO|Dominican Republic|Dominican|Flag of the Dominican Republic.svg',
    'DZ|Algeria|Algerian', 'EC|Ecuador|Ecuadorian', 'EE|Estonia|Estonian',
    'EG|Egypt|Egyptian', 'EH|Western Sahara|Sahrawi|Flag of the Sahrawi Arab Democratic Republic.svg', 'ER|Eritrea|Eritrean',
    'ES|Spain|Spanish', 'ET|Ethiopia|Ethiopian', 'FI|Finland|Finnish',
    'FJ|Fiji|Fijian', 'FK|Falkland Islands|Falkland Islander|Flag of the Falkland Islands.svg', 'FM|Micronesia|Micronesian|Flag of the Federated States of Micronesia.svg',
    'FO|Faroe Islands|Faroese|Flag of the Faroe Islands.svg', 'FR|France|French', 'GA|Gabon|Gabonese',
    'GB|United Kingdom|British|Flag of the United Kingdom (1-2).svg', 'GD|Grenada|Grenadian', 'GE|Georgia|Georgian',
    'GF|French Guiana|French Guianese', 'GG|Guernsey|Guernsey', 'GH|Ghana|Ghanaian',
    'GI|Gibraltar|Gibraltarian', 'GL|Greenland|Greenlandic', 'GM|Gambia|Gambian|Flag of The Gambia.svg',
    'GN|Guinea|Guinean', 'GP|Guadeloupe|Guadeloupean|Flag of France.svg', 'GQ|Equatorial Guinea|Equatoguinean',
    'GR|Greece|Greek', 'GT|Guatemala|Guatemalan', 'GU|Guam|Guamanian',
    'GW|Guinea-Bissau|Bissau-Guinean', 'GY|Guyana|Guyanese', 'HK|Hong Kong|Hongkonger',
    'HN|Honduras|Honduran|Flag of Honduras (1949–2022, 2026–present).svg', 'HR|Croatia|Croatian', 'HT|Haiti|Haitian',
    'HU|Hungary|Hungarian', 'ID|Indonesia|Indonesian', 'IE|Ireland|Irish',
    'IL|Israel|Israeli', 'IM|Isle of Man|Manx|Flag of the Isle of Man.svg', 'IN|India|Indian',
    'IQ|Iraq|Iraqi', 'IR|Iran|Iranian', 'IS|Iceland|Icelandic',
    'IT|Italy|Italian', 'JE|Jersey|Jersey', 'JM|Jamaica|Jamaican',
    'JO|Jordan|Jordanian', 'JP|Japan|Japanese', 'KE|Kenya|Kenyan',
    'KG|Kyrgyzstan|Kyrgyz', 'KH|Cambodia|Cambodian', 'KI|Kiribati|I-Kiribati',
    'KM|Comoros|Comorian|Flag of the Comoros.svg', 'KN|Saint Kitts and Nevis|Kittitian', 'KP|North Korea|North Korean',
    'KR|South Korea|South Korean', 'KW|Kuwait|Kuwaiti', 'KY|Cayman Islands|Caymanian|Flag of the Cayman Islands.svg',
    'KZ|Kazakhstan|Kazakh', 'LA|Laos|Lao', 'LB|Lebanon|Lebanese',
    'LC|Saint Lucia|Saint Lucian', 'LI|Liechtenstein|Liechtensteiner', 'LK|Sri Lanka|Sri Lankan',
    'LR|Liberia|Liberian', 'LS|Lesotho|Basotho', 'LT|Lithuania|Lithuanian',
    'LU|Luxembourg|Luxembourgish', 'LV|Latvia|Latvian', 'LY|Libya|Libyan',
    'MA|Morocco|Moroccan', 'MC|Monaco|Monégasque', 'MD|Moldova|Moldovan',
    'ME|Montenegro|Montenegrin', 'MF|Saint Martin|Saint-Martinoise|Flag of France.svg', 'MG|Madagascar|Malagasy',
    'MH|Marshall Islands|Marshallese|Flag of the Marshall Islands.svg', 'MK|North Macedonia|Macedonian', 'ML|Mali|Malian',
    'MM|Myanmar|Burmese', 'MN|Mongolia|Mongolian', 'MO|Macau|Macanese',
    'MP|Northern Mariana Islands|Northern Marianan|Flag of the Northern Mariana Islands.svg', 'MQ|Martinique|Martinican|Flag-of-Martinique.svg', 'MR|Mauritania|Mauritanian',
    'MS|Montserrat|Montserratian', 'MT|Malta|Maltese', 'MU|Mauritius|Mauritian',
    'MV|Maldives|Maldivian', 'MW|Malawi|Malawian', 'MX|Mexico|Mexican',
    'MY|Malaysia|Malaysian', 'MZ|Mozambique|Mozambican', 'NA|Namibia|Namibian',
    'NC|New Caledonia|New Caledonian|Flags of New Caledonia.svg', 'NE|Niger|Nigerien', 'NF|Norfolk Island|Norfolk Islander',
    'NG|Nigeria|Nigerian', 'NI|Nicaragua|Nicaraguan', 'NL|Netherlands|Dutch|Flag of the Netherlands.svg',
    'NO|Norway|Norwegian', 'NP|Nepal|Nepali', 'NR|Nauru|Nauruan',
    'NU|Niue|Niuean', 'NZ|New Zealand|New Zealander', 'OM|Oman|Omani',
    'PA|Panama|Panamanian', 'PE|Peru|Peruvian', 'PF|French Polynesia|French Polynesian',
    'PG|Papua New Guinea|Papua New Guinean', 'PH|Philippines|Filipino|Flag of the Philippines.svg', 'PK|Pakistan|Pakistani',
    'PL|Poland|Polish', 'PM|Saint Pierre and Miquelon|Saint-Pierrais|Flag of Saint-Pierre and Miquelon.svg', 'PN|Pitcairn Islands|Pitcairn Islander|Flag of the Pitcairn Islands.svg',
    'PR|Puerto Rico|Puerto Rican', 'PS|Palestine|Palestinian', 'PT|Portugal|Portuguese',
    'PW|Palau|Palauan', 'PY|Paraguay|Paraguayan', 'QA|Qatar|Qatari',
    'RE|Réunion|Réunionese|Flag of France.svg', 'RO|Romania|Romanian', 'RS|Serbia|Serbian',
    'RU|Russia|Russian', 'RW|Rwanda|Rwandan', 'SA|Saudi Arabia|Saudi',
    'SB|Solomon Islands|Solomon Islander|Flag of the Solomon Islands.svg', 'SC|Seychelles|Seychellois', 'SD|Sudan|Sudanese',
    'SE|Sweden|Swedish', 'SG|Singapore|Singaporean', 'SH|Saint Helena|Saint Helenian',
    'SI|Slovenia|Slovenian', 'SK|Slovakia|Slovak', 'SL|Sierra Leone|Sierra Leonean',
    'SM|San Marino|Sammarinese', 'SN|Senegal|Senegalese', 'SO|Somalia|Somali',
    'SR|Suriname|Surinamese', 'SS|South Sudan|South Sudanese', 'ST|São Tomé and Príncipe|São Toméan',
    'SV|El Salvador|Salvadoran', 'SX|Sint Maarten|Sint Maartener', 'SY|Syria|Syrian|Flag of Syria (2025-).svg',
    'SZ|Eswatini|Swazi', 'TC|Turks and Caicos Islands|Turks and Caicos Islander|Flag of the Turks and Caicos Islands.svg', 'TD|Chad|Chadian',
    'TG|Togo|Togolese', 'TH|Thailand|Thai', 'TJ|Tajikistan|Tajik',
    'TL|Timor-Leste|Timorese|Flag of East Timor.svg', 'TM|Turkmenistan|Turkmen', 'TN|Tunisia|Tunisian',
    'TO|Tonga|Tongan', 'TR|Turkey|Turkish', 'TT|Trinidad and Tobago|Trinidadian',
    'TV|Tuvalu|Tuvaluan', 'TW|Taiwan|Taiwanese|Flag of the Republic of China.svg', 'TZ|Tanzania|Tanzanian',
    'UA|Ukraine|Ukrainian', 'UG|Uganda|Ugandan', 'US|United States|American|Flag of the United States.svg',
    'UY|Uruguay|Uruguayan', 'UZ|Uzbekistan|Uzbek', 'VA|Vatican City|Vatican|Flag of Vatican City (2001–2023).svg',
    'VC|Saint Vincent and the Grenadines|Vincentian', 'VE|Venezuela|Venezuelan', 'VG|British Virgin Islands|British Virgin Islander|Flag of the British Virgin Islands.svg',
    'VI|United States Virgin Islands|U.S. Virgin Islander|Flag of the United States Virgin Islands.svg', 'VN|Vietnam|Vietnamese', 'VU|Vanuatu|Ni-Vanuatu',
    'WF|Wallis and Futuna|Wallisian', 'WS|Samoa|Samoan', 'XK|Kosovo|Kosovar',
    'YE|Yemen|Yemeni', 'YT|Mayotte|Mahoran|Flag of Mayotte (local).svg', 'ZA|South Africa|South African',
    'ZM|Zambia|Zambian', 'ZW|Zimbabwe|Zimbabwean',
  ];
  var COUNTRIES = {};
  COUNTRY_ROWS.forEach(function (r) {
    var f = r.split('|');
    COUNTRIES[f[0]] = { code: f[0], name: f[1], demonym: f[2], flag: f[3] || 'Flag of ' + f[1] + '.svg', tagName: f[4] || '' };
  });
  // The regions as Performer Auto-Tag's defaults hold them, each a tag and the codes taking it (`DEFAULT_REGIONS` there;
  // `.tests/thm.test.js` pins the two equal): its own rows are read instead where it has them, so the two agree.
  var PAT_REGIONS = [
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
  // The flags: one zip, stored, read whole the first time something needs a flag (the user, 2026-10-31: 239 files slowed every
  // transfer). A browser cannot link into a zip, so each flag is a data URL. A failed read is not kept: the next asks again.
  function flagFiles(buf) {
    var v = new DataView(buf), end = buf.byteLength - 22, out = {};
    if (end < 0 || v.getUint32(end, true) !== 0x06054b50) throw new Error('flags.zip is not a zip');
    var p = v.getUint32(end + 16, true);
    for (var i = 0, n = v.getUint16(end + 10, true); i < n; i++) {
      if (v.getUint16(p + 10, true) !== 0) throw new Error('flags.zip holds a compressed file');
      var nameLen = v.getUint16(p + 28, true), local = v.getUint32(p + 42, true), name = String.fromCharCode.apply(null, new Uint8Array(buf, p + 46, nameLen));
      var localLen = v.getUint16(local + 26, true), start = local + 30 + localLen + v.getUint16(local + 28, true);
      if (String.fromCharCode.apply(null, new Uint8Array(buf, local + 30, localLen)) !== name) throw new Error('flags.zip is damaged at ' + name);
      out[name] = new Uint8Array(buf, start, v.getUint32(p + 24, true));
      p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    return out;
  }
  var PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  function flagData(run, code) {
    // Kept with the dialog, not the page: 1.4 MB outlives nothing once it closes.
    if (!run.flagRead) {
      run.flagRead = window.fetch('/plugin/' + PLUGIN_ID + '/assets/flags/flags.zip').then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.arrayBuffer();
      }).then(flagFiles);
      run.flagRead.then(null, function () { run.flagRead = null; });
    }
    return run.flagRead.then(function (files) {
      var bytes = files[code + '.png'], bin = '';
      if (!bytes) throw new Error('no flag for ' + code + ' in flags.zip');
      if (!PNG_HEAD.every(function (b, i) { return bytes[i] === b; })) throw new Error('the flag for ' + code + ' in flags.zip is no PNG');
      for (var i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return 'data:image/png;base64,' + window.btoa(bin);
    });
  }
  var RULE_BY = {};
  RULES.forEach(function (R) { RULE_BY[R.k] = R; });
  function mutexKey(n) { return 'c' + n + 'MutexSet'; }
  function requiredKey(n, type) { return 'f' + n + (type || 'RequiredSet'); }

  var DEFAULTS = {
    // Each mark's side and position on it (the user, 2026-10-19): prefixes ✨ ꗈ ⊕, postfixes ⚞ ⚟ ∙, ❌ kept where it is.
    a1ImportantMark: '✨',
    a1ImportantSide: 'prefix',
    a1ImportantPos: 1,
    a5NamespaceMark: 'ꗈ',
    a5NamespaceSide: 'prefix',
    a5NamespacePos: 2,
    a7MutexMark: '⊕',
    a7MutexSide: 'prefix',
    a7MutexPos: 3,
    a2ParentMark: '⚞',
    a2ParentSide: 'postfix',
    a2ParentPos: 1,
    a3ChildMark: '⚟',
    a3ChildSide: 'postfix',
    a3ChildPos: 2,
    a4PersonalMark: '∙',
    a4PersonalSide: 'postfix',
    a4PersonalPos: 3,
    a9DoNotUseMark: '❌',
    a9DoNotUseSide: 'keep',
    a9DoNotUsePos: 1,
    // Its space typed into it, never added (the user, 2026-10-19).
    a6PersonalMarker: '[Personal∙Tag] ',
    a8ExceptionsField: 'ᱜ╦╦🞮_Ignore_Tag_Harmonize_Rules',
    b1ParentMark: true,
    b2ChildMark: true,
    b4MarkOrder: true,
    b5PersonalMark: true,
    b6StashIdPersonal: true,
    b7NamespaceUsed: true,
    b18NamespaceAllowed: true,
    b19DoNotUseCarried: true,
    b20NamespaceRecorded: true,
    b21MutexRecorded: true,
    b22StripNamespace: true,
    b23StripMutex: true,
    // On the tag (the user, 2026-10-19): whether it is a namespace, and whether its children exclude each other.
    a10NamespaceField: 'ᱜ╦╦🞮_Tag_Namespace',
    a11MutexField: 'ᱜ╦╦🞮_Tag_Mutually_Exclusive',
    b8NamespaceAutoTag: true,
    b16NewFromTagger: true,
    b9NoParent: true,
    b10NameClash: true,
    b11Mutex: true,
    // The author's two: Real or Imagin, Partial or Whole (the user, 2026-10-18) - `⊕` makes each a set already; a row
    // keeps it one where the mark is changed or taken off.
    c1MutexSet: '❌SCENE 🎥Real-Imagin❌',
    c2MutexSet: '❌SCENE 🎥⏱❌',
    b12MissingCountry: true,
    b17RequiredMissing: true,
    b13StripFanMarks: true,
    b14StripMarker: true,
    b15StripPersonal: true,
    e1SyntheticMarks: true,
    e3MarksPills: false,
    e4MarksPickers: true,
    e5MarksFilters: true,
    e2HideNamespaces: true,
    // The author's own wording on the country tags they made, kept; the plural split only for the style
    // check, which bans a generic plural from the plugin's own words.
    d10CountryDescription: 'Scene features {demonym} performer(' + 's)',
    d11CountryNameTemplate: '👫🌐{dot}{code}{flag}',
    // Required sets: the author's own, every scene Real or Imagin (the user, 2026-10-18), the rest empty.
    f1RequiredSet: '❌SCENE 🎥Real-Imagin❌',
    f1Scenes: true,
    f1Groups: false,
    f1Galleries: false,
  };
  // Its three custom fields by name, told to Core (`fieldNameRegister`): Core checks a name typed for one against every other
  // plugin's, and offers the rename of what still carries an old one. The namespace field shares its name with Normalize Parent Tags'.
  if (typeof C.fieldNameRegister === 'function') {
    C.fieldNameRegister([
      { key: 'thmExceptions', id: PLUGIN_ID, setting: 'a8ExceptionsField', dflt: DEFAULTS.a8ExceptionsField, label: 'Tag Harmonizer\'s exceptions field' },
      { key: 'thmNamespace', id: PLUGIN_ID, setting: 'a10NamespaceField', dflt: DEFAULTS.a10NamespaceField, shares: 'namespace', label: 'Tag Harmonizer\'s namespace field' },
      { key: 'thmMutex', id: PLUGIN_ID, setting: 'a11MutexField', dflt: DEFAULTS.a11MutexField, label: 'Tag Harmonizer\'s mutually exclusive field' },
    ]);
  }
  // Every setting's default, for Core's Reset to Default Settings.
  // A set added past the shipped ones is a row the reset takes out: emptied, as the dialog's Delete does.
  C.settingDefaults(PLUGIN_ID, function (raw) {
    var out = {}, k;
    for (k in DEFAULTS) if (hasOwn(DEFAULTS, k)) out[k] = DEFAULTS[k];
    for (k in raw || {}) {
      if (hasOwn(raw, k) && !hasOwn(out, k) && (MUTEX_KEY.test(k) || REQUIRED_KEY.test(k))) out[k] = typeof raw[k] === 'boolean' ? false : '';
    }
    return out;
  });

  // **A row still holding a default this plugin no longer ships takes the new one** (the user, 2026-10-19): once, as
  // the dialog opens, recorded in Undo History - which puts the old row back - and remembered in `z1DefaultsMoved`,
  // stored beside the settings and never recorded, so an Undo is not done over. A row edited is the user's: left alone.
  // **Strip Personal Mark from Name, off, is turned on** the same way, once (the user, 2026-10-19: "Force a flip if
  // off one-time only"); `z2StripPersonalOn` is stored with the first open either way, so an Off set later stays.
  var OLD_DEFAULTS = { c1MutexSet: ['🎥Comix∙ | 🎥Anim'], c2MutexSet: ['🎥Slideshow∙ | 🎥Anim'] }, MOVED_KEY = 'z1DefaultsMoved',
    FLIP_KEY = 'z2StripPersonalOn', MARKS_KEY = 'z3MarksMoved';
  function moveOldDefaults(log) {
    return C.pluginConfig(true).then(function (d) {
      var raw = ((((d || {}).configuration || {}).plugins || {})[PLUGIN_ID]) || {}, patch = {}, entries = [];
      if (!raw[MOVED_KEY]) {
        Object.keys(OLD_DEFAULTS).forEach(function (k) {
          if (typeof raw[k] !== 'string' || OLD_DEFAULTS[k].indexOf(trim(raw[k])) === -1) return;
          patch[k] = DEFAULTS[k];
          entries.push({ type: 'settings', id: PLUGIN_ID, name: PLUGIN_ID, field: 'settings.' + k, before: raw[k], after: DEFAULTS[k] });
        });
        // Stored at the first open whether anything moved or not: a set typed back to an old default later is the user's.
        patch[MOVED_KEY] = PLUGIN_VERSION;
      }
      var k15 = RULE_BY.StripPersonal.key;
      if (!raw[FLIP_KEY]) {
        patch[FLIP_KEY] = PLUGIN_VERSION;
        if (raw[k15] != null && !truthy(raw[k15])) {
          patch[k15] = true;
          entries.push({ type: 'settings', id: PLUGIN_ID, name: PLUGIN_ID, field: 'settings.' + k15, before: raw[k15], after: true });
        }
      }
      // The namespace mark is ꗈ, ❌ a mark of its own; the marker holds its space (the user, 2026-10-19). Once,
      // and only a value still the old default, or a marker with no space after it.
      var moved = {};
      if (!raw[MARKS_KEY]) {
        patch[MARKS_KEY] = PLUGIN_VERSION;
        if (raw.a5NamespaceMark === 'ꗈ❌') moved.a5NamespaceMark = 'ꗈ';
        if (typeof raw.a6PersonalMarker === 'string' && /\S$/.test(raw.a6PersonalMarker)) moved.a6PersonalMarker = raw.a6PersonalMarker + ' ';
        Object.keys(moved).forEach(function (k) {
          patch[k] = moved[k];
          entries.push({ type: 'settings', id: PLUGIN_ID, name: PLUGIN_ID, field: 'settings.' + k, before: raw[k], after: moved[k] });
        });
      }
      if (!Object.keys(patch).length) return null;
      return C.writePluginSettings(PLUGIN_ID, patch, 'THMDefaultsJournaled').then(function () {
        if (!entries.length) return null;
        var pass = coop().journal.pass({ plugin: PLUGIN_SHORT_NAME, label: 'Defaults updated' });
        pass.entries(entries);
        entries.forEach(function (e) {
          var k = e.field.replace('settings.', '');
          log('INFO', k === k15 ? RULE_BY.StripPersonal.label + ' was off; it is on by default now, so it is turned on, this once. ' +
            'Undo History turns it off again, and it then stays off.'
            : k === 'a5NamespaceMark' ? 'The Namespace Tag Mark was "ꗈ❌"; it is "ꗈ" now, and ❌ is the Do Not Use Tag Mark, kept where it ' +
              'is in a name. Undo History puts "ꗈ❌" back.'
            : k === 'a6PersonalMarker' ? 'The Personal Tag Description Marker now holds the space after it, "' + e.after + '": the space is ' +
              'no longer added for it. Undo History takes it out again.'
            : k + ' still held the old default "' + e.before + '", so it now holds the new one, "' + e.after + '". Undo History puts the old one back.');
        });
        return pass.finish().then(null, function (e) {
          log('WARN', 'The settings were moved to the new defaults, but Undo History could not record it: ' + (e && e.message ? e.message : String(e)));
        });
      });
    }).then(null, function (e) {
      log('WARN', 'The settings still holding an old default could not be moved to the new ones: ' + (e && e.message ? e.message : String(e)));
    });
  }

  function settingsOf(raw) {
    var s = {};
    for (var k in DEFAULTS) {
      if (!hasOwn(DEFAULTS, k)) continue;
      var set = !!raw && hasOwn(raw, k) && raw[k] != null;
      s[k] = typeof DEFAULTS[k] === 'boolean' ? (set ? truthy(raw[k]) : DEFAULTS[k])
        : typeof DEFAULTS[k] === 'number' ? (set && isFinite(Number(raw[k])) ? Number(raw[k]) : DEFAULTS[k])
          : set ? (k === 'a6PersonalMarker' ? String(raw[k]) : trim(raw[k])) : DEFAULTS[k];
    }
    // The sets past the defaults: a name trimmed, a type's switch read as one.
    for (var x in raw || {}) {
      if (!hasOwn(raw, x) || hasOwn(DEFAULTS, x) || raw[x] == null || !(MUTEX_KEY.test(x) || REQUIRED_KEY.test(x))) continue;
      s[x] = /(RequiredSet|MutexSet)$/.test(x) ? trim(raw[x]) : truthy(raw[x]);
    }
    return s;
  }
  // COMPAT: the sets' defaults before the marks became synthetic, whole and with the namespace and mutex marks left
  // (since THM 0.9.0), and the country settings Performer Auto-Tag's region rows replace - the Origins tag, the no-region
  // mark and the six region parents (since THM 0.1.0); remove when no library saved before THM 0.25.0 is left. Core's
  // `movedDefaults` moves the sets and takes the country settings out, once - recorded in Undo History, which puts them back.
  function oldDefaults(raw) {
    var real = ['ꗈ❌SCENE 🎥Real-Imagin⊕⚟❌∙', 'ꗈ❌SCENE 🎥Real-Imagin⊕❌'];
    var olds = { c1MutexSet: { from: real, to: DEFAULTS.c1MutexSet }, f1RequiredSet: { from: real, to: DEFAULTS.f1RequiredSet },
      c2MutexSet: { from: ['ꗈ❌SCENE 🎥⏱⊕⚟❌∙', 'ꗈ❌SCENE 🎥⏱⊕❌'], to: DEFAULTS.c2MutexSet } };
    // COMPAT: the Description Template's default, opening with the mark Strip Personal Tag from Description takes off (since THM 0.1.0); remove when no library saved before THM 0.26.2 is left.
    olds.d10CountryDescription = { from: ['[Personal∙Tag] ' + DEFAULTS.d10CountryDescription], to: DEFAULTS.d10CountryDescription };
    Object.keys(raw || {}).forEach(function (k) {
      if (/^d[13-9][A-Z]/.test(k) && typeof raw[k] === 'string') olds[k] = { from: [trim(raw[k])], to: undefined };
    });
    return olds;
  }
  // `apart`: De-Spicer's map too, which Core reads apart from the shared read (it is large) and which declares tag settings
  // of its own - for the reads that follow a rename into them or keep a tag they name (found live, 2026-11-03).
  function loadSettings(fresh, apart) {
    return C.pluginConfig(fresh, apart ? ['DeSpicer'] : null).then(function (d) {
      var all = ((d || {}).configuration || {}).plugins || {}, raw = all[PLUGIN_ID];
      if (raw) raw = C.movedDefaults(PLUGIN_ID, PLUGIN_SHORT_NAME, raw, oldDefaults(raw));
      return { st: settingsOf(raw), plugins: all };
    });
  }
  C.showDefaults(PLUGIN_ID, function () {
    var out = {};
    for (var k in DEFAULTS) if (hasOwn(DEFAULTS, k)) out[k] = DEFAULTS[k];
    return out;
  });

  // ── The rules ─────────────────────────────────────────────────────────────
  //
  // A name is `<head>Core<tail>`: the marks alone at each end, read in any order (the user, 2026-10-19: "accept any
  // position when extracting from name"). Each mark has a side - Prefix, Postfix or Keep In Name - and a position on
  // its side: they place the synthetic marks, and Mark Order puts a name's marks in them; a Keep In Name mark stays
  // where it is, as far from its end as it was.
  var MARK_KEYS = [['important', 'a1Important'], ['ns', 'a5Namespace'], ['mutex', 'a7Mutex'], ['parent', 'a2Parent'],
    ['child', 'a3Child'], ['personal', 'a4Personal'], ['dnu', 'a9DoNotUse']];
  function markKey(base) { return base + 'Mark'; }
  function marksOf(st) {
    var M = { marker: st.a6PersonalMarker, list: [], nsField: st.a10NamespaceField, mutexField: st.a11MutexField };
    MARK_KEYS.forEach(function (p) {
      var m = st[markKey(p[1])];
      M[p[0]] = m;
      if (m) M.list.push({ k: p[0], m: m, side: st[p[1] + 'Side'] || 'keep', pos: Number(st[p[1] + 'Pos']) || 1 });
    });
    M.byMark = {};
    M.list.forEach(function (x) { M.byMark[x.m] = x; });
    // Longest first, so a mark holding another is read whole.
    M.glyphs = M.list.map(function (x) { return x.m; }).sort(function (a, b) { return b.length - a.length; });
    return M;
  }
  // Why a parent or child mark line has no fix: the name's end, or a Keep In Name mark, which is never added or moved.
  function notFixed(canFix, m, M) {
    return !canFix ? ' - the name\'s end holds more than the marks, so it is not rewritten'
      : ((M.byMark[m] || {}).side === 'keep' ? ' - its mark is Keep In Name, which is never added or taken off' : '');
  }
  // The marks Mark Order places: with Strip Parent and Child Fanout Marks on, any ⚞ ⚟ still stored are left where
  // they are, for Strip. One answer for the line and for Apply, so what is written is what was listed.
  function orderMarks(st, M) { return st[RULE_BY.StripFanMarks.key] ? keepKinds(M, ['parent', 'child']) : M; }
  // `M` with marks of `kinds` kept where they are.
  function keepKinds(M, kinds) {
    var out = {}, k;
    for (k in M) if (hasOwn(M, k)) out[k] = M[k];
    out.list = M.list.map(function (x) { return kinds.indexOf(x.k) === -1 ? x : { k: x.k, m: x.m, side: 'keep', pos: x.pos }; });
    out.byMark = {};
    out.list.forEach(function (x) { out.byMark[x.m] = x; });
    return out;
  }
  function has(name, m) { return !!m && String(name).indexOf(m) !== -1; }
  // Each end of a name - before its first letter or digit, after its last - as `{ m, text }` tokens: a mark (`text`
  // with a variation selector after it where there is one), or a run of anything else (`m` null) - `🎥`, a space.
  // A name with no letter is all core.
  function runsOf(name, M) {
    var n = String(name), from = 0, to = n.length;
    while (from < to && !LETTER.test(n.charAt(from))) from++;
    if (from === to) return { head: [], core: n, tail: [] };
    while (!LETTER.test(n.charAt(to - 1))) to--;
    function tokens(seg) {
      var out = [];
      for (var i = 0; i < seg.length;) {
        var m = null;
        for (var g = 0; g < M.glyphs.length && !m; g++) if (seg.substr(i, M.glyphs[g].length) === M.glyphs[g]) m = M.glyphs[g];
        if (m) {
          var len = m.length + (seg.charAt(i + m.length) === '\uFE0F' ? 1 : 0);
          out.push({ m: m, text: seg.substr(i, len) });
          i += len;
        } else {
          var last = out[out.length - 1];
          if (last && !last.m) last.text += seg.charAt(i); else out.push({ m: null, text: seg.charAt(i) });
          i++;
        }
      }
      return out;
    }
    return { head: tokens(n.slice(0, from)), core: n.slice(from, to), tail: tokens(n.slice(to)) };
  }
  function inRuns(name, M, m) {
    var r = runsOf(name, M), hit = function (x) { return x.m === m; };
    return !!m && (r.head.some(hit) || r.tail.some(hit));
  }
  // What a tag's custom fields say (the user, 2026-10-19): whether it is a namespace, and whether it is a mutually
  // exclusive parent.
  // Absent or empty: a deliberate "false" is an answer, never overwritten.
  function unset(t, field) { var v = (t.custom_fields || {})[field]; return v == null || String(v).trim() === ''; }
  function cfFlag(t, field) {
    var v = field && t.custom_fields ? t.custom_fields[field] : null;
    return v === true || /^\s*(true|yes|1)\s*$/i.test(String(v == null ? '' : v));
  }
  function cfNamespace(t, M) { return cfFlag(t, M.nsField); }
  function cfMutex(t, M) { return cfFlag(t, M.mutexField); }
  // Each tag's depth in the tree: its shortest path up to a tag with no parent, 0 for that one (the user,
  // 2026-10-19). A tag in a loop with no way out has none.
  function depths(tags) {
    var kids = {}, out = {}, queue = [];
    tags.forEach(function (t) {
      var id = String(t.id), ps = t.parents || [];
      ps.forEach(function (p) { (kids[String(p.id)] = kids[String(p.id)] || []).push(id); });
      if (!ps.length) { out[id] = 0; queue.push(id); }
    });
    for (var i = 0; i < queue.length; i++) {
      (kids[queue[i]] || []).forEach(function (k) { if (!hasOwn(out, k)) { out[k] = out[queue[i]] + 1; queue.push(k); } });
    }
    return out;
  }
  var SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  function superscript(n) { return String(n).split('').map(function (c) { return SUPERSCRIPT.charAt(Number(c)); }).join(''); }
  // The name with its marks in their sides and positions, `want` adding (true) or taking off (false) a mark by its
  // kind - `{ parent: true }`. Marks go outside whatever else an end holds (`🎥`, a space), which stays beside the
  // name; a Keep In Name mark keeps its distance from the name's edge.
  function placeMarks(name, M, want) {
    var r = runsOf(name, M), text = {}, present = {};
    function side(m) { return (M.byMark[m] || {}).side || 'keep'; }
    // Per end, from its outer edge: the kept marks by their index there, the rest by their distance from the name.
    function split(list, outerFirst) {
      var o = outerFirst ? list : list.slice().reverse(), keep = [], other = [];
      var others = o.filter(function (x) { return !x.m; }).length;
      o.forEach(function (x, i) {
        if (!x.m) other.push([--others, x.text]);   // its distance from the name, among the others alone
        else {
          text[x.m] = text[x.m] || x.text;
          // Counted: a mark repeated stays repeated (`ꗈ❌ꗈ❌PEOPLE`, a namespace's level, 9998 2026-10-19).
          if (side(x.m) === 'keep') keep.push([i, x.text]); else present[x.m] = (present[x.m] || 0) + 1;
        }
      });
      return { keep: keep, other: other };
    }
    var h = split(r.head, true), t = split(r.tail, false);
    for (var k in want || {}) if (hasOwn(want, k) && M[k] && side(M[k]) !== 'keep') present[M[k]] = want[k] ? Math.max(present[M[k]] || 0, 1) : 0;
    function lay(s, keep, other) {
      var out = [];
      M.list.filter(function (x) { return x.side === s && present[x.m]; }).sort(function (a, b) { return a.pos - b.pos; })
        .forEach(function (x) { for (var c = 0; c < present[x.m]; c++) out.push(text[x.m] || x.m); });
      if (s === 'postfix') out.reverse();          // from the outer edge in
      keep.forEach(function (x) { out.splice(Math.min(x[0], out.length), 0, x[1]); });
      other.slice().reverse().forEach(function (x) { out.splice(Math.max(out.length - x[0], 0), 0, x[1]); });
      return out;
    }
    return lay('prefix', h.keep, h.other).join('') + r.core + lay('postfix', t.keep, t.other).reverse().join('');
  }
  // The marks can be placed: no parent or child mark inside the name, away from both ends.
  function fixable(name, M) {
    var core = runsOf(name, M).core;
    return !has(core, M.parent) && !has(core, M.child);
  }
  // Latin, Greek, Cyrillic, Hebrew, Arabic, Devanagari, Thai, kana, Han and Hangul letters (the lint's ES2017 has no \p{L}).
  var LETTER = /[A-Za-z0-9\u00c0-\u024f\u0370-\u03ff\u0400-\u04ff\u0590-\u05ff\u0600-\u06ff\u0900-\u097f\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
  // The glyphs after a name's last letter or digit - `Events⚟❌∙`'s `⚟❌∙` - and before its first, with `marks` taken
  // out, and the space they leave; a name of glyphs alone is left as it is.
  function stripTail(name, marks) {
    var n = String(name), at = n.length, from = 0;
    while (at > 0 && !LETTER.test(n.charAt(at - 1))) at--;
    if (!at) return n;
    while (!LETTER.test(n.charAt(from))) from++;
    var head = n.slice(0, from), tail = n.slice(at);
    marks.forEach(function (m) { if (m) { head = head.split(m).join(''); tail = tail.split(m).join(''); } });
    return (head.replace(/^\s+/, '') + n.slice(from, at) + tail).replace(/\s+$/, '');
  }
  // Each fix from the name and the tag as they are: applied in turn at Apply, on the name read again.
  var FIXES = {
    StripFanMarks: function (name, t, M) { return stripTail(name, [M.parent, M.child]); },
    StripPersonal: function (name, t, M) { return stripTail(name, [M.personal]); },
    StripNamespace: function (name, t, M) { return stripTail(name, [M.ns]); },
    StripMutex: function (name, t, M) { return stripTail(name, [M.mutex]); },
    ParentMark: function (name, t, M) { return placeMarks(name, M, { parent: (t.parents || []).length > 1 }); },
    ChildMark: function (name, t, M) { return placeMarks(name, M, { child: (t.children || []).length > 1 }); },
    MarkOrder: function (name, t, M) { return placeMarks(name, M, {}); },
  };
  // A fix on the description, the same way.
  var DESC_FIXES = {
    StripMarker: function (desc, t, M) {
      var d = String(desc || '');
      return opensWithMarker(d, M) ? d.slice(markerWord(M).length).replace(/^\s+/, '') : d;
    },
  };
  // The marker as typed holds its own space (the user, 2026-10-19); a description holding the words without it still opens with it.
  function markerWord(M) { return String(M.marker || '').replace(/\s+$/, ''); }
  function opensWithMarker(desc, M) { return !!markerWord(M) && String(desc || '').indexOf(markerWord(M)) === 0; }
  function hasFix(f) { return !!f.to || f.desc != null || !!f.set; }
  // The namespace mark at either end of the name, or a level in its custom field.
  function isNamespace(t, M) { return inRuns(t.name, M, M.ns) || cfNamespace(t, M); }
  // Anywhere in the name, unlike a namespace's mark: a set's parent wears it inside (`Real-Imagin⊕`).
  function isMutexParent(t, M) { return has(t.name, M.mutex) || cfMutex(t, M); }
  function usedBy(t) {
    return (t.scene_count || 0) + (t.image_count || 0) + (t.gallery_count || 0) + (t.performer_count || 0) +
      (t.studio_count || 0) + (t.group_count || 0) + (t.scene_marker_count || 0);
  }
  // In one normal form, without the emoji style selectors, which change nothing a reader sees (review 2026-11-02: such
  // look-alikes never clashed). U+200D stays: it changes how an emoji is drawn.
  function clashKey(s) { return String(s).normalize('NFC').toLowerCase().replace(/[\s!\ufe0e\ufe0f]+/g, ''); }
  // The rules a tag's exceptions field names, by key, in any case.
  function exceptionsOf(t, field) {
    var v = field && t.custom_fields && hasOwn(t.custom_fields, field) ? t.custom_fields[field] : '';
    var out = {};
    String(v == null ? '' : v).split(',').forEach(function (k) { k = trim(k).toLowerCase(); if (k) out[k] = true; });
    return out;
  }

  // Every finding on the tags, rule by rule: `{ rule, tag, text, to }`, `to` the renamed name of a fix.
  function findings(tags, st) {
    var M = marksOf(st), out = [], byKey = {};
    function on(k, t) {
      var ex = exceptionsOf(t, st.a8ExceptionsField);
      // Important Mark First is Mark Order's now: a tag excepting it is excepted from Mark Order.
      // COMPAT: an ImportantFirst exception on a tag (since THM 0.0.1); remove when no tag's exceptions field names ImportantFirst.
      return st[RULE_BY[k].key] && !hasOwn(ex, k.toLowerCase()) && !(k === 'MarkOrder' && hasOwn(ex, 'importantfirst'));
    }
    // `set`: other fields the fix writes - `{ ignore_auto_tag: true }`, `{ stash_ids: [] }`.
    function add(k, t, text, to, desc, set) {
      out.push({ rule: k, tag: t, text: text, to: to && to !== t.name ? to : null, desc: desc != null && desc !== String(t.description || '') ? desc : null,
        set: set || null });
    }
    // A mark stripped is drawn, not stored: the rules asking for it are not checked.
    var fanDrawn = st[RULE_BY.StripFanMarks.key], personalDrawn = st[RULE_BY.StripPersonal.key];
    tags.forEach(function (t) {
      var name = String(t.name), ns = isNamespace(t, M), pa = (t.parents || []).length, ch = (t.children || []).length;
      var canFix = fixable(name, M);
      if (on('ParentMark', t) && !fanDrawn && M.parent && has(name, M.parent) !== (pa > 1)) {
        add('ParentMark', t, (pa > 1 ? pa + ' parents, no ' + M.parent : M.parent + ' with ' + (pa ? 'one parent' : 'no parent')) +
          notFixed(canFix, M.parent, M), canFix ? FIXES.ParentMark(name, t, M) : null);
      }
      if (on('ChildMark', t) && !fanDrawn && M.child && has(name, M.child) !== (ch > 1)) {
        add('ChildMark', t, (ch > 1 ? ch + ' children, no ' + M.child : M.child + ' with ' + (ch ? 'one child' : 'no child')) +
          notFixed(canFix, M.child, M), canFix ? FIXES.ChildMark(name, t, M) : null);
      }
      // The parent and child marks stripped are drawn: Mark Order leaves any still stored to Strip.
      var placed = on('MarkOrder', t) ? FIXES.MarkOrder(name, t, orderMarks(st, M)) : name;
      if (placed !== name) {
        var r = runsOf(name, M);
        add('MarkOrder', t, 'marks out of place: ' + (r.head.map(function (x) { return x.text; }).join('') || '-') + ' … ' +
          (r.tail.map(function (x) { return x.text; }).join('') || '-'), canFix ? placed : null);
      }
      var linked = (t.stash_ids || []).length > 0, endsPersonal = inRuns(name, M, M.personal);
      if (on('PersonalMark', t) && !personalDrawn && !linked && !ns && M.personal && !endsPersonal) add('PersonalMark', t, 'no stash-box id, no ' + M.personal);
      if (on('StashIdPersonal', t) && linked && (endsPersonal || opensWithMarker(t.description, M))) {
        add('StashIdPersonal', t, 'a stash-box id, but ' + (endsPersonal ? 'the name holds ' + M.personal : 'the description opens with ' + markerWord(M)),
          null, null, { stash_ids: [] });
      }
      [['StripFanMarks', [M.parent, M.child]], ['StripPersonal', [M.personal]]].forEach(function (R) {
        var to = on(R[0], t) ? FIXES[R[0]](name, t, M) : name;
        if (to !== name) add(R[0], t, R[1].filter(function (m) { return m && to.indexOf(m) === -1 && has(name, m); }).join('') + ' stored in the name', to);
      });
      if (on('StripMarker', t) && opensWithMarker(t.description, M)) {
        add('StripMarker', t, 'the description opens with ' + markerWord(M), null, DESC_FIXES.StripMarker(t.description, t, M));
      }
      // The namespace and mutex flags in the tag's fields (the user, 2026-10-19), then the marks off the name once there.
      var nsHere = inRuns(name, M, M.ns), set1 = {};
      if (on('NamespaceRecorded', t) && M.nsField && nsHere && unset(t, M.nsField)) {
        set1[M.nsField] = 'true';
        add('NamespaceRecorded', t, M.ns + ' in the name, "' + M.nsField + '" not set', null, null, { cf: set1 });
      }
      if (on('MutexRecorded', t) && M.mutexField && inRuns(name, M, M.mutex) && unset(t, M.mutexField)) {
        var set2 = {};
        set2[M.mutexField] = 'true';
        add('MutexRecorded', t, M.mutex + ' in the name, "' + M.mutexField + '" not set', null, null, { cf: set2 });
      }
      if (st.e1SyntheticMarks && on('StripNamespace', t) && nsHere && cfNamespace(t, M)) {
        add('StripNamespace', t, M.ns + ' stored in the name, "' + M.nsField + '" set', FIXES.StripNamespace(name, t, M));
      }
      if (st.e1SyntheticMarks && on('StripMutex', t) && inRuns(name, M, M.mutex) && cfMutex(t, M)) {
        add('StripMutex', t, M.mutex + ' stored in the name, set in "' + M.mutexField + '"', FIXES.StripMutex(name, t, M));
      }
      if (on('NamespaceAutoTag', t) && ns && !t.ignore_auto_tag) add('NamespaceAutoTag', t, 'Ignore Auto Tag is off', null, null, { ignore_auto_tag: true });
      if (on('NewFromTagger', t) && !ns && !t.ignore_auto_tag) {
        add('NewFromTagger', t, 'Ignore Auto Tag is off', null, null, { ignore_auto_tag: true });
      }
      if (on('NoParent', t) && !ns && !pa) add('NoParent', t, 'no parent' + (usedBy(t) ? ', carried ' + plural(usedBy(t), 'time') : ''));
      [name].concat(t.aliases || []).forEach(function (a, i) {
        var k = clashKey(a);
        if (k) (byKey[k] = byKey[k] || []).push({ tag: t, how: i ? 'alias' : 'name', text: a });
      });
    });
    // **One line per clash** (the user, 2026-10-18): every tag carrying the name, each side said as its name or which
    // alias - `sides`, for the line to link and offer Remove Alias on - listed while one of them keeps the rule.
    Object.keys(byKey).forEach(function (k) {
      var sides = byKey[k], tagsIn = [];
      sides.forEach(function (x) { if (tagsIn.indexOf(x.tag) === -1) tagsIn.push(x.tag); });
      if (tagsIn.length < 2 || !tagsIn.some(function (t) { return on('NameClash', t); })) return;
      add('NameClash', tagsIn[0], '"' + k + '": ' + sides.map(function (x) {
        return (x.how === 'name' ? 'name of "' : 'alias "' + x.text + '" of "') + x.tag.name + '" [' + x.tag.id + ']';
      }).join(', '));
      var f = out[out.length - 1];
      f.sides = sides;
      f.clash = k;
      f.clashTags = tagsIn;
    });
    return out;
  }

  // The mutually exclusive sets: the children of each namespace carrying the mutex mark, and each
  // settings row (`rowResolver`: `A | B | C`, or one namespace for its children). Every pair of a set is a check.
  function mutexPairs(tags, st, ix, warn) {
    var M = marksOf(st), sets = [], byId = {};
    tags.forEach(function (t) { byId[String(t.id)] = t; });
    if (M.mutex || M.mutexField) {
      tags.forEach(function (t) {
        if (!isNamespace(t, M) || !isMutexParent(t, M)) return;
        var kids = kidsOf(t).map(function (c) { return byId[String(c.id)]; }).filter(Boolean);
        if (kids.length > 1) sets.push({ from: '"' + t.name + '"', head: t, tags: kids });
      });
    }
    var resolve = rowResolver(tags, st, ix);
    for (var n = 1, last = lastSet(st, MUTEX_KEY); n <= last; n++) {
      var v = trim(st[mutexKey(n)] || '');
      if (!v) continue;
      var row = resolve(v, 'Mutually Exclusive Set ' + n, warn);
      if (row.tags.length > 1) sets.push({ from: row.head ? '"' + row.head.name + '"' : 'set ' + n, head: row.head, tags: row.tags });
      else if (row.tags.length) warn('Mutually Exclusive Set ' + n + ' comes to one tag, "' + row.tags[0].name + '", so nothing is checked.');
    }
    var pairs = [], seen = {};
    sets.forEach(function (s) {
      for (var i = 0; i < s.tags.length; i++) {
        for (var j = i + 1; j < s.tags.length; j++) {
          var a = s.tags[i], b = s.tags[j], k = [a.id, b.id].sort().join(':');
          if (a === b || seen[k]) continue;
          seen[k] = true;
          pairs.push({ a: a, b: b, from: s.from, head: s.head });
        }
      }
    });
    return pairs;
  }
  // ── Settings rows naming tags ─────────────────────────────────────────────
  //
  // A Required or Mutually Exclusive Set row: a namespace, whose children are the set, or tags separated by |, by
  // name or alias - the parent, child and personal marks left out of the match, so a Strip leaves the row naming the
  // same tag, and one typed without its ∙ still names it. `{ head, tags }`, `head` the namespace when the row is one.
  // The tag a row's name names: by name, alias, or either with those marks left out - an exact name first.
  // Two tags alike once the marks are left out name neither (`twins`, for the warning): the first in the list's order is no
  // answer to which one a row means (review 2026-11-02).
  function nameLookup(tags, M, ix) {
    var loose = {}, twins = {};
    var marks = [M.parent, M.child, M.personal].filter(Boolean);
    var key = function (n) { return marks.reduce(function (s, m) { return s.split(m).join(''); }, String(n)).toLowerCase(); };
    tags.forEach(function (t) {
      [t.name].concat(t.aliases || []).forEach(function (n) {
        var k = key(n);
        if (!hasOwn(loose, k)) { loose[k] = t; return; }
        if (loose[k] === t) return;
        twins[k] = twins[k] || [loose[k]];
        if (twins[k].indexOf(t) === -1) twins[k].push(t);
      });
    });
    var find = function (x) {
      return ix.byLower[x.toLowerCase()] || ix.byAlias[x.toLowerCase()] || (hasOwn(twins, key(x)) ? null : loose[key(x)]) || null;
    };
    find.twins = function (x) { return hasOwn(twins, key(x)) ? twins[key(x)] : null; };
    return find;
  }
  function rowResolver(tags, st, ix) {
    var M = marksOf(st), byId = {}, find = nameLookup(tags, M, ix);
    tags.forEach(function (t) { byId[String(t.id)] = t; });
    return function (v, label, warn) {
      var found = [], head = null;
      v.split('|').map(function (x) { return trim(x); }).filter(Boolean).forEach(function (x) {
        var t = find(x), twins = t ? null : find.twins(x);
        if (t) found.push(t);
        else if (twins) {
          warn(label + ' names "' + x + '", which ' + twins.length + ' tags come to once their marks are left out (' +
            twins.map(function (w) { return '"' + w.name + '"'; }).join(', ') + '), so it names none of them: type the one meant exactly.');
        } else warn(label + ' names "' + x + '", which no tag has as its name or an alias.');
      });
      if (found.length === 1 && isNamespace(found[0], M)) {
        head = found[0];
        found = kidsOf(head).map(function (c) { return byId[String(c.id)]; }).filter(Boolean);
      }
      return { head: head, tags: found };
    };
  }
  // ── Required sets ─────────────────────────────────────────────────────────
  //
  // Each row, as `rowResolver` reads it, and the types asked of it.
  function requiredSets(tags, st, ix, warn) {
    var out = [], resolve = rowResolver(tags, st, ix);
    for (var n = 1, last = lastSet(st, REQUIRED_KEY); n <= last; n++) {
      var v = trim(st[requiredKey(n)] || ''), types = REQUIRED_TYPES.filter(function (T) { return st[requiredKey(n, T.key)]; });
      if (!v || !types.length) continue;
      var row = resolve(v, 'Required Set ' + n, warn);
      if (row.tags.length) out.push({ n: n, head: row.head, tags: row.tags, types: types });
    }
    return out;
  }

  // ── Missing country tags ──────────────────────────────────────────────────
  //
  // A name or alias, its marks and leading symbols dropped, letters only: "👫🔵German" and "German !" read
  // "german".
  function plainKey(x) { return String(x || '').toLowerCase().replace(/[^a-z0-9\u00c0-\u024f]+/g, ''); }

  // A country tag's code, read from the flag its name holds (two regional indicators), as Performer Auto-Tag reads it.
  function flagCode(name) {
    var m = /\uD83C([\uDDE6-\uDDFF])\uD83C([\uDDE6-\uDDFF])/.exec(String(name || ''));
    return m ? String.fromCharCode(m[1].charCodeAt(0) - 0xDDE6 + 65, m[2].charCodeAt(0) - 0xDDE6 + 65) : '';
  }
  function flagOf(code) {
    return String.fromCharCode(0xD83C, 0xDDE6 + code.charCodeAt(0) - 65, 0xD83C, 0xDDE6 + code.charCodeAt(1) - 65);
  }
  // A new country tag's name, from the Name Template. Its flag is what makes it the country's: Performer Auto-Tag and
  // this check find a country's tag by the flag in its name, so a template without {flag} is refused.
  function countryName(template, v) {
    return String(template || '').replace(/\{(dot|code|flag|country|demonym)\}/g, function (m, k) { return v[k] || ''; });
  }
  function nameTemplateProblem(template) {
    return /\{flag\}/.test(String(template || '')) ? '' : 'the Country Tags Name Template has no {flag}, and a country\'s tag is ' +
      'found by the flag in its name - a tag named without it would be no country\'s.';
  }
  // A region's color dot: the glyph after 👫🌐 in its tag's name (`👫🌐🔴Caribbean`).
  function regionDot(name) {
    var m = /^👫🌐((?:[\ud800-\udbff][\udc00-\udfff]|[^\s\w])\ufe0f?)/.exec(String(name || ''));
    return m ? m[1] : '';
  }
  // Performer Auto-Tag's region rows - its own where it has them, else its defaults - as `{ tag, codes }`, in order.
  function patRegions(patSt) {
    var have = Object.keys(patSt || {}).some(function (k) { return /^g\d+Region(Tag|Codes)$/.test(k); });
    if (!have) return PAT_REGIONS.map(function (r) { return { tag: r[0], codes: r[1] }; });
    var nums = {};
    Object.keys(patSt).forEach(function (k) { var m = /^g(\d+)Region(Tag|Codes)$/.exec(k); if (m) nums[m[1]] = true; });
    return Object.keys(nums).map(Number).sort(function (a, b) { return a - b; }).map(function (n) {
      var d = PAT_REGIONS[n - 1] || ['', ''], t = patSt['g' + n + 'RegionTag'], c = patSt['g' + n + 'RegionCodes'];
      return { tag: trim(t != null ? t : d[0]), codes: String(c != null ? c : d[1]) };
    }).filter(function (r) { return r.tag; });
  }
  // Each country code set on performers that no tag's flag names - nor a Performer Auto-Tag exception - with how many
  // performers, and the tag to create: named by the Name Template (`👫🌐{dot}{code}{flag}`, and the personal mark), under the
  // tag of the first Performer Auto-Tag region listing the code, its dot that region's. A code no region lists has no fix:
  // `note` says so instead; a template without {flag} offers none at all, one `note` saying why. A region no tag is named as
  // gets a line of its own ahead of the countries, to create it at the top level: each country under it holds it as `needs`.
  function missingCountries(tags, perfCountries, st, patSt) {
    var M = marksOf(st), have = {}, counts = {}, out = [], dn = null, ix = tagIndex(tags), regions = [], regionLine = {};
    try { dn = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) { dn = null; }
    var named = {};
    tags.forEach(function (t) {
      var c = flagCode(t.name);
      if (c) have[c] = true;
      [t.name].concat(t.aliases || []).forEach(function (a) { var k = plainKey(a); if (k && !named[k]) named[k] = t; });
    });
    perfCountries.forEach(function (c) { var k = String(c || '').trim().toUpperCase(); if (k) counts[k] = (counts[k] || 0) + 1; });
    var regionOf = {};
    patRegions(patSt).forEach(function (R) {
      R.codes.toUpperCase().split(/[^A-Z]+/).forEach(function (c) { if (c && !regionOf[c]) regionOf[c] = R; });
    });
    // A code a Performer Auto-Tag exception names is that row's to tag, whatever its tag is called.
    var rowed = {};
    Object.keys(patSt || {}).forEach(function (k) {
      var v = /^o\d+Origin$/.test(k) ? String(patSt[k] || '') : '', at = v.indexOf('=');
      if (at > 0) v.slice(0, at).toUpperCase().split(/[^A-Z]+/).forEach(function (c) { if (c) rowed[c] = true; });
    });
    var noFlag = nameTemplateProblem(st.d11CountryNameTemplate);
    if (noFlag) {
      var missing = Object.keys(counts).filter(function (c) { return COUNTRIES[c] && !rowed[c] && !have[c]; }).length;
      if (missing) out.push({ note: plural(missing, 'country', 'countries') + ' set on performers have no country tag, and none is offered: ' + noFlag });
      return out;
    }
    Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a] || (a < b ? -1 : 1); }).forEach(function (code) {
      var country = COUNTRIES[code];
      if (!country || rowed[code] || have[code]) return;
      var R = regionOf[code];
      if (!R) {
        out.push({ note: code + ' ' + country.name + ' (' + plural(counts[code], 'performer') + ') has no country tag, and no region of ' +
          'ᝯㄝₓ Performer Auto-Tag\'s Origin Tags lists the code, so Missing Country Tag cannot say where its tag goes. Add ' + code +
          ' to a region there.' });
        return;
      }
      var intl = '';
      try { intl = dn ? dn.of(code) : ''; } catch (e) { intl = ''; }
      var flagless = [country.name, intl, country.tagName || country.demonym].map(plainKey).filter(Boolean).map(function (k) { return named[k]; }).filter(Boolean)[0];
      if (flagless) {
        out.push({ note: code + ' ' + country.name + ' (' + plural(counts[code], 'performer') + '): "' + flagless.name + '" [' + flagless.id + '] reads as its tag, but a country\'s ' +
          'tag is found by the flag in its name. Add ' + flagOf(code) + ' to that name; a second tag is not offered.' });
        return;
      }
      var name = countryName(st.d11CountryNameTemplate, { dot: regionDot(R.tag), code: code, flag: flagOf(code), country: country.name,
        demonym: country.demonym }) + (st[RULE_BY.StripPersonal.key] ? '' : M.personal || '');
      var aliases = [];
      [country.name, intl, country.tagName ? '' : country.demonym].forEach(function (a) {
        if (a && aliases.map(plainKey).indexOf(plainKey(a)) === -1) aliases.push(a + ' !');
      });
      var rk = String(R.tag).toLowerCase(), needs = null;
      if (!ix.byLower[rk] && !ix.byAlias[rk]) {
        needs = regionLine[rk];
        if (!needs) {
          needs = regionLine[rk] = { rule: 'MissingCountry', tag: null, region: R.tag, waits: 0, create: { name: R.tag, aliases: [], parent: '', description: '' } };
          regions.push(needs);
        }
        needs.waits++;
      }
      out.push({ rule: 'MissingCountry', tag: null, code: code, count: counts[code], needs: needs,
        text: code + ' ' + country.name + ': ' + plural(counts[code], 'performer') + ', no country tag',
        create: { name: name, aliases: aliases, parent: R.tag, flag: country.flag,
          description: (function (d) { return st[RULE_BY.StripMarker.key] ? DESC_FIXES.StripMarker(d, null, M) : d; })(
            String(st.d10CountryDescription || '').replace(/\{demonym\}/g, country.demonym).replace(/\{country\}/g, country.name)) } });
    });
    regions.forEach(function (r) { r.text = 'Region "' + r.region + '": no tag has this name, ' + plural(r.waits, 'country tag') + ' to go under it'; });
    return regions.concat(out);
  }
  // A tag's children as read: data, not a DOM collection.
  function kidsOf(t) { return t.children || []; }
  var MUTEX_TYPES = [
    { key: 'scenes', type: 'scenes', find: 'findScenes', filter: 'scene_filter', list: 'scenes', label: 'scene', one: 'findScene',
      update: 'sceneUpdate', input: 'SceneUpdateInput', sel: 'id title files { basename } paths { screenshot } custom_fields', route: '/scenes/' },
    { key: 'images', type: 'images', find: 'findImages', filter: 'image_filter', list: 'images', label: 'image', one: 'findImage',
      update: 'imageUpdate', input: 'ImageUpdateInput', sel: 'id title paths { thumbnail preview } custom_fields', route: '/images/' },
    { key: 'galleries', type: 'galleries', find: 'findGalleries', filter: 'gallery_filter', list: 'galleries', label: 'gallery', one: 'findGallery',
      update: 'galleryUpdate', input: 'GalleryUpdateInput', sel: 'id title paths { cover } custom_fields', route: '/galleries/' },
    { key: 'performers', type: 'performers', find: 'findPerformers', filter: 'performer_filter', list: 'performers', label: 'performer', one: 'findPerformer',
      update: 'performerUpdate', input: 'PerformerUpdateInput', sel: 'id name image_path custom_fields', route: '/performers/' },
  ];
  // What can carry a namespace: Mutex's four, studios, groups, and markers - which have no page of their own (their
  // scene's, at the marker), no custom fields, and no `findSceneMarker(id)` (`marker`).
  var NS_TYPES = MUTEX_TYPES.concat([
    { key: 'studios', type: 'studios', find: 'findStudios', filter: 'studio_filter', list: 'studios', label: 'studio', one: 'findStudio',
      update: 'studioUpdate', input: 'StudioUpdateInput', sel: 'id name image_path custom_fields', route: '/studios/' },
    { key: 'groups', type: 'groups', find: 'findGroups', filter: 'group_filter', list: 'groups', label: 'group', one: 'findGroup',
      update: 'groupUpdate', input: 'GroupUpdateInput', sel: 'id name front_image_path custom_fields', route: '/groups/' },
    { key: 'markers', type: 'markers', marker: true, find: 'findSceneMarkers', filter: 'scene_marker_filter', list: 'scene_markers', label: 'marker',
      update: 'sceneMarkerUpdate', input: 'SceneMarkerUpdateInput', sel: 'id title seconds screenshot scene { id title files { basename } }', route: '/scenes/' },
  ]);
  // An entity with its type's word, in a sentence (`cap`: opening a line) - `scene "Beach Day"` - or, with no title, as Core names
  // one: `Untitled Scene beach.mp4` by its file, `Untitled Scene` with none. `esc`: for a tooltip's markup.
  function typedEnt(E, cap, esc) {
    var L = E.T.label.charAt(0).toUpperCase() + E.T.label.slice(1), s = function (x) { return esc ? esc(x) : x; };
    return E.own ? (cap ? L : E.T.label) + ' "' + s(E.own) + '"' : s(C.entityText(L, '', E.file));
  }
  // An entity read by a list: its line's name, picture, page and hover card, and its type; `own` its title or name, `file` the
  // file one with no title goes by.
  function entityOf(e, T) {
    var p = e.paths || {};
    if (T.marker) {
      var sc = e.scene || {}, at = Math.floor(e.seconds || 0);
      var mname = (e.title || 'Marker') + ' at ' + Math.floor(at / 60) + ':' + ('0' + at % 60).slice(-2) + ' in ' +
        (sc.title || C.entityText('Scene', '', C.entityFile(sc)));
      return { T: T, id: String(e.id), name: mname, own: mname, file: '', pic: e.screenshot || '', route: '/scenes/' + sc.id + '?t=' + at,
        tip: ['scenes', String(sc.id)] };
    }
    var own = e.title || e.name || '', file = own ? '' : C.entityFile(e);
    return { T: T, id: String(e.id), name: own || file || C.entityText(T.label.charAt(0).toUpperCase() + T.label.slice(1), '', ''), own: own, file: file,
      pic: p.screenshot || p.cover || p.thumbnail || e.front_image_path || e.image_path || '', route: T.route + e.id, tip: [T.type, String(e.id)],
      // An image with a preview - a GIF, animated or not, which Stash reads as a video file and may leave without a
      // thumbnail - shows the preview, a short video, as Stash's own image card does (`ImageCard.tsx`).
      video: p.preview || '' };
  }
  // A namespace allowed on an entity, as its exceptions field names it.
  function nsKey(t) { return 'NamespaceUsed:' + t.id; }
  function dnuKey(t) { return 'DoNotUse:' + t.id; }
  var ALLOW_PREFIX = { namespaceused: nsKey, donotuse: dnuKey };
  // A mutually exclusive pair as an entity's exceptions field names it: the two tag ids, sorted, so a rename keeps it.
  function pairKey(a, b) { return 'Mutex:' + [String(a.id), String(b.id)].sort(function (x, y) { return x - y; }).join('+'); }
  // What carries both tags of a pair, a tag's descendants counting as it: Stash's INCLUDES_ALL with
  // depth -1 expands each tag to its subtree and wants one of each (`pkg/sqlite/criterion_handlers.go`).
  // `n` pairs in one request, pair i as `$v<i>` and its fields `p<i>_<type>` (review 2026-11-02: a request a pair was 190 in
  // a row for a set of twenty).
  var MUTEX_BATCH = 10;
  function mutexQuery(n) {
    var vars = [], parts = [];
    for (var i = 0; i < n; i++) {
      vars.push('$v' + i + ': [ID!]');
      MUTEX_TYPES.forEach(function (T) {
        parts.push('p' + i + '_' + T.key + ': ' + T.find + '(' + T.filter + ': { tags: { value: $v' + i + ', modifier: INCLUDES_ALL, depth: -1 } }, ' +
          'filter: { per_page: ' + ENTITY_SHOWN + ', sort: "created_at", direction: DESC }) { count ' + T.list + ' { ' + T.sel + ' } }');
      });
    }
    return 'query THMMutex(' + vars.join(', ') + ') { ' + parts.join(' ') + ' }';
  }

  // ── Styles ────────────────────────────────────────────────────────────────

  var CSS =
    // The shared dialog chrome, identical to the siblings' (`.tests/style.test.js` pins it).
    '.thm-backdrop{position:fixed;inset:0;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.6);' +
    'z-index:1600;display:flex;align-items:center;justify-content:center;}' +
    '.thm-modal{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:4px;' +
    'width:min(100rem,94vw);max-height:88vh;display:flex;flex-direction:column;}' +
    '.thm-head{padding:.75rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);}' +
    '.thm-title{font-size:var(--gttx-fs-title,1.1rem);font-weight:600;}' +
    '.thm-warn{color:var(--gttx-highlight,#ffc107);margin-top:.35rem;}' +
    '.thm-note{color:var(--gttx-muted,#a7b6c2);margin-top:.35rem;}' +
    '.thm-legend{color:var(--gttx-dim,#a0b0bc);margin-top:.35rem;font-size:var(--gttx-fs-body,.8rem);}' +
    '.thm-progress{padding:.5rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);color:var(--gttx-muted,#a7b6c2);' +
    'white-space:pre-wrap;}' +
    '.thm-log{flex:1 1 auto;overflow:auto;padding:.5rem 1rem;font-family:monospace;font-size:var(--gttx-fs-body,.8rem);' +
    'line-height:1.35;min-height:14rem;}' +
    '.thm-line{white-space:pre-wrap;word-break:break-word;}' +
    '.thm-stale{margin:.5rem 0;padding:.6rem .75rem;border-left:4px solid var(--gttx-error,#ff7373);' +
    'background:rgba(255,115,115,.14);color:var(--gttx-error,#ff7373);font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;' +
    'font-weight:600;}' +
    '.thm-ERROR{color:var(--gttx-error,#ff7373);} .thm-WARN{color:var(--gttx-highlight,#ffc107);} .thm-INFO{color:var(--gttx-muted,#a7b6c2);}' +
    '.thm-RENAME,.thm-CHANGE{color:var(--gttx-good,#84d68a);} .thm-UNDO{color:var(--gttx-good,#84d68a);} ' +
    '.thm-SKIP{color:var(--gttx-muted,#a7b6c2);}' +
    '.thm-foot{padding:.75rem 1rem;border-top:1px solid var(--gttx-border,#394b59);display:flex;gap:.5rem;' +
    'flex-wrap:wrap;align-items:center;}' +
    '.thm-foot button{margin-right:.5rem;}' +
    '.thm-hidden{display:none !important;}' +
    '.thm-modal.thm-tall{height:88vh;}' +
    '.thm-spacer{flex:1 1 auto;}' +
    '.gttx-tipbox{display:none;position:fixed;left:0;top:0;z-index:2010;' +
    'width:20rem;max-width:90vw;padding:.5rem .65rem;background:var(--gttx-bg,#202b33);color:var(--gttx-fg2,#d6dee4);' +
    'border:1px solid var(--gttx-border-strong,#425a6b);border-radius:3px;font-size:var(--gttx-fs-body,.8rem);line-height:1.45;' +
    'white-space:pre-wrap;pointer-events:none;text-align:left;font-family:inherit;' +
    'box-shadow:0 2px 10px rgba(0,0,0,.55);}' +
    '.gttx-tipbox.gttx-tip-open{display:block;}' +
    '.gttx-tipbox img{display:block;width:100%;max-height:14rem;object-fit:contain;' +
    'margin-bottom:.4rem;border-radius:3px;background:var(--gttx-sunken,#111a20);}' +
    // ── This dialog's own: one heading per rule, one row per finding ───────
    // A row flows as text with a hanging indent, laid out in whole pixels (the `style` suite).
    '.thm-modal .thm-log{line-height:18px;}' +
    '.thm-rulehead{font-weight:600;margin:8px 0 2px;color:var(--gttx-fg2,#d6dee4);}' +
    '.thm-rulehelp{font-weight:400;color:var(--gttx-dim,#a0b0bc);}' +
    // A line: its box and its button first, each in a column as wide as its widest over the list (one grid, the
    // lines its subgrid), then the text - as Stash-Box Sync's lines. The log's own lines and the headings span all three.
    '.thm-findings{display:grid;grid-template-columns:auto auto minmax(12em,1fr);align-content:start;}' +
    '.thm-findings>*{grid-column:1/-1;}' +
    '.thm-finding{display:grid;grid-template-columns:auto auto minmax(12em,1fr);grid-template-columns:subgrid;align-items:start;' +
    'padding:1px 4px 1px 20px;margin:0;}' +
    '.thm-finding:hover{background:var(--gttx-raised,#3c4f5d);}' +
    '.thm-finding input{width:13px;height:13px;margin:0 4px 0 0;}' +
    // The two boxes, each with its label: the fix, then keeping the tag out of the rule.
    '.thm-act,.thm-keep{display:flex;align-items:center;margin:0 12px 0 0;white-space:nowrap;cursor:pointer;}' +
    '.thm-act{grid-column:1;}' +
    // A Name Clash line's Remove Alias boxes, one under another in the fix's column.
    '.thm-aliases{flex-direction:column;align-items:flex-start;}' +
    '.thm-alias{display:flex;align-items:center;white-space:nowrap;cursor:pointer;margin:0;}' +
    '.thm-keep{grid-column:2;color:var(--gttx-muted,#a7b6c2);}' +
    '.thm-findtext{grid-column:3;overflow-wrap:anywhere;}' +
    '.thm-findtext>*{margin-right:8px;}' +
    '.thm-to{color:var(--gttx-good,#84d68a);}' +
    '.thm-why{color:var(--gttx-dim,#a0b0bc);}' +
    // An entity line: its picture beside its name, the pulldown no wider than a long tag name.
    '.thm-rowmarks>*{margin-left:.25em;}' +
    '.thm-entline{display:flex;gap:8px;align-items:flex-start;}' +
    '.thm-entpic{display:block;width:200px;height:112px;object-fit:cover;border-radius:3px;background:var(--gttx-sunken,#111a20);}' +
    '.thm-entwords>*{margin-right:8px;}' +
    '.thm-tagpick{max-width:18em;margin:0 4px 0 0;background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);' +
    'border:1px solid var(--gttx-border,#394b59);border-radius:3px;}' +
    '.thm-flag{height:14px;width:auto;margin:0 6px 0 0;vertical-align:-2px;border:1px solid var(--gttx-border,#394b59);}' +
    '.thm-CREATE{color:var(--gttx-good,#84d68a);}' +
    // While reading or writing, Core's busy cursor turns at the end of the progress line.
    '.thm-spin{margin-left:.5em;}' +
    '.thm-filter{padding:.25rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);display:flex;gap:.35rem 1rem;' +
    'flex-wrap:wrap;align-items:center;font-size:var(--gttx-fs-body,.8rem);}' +
    '.thm-filter-label{color:var(--gttx-muted,#a7b6c2);}' +
    '.thm-filter-type{display:inline-flex;gap:.25rem;align-items:center;margin:0;cursor:pointer;}' +
    '.thm-id{color:var(--gttx-dim,#a0b0bc);}' +
    '.thm-ent{text-decoration:none;}' +
    '.thm-ent:hover{text-decoration:underline;}' +
    // Synthetic marks: drawn, not stored - dimmed after the name, before the description, whatever the color around them
    // (the user, 2026-10-25: "keep the decorations dimmed regardless of the color").
    '[data-thm-marks]::after{content:attr(data-thm-marks);opacity:.65;}' +
    '[data-thm-pre]::before{content:attr(data-thm-pre);opacity:.65;}' +
    // A picker's pill: its label is made anew on each of Stash's redraws - every 10 s while a scene plays, and on a pause - and the
    // marks on the old label went with it until the next pass, the pill narrowing and widening again (the user, 2026-11-16: "visible
    // redrawing movements when pausing a video ... once every ~10 seconds"). The pill itself stays, so it holds them too, and a
    // label not marked yet shows them from there in its first frame (`pillMarks`).
    '.react-select__multi-value__label span:not([data-thm-marks])::after{content:var(--thm-marks,none);opacity:.65;}' +
    '.react-select__multi-value__label span:not([data-thm-pre])::before{content:var(--thm-pre,none);opacity:.65;}' +
    // The same in a ᝯㄝₓ dialog (`decorate`): attributes of their own, which the page's pass never clears.
    '[data-thm-dmarks]::after{content:attr(data-thm-dmarks);opacity:.65;}' +
    '[data-thm-dpre]::before{content:attr(data-thm-dpre);opacity:.65;}' +
    // A pill's link holds its name in a block (the hover card's wrapper): a row, or the marks drop below it.
    '.tag-item a[data-thm-marks]{display:flex;align-items:baseline;}' +
    // `pre`: a tag page's description is a flex box, so the marker is a block of its own, which drops a trailing space.
    '[data-thm-head]::before{content:attr(data-thm-head);opacity:.65;white-space:pre;}' +
    // ── The settings page: the shared description rules ───────────────────
    '.thm-own-group .sub-heading{white-space:pre-wrap;}' +
    '.thm-own-group .sub-heading .thm-p{margin:0 0 .35em;}' +
    '.thm-own-group .sub-heading .thm-p:last-child{margin-bottom:0;}' +
    '.thm-desc-collapsed .thm-p:not(:first-child){display:none;}' +
    '.thm-desc-toggle{display:block;margin-top:.25rem;padding:0;border:0;' +
    'background:none;color:var(--gttx-accent,#7cc4ff);font-size:var(--gttx-fs-body,.8rem);cursor:pointer;' +
    'text-decoration:underline;}';

  function injectStyle() { C.styleOnce(STYLE_ID, CSS); }

  // ── Reading the tags ──────────────────────────────────────────────────────

  // The seven counts are most of a read's time - 1 s of 1.2 s over 1,875 tags, measured 2026-11-03 - and three rules use
  // them: No Parent, Namespace Tag Carried and Do Not Use Tag Carried. So the tags are read without them, and the counts
  // asked after for those rules' tags alone: one with no parent, a namespace, one marked Do Not Use (review 2026-11-02 #59).
  var TAG_SEL = 'id name aliases description ignore_auto_tag custom_fields stash_ids { endpoint } parents { id } children { id }';
  var COUNT_SEL = 'scene_count image_count gallery_count performer_count studio_count group_count scene_marker_count';
  var COUNT_CHUNK = 500;
  function countsOf(ids) {
    var by = {}, chain = Promise.resolve();
    for (var i = 0; i < ids.length; i += COUNT_CHUNK) {
      (function (part) {
        chain = chain.then(function () {
          // Through Core's `readByIds`: a tag deleted since only missing from the answer (the user, 2026-11-09).
          return C.readByIds(part, function (some) {
            return gqlRequest('query THMCounts($ids: [ID!]) { findTags(ids: $ids, filter: { per_page: -1 }) { tags { id ' + COUNT_SEL + ' } } }', { ids: some });
          }).then(function (d) { ((((d || {}).findTags) || {}).tags || []).forEach(function (t) { by[String(t.id)] = t; }); });
        });
      })(ids.slice(i, i + COUNT_CHUNK));
    }
    return chain.then(function () { return by; });
  }
  function readAll() {
    return loadSettings(true, true).then(function (S) {
      return gqlRequest('query THMRead { findTags(filter: { per_page: -1, sort: "name", direction: ASC }) { tags { ' + TAG_SEL + ' } } ' +
        'findPerformers(filter: { per_page: -1 }) { performers { country } } }', null)
        .then(function (d) {
          var tags = (((d || {}).findTags || {}).tags) || [], M = marksOf(S.st);
          var need = tags.filter(function (t) {
            return !(t.parents || []).length || isNamespace(t, M) || (!!M.dnu && inRuns(t.name, M, M.dnu));
          }).map(function (t) { return String(t.id); });
          return countsOf(need).then(function (by) {
            tags.forEach(function (t) {
              var c = by[String(t.id)];
              if (c) COUNT_SEL.split(' ').forEach(function (k) { t[k] = c[k]; });
            });
            return { st: S.st, plugins: S.plugins, tags: tags,
              countries: ((((d || {}).findPerformers || {}).performers) || []).map(function (p) { return p.country; }) };
          });
        });
    });
  }

  // ── Synthetic marks ───────────────────────────────────────────────────────
  //
  // The parent, child and personal marks and the personal description marker follow from the tag itself - two or
  // more parents, two or more children, no stash-box id at all - so they are drawn where the stored name or
  // description lacks them: on tag cards (the Tags page, and the hover card of every tag pill), and the name and
  // description on a tag's page; with their switches, on tag pills, in tag pickers and in a list's tag filters. Drawn
  // by CSS from an attribute, dimmed: no text node of React's is touched, the edit form shows what is stored, and a
  // copied name is the stored one.
  var SYN_TTL_MS = 60000, SYN_MISS_MS = 10000;
  var _syn = { at: 0, missAt: 0, byId: null, byName: null, reading: null, st: null, stAt: 0 };
  function synRead() {
    if (_syn.reading) return _syn.reading;
    _syn.reading = gqlRequest('query THMSynthetic { findTags(filter: { per_page: -1 }) { tags { id name parent_count child_count stash_ids { endpoint } custom_fields parents { id } } } }', null)
      .then(function (d) {
        var by = {}, names = Object.create(null), M = marksOf(_syn.st || storedSettings()), ns = {};
        var tags = (((d || {}).findTags || {}).tags) || [], deep = depths(tags);
        tags.forEach(function (t) {
          // `ns` and `x` the namespace and mutex flags from the tag's fields, `n` its depth (the user, 2026-10-19).
          by[String(t.id)] = { name: t.name, p: t.parent_count || 0, c: t.child_count || 0, s: (t.stash_ids || []).length, ns: cfNamespace(t, M),
            n: hasOwn(deep, String(t.id)) ? deep[String(t.id)] : null, x: cfMutex(t, M) };
          if (by[String(t.id)].ns) ns[String(t.id)] = true;
          names[String(t.name).toLowerCase()] = String(t.id);
        });
        _syn.byId = by;
        _syn.byName = names;
        _syn.nsIds = ns;
        _syn.at = Date.now();
      }).then(null, function () {
        // A failed read is an empty list until SYN_TTL_MS: no picker waits on a read failing at every key.
        _syn.at = Date.now();
        if (!_syn.nsIds) _syn.nsIds = {};
      }).then(function () { _syn.reading = null; scheduleSynthetic(); flushDecorated(); });
    return _syn.reading;
  }
  // The marks the tag calls for that `text` does not hold, by side and position: `pre`, drawn before the name, and
  // `post`, after it - a Keep In Name mark last.
  function synSides(text, d, M) {
    var want = { parent: d.p > 1, child: d.c > 1, personal: !d.s, ns: !!d.ns, mutex: !!d.x }, out = { pre: [], post: [] };
    M.list.filter(function (x) { return want[x.k] && !has(text, x.m); }).sort(function (a, b) {
      return (a.side === 'keep') - (b.side === 'keep') || a.pos - b.pos;
    }).forEach(function (x) {
      // A namespace's depth in the tree as a superscript after its mark, from 0 (ꗈ⁰).
      out[x.side === 'prefix' ? 'pre' : 'post'].push(x.m + (x.k === 'ns' && d.n != null ? superscript(d.n) : ''));
    });
    return { pre: out.pre.join(''), post: out.post.join('') };
  }
  function synMarks(text, d, M) { return synSides(text, d, M).post; }
  // The marker as typed, its space with it (the user, 2026-10-19: never added).
  function synHead(text, d, M) { return !d.s && markerWord(M) && !opensWithMarker(text, M) ? M.marker : ''; }
  function paintAttr(node, name, value) { if (node && node.getAttribute(name) !== value) node.setAttribute(name, value); }
  // A picker pill's marks kept on the pill as well, as CSS strings, for the label Stash makes anew (the CSS above); none, taken off.
  function pillMarks(nameEl, sides) {
    var pill = nameEl.closest ? nameEl.closest('.react-select__multi-value') : null;
    if (!pill || !pill.style) return;
    var css = function (v) { return '"' + String(v).replace(/["\\\n]/g, ' ') + '"'; };
    [['--thm-marks', sides && sides.post], ['--thm-pre', sides && sides.pre]].forEach(function (x) {
      var want = x[1] ? css(x[1]) : '';
      if (pill.style.getPropertyValue(x[0]) === want) return;
      if (want) pill.style.setProperty(x[0], want); else pill.style.removeProperty(x[0]);
    });
  }
  var TAG_HREF = /^\/tags\/(\d+)(?:[/?#]|$)/;
  function cardTagId(card) {
    var links = card.querySelectorAll('a');
    for (var i = 0; i < links.length; i++) {
      var m = TAG_HREF.exec(links[i].getAttribute('href') || '');
      if (m) return m[1];
    }
    return null;
  }
  // A tag picker's node: its `.tag-select`, or - a menu portalled out of it - the focused input's. Null for any other
  // picker: a performer named as a tag is not that tag.
  function tagSelectOf(n) {
    var own = n.closest('.tag-select');
    if (own) return own;
    // Portalled: a menu in no picker at all - a menu inside another picker is that picker's.
    var f = document.activeElement;
    return !n.closest('.react-select') && n.closest('.react-select__menu') && f && f.closest ? f.closest('.tag-select') : null;
  }
  var IN_FILTER = '.sidebar, .edit-filter-dialog';
  // The nodes named by a tag's name, `{ node, name, filter }`: a picker's options and chosen values, and a sidebar tag
  // section's chosen and offered items - a section titled "...Tags", there being no id on it (`SidebarListFilter.tsx`).
  function namedNodes() {
    var out = [], i;
    var picked = document.querySelectorAll('.react-select-image-option > span:first-child, .react-select__multi-value__label span, ' +
      '.react-select__single-value span');
    for (i = 0; i < picked.length; i++) {
      var sel = tagSelectOf(picked[i]);
      if (sel) out.push({ node: picked[i], name: picked[i].textContent, filter: !!sel.closest(IN_FILTER) });
    }
    var sections = document.querySelectorAll('.sidebar-section');
    for (i = 0; i < sections.length; i++) {
      var head = sections[i].querySelector('.collapse-header');
      if (!head || !/tags\s*$/i.test(head.textContent)) continue;
      var items = sections[i].querySelectorAll('.selected-object .label-group > span, .unselected-object-label');
      // "(Any)" and "(None)" are no tag: never found, they would read the tags again every SYN_MISS_MS.
      for (var j = 0; j < items.length; j++) {
        if (!items[j].closest || !items[j].closest('.modifier-object')) out.push({ node: items[j], name: items[j].textContent, filter: true });
      }
    }
    return out;
  }
  var _synPass = 0;
  function synthetic() {
    var now = Date.now();
    if (!_syn.st || now - _syn.stAt > SYN_MISS_MS) { _syn.st = storedSettings(); _syn.stAt = now; }
    var st = _syn.st, M = marksOf(st), off = !st.e1SyntheticMarks, pass = ++_synPass;
    var cards = document.querySelectorAll('.tag-card'), page = TAG_HREF.exec((window.location || {}).pathname || '');
    // Never on the Tags pages (the user, 2026-10-19), the switch aside there: a tag's own page marks its parents and
    // sub-tags always, and no other pill.
    var pills = off ? [] : st.e3MarksPills && !/^\/tags(\/|$)/.test((window.location || {}).pathname || '') ?
      document.querySelectorAll('.tag-item a[href^="/tags/"]') : page ?
      document.querySelectorAll('.detail-item.parent_tags .tag-item a[href^="/tags/"], .detail-item.sub_tags .tag-item a[href^="/tags/"]') : [];
    var named = !off && (st.e4MarksPickers || st.e5MarksFilters) ? namedNodes().filter(function (x) {
      return x.filter ? st.e5MarksFilters : st.e4MarksPickers;
    }) : [];
    var drawn = document.querySelectorAll('[data-thm-marks]');
    if (!cards.length && !page && !pills.length && !named.length && !drawn.length) return;
    // A read that failed is tried again after `SYN_MISS_MS`, not on the tick its failure schedules.
    if (!off && now - _syn.at > (_syn.byId ? SYN_TTL_MS : SYN_MISS_MS)) synRead();
    if (!off && !_syn.byId) return;
    injectStyle();
    var by = _syn.byId || {}, missing = false;
    function draw(id, nameEl, descEl) {
      var d = off ? null : by[id];
      if (!off && !d) missing = true;
      if (nameEl) nameEl._thmPass = pass;
      var sides = d ? synSides(nameEl ? nameEl.textContent : '', d, M) : { pre: '', post: '' };
      if (nameEl) paintAttr(nameEl, 'data-thm-marks', sides.post);
      if (nameEl) paintAttr(nameEl, 'data-thm-pre', sides.pre);
      if (nameEl) pillMarks(nameEl, sides);
      if (descEl) paintAttr(descEl, 'data-thm-head', d ? synHead(descEl.textContent, d, M) : '');
    }
    for (var i = 0; i < cards.length; i++) {
      var id = cardTagId(cards[i]), title = cards[i].querySelector('.card-section-title');
      // On the title's text, not the title: a flex row, it would push the marks to the card's far edge.
      if (id) draw(id, title && (title.querySelector('.TruncatedText') || title), cards[i].querySelector('.tag-description'));
    }
    // The page's own name and description - never one in a dialog over it: Stash's stash-box search names each
    // result `.tag-name` too (`StashBoxIDSearchModal`), and those are other tags.
    if (page) {
      var own = function (n) { return !(n.closest && n.closest('.modal')); };
      var names = document.querySelectorAll('.tag-name'), descs = document.querySelectorAll('.detail-item-value');
      for (var n = 0; n < names.length; n++) if (own(names[n])) draw(page[1], names[n], null);
      for (var k = 0; k < descs.length; k++) if (own(descs[k]) && /(^|\s)description(\s|$)/.test(descs[k].className)) draw(page[1], null, descs[k]);
      var tops = document.querySelectorAll('.tag-desc');
      for (var j = 0; j < tops.length; j++) if (own(tops[j])) draw(page[1], null, tops[j]);
    }
    for (var q = 0; q < pills.length; q++) {
      var m = TAG_HREF.exec(pills[q].getAttribute('href') || '');
      // A pill a ᝯㄝₓ dialog marked (`decorate`) is not marked again here: two sets would show (review 2026-10-24).
      if (m && !pills[q].closest('.tag-card') && !pills[q]._thmDecorated) draw(m[1], pills[q], null);
    }
    var names = _syn.byName || {};
    for (var r = 0; r < named.length; r++) {
      var nid = names[String(named[r].name).trim().toLowerCase()];
      if (nid) draw(nid, named[r].node, null);
      else missing = true;
    }
    // What a pass did not draw - a switch turned off, a node React gave to something else - carries nothing.
    for (var z = 0; z < drawn.length; z++) if (drawn[z]._thmPass !== pass) {
      drawn[z].removeAttribute('data-thm-marks');
      drawn[z].removeAttribute('data-thm-pre');
      pillMarks(drawn[z], null);
    }
    // A tag made since the read: read again, at most every SYN_MISS_MS.
    if (missing && now - _syn.missAt > SYN_MISS_MS) { _syn.missAt = now; synRead(); }
  }
  // ── The marks in the other plugins' dialogs ──────────────────────────────
  //
  // Through `coop().api.tagMarks`, which Core's `tagDecor` and `tagText` ask - a slot of no plugin's name, as Core ships
  // without this one (the user, 2026-10-24: "add tag
  // decorations in all logs and strips"; "just the personal/fanin/fanout/personal name pre/postfixes"). `decorate`
  // draws them, dimmed as on the pages, on the tag's stored name in a node - the node itself where that is all it
  // holds, else the name moved into a span of its own (`"Name" [12]`, `Tag "Name"`); a node not holding it - 🔗, an
  // alias - is left alone, and one drawn before the tags are read is painted once they are. `text` writes them into a
  // name for a sentence, the name alone until then. `id` the tag's where known, else the name finds it. Nothing
  // while Show Synthetic Marks is off.
  var _decoWait = [];
  function synOn() {
    var now = Date.now();
    if (!_syn.st || now - _syn.stAt > SYN_MISS_MS) { _syn.st = storedSettings(); _syn.stAt = now; }
    if (!_syn.st.e1SyntheticMarks) return false;
    if (!_syn.reading && now - _syn.at > (_syn.byId ? SYN_TTL_MS : SYN_MISS_MS)) synRead();
    return true;
  }
  function synOf(id, name) {
    var by = _syn.byId || {};
    var key = id != null && id !== '' ? String(id) : (_syn.byName || {})[String(name == null ? '' : name).trim().toLowerCase()];
    return key && hasOwn(by, key) ? by[key] : null;
  }
  function paintDecorated(node, sides) {
    paintAttr(node, 'data-thm-dmarks', sides.post);
    paintAttr(node, 'data-thm-dpre', sides.pre);
  }
  function decorateNow(node, id) {
    var text = String(node.textContent || ''), byId = id != null && id !== '', d = synOf(id, text);
    var name = d && (byId ? String(d.name || '') : text.trim());
    if (!name || node._thmDecorated) return;
    // The name in its quotes first - `Tag "5" [105]` holds 5 twice - else its first place (review 2026-10-24).
    var quoted = text.indexOf('"' + name + '"'), at = quoted !== -1 ? quoted + 1 : text.indexOf(name);
    if (at === -1) return;
    node._thmDecorated = true;
    // A name inside one element of its own - a row's name span - is marked there, once, whichever node is asked first:
    // the row and its span both asked before the read drew the marks twice (review 2026-10-24).
    var kids = node.childNodes || [], i;
    for (i = 0; i < kids.length; i++) {
      if (kids[i].nodeType !== 3 && String(kids[i].textContent || '').indexOf(name) !== -1) { decorateNow(kids[i], id); return; }
    }
    // The marks the whole text lacks: a name `text` wrote them into already gets none twice.
    var sides = synSides(text, d, marksOf(_syn.st));
    if (text === name) { paintOutside(node, sides); return; }
    // Only a node of text alone is split: one holding other nodes is its plugin's to lay out. The name's quotes go in its
    // span with it, so the marks fall outside them (the user, 2026-10-25: "Put them outside").
    for (i = 0; i < kids.length; i++) if (kids[i].nodeType !== 3) return;
    var from = quoted !== -1 ? quoted : at, to = at + name.length + (quoted !== -1 ? 1 : 0);
    node.textContent = text.slice(0, from);
    paintDecorated(node.appendChild(el('span', null, text.slice(from, to))), sides);
    if (to < text.length) node.appendChild(document.createTextNode(text.slice(to)));
  }
  // A name alone in its node with its quotes beside it - `"` + a link + `"`: the marks on the quotes, outside them; with no
  // quotes either side, on the node. Marked on the node first: a plugin puts the quotes beside it after asking, in the same
  // drawing, so they are looked for once that is done.
  function paintOutside(node, sides) {
    paintDecorated(node, sides);
    Promise.resolve().then(function () {
      var open = quoteBeside(node, -1), close = open && quoteBeside(node, 1);
      if (!close) return;
      paintDecorated(node, { pre: '', post: '' });
      paintAttr(open, 'data-thm-dpre', sides.pre);
      paintAttr(close, 'data-thm-dmarks', sides.post);
    });
  }
  // The quote just before (-1) or after (1) a node, past a sibling holding no text (an icon): an element holding `"` alone,
  // or the quote at that end of a text node, split off into a span of its own.
  function quoteBeside(node, side) {
    var step = side < 0 ? 'previousSibling' : 'nextSibling', n = node[step];
    while (n && n.nodeType !== 3 && !n.textContent) n = n[step];
    if (!n) return null;
    if (n.nodeType !== 3) return n.textContent === '"' ? n : null;
    var s = String(n.textContent || '');
    if ((side < 0 ? s.slice(-1) : s.charAt(0)) !== '"') return null;
    var q = el('span', null, '"');
    n.textContent = side < 0 ? s.slice(0, -1) : s.slice(1);
    n.parentNode.insertBefore(q, side < 0 ? n.nextSibling : n);
    return q;
  }
  function decorate(node, id) {
    if (!node || !node.setAttribute || !synOn()) return;
    injectStyle();
    if (_syn.byId) decorateNow(node, id); else _decoWait.push([node, id]);
  }
  function flushDecorated() {
    var wait = _decoWait;
    _decoWait = [];
    wait.forEach(function (x) { decorateNow(x[0], x[1]); });
  }
  function decoratedText(name, id) {
    var n = String(name == null ? '' : name);
    if (!synOn() || !_syn.byId) return n;
    var d = synOf(id, n);
    if (!d) return n;
    var sides = synSides(n, d, marksOf(_syn.st));
    return sides.pre + n + sides.post;
  }
  // `textIn`: the marks after the tag's stored name inside a longer text - `"Name" [12]` - for a line Copy Log hands over.
  function decoratedTextIn(text, id) {
    var t = String(text == null ? '' : text);
    if (!synOn() || !_syn.byId) return t;
    var d = synOf(id, t), name = d && String(d.name || ''), quoted = name ? t.indexOf('"' + name + '"') : -1;
    var at = quoted !== -1 ? quoted + 1 : name ? t.indexOf(name) : -1;
    if (at === -1) return t;
    var sides = synSides(t, d, marksOf(_syn.st)), from = quoted !== -1 ? quoted : at, to = at + name.length + (quoted !== -1 ? 1 : 0);
    return t.slice(0, from) + sides.pre + t.slice(from, to) + sides.post + t.slice(to);
  }
  // `quoted`: the name in quotes, the marks outside them - `"Name"⚞⚟` (the user, 2026-10-25: "Don't put the tag
  // pre/postfixes inside the double bracket").
  function decoratedQuoted(name, id) {
    var n = String(name == null ? '' : name), d = synOn() && _syn.byId ? synOf(id, n) : null;
    if (!d) return '"' + n + '"';
    var sides = synSides(n, d, marksOf(_syn.st));
    return sides.pre + '"' + n + '"' + sides.post;
  }
  // A dialog opening reads the tags, so its first lines can carry the marks.
  function warmMarks() { synOn(); }
  // `refresh`: the tags read again now, not within SYN_TTL_MS, for a dialog's Rescan; resolves once read. A read already
  // out may predate the change, so it is waited for and another made; one `synOn` starts here is fresh.
  function refreshMarks() {
    var before = _syn.reading;
    if (!synOn()) return Promise.resolve();
    return Promise.resolve(before).then(function () { return _syn.reading || synRead(); });
  }
  // `neverCarried`: a promise of `{ field, test }`, from the stored settings, never the defaults, for a plugin copying tags,
  // which leaves such a tag where it is (the user, 2026-10-24: PTP2RE copied "❌💢✅COLLECTIONS❌" from a group to a scene;
  // "Namespace tags in PTP2RE: Go ahead"). `test(tag)`: 'namespace' - its mark in the name, or `field`, the Namespace
  // Custom Field, set in the tag's `custom_fields` - or 'doNotUse', the Do Not Use Tag Mark at either end; else null.
  function neverCarriedTest() {
    return loadSettings(false).then(function (S) {
      var M = marksOf(S.st);
      return { field: M.nsField || '', test: function (t) {
        var tag = { name: String((t && t.name) || ''), custom_fields: (t && t.custom_fields) || {} };
        return isNamespace(tag, M) ? 'namespace' : M.dnu && inRuns(tag.name, M, M.dnu) ? 'doNotUse' : null;
      } };
    });
  }

  var _synScheduled = false;
  function scheduleSynthetic() {
    if (_synScheduled) return;
    _synScheduled = true;
    setTimeout(function () { _synScheduled = false; syntheticNow(); }, 100);
  }
  function syntheticNow() { try { synthetic(); } catch (e) { console.error('[thm] synthetic marks failed', e); } }

  // ── The task ──────────────────────────────────────────────────────────────
  //
  // Handled here, never by the server: a capture-phase click on our own task button opens the
  // dialog and stops Stash queueing a job that has no `exec` behind it.
  var TASK_NAME = 'Harmonize Tags...';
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
  function startRun() {
    if (_active) return;
    _active = new Run();
    _active.begin();
  }

  function Run() {
    this.found = [];          // { rule, tag, text, to, box, row, mark } per finding listed, in list order
    this.runs = [];           // Undo History runs this dialog recorded, oldest first
    this.logText = [];
    this.logDropped = 0;
    this.state = 'idle';      // 'scanning', 'listing', 'applying', 'undoing'
    this.stopping = false;
    this.stale = false;
    this.alive = true;
    var kept = keptChoices();
    this.remember = kept.remember;
    this.off = kept.off;      // the rules the Show strip hides, kept across a Rescan
    this.heads = {};
    this.build();
  }

  Run.prototype.build = function () {
    injectStyle();
    var self = this;
    this.backdrop = el('div', 'thm-backdrop');
    this.modal = el('div', 'thm-modal thm-tall');
    this.backdrop.appendChild(this.modal);

    var head = el('div', 'thm-head');
    var foldTitle = head.appendChild(el('div', 'thm-title', PLUGIN_NAME));
    this.staleEl = el('div', 'thm-stale thm-hidden', '');
    head.appendChild(this.staleEl);
    head.appendChild(el('div', 'thm-warn', 'Backing up your database before proceeding is strongly recommended. ' +
      'Every change is recorded in ᝯㄝₓ Core\'s Undo History.'));
    var foldPart1 = head.appendChild(el('div', 'thm-legend', 'Each finding under its rule. A clear-cut fix - a mark added, dropped or moved - ' +
      'starts ticked; a ᝯㄝₓ plugin\'s settings naming the tag follow it. A line\'s right-hand box - Keep This Name, Allow Clash and the ' +
      'like - keeps that tag out of that rule for good instead; the two boxes are rivals. A required set\'s line takes a pick, written by ' +
      'its Apply Now or with the rest. Apply does every ticked box and pick. The marks and rules are set on this plugin\'s settings.'));
    // The description folded under the title (Core's `foldDesc`; the user, 2026-11-11: "Can you do that on all busy task dialogs?").
    C.foldDesc(foldTitle, [foldPart1], 'thm');
    this.modal.appendChild(head);

    this.progressRow = this.modal.appendChild(el('div', 'thm-progress'));
    this.progressEl = this.progressRow.appendChild(el('span', null, 'Reading the tags…'));
    this.filterEl = el('div', 'thm-filter thm-hidden');
    this.modal.appendChild(this.filterEl);
    this.listEl = el('div', 'thm-log thm-findings');
    this.modal.appendChild(this.listEl);

    var foot = el('div', 'thm-foot');
    this.applyBtn = button('Apply²', 'thm-apply');
    paintButton(this.applyBtn, PLUGIN_BTN_VARIANT);
    this.undoBtn = button('Undo', 'thm-undo thm-hidden');
    paintButton(this.undoBtn, PLUGIN_BTN_VARIANT);
    this.undoBtn.title = '# Put back every tag this dialog renamed or marked, newest first, from Undo History\n---\nThe undo is ' +
      'recorded there too.';
    this.stopBtn = button('Stop', 'thm-stop thm-hidden');
    this.stopBtn.title = '# Stop after the tag in flight\nWhat is written so far stays, and **Undo** still reaches it.';
    this.copyBtn = button('Copy Log', 'thm-copy');
    this.copyBtn.title = '# Copy the counters, the list and every message as plain text';
    this.saveLogBtn = button('Save Log', 'thm-savelog');
    this.saveLogBtn.title = '# Download what **Copy Log** copies as a text file named by the date and time\nA long log ' +
      'may be too large to paste, and a file can be kept with the backup.';
    this.rescanBtn = button('Rescan', 'thm-rescan');
    this.closeBtn = button('Close', 'thm-close');
    this.closeBtn.title = 'Close the dialog. Undo History keeps what was changed.';
    this.unselAllBtn = button('Clear All', 'thm-unselall');
    this.unselAllBtn.title = '# Untick every box shown\nThe fixes and the right-hand ones, **Keep This Name**, **Allow Together** and the like - ' +
      'and set every pick shown back to ((Undecided)).\n---\nA rule the **Show** strip hides is left alone.';
    this.selAllBtn = button('Select All Fixes', 'thm-selall');
    this.selAllBtn.title = '# Tick every fix shown\nThe left-hand boxes, those on tags other plugins name too - ((-never)) a right-hand ' +
      'box, nor a pick.\n---\nA rule the **Show** strip hides is left alone. Nothing is written until **Apply²** is pressed twice.';

    this.applyBtn.addEventListener('click', function () { self.pressApply(); });
    this.undoBtn.addEventListener('click', function () { if (C.pressTwice(self, self.undoBtn, 'write', 'undo')) self.undo(); });
    this.stopBtn.addEventListener('click', function () {
      if (self.state !== 'applying' || self.stopping) return;
      self.stopping = true;
      self.msg('INFO', 'Stopping after the tag in flight.');
      self.sync();
    });
    this.copyBtn.addEventListener('click', function () { self.copyLog(); });
    this.saveLogBtn.addEventListener('click', function () { saveLogFile('tag-harmonizer', self.logLines()); });
    this.rescanBtn.addEventListener('click', function () { self.scan(); });
    this.closeBtn.addEventListener('click', function () { self.close(); });
    this.unselAllBtn.addEventListener('click', function () { self.tickAll(false); });
    this.selAllBtn.addEventListener('click', function () { self.tickAll(true); });
    // The footer's one order (`.docs/decisions/dialog-chrome.md`; the user, 2026-11-23, the UI audit's A4): the write, the
    // way out, Stop, Undo, Rescan, Copy Log, Save Log, the dialog's own extras, then the selection pair at the right.
    [this.applyBtn, this.closeBtn, this.stopBtn, this.undoBtn, this.rescanBtn, this.copyBtn, this.saveLogBtn]
      .forEach(function (b) { foot.appendChild(b); });
    foot.appendChild(el('div', 'thm-spacer'));
    foot.appendChild(this.unselAllBtn);
    foot.appendChild(this.selAllBtn);
    this.modal.appendChild(foot);

    C.wireEscape(this, 'thm');
    document.body.appendChild(this.backdrop);
  };

  Run.prototype.show = function (node, visible) {
    node.className = node.className.replace(/\s*thm-hidden/g, '') + (visible ? '' : ' thm-hidden');
  };

  Run.prototype.begin = function () {
    this.checkVersion();
    this.scan();
  };

  Run.prototype.checkVersion = function () {
    var self = this;
    C.installedVersion(PLUGIN_ID, 'THMPluginVersion').then(function (installed) {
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

  Run.prototype.busy = function () { return this.state !== 'listing' && this.state !== 'idle'; };

  Run.prototype.scan = function () {
    if (this.busy()) return;
    var self = this;
    this.disarm();
    this.state = 'scanning';
    this.found = [];
    this.clearList();
    this.drawFilter();
    this.progressEl.textContent = 'Reading the tags…';
    this.sync();
    moveOldDefaults(function (kind, text) { if (self.alive) self.msg(kind, text); }).then(readAll).then(function (all) {
      if (!self.alive) return null;
      self.st = all.st;
      self.M = marksOf(all.st);
      // Its own settings as read, defaults in: a default never saved is not stored.
      var mine = Object.assign({}, all.plugins);
      mine[PLUGIN_ID] = all.st;
      self.owned = ownedBySettings(mine, C.ownedTags(all.plugins));
      self.tags = all.tags;
      self.ix = tagIndex(all.tags);
      self.progressEl.textContent = 'Checking ' + plural(all.tags.length, 'tag') + '…';
      var list = findings(all.tags, all.st);
      if (all.st[RULE_BY.MissingCountry.key]) {
        var mc = missingCountries(all.tags, all.countries, all.st, all.plugins.PerformerAutoTag);
        mc.forEach(function (f) { if (f.note) self.msg('WARN', f.note); });
        list = list.concat(mc.filter(function (f) { return !f.note; }));
      }
      var more = all.st[RULE_BY.Mutex.key] ? self.mutex(all.tags, all.st) : Promise.resolve([]);
      return more.then(function (m) {
        list = list.concat(m);
        return all.st[RULE_BY.NamespaceUsed.key] ? self.namespaces(all.tags, all.st) : [];
      }).then(function (n) {
        list = list.concat(n);
        return all.st[RULE_BY.DoNotUseCarried.key] ? self.doNotUse(all.tags, all.st) : [];
      }).then(function (n) {
        list = list.concat(n);
        return all.st[RULE_BY.NamespaceAllowed.key] ? self.allowed(all.tags, all.st) : [];
      }).then(function (a) {
        list = list.concat(a);
        return all.st[RULE_BY.RequiredMissing.key] ? self.required(all.tags, all.st) : [];
      }).then(function (r) { return list.concat(r); });
    }).then(function (list) {
      if (!self.alive || !list) return;
      self.list(list);
    }, function (e) {
      if (!self.alive) return;
      self.state = 'listing';
      self.progressEl.textContent = 'The tags could not be read.';
      self.msg('ERROR', 'Reading the tags failed: ' + (e && e.message ? e.message : String(e)));
      self.sync();
    });
  };

  // A set's tags and every descendant, each with its depth: the pulldown on a required set's line.
  function choicesOf(set, tags) {
    var byId = {}, out = [], seen = {};
    tags.forEach(function (t) { byId[String(t.id)] = t; });
    (function walk(list, depth) {
      list.forEach(function (t) {
        if (!t || seen[t.id]) return;
        seen[t.id] = true;
        out.push({ tag: t, depth: depth });
        walk(kidsOf(t).map(function (c) { return byId[String(c.id)]; }), depth + 1);
      });
    })(set.tags, 0);
    return out;
  }

  // Each required set and type, one request: what carries none of its tags, their descendants counting - a line
  // per entity, the newest `ENTITY_SHOWN`.
  Run.prototype.required = function (tags, st) {
    var self = this, out = [];
    var jobs = [];
    var sets = requiredSets(tags, st, this.ix, function (w) { self.msg('WARN', w); });
    sets.forEach(function (set) {
      set.choices = choicesOf(set, tags);
      set.types.forEach(function (T) { jobs.push({ s: set, T: T }); });
    });
    return jobs.reduce(function (pr, j) {
      return pr.then(function () {
        if (!self.alive) return null;
        var ids = j.s.tags.map(function (t) { return String(t.id); });
        return gqlRequest('query THMRequired($ids: [ID!]) { r: ' + j.T.find + '(filter: { per_page: ' + ENTITY_SHOWN + ', sort: "created_at", ' +
          'direction: DESC }, ' + j.T.filter + ': { tags: { value: $ids, modifier: EXCLUDES, depth: -1 } }) { count ' + j.T.list + ' { ' + j.T.sel + ' } } }',
          { ids: ids }).then(function (d) {
            var r = (d || {}).r || {};
            if (!r.count) return;
            var names = j.s.tags.map(function (t) { return '"' + t.name + '"'; }).join(', ');
            if (r.count > ENTITY_SHOWN) {
              self.msg('INFO', plural(r.count, j.T.label) + ' carry none of Required Set ' + j.s.n + ': the ' + ENTITY_SHOWN + ' newest are listed.');
            }
            (r[j.T.list] || []).forEach(function (e) {
              out.push({ rule: 'RequiredMissing', tag: j.s.head || j.s.tags[0], ent: entityOf(e, j.T), req: j.s,
                text: 'carries none of ' + names + ' (set ' + j.s.n + ')' });
            });
          }, function (e) {
            self.msg('ERROR', 'Checking Required Set ' + j.s.n + ' on ' + j.T.key.toLowerCase() + ' failed: ' + (e && e.message ? e.message : String(e)));
          });
      });
    }, Promise.resolve()).then(function () { return out; });
  };

  // Each mutually exclusive pair, `MUTEX_BATCH` to a request: what carries both, a line per entity and pair, the newest
  // `ENTITY_SHOWN` per type. An entity whose exceptions field names the pair (`pairKey`) is left out.
  Run.prototype.mutex = function (tags, st) {
    var self = this, out = [], field = st.a8ExceptionsField;
    // COMPAT: a tag's own "Mutex" exception took all its pairs out before 0.7.0 (since THM 0.0.1); remove when no
    // library holds one.
    var pairs = mutexPairs(tags, st, this.ix, function (w) { self.msg('WARN', w); }).filter(function (p) {
      return !hasOwn(exceptionsOf(p.a, field), 'mutex') && !hasOwn(exceptionsOf(p.b, field), 'mutex');
    });
    var batches = [];
    for (var i = 0; i < pairs.length; i += MUTEX_BATCH) batches.push(pairs.slice(i, i + MUTEX_BATCH));
    return batches.reduce(function (pr, batch) {
      return pr.then(function () {
        if (!self.alive) return null;
        var vars = {};
        batch.forEach(function (p, n) { vars['v' + n] = [String(p.a.id), String(p.b.id)]; });
        return gqlRequest(mutexQuery(batch.length), vars).then(function (d) {
          batch.forEach(function (p, n) {
            var key = pairKey(p.a, p.b);
            MUTEX_TYPES.forEach(function (T) {
              var r = (d || {})['p' + n + '_' + T.key] || {};
              if (r.count > ENTITY_SHOWN) {
                self.msg('INFO', plural(r.count, T.label) + ' carry "' + p.a.name + '" with "' + p.b.name + '": the ' + ENTITY_SHOWN + ' newest are listed.');
              }
              (r[T.list] || []).forEach(function (e) {
                if (hasOwn(exceptionsOf(e, field), key.toLowerCase())) return;
                out.push({ rule: 'Mutex', tag: p.a, other: p.b, head: p.head, pair: key, ent: entityOf(e, T), text: '(from ' + p.from + ')' });
              });
            });
          });
        }, function (e) {
          batch.forEach(function (p) {
            self.msg('ERROR', 'Checking "' + p.a.name + '" with "' + p.b.name + '" failed: ' + (e && e.message ? e.message : String(e)));
          });
        });
      });
    }, Promise.resolve()).then(function () { return out; });
  };

  // A rule's count: its lines - for a rule listing entities, and on how many tags (the user, 2026-10-18).
  function countWords(mine) {
    if (!mine.length || !(mine[0].ent || mine[0].clashTags)) return String(mine.length);
    var ids = {};
    mine.forEach(function (f) { (f.req ? f.req.tags : f.clashTags || [f.tag, f.other]).forEach(function (t) { if (t) ids[t.id] = true; }); });
    return mine.length + ' on ' + plural(Object.keys(ids).length, 'tag');
  }
  // **Namespace Tag Carried, entity by entity** (the user, 2026-10-18): each namespace carried, one request over every type
  // that can carry it - the tag itself, not one under it - a line per entity, the newest `ENTITY_SHOWN` per type. An
  // entity whose exceptions field names the namespace (`nsKey`) is left out.
  Run.prototype.namespaces = function (tags, st) {
    var field = st.a8ExceptionsField, M = marksOf(st);
    // COMPAT: a tag's own "NamespaceUsed" exception kept it out before 0.8.0 (since THM 0.0.1); remove when no library
    // holds one.
    return this.carried(tags.filter(function (t) {
      return isNamespace(t, M) && usedBy(t) && !hasOwn(exceptionsOf(t, field), 'namespaceused');
    }), field, 'NamespaceUsed', nsKey);
  };
  // **Do Not Use Tag Carried** (the user, 2026-10-19): the same, for a tag holding ❌ at either end - not a namespace,
  // which is listed above. No rename: the mark is kept in the name.
  Run.prototype.doNotUse = function (tags, st) {
    var M = marksOf(st);
    return this.carried(tags.filter(function (t) { return !!M.dnu && !isNamespace(t, M) && inRuns(t.name, M, M.dnu) && usedBy(t); }),
      st.a8ExceptionsField, 'DoNotUseCarried', dnuKey);
  };
  // A line per entity carrying one of `carried`, the newest `ENTITY_SHOWN` per type; one whose exceptions field names
  // `keyOf(tag)` is left out.
  Run.prototype.carried = function (carried, field, rule, keyOf) {
    var self = this, out = [];
    return carried.reduce(function (pr, t) {
      return pr.then(function () {
        if (!self.alive) return null;
        var q = 'query THMNamespace($v: [ID!]) { ' + NS_TYPES.map(function (T) {
          return T.key + ': ' + T.find + '(' + T.filter + ': { tags: { value: $v, modifier: INCLUDES, depth: 0 } }, filter: { per_page: ' +
            ENTITY_SHOWN + ', sort: "created_at", direction: DESC }) { count ' + T.list + ' { ' + T.sel + ' } }';
        }).join(' ') + ' }';
        return gqlRequest(q, { v: [String(t.id)] }).then(function (d) {
          var key = keyOf(t);
          NS_TYPES.forEach(function (T) {
            var r = (d || {})[T.key] || {};
            if (r.count > ENTITY_SHOWN) {
              self.msg('INFO', plural(r.count, T.label) + ' carry "' + t.name + '": the ' + ENTITY_SHOWN + ' newest are listed.');
            }
            (r[T.list] || []).forEach(function (e) {
              if (hasOwn(exceptionsOf(e, field), key.toLowerCase())) return;
              out.push({ rule: rule, tag: t, pair: key, ent: entityOf(e, T), text: '' });
            });
          });
        }, function (e) {
          self.msg('ERROR', 'Checking what carries "' + t.name + '" failed: ' + (e && e.message ? e.message : String(e)));
        });
      });
    }, Promise.resolve()).then(function () { return out; });
  };
  // **Allowed Tag Not Carried** (the user, 2026-10-18): an entity whose exceptions field allows a namespace it
  // carries no more - its tag taken off since, or gone. One request over every type with custom fields.
  Run.prototype.allowed = function (tags, st) {
    var self = this, out = [], field = st.a8ExceptionsField, byId = {};
    if (!field) return Promise.resolve(out);
    tags.forEach(function (t) { byId[String(t.id)] = t; });
    var types = NS_TYPES.filter(function (T) { return !T.marker; });
    // One request per kind of allowance - a namespace's, a Do Not Use tag's - so neither eats the other's `ENTITY_SHOWN`.
    var seen = {};
    return ['NamespaceUsed:', 'DoNotUse:'].reduce(function (pr, prefix) {
      return pr.then(function () {
        var q = 'query THMAllowed($f: String!, $p: Any!) { ' + types.map(function (T) {
          return T.key + ': ' + T.find + '(' + T.filter + ': { custom_fields: [{ field: $f, value: [$p], modifier: INCLUDES }] }, ' +
            'filter: { per_page: ' + ENTITY_SHOWN + ', sort: "created_at", direction: DESC }) { count ' + T.list + ' { ' + T.sel + ' tags { id } } }';
        }).join(' ') + ' }';
        return gqlRequest(q, { f: field, p: prefix }).then(function (d) {
          types.forEach(function (T) {
            var r = (d || {})[T.key] || {};
            if (r.count > ENTITY_SHOWN) {
              self.msg('INFO', plural(r.count, T.label) + ' hold "' + prefix + '" in "' + field + '": the ' + ENTITY_SHOWN + ' newest are checked.');
            }
            (r[T.list] || []).forEach(function (e) {
              var on = (e.tags || []).map(function (x) { return String(x.id); });
              Object.keys(exceptionsOf(e, field)).forEach(function (k) {
                var m = /^(namespaceused|donotuse):(\d+)$/.exec(k);
                if (!m || on.indexOf(m[2]) !== -1 || seen[T.key + e.id + k]) return;
                seen[T.key + e.id + k] = true;
                var t = byId[m[2]] || { id: m[2], name: '[' + m[2] + ', deleted]', gone: true };
                out.push({ rule: 'NamespaceAllowed', tag: t, pair: ALLOW_PREFIX[m[1]](t), ent: entityOf(e, T), text: '' });
              });
            });
          });
        });
      });
    }, Promise.resolve()).then(function () { return out; }, function (e) {
      self.msg('ERROR', 'Reading the allowed namespaces failed: ' + (e && e.message ? e.message : String(e)));
      return out;
    });
  };

  Run.prototype.list = function (list) {
    var self = this, fixes = 0;
    // The scan's log lines above its findings.
    this.flushLater();
    RULES.forEach(function (R) {
      var mine = list.filter(function (f) { return f.rule === R.k; });
      if (!mine.length) return;
      // The rule's first sentence under its name, so the heading says what is wrong.
      var head = self.heads[R.k] = self.listEl.appendChild(el('div', 'thm-rulehead', R.label + ' (' + countWords(mine) + ')'));
      head.appendChild(el('div', 'thm-rulehelp', R.tip.replace(/\.\s[\s\S]*$/, '.')));
      head.title = ruleTip(R);
      mine.forEach(function (f) { if (hasFix(f)) fixes++; self.addRow(f); });
    });
    this.drawFilter();
    this.showFlags();
    this.state = 'listing';
    this.progressEl.textContent = list.length ? plural(list.length, 'finding') + ' on ' + plural(this.tags.length, 'tag') + ' read, ' +
      plural(fixes, 'with a fix', 'with a fix') + '.' : 'Every tag keeps the rules: ' + plural(this.tags.length, 'tag') + ' read.';
    this.sync();
  };

  // Which plugin's settings name a tag: those a plugin declares as naming tags (Core's `tagSettings`), and no other -
  // the same ones a rename follows (`settingRenamed`): a name is theirs where renaming it would change one.
  function ownedBySettings(plugins, owned) {
    var held = [], memo = {};
    Object.keys(plugins || {}).forEach(function (pid) {
      Object.keys(plugins[pid] || {}).forEach(function (key) {
        var v = plugins[pid][key];
        if (typeof v === 'string' && declaresTag(pid, key, plugins[pid])) held.push({ pid: pid, key: key, v: v });
      });
    });
    var holder = function (k) {
      if (!hasOwn(memo, k)) {
        var probe = {};
        probe[k] = '\u0000';
        memo[k] = null;
        for (var i = 0; i < held.length && !memo[k]; i++) if (settingRenamed(held[i].pid, held[i].key, held[i].v, probe) !== held[i].v) memo[k] = held[i].pid;
      }
      return memo[k];
    };
    return function (tag) {
      var by = owned(tag), names = tag ? [tag.name].concat(tag.aliases || []) : [];
      for (var i = 0; !by && i < names.length; i++) {
        var k = typeof names[i] === 'string' ? names[i].toLowerCase() : '';
        if (k) by = holder(k);
      }
      return by || null;
    };
  }

  // What a fix's other fields come to, in words.
  function setWords(set) {
    return Object.keys(set).map(function (k) {
      return k === 'stash_ids' ? 'stash-ids taken off' : k === 'ignore_auto_tag' ? 'Ignore Auto Tag on'
        : k === 'cf' ? Object.keys(set.cf).map(function (f) { return '"' + f + '" = ' + set.cf[f]; }).join(', ') : k;
    }).join(', ');
  }
  // **A line: two labeled boxes, then the text** (the user, 2026-10-18: a box beside a button that did the
  // opposite read as one control). The left box makes the fix - its label says which - the right one keeps the
  // tag out of the rule for good - its label says what that leaves - and they are rivals: ticking one unticks
  // the other. Apply does every ticked box, read again first, one write per tag. A line with no fix has the right
  // box alone; a required set's line neither, being about the scenes, not the tag.
  function fixWords(f) {
    var w = [];
    if (f.to) w.push('Rename');
    if (f.desc != null) w.push('Change Description');
    if (f.set && hasOwn(f.set, 'ignore_auto_tag')) w.push('Ignore Auto Tag On');
    if (f.set && hasOwn(f.set, 'stash_ids')) w.push('Take Stash-IDs Off');
    if (f.set && hasOwn(f.set, 'cf')) w.push('Record');
    return w.join(' + ');
  }
  Run.prototype.actBox = function (f, key, cls, words, tip, on) {
    var self = this, lab = el('label', cls), box = el('input');
    box.type = 'checkbox';
    box.checked = !!on;
    box.addEventListener('change', function () {
      var rival = key === 'box' ? f.keep : f.box;
      if (box.checked && rival && rival.checked) { rival.checked = false; C.updated(rival.parentNode); }
      if (box.checked && key === 'keep' && f.sides) {
        f.sides.forEach(function (x) { if (x.box && x.box.checked) { x.box.checked = false; C.updated(x.box.parentNode); } });
      }
      self.sync();
    });
    lab.appendChild(box);
    lab.appendChild(el('span', null, words));
    lab.title = tip;
    f[key] = box;
    return lab;
  };
  Run.prototype.addRow = function (f) {
    if (f.create) { this.addCountryRow(f); return; }
    if (f.ent) { this.addEntityRow(f); return; }
    if (f.sides) { this.addClashRow(f); return; }
    var row = el('div', 'thm-finding'), t = f.tag, owner = f.to ? this.owned(t) : null, R = RULE_BY[f.rule];
    row.appendChild(hasFix(f) ? this.actBox(f, 'box', 'thm-act', fixWords(f), '# Tick to ' + fixWords(f).toLowerCase() + ' with **Apply²**\nThe tag ' +
      'is read again first, and every ticked box on it is written together, in one Undo History run.' +
      (owner ? '\n\n' + owner + '\'s settings name it: they follow a rename, in the same run.' : ''), !R.unticked) : el('span', 'thm-act'));
    row.appendChild(R.allow && this.st.a8ExceptionsField ? this.actBox(f, 'keep', 'thm-keep', R.allow, '# Tick to never list this tag under **' + R.label + '** again\n**Apply²** ' +
      'adds "' + f.rule + '" to "' + C.tipEsc(this.st.a8ExceptionsField) + '" on it, read again first, in the same write and Undo History run. ' +
      'Unticks the fix beside it.\n---\nUndo here takes it back, the field locked or not.', false)
      : el('span', 'thm-keep'));
    var text = row.appendChild(el('span', 'thm-findtext'));
    text.appendChild(tagLink(t));
    text.appendChild(el('span', 'thm-id', '[' + t.id + ']'));
    text.appendChild(el('span', 'thm-why', f.text + (owner ? ' - named in ' + owner + '\'s settings, which follow it' : '')));
    if (f.to) text.appendChild(el('span', 'thm-to', '→ ' + f.to));
    if (f.desc != null) {
      var descTo = text.appendChild(el('span', 'thm-to', '→ description ' + (f.desc ? '"' + (f.desc.length > 60 ? f.desc.slice(0, 60) + '…' : f.desc) + '"' : 'empty')));
      // Cut at 60 on the line, whole on hover (the user, 2026-11-10: "a hooverbox showing the eluded text").
      if (f.desc && f.desc.length > 60) {
        descTo.title = 'Description: "' + f.desc + '"';
        descTo.setAttribute('data-gttx-whole', '→ description "' + f.desc + '"');   // and a copy takes it whole (Core's `copyWhole`)
      }
    }
    if (f.set) text.appendChild(el('span', 'thm-to', '→ ' + setWords(f.set)));
    f.row = row;
    this.listEl.appendChild(row);
    this.found.push(f);
  };

  function tagLink(t) {
    var a = el('a', 'thm-ent', t.name);
    a.href = '/tags/' + t.id;
    a.target = linkTarget();
    a.rel = 'noopener noreferrer';
    entityTip(a, 'tags', String(t.id));
    return a;
  }
  // **A line per entity** (the user, 2026-10-18): its picture and name, each linked with its hover card. A required
  // set's line: a pulldown of the set's tags and every one under them, Undecided first - which is right is the
  // user's to see, so nothing is picked - and Apply Now, writing that pick alone; Apply writes every line picked.
  // A mutually exclusive pair's line: Allow Together, keeping that entity, and that pair, out of the rule. A namespace's:
  // Take Tag Off, or Allow Its Use on that entity alone (no marker has the field). A stale allowance's: Remove Allowance.
  Run.prototype.addEntityRow = function (f) {
    var self = this, row = el('div', 'thm-finding'), E = f.ent, R = RULE_BY[f.rule];
    var what = typedEnt(E, false, C.tipEsc);
    if (f.req) {
      var act = row.appendChild(el('span', 'thm-act')), pick = act.appendChild(C.dropdown('thm-tagpick'));
      [{ tag: null, depth: 0 }].concat(f.req.choices).forEach(function (c) {
        var o = el('option', null, c.tag ? new Array(c.depth + 1).join('\u00a0\u00a0') + c.tag.name : 'Undecided');
        o.value = c.tag ? String(c.tag.id) : '';
        pick.appendChild(o);
      });
      pick.title = '# The tag ' + typedEnt(E, false, C.tipEsc) + ' is to carry\nA tag of **Required Set ' + f.req.n + '** or one ' +
        'under it. ((Undecided)) leaves it as it is.\n---\nThe same pick on another line of this set picks it on every line between ' +
        'them as well, over what they had - Undecided too.';
      pick.addEventListener('change', function () { self.disarm(); self.rangePick(f); self.sync(); });
      f.pick = pick;
      var keep = row.appendChild(el('span', 'thm-keep'));
      this.nowButton(f, keep, 'Apply Now');
    } else {
      var field = '"' + C.tipEsc(this.st.a8ExceptionsField) + '"', locked = '\n---\nUndo here takes it back, the field locked or not.';
      if (f.rule === 'NamespaceUsed' || f.rule === 'DoNotUseCarried') {
        row.appendChild(this.actBox(f, 'box', 'thm-act', 'Take Tag Off', '# Tick to take "' + C.tipEsc(f.tag.name) + '" off ' + what + ' with **Apply²**\n' +
          'Read again first, in one Undo History run.', false));
      } else if (f.rule === 'NamespaceAllowed') {
        row.appendChild(this.actBox(f, 'box', 'thm-act', 'Remove Allowance', '# Tick to take "' + C.tipEsc(f.pair) + '" off ' + field + ' on ' + what +
          ' with **Apply²**\nRead again first, in one Undo History run.' + locked, false));
      } else row.appendChild(el('span', 'thm-act'));
      row.appendChild(R.allow && !E.T.marker && this.st.a8ExceptionsField ? this.actBox(f, 'keep', 'thm-keep', R.allow, '# Tick to never list ' + what + ' under **' + R.label +
        '** for "' + C.tipEsc(f.tag.name) + '"' + (f.other ? ' and "' + C.tipEsc(f.other.name) + '"' : '') + ' again\n**Apply²** adds "' + C.tipEsc(f.pair) + '" to ' + field +
        ' on it, read again first, in the same Undo History run.' + locked, false) : el('span', 'thm-keep'));
    }
    var line = row.appendChild(el('span', 'thm-findtext thm-entline'));
    var open = function (node) {
      var a = el('a', 'thm-ent' + (E.file ? ' gttx-file' : ''));   // named by its file: in italics, as Core draws one
      a.href = E.route;
      a.target = linkTarget();
      a.rel = 'noopener noreferrer';
      entityTip(a, E.tip[0], E.tip[1]);
      a.appendChild(node);
      return a;
    };
    // The picture and the words beside it, each its own column; a missing picture keeps its place.
    var img = el(E.video ? 'video' : 'img', 'thm-entpic');
    if (E.video) {
      img.muted = true;
      img.loop = true;
      img.autoplay = true;
      img.playsInline = true;
      img.src = E.video;
    } else {
      img.alt = '';
      img.loading = 'lazy';
      if (E.pic) img.src = E.pic;
    }
    line.appendChild(open(img));
    var text = line.appendChild(el('span', 'thm-entwords'));
    text.appendChild(open(document.createTextNode(E.name)));
    text.appendChild(el('span', 'thm-id', '[' + E.id + ']'));
    if (f.req) {
      text.appendChild(el('span', 'thm-why', 'carries none of'));
      f.req.tags.forEach(function (t) { text.appendChild(tagLink(t)); });
      text.appendChild(el('span', 'thm-why', '(set ' + f.req.n + ')'));
    } else if (f.rule === 'NamespaceUsed' || f.rule === 'DoNotUseCarried') {
      text.appendChild(el('span', 'thm-why', 'carries'));
      text.appendChild(tagLink(f.tag));
    } else if (f.rule === 'NamespaceAllowed') {
      text.appendChild(el('span', 'thm-why', 'allows'));
      text.appendChild(f.tag.gone ? el('span', 'thm-why', f.tag.name) : tagLink(f.tag));
      text.appendChild(el('span', 'thm-why', 'in "' + this.st.a8ExceptionsField + '", but carries it no more'));
    } else {
      text.appendChild(el('span', 'thm-why', 'carries'));
      text.appendChild(tagLink(f.tag));
      text.appendChild(el('span', 'thm-why', 'with'));
      text.appendChild(tagLink(f.other));
      // The set's namespace linked too; a settings row's number is words.
      if (f.head) {
        text.appendChild(el('span', 'thm-why', '(from'));
        text.appendChild(tagLink(f.head));
        text.appendChild(el('span', 'thm-why', ')'));
      } else text.appendChild(el('span', 'thm-why', f.text));
    }
    f.row = row;
    this.listEl.appendChild(row);
    this.found.push(f);
  };
  // **A range pick** (the user, 2026-10-19): the same pick as the line picked last, of the same set, picks it on every
  // shown, unwritten line of that set between the two, over their own picks - so Undecided at both ends clears them.
  Run.prototype.rangePick = function (f) {
    var a = this._pickAnchor, self = this;
    this._pickAnchor = f;
    var i = this.found.indexOf(a), j = this.found.indexOf(f);
    if (i < 0 || a === f || a.req !== f.req || a.pick.value !== f.pick.value) return;
    this.found.slice(Math.min(i, j) + 1, Math.max(i, j)).forEach(function (g) {
      if (g.req === f.req && !g.done && self.shown(g)) g.pick.value = f.pick.value;
    });
  };
  function pickedTag(f) {
    return (f.req.choices.filter(function (c) { return String(c.tag.id) === f.pick.value; })[0] || {}).tag || null;
  }
  // Apply Now, Create Now: that line alone, at once - the pick or the line is the deliberate step, and Undo History
  // takes it back. Its state and tooltip are `sync`'s.
  Run.prototype.nowButton = function (f, into, caption) {
    var self = this;
    f.nowCaption = caption + C.pressDots('tick');   // it asks twice: the squared sign
    f.now = into.appendChild(button(f.nowCaption, 'thm-now'));
    paintButton(f.now, PLUGIN_BTN_VARIANT);
    f.now.addEventListener('click', function () { self.applyNow(f); });
  };
  // A line's own button, beside its tick (Core's `pressTwice`; two presses, the user, 2026-11-04): the first asks, the second
  // writes the line as the first found it.
  Run.prototype.applyNow = function (f) {
    if (this.busy() || this.stale || f.done || (f.pick && !f.pick.value) || (f.needs && !f.needs.done)) return;
    if (!C.pressTwice(this, f.now, 'tick')) { this.sync(); return; }
    this.apply([f]);
  };

  // A Name Clash line: a Remove Alias box per side that is an alias, stacked in the fix's column, and Allow Clash - rivals
  // both ways - then the name and every side, linked.
  Run.prototype.addClashRow = function (f) {
    var self = this, row = el('div', 'thm-finding'), R = RULE_BY.NameClash, field = this.st.a8ExceptionsField;
    var act = row.appendChild(el('span', 'thm-act thm-aliases'));
    f.sides.forEach(function (x) {
      if (x.how !== 'alias') return;
      var lab = act.appendChild(el('label', 'thm-alias')), box = lab.appendChild(el('input'));
      box.type = 'checkbox';
      box.addEventListener('change', function () {
        if (box.checked && f.keep && f.keep.checked) { f.keep.checked = false; C.updated(f.keep.parentNode); }
        self.sync();
      });
      // An alias a plugin's setting names finds that tag no more once taken off: settings follow a rename, not this.
      var owner = self.owned({ name: x.text });
      // Short (the user, 2026-10-19): the details column and the tooltip name the tag; the column stays narrow.
      lab.appendChild(el('span', null, 'Remove Alias "' + x.text + '"'));
      lab.title = '# Tick to take the alias "' + C.tipEsc(x.text) + '" off "' + C.tipEsc(x.tag.name) + '"' + idTag(x.tag.id, x.tag.name) + '\nWith ' +
        '**Apply²**: read again first, in one Undo History run. Unticks **Allow Clash**.' + (owner ? '\n!! Edit them first: ' + owner +
        '\'s settings name "' + C.tipEsc(x.text) + '": they no longer find this tag by it, and are not changed.' : '');
      x.box = box;
    });
    row.appendChild(field ? this.actBox(f, 'keep', 'thm-keep', R.allow, '# Tick to never list this clash again\n**Apply²** adds ' +
      '"NameClash" to "' + C.tipEsc(field) + '" on each one not holding it yet, read again first, in the same Undo History run. Unticks the ' +
      '**Remove Alias** boxes.', false) : el('span', 'thm-keep'));
    var text = row.appendChild(el('span', 'thm-findtext'));
    text.appendChild(el('span', 'thm-why', '"' + f.clash + '":'));
    f.sides.forEach(function (x, i) {
      text.appendChild(el('span', 'thm-why', (x.how === 'name' ? 'name of' : 'alias "' + x.text + '" of')));
      text.appendChild(tagLink(x.tag));
      var owner = x.how === 'alias' ? self.owned({ name: x.text }) : null;
      text.appendChild(el('span', 'thm-id', '[' + x.tag.id + ']' + (owner || i === f.sides.length - 1 ? '' : ';')));
      if (owner) text.appendChild(el('span', 'thm-why', '- named in ' + owner + '\'s settings' + (i < f.sides.length - 1 ? ';' : '')));
    });
    f.row = row;
    this.listEl.appendChild(row);
    this.found.push(f);
  };
  // A Name Clash line's writes, one a tag: an alias taken off (`removeAlias`), or the rule kept off each tag not
  // holding it yet. Every other line is its own.
  function tagWrites(lines, field) {
    var out = [];
    lines.forEach(function (f) {
      if (f.create || f.ent) return;
      if (!f.sides) { out.push(f); return; }
      f.sides.forEach(function (x) { if (x.box && x.box.checked) out.push({ rule: 'NameClash', tag: x.tag, box: { checked: true }, removeAlias: x.text, line: f }); });
      if (f.keep && f.keep.checked) {
        f.clashTags.forEach(function (t) {
          if (!hasOwn(exceptionsOf(t, field), 'nameclash')) out.push({ rule: 'NameClash', tag: t, keep: { checked: true }, line: f });
        });
      }
    });
    return out;
  }

  // A country no tag names: its flag once looked up, and the tag to create, ticked. Its count links to Stash's
  // performers list filtered to the country (the filter as Stash's own URL spells it), its parent to the tag.
  function countryRoute(code) {
    return '/performers?c=' + encodeURI('("type":"country","modifier":"EQUALS","value":"' + code + '")')
      .replace(/[?#&;=+]/g, function (c) { return encodeURIComponent(c); });
  }
  Run.prototype.addCountryRow = function (f) {
    var row = el('div', 'thm-finding'), c = f.create, self = this;
    var tip = f.region ? '# Tick to create this region\'s tag with **Apply²**\nAt the top level, with no parent, image or description: the name ' +
      'ᝯㄝₓ Performer Auto-Tag\'s Origin Tags give this region. The ' + plural(f.waits, 'country tag') + ' below ' + (f.waits === 1 ? 'goes' : 'go') +
      ' under it, ticked and unticked with it.\n---\nIs a tag of yours this region under another name? Untick this, and put that tag\'s name in the ' +
      'region\'s box in Performer Auto-Tag\'s settings.'
      : '# Tick to create this tag with **Apply²**\nUnder "' + C.tipEsc(c.parent) + '", with the aliases ' + C.tipEsc(c.aliases.join(', ')) + ', the ' +
      'description "' + C.tipEsc(c.description) + '" and its flag as its image.' + (f.needs ? '\n---\nNo tag has its region\'s name yet: the region\'s ' +
      'line, above, creates it first, and this line is ticked and unticked with it.' : '');
    f.boxTip = tip;
    row.appendChild(this.actBox(f, 'box', 'thm-act', 'Create', tip, true));
    this.nowButton(f, row.appendChild(el('span', 'thm-keep')), 'Create Now');
    var text = row.appendChild(el('span', 'thm-findtext'));
    text.title = tip;
    if (f.region) {
      // Ticked, its countries are ticked with it; unticked, `sync` unticks them.
      f.box.addEventListener('change', function () {
        if (f.box.checked) self.found.forEach(function (x) { if (x.needs === f && !x.done) x.box.checked = true; });
        self.sync();
      });
      text.appendChild(el('span', 'thm-why', f.text));
      text.appendChild(el('span', 'thm-to', '→ create "' + c.name + '" at the top level'));
      f.row = row;
      this.listEl.appendChild(row);
      this.found.push(f);
      return;
    }
    f.flagEl = el('img', 'thm-flag');
    f.flagEl.alt = '';
    text.appendChild(f.flagEl);
    var who = el('a', 'thm-ent', f.text);
    who.href = countryRoute(f.code);
    who.target = linkTarget();
    who.rel = 'noopener noreferrer';
    who.title = '# Open the performers whose country is ' + C.tipEsc(f.code) + ', in Stash\'s performers list';
    text.appendChild(who);
    text.appendChild(el('span', 'thm-to', '→ create "' + c.name + '" under'));
    var parent = this.ix.byLower[String(c.parent).toLowerCase()] || this.ix.byAlias[String(c.parent).toLowerCase()];
    if (parent) text.appendChild(tagLink({ id: parent.id, name: c.parent }));
    else text.appendChild(el('span', 'thm-why', '"' + c.parent + '" - created first, by its own line above'));
    f.row = row;
    this.listEl.appendChild(row);
    this.found.push(f);
  };
  // Every country line's flag, from this plugin's own copies: one that cannot be read leaves its line blank, and says so once.
  Run.prototype.showFlags = function () {
    var self = this, said = false;
    this.found.forEach(function (f) {
      if (!f.create || f.region) return;
      flagData(self, f.code).then(function (src) { f.flagEl.src = src; }, function (e) {
        f.flagEl.style.visibility = 'hidden';
        if (said) return;
        said = true;
        self.msg('WARN', 'The flags could not be read from this plugin\'s folder (' + (e && e.message ? e.message : String(e)) + '), so these lines show none. ' +
          'Apply reads them again, and creates no country tag without its flag.');
      });
    });
  };

  // A dialog's choices, kept in this browser only while its Remember Choices box is ticked
  // (`.docs/decisions/what-persists.md`; the user, 2026-11-23: "Go ahead").
  var KEEP_KEY = '__GTTx__.thmChoices';
  function keptChoices() {
    var v = null, bag = function (x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; };
    try { v = JSON.parse(window.localStorage.getItem(KEEP_KEY)); } catch (e) { /* none kept */ }
    v = bag(v).remember === true ? v : {};
    return { remember: v.remember === true, off: bag(v.off) };
  }
  Run.prototype.keepChoices = function () {
    try {
      if (this.remember) window.localStorage.setItem(KEEP_KEY, JSON.stringify({ remember: true, off: this.off }));
      else window.localStorage.removeItem(KEEP_KEY);
    } catch (e) { /* kept for this dialog alone */ }
  };
  Run.prototype.keepBox = function (bar, cls, what) {
    var self = this, box = el('input'), label = el('label', cls);
    box.type = 'checkbox';
    box.checked = !!this.remember;
    box.addEventListener('change', function () { self.remember = box.checked; self.keepChoices(); });
    label.title = '# Remember Choices\nTick to keep ' + what + ' for the next time this dialog opens, in this browser. ' +
      'Untick to forget them: it then opens with everything shown.\n---\nDefault: ((unticked)).';
    label.appendChild(box);
    label.appendChild(el('span', null, 'Remember Choices'));
    bar.appendChild(label);
  };

  // Show: a switch per rule listed. A rule switched off is hidden, and Select All Fixes, Clear All, the count
  // and Apply leave it alone; its ticks wait for it to be shown again.
  Run.prototype.drawFilter = function () {
    var self = this, bar = this.filterEl;
    while (bar.firstChild) bar.removeChild(bar.firstChild);
    var rules = RULES.filter(function (R) { return self.found.some(function (f) { return f.rule === R.k; }); });
    this.show(bar, rules.length > 0);
    if (!rules.length) { this.applyFilter(); return; }
    bar.appendChild(el('span', 'thm-filter-label', 'Show:'));
    rules.forEach(function (R) {
      var n = countWords(self.found.filter(function (f) { return f.rule === R.k; }));
      var box = el('input');
      box.type = 'checkbox';
      box.checked = !self.off[R.k];
      box.addEventListener('change', function () {
        if (box.checked) delete self.off[R.k]; else self.off[R.k] = true;
        self.applyFilter();
      });
      var label = el('label', 'thm-filter-type thm-filter-' + R.k);
      label.title = ruleTip(R) + '\n---\nTurn off to hide these: **Select All Fixes**, **Clear All**, the count on **Apply²** and **Apply²** itself then leave them alone.';
      label.appendChild(box);
      label.appendChild(el('span', null, R.label + ' (' + n + ')'));
      bar.appendChild(label);
      // COMPAT: a Core with no `filterTick`, where a filter stays a tick (since GTTxCore 6.82.0); remove when the Core floor is 6.82.0.
      if (C.filterTick) C.filterTick(label, box);
    });
    this.keepBox(bar, 'thm-filter-type thm-keep', 'these filters');
    this.applyFilter();
  };
  Run.prototype.shown = function (f) { return !this.off[f.rule]; };
  Run.prototype.applyFilter = function () {
    var self = this;
    this.keepChoices();
    RULES.forEach(function (R) { if (self.heads[R.k]) self.heads[R.k].style.display = self.off[R.k] ? 'none' : ''; });
    this.found.forEach(function (f) { f.row.style.display = self.shown(f) ? '' : 'none'; });
    this.sync();
  };
  Run.prototype.clearList = function () {
    this.flushLater();
    this.heads = {};
    while (this.listEl.firstChild) this.listEl.removeChild(this.listEl.firstChild);
  };

  Run.prototype.ticked = function () {
    var self = this;
    return this.found.filter(function (f) {
      return ((f.box && f.box.checked) || (f.keep && f.keep.checked) || (f.pick && f.pick.value) ||
        (f.sides && f.sides.some(function (x) { return x.box && x.box.checked; }))) && !f.done && self.shown(f);
    });
  };
  // Select All Fixes ticks the fixes - never the keeping, its rival, nor a pick; Clear All clears them all, the
  // Remove Alias boxes too.
  Run.prototype.tickAll = function (on) {
    if (this.state !== 'listing') return;
    var self = this;
    this.found.forEach(function (f) {
      if (f.done || !self.shown(f)) return;
      if (f.box) f.box.checked = on;
      if (f.keep && (on ? f.box : true)) f.keep.checked = false;
      if (f.pick && !on) f.pick.value = '';
      if (f.sides && !on) f.sides.forEach(function (x) { if (x.box) x.box.checked = false; });
    });
    this.sync();
  };

  // One place for the footer: what each control may do now, and why not.
  Run.prototype.sync = function () {
    // A country whose region's tag is not there yet goes with that region's line: unticked while it is.
    this.found.forEach(function (f) { if (f.needs && !f.needs.done && !f.needs.box.checked && !f.done) f.box.checked = false; });
    var busy = this.busy(), self = this, n = this.ticked().length;
    var why = this.stale ? '# This page is running an older script than Stash has installed\nReload first.'
      : busy ? 'Not while the dialog is working.' : !n ? 'Tick a fix first.' : '';
    this.applyBtn.disabled = !!why;
    // Frozen while working: redrawn per tag, its caption laid the whole dialog out again each time.
    if (this.confirming !== this.applyBtn && !busy) {
      // Renames count tags, creations countries, the entity lines themselves.
      var ticked = this.ticked(), nc = ticked.filter(function (f) { return f.create; }).length, nr = ticked.filter(function (f) { return f.region; }).length;
      var ne = ticked.filter(function (f) { return f.ent; }).length;
      var writes = tagWrites(ticked, this.st && this.st.a8ExceptionsField);
      var nt = writes.map(function (f) { return String(f.tag.id); }).filter(function (x, i, a) { return a.indexOf(x) === i; }).length;
      // One word whatever is ticked (the UI audit's B9; the user, 2026-11-23: "use Apply N Changes consistently everywhere").
      this.applyBtn.textContent = (nt + nc + ne ? 'Apply ' + plural(nt + nc + ne, 'Change') : 'Apply') + C.pressDots('write');
      this.applyBtn.title = why || '# Change the ' + plural(nt, 'tag') + ' ticked\nA fix, or keeping it out of a rule for good - every ticked ' +
        'box on a tag written together.\n- create the ' + (nr ? plural(nr, 'region tag') + ' and the ' : '') + plural(nc - nr, 'country tag') + ' ticked\n- and write the ' + plural(ne, 'entity line') +
        ' picked or allowed\n---\n' + (C.asks('write') ? 'Asks for a second press; each' : 'Each') + ' is read again first, and what is already so is left out.';
    }
    this.found.forEach(function (f) {
      var waits = !!f.needs && !f.needs.done, held = waits && !f.needs.box.checked;
      if (f.box) f.box.disabled = busy || !!f.done || held;
      if (f.needs) f.box.parentNode.title = held && !f.done ? 'Tick its region\'s line first, above: no tag has the name "' + C.tipEsc(f.create.parent) + '" yet.' : f.boxTip;
      if (f.keep) f.keep.disabled = busy || !!f.done;
      if (f.sides) f.sides.forEach(function (x) { if (x.box) x.box.disabled = busy || !!f.done || !!x.done; });
      if (f.pick) f.pick.disabled = busy || !!f.done;
      if (f.now) {
        f.now.disabled = busy || !!f.done || (f.pick && !f.pick.value) || self.stale || waits;
        if (self.confirming === f.now) return;
        f.now.textContent = f.nowCaption;
        f.now.title = f.done ? 'Written.' : self.stale ? '# This page is running an older script than Stash has installed\nReload first.'
          : busy ? 'Not while the dialog is working.' : f.pick && !f.pick.value ? 'Pick a tag first.'
          : waits ? 'Create its region\'s tag first, with the region\'s line above: no tag has the name "' + C.tipEsc(f.create.parent) + '" yet.'
          : f.create ? '# Create "' + C.tipEsc(f.create.name) + '" now, this line alone, as **Apply** would\n---\nUndo History deletes it again.' + (C.asks('tick') ? ' Asks ' +
            'for a second press.' : '')
          : '# Add "' + C.tipEsc(pickedTag(f).name) + '" to ' + typedEnt(f.ent, false, C.tipEsc) + ' now, this line ' +
            'alone\n---\nRead again first; Undo History takes it back.' + (C.asks('tick') ? ' Asks for a second press.' : '');
      }
    });
    this.show(this.stopBtn, this.state === 'applying');
    this.stopBtn.disabled = this.stopping;
    this.show(this.undoBtn, this.runs.length > 0);
    this.undoBtn.textContent = 'Undo' + C.pressDots('write');
    this.undoBtn.disabled = busy;
    this.rescanBtn.disabled = busy;
    this.rescanBtn.title = busy ? 'Not while the dialog is working.'
      : '# Read every tag again and list what breaks the rules now\n---\n**Undo** for what this dialog changed is kept.';
    // A scan can always be left; a write cannot be walked away from halfway.
    this.closeBtn.disabled = this.state === 'applying' || this.state === 'undoing';
    paintButton(this.closeBtn, !busy && !n && !this.stale ? 'btn-success' : 'btn-secondary');
    // One exit, two words (the UI audit's A3; the user, 2026-11-23: "Cancel"): Cancel while a press of the write button
    // would write, Close once there is nothing to decline.
    var exitWord = this.applyBtn.disabled ? 'Close' : 'Cancel';
    if (this.closeBtn.textContent !== exitWord) this.closeBtn.textContent = exitWord;
    this.closeBtn.title = exitWord === 'Cancel' ? '# Close this dialog without writing what is ticked\nWhat is listed stays as it is in the library.' : 'Close the dialog. Undo History keeps what was changed.';
    var open = this.found.filter(function (f) { return f.box && !f.done && self.shown(f); });
    this.selAllBtn.disabled = busy || open.every(function (f) { return f.box.checked; });
    this.unselAllBtn.disabled = busy || !n;
    this.show(this.selAllBtn, open.length > 0);
    this.show(this.unselAllBtn, this.found.some(function (f) { return (f.box || f.keep || f.pick) && !f.done && self.shown(f); }));
    if (busy && !this.spinEl) this.spinEl = this.progressRow.appendChild(C.busyCursor('span', 'thm-spin'));
    else if (!busy && this.spinEl) { if (this.spinEl.parentNode) this.spinEl.parentNode.removeChild(this.spinEl); this.spinEl = null; }
    var boxes = this.filterEl.getElementsByTagName ? this.filterEl.getElementsByTagName('input') : [];
    for (var i = 0; i < boxes.length; i++) boxes[i].disabled = busy;
  };

  // A first press counts for the list it was made on: a scan, an undo or a write takes it back, and so does a tick changed since
  // (`tickedKey`).
  Run.prototype.disarm = function () { C.pressDisarm(this); };
  Run.prototype.tickedKey = function () {
    return this.found.map(function (f) { return (f.box && f.box.checked ? 1 : 0) + (f.keep && f.keep.checked ? 2 : 0); }).join('');
  };
  // Apply, an other write (Core's `pressTwice`): where those ask, the first press asks and the second writes.
  Run.prototype.pressApply = function () {
    if (this.applyBtn.disabled) return;
    if (!C.pressTwice(this, this.applyBtn, 'write', 'apply', this.tickedKey())) { this.sync(); return; }
    this.apply();
  };

  // Tag by tag: read again by id, every ticked fix applied in turn to the name read, then one
  // `tagUpdate` with the name alone; then each entity line, then each country. One Undo History run.
  // `only`: the lines to write instead of every one ticked (Apply Now).
  Run.prototype.apply = function (only) {
    var self = this, lines = only || this.ticked(), byTag = {}, order = [];
    var rows = tagWrites(lines, this.st.a8ExceptionsField);
    rows.forEach(function (x) { if (x.line) x.line.pending = 0; });
    rows.forEach(function (x) { if (x.line) x.line.pending++; });
    var creations = lines.filter(function (f) { return f.create; }), ents = lines.filter(function (f) { return f.ent; });
    rows.forEach(function (f) {
      var id = String(f.tag.id);
      if (!hasOwn(byTag, id)) { byTag[id] = []; order.push(id); }
      byTag[id].push(f);
    });
    this.state = 'applying';
    this.stopping = false;
    // The caption is frozen while working (`sync`): not "Press again to apply" all through it.
    this.applyBtn.textContent = 'Applying…';
    this.sync();
    var lease = C.lease(PLUGIN_ID, 'Tag Harmonizer', LEASE_TTL_MS);
    var pass = coop().journal.pass({ plugin: PLUGIN_SHORT_NAME, label: 'Tags harmonized' });
    var written = 0, left = 0, failed = 0, at = 0, M = this.M, made = 0, ca = 0, renames = [], ea = 0, changed = {};
    if (order.length) this.msg('INFO', 'Changing ' + plural(order.length, 'tag') + '.');
    if (ents.length) this.msg('INFO', 'Changing ' + plural(ents.length, 'entity line') + '.');
    var regs = creations.filter(function (f) { return f.region; }).length;
    if (creations.length) this.msg('INFO', 'Creating ' + [regs ? plural(regs, 'region tag') : '', creations.length - regs ? plural(creations.length - regs, 'country tag') : '']
      .filter(Boolean).join(' and ') + '.');
    // The settings naming a renamed tag follow it, inside the lease and this run, before the run is closed.
    function finish() {
      self.followSettings(renames, pass).then(done, done);
    }
    function done() {
      lease.release();
      self.handRenames(renames);
      _syn.at = 0;
      self.state = 'listing';
      self.stopping = false;
      var others = Object.keys(changed).map(function (k) { return plural(changed[k], k); }).join(', ');
      if (written || made || others) self.runs.push(pass.id);
      pass.finish().then(function (line) { if (line && self.alive) self.msg('INFO', line); });
      var notReached = order.length - at + ents.length - ea + creations.length - ca;
      var tally = (written || !others ? plural(written, 'tag') + (others ? ', ' : '') : '') + others + ' changed, ' + made + ' created';
      self.msg('INFO', 'Apply ' + (notReached ? 'stopped: ' : 'finished: ') + tally +
        (left ? ', ' + left + ' left alone' : '') + (notReached ? ', ' + notReached + ' not reached' : '') +
        (failed ? ', ' + plural(failed, 'failure') : '') + '.');
      self.progressEl.textContent = tally + '.' + (self.runs.length
        ? ' Undo puts them back from Undo History, as the ↶ button in Stash\'s top bar does.' : '');
      self.sync();
    }
    // A region's tag first, at the top level with its name alone, so its countries find it as their parent.
    // Each country tag: its name and aliases free, its parent found, its flag read as a data URL; created
    // with Ignore Auto Tag, as nearly every tag is, and recorded as made, so an Undo deletes it. No flag, no tag: one made
    // without it is never offered here again, while a line left waits for the next Apply; the first failed read ends the reading.
    var flagsDown = null;
    function create() {
      if (ca >= creations.length || self.stopping) { finish(); return; }
      lease.renew();
      var f = creations[ca++], c = f.create, label = (f.region ? 'Region' : 'Country') + ' tag "' + c.name + '"';
      var taken = [c.name].concat(c.aliases).map(function (x) { var l = String(x).toLowerCase(); return self.ix.byLower[l] || self.ix.byAlias[l]; })
        .filter(Boolean)[0];
      var parent = self.ix.byLower[String(c.parent).toLowerCase()] || self.ix.byAlias[String(c.parent).toLowerCase()];
      if (taken) { left++; self.msg('SKIP', label + ': not created - "' + taken.name + '" [' + taken.id + '] has that name or an alias.'); create(); return; }
      var make = function (input, tail) {
        return gqlRequest('mutation THMCreate($input: TagCreateInput!) { tagCreate(input: $input) { id } }', { input: input }).then(function (d) {
          var id = String((((d || {}).tagCreate) || {}).id || '');
          if (!id) throw new Error('Stash answered no id');
          made++;
          pass.entries([{ type: 'tags', id: id, name: c.name, action: 'create' }]);
          f.done = true;
          f.box.checked = false;
          self.dimLine(f.row);
          self.ix.byLower[c.name.toLowerCase()] = { id: id, name: c.name };
          // The line links the new tag and its parent, each with its hover card; the log's text stays plain.
          var line = self.msg('CREATE', label + ' [' + id + ']' + (f.region ? '' : ' under "' + parent.name + '"') + tail);
          line.textContent = '[CREATE] ' + (f.region ? 'Region' : 'Country') + ' tag ';
          [[c.name, id], null].concat(f.region ? [] : [[parent.name, String(parent.id)]]).forEach(function (x) {
            if (!x) { line.appendChild(document.createTextNode(idTag(id) + (f.region ? '' : ' under '))); return; }
            var lk = el('a', 'thm-ent', x[0]);
            lk.href = '/tags/' + x[1];
            lk.target = linkTarget();
            lk.rel = 'noopener noreferrer';
            entityTip(lk, 'tags', x[1]);
            line.appendChild(lk);
          });
          line.appendChild(document.createTextNode(tail));
        });
      };
      var onward = function () { self.sync(); create(); };
      var broke = function (e) {
        failed++;
        self.msg('ERROR', label + ' could not be created: ' + (e && e.message ? e.message : String(e)));
      };
      if (f.region) { make({ name: c.name, ignore_auto_tag: true }, ' at the top level, with no parent.').then(null, broke).then(onward); return; }
      if (!parent) { left++; self.msg('SKIP', label + ': not created - no tag has the parent\'s name "' + c.parent + '".'); create(); return; }
      var noFlag = function () {
        left++;
        self.msg('SKIP', label + ': not created - its flag could not be read from this plugin\'s folder (' + flagsDown + '). Its line stays for the next Apply.');
      };
      if (flagsDown) { noFlag(); create(); return; }
      flagData(self, f.code).then(function (image) {
        return make({ name: c.name, aliases: c.aliases, description: c.description, parent_ids: [String(parent.id)], ignore_auto_tag: true, image: image }, ', with its flag.');
      }, function (e) {
        flagsDown = e && e.message ? e.message : String(e);
        noFlag();
      }).then(null, broke).then(onward);
    }
    function settle(f) {
      f.done = true;
      if (f.box) f.box.checked = false;
      if (f.keep) f.keep.checked = false;
      self.dimLine(f.row);
    }
    // One of a Name Clash line's writes landed: its Remove Alias box done; the line settled with the last of them, so a
    // side that failed or was left alone keeps the line listed, its box still ticked.
    function landed(x) {
      var f = x.line;
      if (x.removeAlias != null) f.sides.forEach(function (s) { if (s.tag === x.tag && s.text === x.removeAlias && s.box) { s.done = true; s.box.checked = false; } });
      if (--f.pending <= 0) settle(f);
    }
    // An entity line, read again by id, then one of four: a pick added to the tags read, unless one of the set's - or
    // one under them - came since; a namespace taken off them, unless gone already; an allowance (`f.pair`) added to
    // its exceptions field, unless there already; a stale one taken off it, unless gone already.
    function ent() {
      if (ea >= ents.length || self.stopping) { create(); return; }
      lease.renew();
      var f = ents[ea++], E = f.ent, T = E.T, label = typedEnt(E, true) + ' [' + E.id + ']';
      var field = self.st.a8ExceptionsField, tag = f.req ? pickedTag(f) : null;
      var off = (f.rule === 'NamespaceUsed' || f.rule === 'DoNotUseCarried') && f.box && f.box.checked, unallow = f.rule === 'NamespaceAllowed';
      var read = T.marker ? 'query THMEntityRead($id: ID!) { m: findSceneMarkers(ids: [$id]) { scene_markers { id tags { id } primary_tag { id } } } }'
        : 'query THMEntityRead($id: ID!) { e: ' + T.one + '(id: $id) { id tags { id } custom_fields } }';
      // A marker through Core's `readByIds`: one deleted since is gone, never a refused lookup; the others answer null by themselves.
      (T.marker ? C.readByIds([E.id], function (some) { return gqlRequest(read, { id: some[0] }); }) : gqlRequest(read, { id: E.id })).then(function (d) {
        var now = T.marker ? ((((d || {}).m || {}).scene_markers) || [])[0] : (d || {}).e;
        var input = { id: E.id }, back = { id: E.id }, said = '', why = '';
        if (!now) why = 'gone already';
        else {
          var ids = (now.tags || []).map(function (t) { return String(t.id); }), cf = now.custom_fields || {};
          var hasField = !!field && hasOwn(cf, field), keys = hasField ? String(cf[field] == null ? '' : cf[field]).split(',').map(function (k) {
            return trim(k);
          }).filter(Boolean) : [];
          var mine = function (k) { return !!f.pair && k.toLowerCase() === f.pair.toLowerCase(); }, there = keys.some(mine);
          var write = function (list) {
            var part = {}, was = {};
            if (list.length) { part[field] = list.join(', '); input.custom_fields = { partial: part }; } else input.custom_fields = { remove: [field] };
            if (hasField) { was[field] = cf[field]; back.custom_fields = { partial: was }; } else back.custom_fields = { remove: [field] };
          };
          if (f.req) {
            var since = f.req.choices.filter(function (c) { return ids.indexOf(String(c.tag.id)) !== -1; })[0];
            if (since) why = 'it carries "' + since.tag.name + '" since';
            else if (!tag) why = 'the tag picked is not in the set read';
            else { input.tag_ids = ids.concat([String(tag.id)]); back.tag_ids = ids; said = 'now carries "' + tag.name + '"'; }
          } else if (off) {
            var tid = String(f.tag.id);
            if (now.primary_tag && String(now.primary_tag.id) === tid) why = '"' + f.tag.name + '" is its primary tag - change that on the marker';
            else if (ids.indexOf(tid) === -1) why = 'it carries "' + f.tag.name + '" no more';
            else { input.tag_ids = ids.filter(function (x) { return x !== tid; }); back.tag_ids = ids; said = '"' + f.tag.name + '" taken off'; }
          } else if (!field) why = 'no exceptions field is set';
          else if (unallow) {
            if (!there) why = '"' + f.pair + '" is not in "' + field + '" any more';
            else { write(keys.filter(function (k) { return !mine(k); })); said = '"' + f.pair + '" taken off "' + field + '"'; }
          } else if (there) why = '"' + f.pair + '" is in "' + field + '" already';
          else {
            write(keys.concat([f.pair]));
            said = '"' + f.pair + '" added to "' + field + '" - "' + f.tag.name + '"' + (f.other ? ' and "' + f.other.name + '" allowed together' :
              ' allowed') + ' on it';
          }
        }
        if (why) { left++; settle(f); self.msg('SKIP', label + ': left alone - ' + why + '.'); return null; }
        return gqlRequest('mutation THMEntityUpdate($input: ' + T.input + '!) { e: ' + T.update + '(input: $input) { id } }', { input: input })
          .then(function () {
            changed[T.label] = (changed[T.label] || 0) + 1;
            // Its own title or its file, never the placeholder words: Undo History draws those itself, unquoted.
            pass.add(T.type, E.id, E.own || E.file, input, back, E.file ? { file: true } : undefined);
            settle(f);
            self.msg('CHANGE', label + ': ' + said + '.');
          });
      }).then(null, function (e) {
        failed++;
        self.msg('ERROR', label + ' could not be changed: ' + (e && e.message ? e.message : String(e)));
      }).then(function () { self.sync(); ent(); });
    }
    // Each tag read again just before its write - `READ_AHEAD` of them in one request, the next ones to write, so an Apply
    // of a thousand tags waits on half the requests: one read a batch, one write a tag. A tag not answered is gone.
    var ahead = {};
    function readAhead(i) {
      if (hasOwn(ahead, order[i])) return Promise.resolve();
      var ids = order.slice(i, i + READ_AHEAD);
      return C.readByIds(ids, function (some) {
        return gqlRequest('query THMRecheck($ids: [ID!]) { findTags(ids: $ids, filter: { per_page: -1 }) { tags { id name aliases description ignore_auto_tag ' +
          'custom_fields stash_ids { endpoint stash_id updated_at } parents { id } children { id } } } }', { ids: some });
      }).then(function (res) {
        ids.forEach(function (x) { ahead[x] = null; });
        ((((res || {}).findTags || {}).tags) || []).forEach(function (t) { ahead[String(t.id)] = t; });
      });
    }
    function next() {
      if (at >= order.length || self.stopping) { ent(); return; }
      var id = order[at++], fs = byTag[id], listed = fs[0].tag, label = 'Tag "' + listed.name + '" [' + id + ']';
      readAhead(at - 1).then(function () {
        var now = ahead[id];
        delete ahead[id];
        // The listed tag, not whatever holds its id now.
        var why = !now ? 'gone already' : now.name !== listed.name ? 'renamed since to "' + now.name + '"' : '';
        if (why) { left++; self.msg('SKIP', label + ': left alone - ' + why + '.'); return null; }
        var to = now.name, was = String(now.description || ''), desc = was, set = {};
        // The fixes ticked, and the rules the tag is to be kept out of - its exceptions field, read now.
        var fixes = fs.filter(function (f) { return f.box && f.box.checked; });
        var field = self.st.a8ExceptionsField, cf = now.custom_fields || {}, hasField = !!field && hasOwn(cf, field);
        var keys = hasField ? String(cf[field] == null ? '' : cf[field]) : '', excepted = exceptionsOf(now, field), kept = [];
        fs.forEach(function (f) {
          if (field && f.keep && f.keep.checked && !hasOwn(excepted, f.rule.toLowerCase()) && kept.indexOf(f.rule) === -1) kept.push(f.rule);
        });
        var aliasesWas = (now.aliases || []).slice(), aliasesTo = aliasesWas.slice();
        fixes.forEach(function (f) {
          if (f.removeAlias != null) aliasesTo = aliasesTo.filter(function (a) { return a !== f.removeAlias; });
          if (FIXES[f.rule]) to = FIXES[f.rule](to, now, f.rule === 'MarkOrder' ? orderMarks(self.st, M) : M);
          if (DESC_FIXES[f.rule]) desc = DESC_FIXES[f.rule](desc, now, M);
          if (f.set) Object.keys(f.set).forEach(function (k) {
            if (k !== 'cf') { set[k] = f.set[k]; return; }
            set.cf = set.cf || {};
            Object.keys(f.set.cf).forEach(function (c) { set.cf[c] = f.set.cf[c]; });
          });
        });
        // A field already holding what the fix writes is left.
        if (set.cf) {
          Object.keys(set.cf).forEach(function (c) { if (hasOwn(cf, c) && String(cf[c]) === String(set.cf[c])) delete set.cf[c]; });
          if (!Object.keys(set.cf).length) delete set.cf;
        }
        // The other fields only where the tag read still needs them: the switch still off, stash-ids still on it.
        if (hasOwn(set, 'ignore_auto_tag') && !!now.ignore_auto_tag === set.ignore_auto_tag) delete set.ignore_auto_tag;
        if (hasOwn(set, 'stash_ids') && !(now.stash_ids || []).length) delete set.stash_ids;
        var aliasesOff = aliasesTo.length !== aliasesWas.length;
        if (to === now.name && desc === was && !Object.keys(set).length && !kept.length && !aliasesOff) {
          left++;
          fs.forEach(function (f) { if (f.line) landed(f); else settle(f); });
          self.msg('SKIP', label + ': nothing to change any more.');
          return null;
        }
        var l = to.toLowerCase(), taken = to !== now.name && (self.ix.byLower[l] || self.ix.byAlias[l]);
        if (taken && String(taken.id) !== id) {
          left++;
          self.msg('SKIP', label + ': left alone - "' + to + '" is already the name or an alias of "' + taken.name + '" [' + taken.id + '].');
          return null;
        }
        var input = { id: id }, back = { id: id };
        if (to !== now.name) { input.name = to; back.name = now.name; }
        if (desc !== was) { input.description = desc; back.description = was; }
        if (hasOwn(set, 'ignore_auto_tag')) { input.ignore_auto_tag = set.ignore_auto_tag; back.ignore_auto_tag = !!now.ignore_auto_tag; }
        if (aliasesOff) { input.aliases = aliasesTo; back.aliases = aliasesWas; }
        if (hasOwn(set, 'stash_ids')) {
          input.stash_ids = [];
          // With the time each was linked, as Stash's own Tagger sends one back (the user, 2026-11-03).
          back.stash_ids = now.stash_ids.map(function (x) {
            var o = { endpoint: x.endpoint, stash_id: x.stash_id };
            if (x.updated_at) o.updated_at = x.updated_at;
            return o;
          });
        }
        // The exceptions kept and the fields recorded, in one partial write; Undo puts each back or takes it off.
        var part = {}, was2 = {}, gone = [], cfs = [];
        if (kept.length) cfs.push([field, keys.split(',').map(function (k) { return trim(k); }).filter(Boolean).concat(kept).join(', ')]);
        if (set.cf) Object.keys(set.cf).forEach(function (c) { cfs.push([c, set.cf[c]]); });
        cfs.forEach(function (x) {
          part[x[0]] = x[1];
          if (hasOwn(cf, x[0])) was2[x[0]] = cf[x[0]]; else gone.push(x[0]);
        });
        if (Object.keys(part).length) {
          input.custom_fields = { partial: part };
          back.custom_fields = {};
          if (Object.keys(was2).length) back.custom_fields.partial = was2;
          if (gone.length) back.custom_fields.remove = gone;
        }
        return gqlRequest('mutation THMRename($input: TagUpdateInput!) { tagUpdate(input: $input) { id } }', { input: input })
          .then(function () {
            written++;
            // The new name taken, the old one free, for the next tag's check in this Apply.
            if (input.name) {
              delete self.ix.byLower[now.name.toLowerCase()];
              self.ix.byLower[l] = { id: id, name: to };
              renames.push({ id: id, from: now.name, to: to });
            }
            // The aliases taken off free too, for the same check (review 2026-11-02: a later rename to one was skipped).
            if (input.aliases) aliasesWas.forEach(function (al) {
              var k = String(al).toLowerCase(), held = self.ix.byAlias[k];
              if (aliasesTo.indexOf(al) === -1 && held && String(held.id) === id) delete self.ix.byAlias[k];
            });
            // The stash-ids handed are the list read, so Undo History records them (`stashIds`).
            pass.add('tags', id, now.name, input, back, { stashIds: true });
            // Settled: the lines ticked, and every line of a rule the tag is now kept out of - a Name Clash line once
            // every tag of it is written (`landed`): a clash with another tag is still listed.
            fs.forEach(function (x) { if (x.line) landed(x); });
            self.found.forEach(function (f) {
              if (f.sides || (fs.indexOf(f) === -1 && !(f.tag && String(f.tag.id) === id && kept.indexOf(f.rule) !== -1))) return;
              settle(f);
            });
            var said = [];
            if (input.description != null) said.push('description ' + (desc ? 'now "' + (desc.length > 60 ? desc.slice(0, 60) + '…' : desc) + '"' : 'emptied'));
            if (input.ignore_auto_tag != null || input.stash_ids || set.cf) said.push(setWords(set));
            if (input.aliases) said.push('alias' + (aliasesWas.length - aliasesTo.length > 1 ? 'es ' : ' ') + aliasesWas.filter(function (a) {
              return aliasesTo.indexOf(a) === -1; }).map(function (a) { return '"' + a + '"'; }).join(', ') + ' taken off');
            if (kept.length) said.push(kept.join(', ') + ' added to "' + field + '" - never listed under ' + (kept.length > 1 ? 'those rules' : 'that rule') + ' again');
            self.msg(input.name ? 'RENAME' : 'CHANGE', label + (input.name ? ' → "' + to + '"' : '') + (said.length ? (input.name ? '; ' : ': ') + said.join('; ') : ''));
          }, function (e) {
            failed++;
            self.msg('ERROR', label + ' could not be ' + (input.name ? 'renamed' : 'changed') + ': ' + (e && e.message ? e.message : String(e)));
          });
      }, function (e) {
        failed++;
        self.msg('ERROR', label + ' could not be read again, so it was not changed: ' + (e && e.message ? e.message : String(e)));
      }).then(function () { self.sync(); next(); }, function (e) {
        self.msg('ERROR', 'A rename went wrong after its write: ' + (e && e.message ? e.message : String(e)));
        next();
      });
    }
    Promise.resolve().then(function () {
      lease.renew();
      next();
    });
  };

  // The renames of an Apply, handed to ᝯㄝₓ Entity Name Maintainer once the lease is released - its own watch stands down
  // while another plugin holds one - so it offers to update mentions of each old name: one dialog listing every mention, none if nothing mentions one.
  Run.prototype.handRenames = function (list) {
    if (!list.length) return;
    var api = (coop().api || {}).EntityNameMaintainer;
    if (!api || typeof api.renamed !== 'function') {
      this.msg('INFO', plural(list.length, 'rename') + ' not handed over: ᝯㄝₓ Entity Name Maintainer is not on this page, so mentions of ' +
        'the old names elsewhere are left as they are.');
      return;
    }
    var n = 0;
    try { n = api.renamed({ type: 'tag', owner: PLUGIN_SHORT_NAME, renames: list }); } catch (e) {
      this.msg('ERROR', 'The renames could not be handed to ᝯㄝₓ Entity Name Maintainer: ' + (e && e.message ? e.message : String(e)));
      return;
    }
    if (typeof n === 'number' && n) {
      this.msg('INFO', plural(n, 'rename') + ' handed to ᝯㄝₓ Entity Name Maintainer, which offers to update mentions of the old ' +
        (n === 1 ? 'name' : 'names') + ' - one dialog listing every mention, none if nothing mentions ' + (n === 1 ? 'it' : 'them') + '.');
    }
  };

  // Whether `key` of plugin `pid` names tags, by its own declaration; one that throws is taken to name none.
  function declaresTag(pid, key, stored) {
    var spec = C.tagSettingsOf(pid);
    try { return !!(spec && spec.names(key, stored || {})); } catch (e) {
      console.warn('[thm] ' + pid + '\'s declaration of its tag settings failed, so its settings are left alone: ' + (e && e.message ? e.message : e));
      return false;
    }
  }
  // A declared setting's value with renamed tags replaced: by the plugin's own `follow` where it has one, else as names
  // between commas, new lines, = and |. One that throws keeps its value.
  function settingRenamed(pid, key, v, map) {
    var spec = C.tagSettingsOf(pid);
    // A `follow` answering null leaves the key to the plain rule.
    try { var out = spec && typeof spec.follow === 'function' ? spec.follow(key, v, map) : null; return out == null ? renamedIn(v, map) : String(out); } catch (e) {
      console.warn('[thm] ' + pid + '\'s ' + key + ' could not follow the rename: ' + (e && e.message ? e.message : e));
      return v;
    }
  }
  function renamedIn(v, map) {
    return String(v).split(/([,\n=|])/).map(function (part, i) {
      if (i % 2) return part;
      var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(part), k = m[2].toLowerCase();
      return m[2] && hasOwn(map, k) ? m[1] + map[k] + m[3] : part;
    }).join('');
  }
  // **The settings naming a renamed tag follow it** (the user, 2026-10-18): every ᝯㄝₓ plugin's stored settings read
  // fresh, a value - or a part of one between , | = or a line break, spaces kept - that is an old name, in any case,
  // becomes the new one; this plugin's own defaults too, written where they were never stored. Each plugin's map is
  // written whole (Core's `writePluginSettings`, under an operation Core leaves to the writer to record:
  // `…Journaled`), and recorded here, key by key, in this Apply's run - so Undo puts the settings back with the names.
  // A write that fails says which names that plugin still holds.
  Run.prototype.followSettings = function (renames, pass) {
    var self = this;
    if (!renames.length) return Promise.resolve();
    var map = {};
    renames.forEach(function (r) { map[String(r.from).toLowerCase()] = r.to; });
    return loadSettings(true, true).then(function (S) {
      var jobs = [];
      Object.keys(S.plugins).forEach(function (pid) {
        var raw = S.plugins[pid] || {}, values = {}, k;
        for (k in raw) if (hasOwn(raw, k) && typeof raw[k] === 'string') values[k] = raw[k];
        // Ours: the defaults in force, never stored, count as much as what is.
        if (pid === PLUGIN_ID) for (k in S.st) if (hasOwn(S.st, k) && typeof S.st[k] === 'string' && !hasOwn(values, k)) values[k] = S.st[k];
        var patch = {}, entries = [];
        // A ᝯㄝₓ plugin not running here and unknown to Core's table declares nothing: said, with the settings a rename would
        // have touched, rather than passed over (review 2026-11-03).
        if (!C.tagSettingsOf(pid) && pid !== PLUGIN_ID && pid !== 'GTTxCore' && !C.pluginRunning(pid)) {
          var stale = Object.keys(values).filter(function (key) { return renamedIn(values[key], map) !== values[key]; });
          if (stale.length) self.msg('WARN', pid + ' is not running on this page, so its settings were not followed: ' + stale.join(', ') +
            ' may still name the old ' + (renames.length === 1 ? 'name' : 'names') + ' - check them on its settings.');
          return;
        }
        Object.keys(values).forEach(function (key) {
          // Only a setting its plugin declares as naming tags (review 2026-11-02 #57): words, terms and text are left alone.
          if (!declaresTag(pid, key, pid === PLUGIN_ID ? S.st : raw)) return;
          var now = settingRenamed(pid, key, values[key], map);
          if (now === values[key]) return;
          patch[key] = now;
          entries.push({ type: 'settings', id: pid, name: pid, field: 'settings.' + key, before: hasOwn(raw, key) ? raw[key] : undefined, after: now });
        });
        if (entries.length) jobs.push({ pid: pid, patch: patch, entries: entries });
      });
      return jobs.reduce(function (pr, j) {
        return pr.then(function () {
          return C.writePluginSettings(j.pid, j.patch, 'THMRenamesJournaled').then(function () {
            pass.entries(j.entries);
            self.msg('INFO', j.pid + '\'s settings follow the rename: ' + Object.keys(j.patch).join(', ') + '.');
          }, function (e) {
            self.msg('ERROR', j.pid + '\'s settings could not follow the rename (' + (e && e.message ? e.message : String(e)) + '): ' +
              Object.keys(j.patch).join(', ') + ' still name the old ' + (renames.length === 1 ? 'name' : 'names') + ' - change them on its settings.');
          });
        });
      }, Promise.resolve());
    }, function (e) {
      self.msg('ERROR', 'The settings could not be read to follow the renames (' + (e && e.message ? e.message : String(e)) + '): any naming an old name ' +
        'still does.');
    });
  };

  // Every run this dialog recorded, newest first, through Undo History's own undo.
  Run.prototype.undo = function () {
    if (this.undoBtn.disabled || !this.runs.length) return;
    var self = this, runs = this.runs.slice().reverse();
    this.runs = [];
    this.disarm();
    this.state = 'undoing';
    this.sync();
    this.msg('INFO', 'Undoing ' + plural(runs.length, 'run') + ' of this dialog from Undo History.');
    var made = 0, failed = 0, left = 0, J = coop().journal;
    var WHO = { tags: 'Tag', scenes: 'Scene', images: 'Image', galleries: 'Gallery', performers: 'Performer', groups: 'Group', studios: 'Studio',
      markers: 'Marker' };
    // A plugin's settings by its name alone: its id is no local id to bracket.
    var who = function (type, id, name) {
      return type === 'settings' ? 'Settings of ' + (name || id) + ': ' : WHO[type] ? WHO[type] + ' "' + (name || '') + '" [' + id + ']: ' : '';
    };
    runs.reduce(function (p, id) {
      return p.then(function () {
        return J.entries(id).then(J.plan).then(function (plan) {
          plan.items.forEach(function (it) {
            if (it.status === 'ok') return;
            left++;
            self.msg('SKIP', who(it.entry.type, it.entry.eid, it.entry.name) + 'not undone - ' + it.reason + '.');
          });
          return J.undo(plan, function (kind, text, w) { self.msg(kind, (w ? who(w.type, w.id, w.name) : '') + text); }, {});
        }).then(function (res) {
          made += (res && res.written) || 0;
          failed += (res && res.failed) || 0;
          // Part of it failed: kept, so Undo here tries again what is not undone yet.
          if (res && res.failed) self.runs.unshift(id);
        }, function (e) {
          failed++;
          self.runs.unshift(id);
          self.msg('ERROR', 'An undo failed: ' + (e && e.message ? e.message : String(e)));
        });
      });
    }, Promise.resolve()).then(function () {
      self.state = 'listing';
      self.msg('INFO', 'Undo finished: ' + plural(made, 'change') + ' put back' + (left ? ', ' + left + ' not undone' : '') +
        (failed ? ', ' + plural(failed, 'failure') : '') + '. Rescan to list what breaks the rules now.');
      self.progressEl.textContent = 'Undone: ' + plural(made, 'change') + ' put back' +
        (left ? '; ' + left + ' not undone, the log says why' : '') + '.';
      self.sync();
    });
  };

  // The exceptions field described in Custom Fields Bulk Editor's description store, as the siblings'
  // are: only where none is yet, and a failure says nothing.
  var FIELD_DESCRIPTION = 'Rule keys, separated by commas, that ' + PLUGIN_NAME + ' (THM) never lists this tag under - a ' +
    'convention this tag breaks on purpose: ParentMark, ChildMark, MarkOrder, PersonalMark, StashIdPersonal, ' +
    'NamespaceAutoTag, NoParent, NameClash, StripFanMarks, StripMarker, StripPersonal. On a scene, image, gallery, performer, studio ' +
    'or group: what it may carry anyway - a mutually exclusive pair, as Mutex: and the two tag ids (Mutex:51+52), a namespace, as ' +
    'NamespaceUsed: and its id (NamespaceUsed:29), a Do Not Use tag, as DoNotUse: and its id (DoNotUse:31).\n\n' +
    'Read by THM, and written by the boxes on its dialog\'s lines - Keep This Name, Allow Clash, Allow Together, Allow Its Use and the like.';
  var NAMESPACE_DESCRIPTION = 'Set (true) on a namespace tag, read by ' + PLUGIN_NAME + ' (THM): the tag is a namespace whether or not ' +
    'its name holds the namespace mark, which THM draws from this, the tag\'s depth in the tree a superscript after it - 0 for a tag ' +
    'with no parent. Written by its Namespace Not Recorded fix.';
  var MUTEX_DESCRIPTION = 'Set (true) on a namespace tag whose children are mutually exclusive - no scene, image, gallery or performer ' +
    'carries two of them - read by ' + PLUGIN_NAME + ' (THM), which draws the mark from it. Written by its Mutually Exclusive Not ' +
    'Recorded fix.';
  Run.prototype.describeField = function () {
    var self = this, api = (coop().api || {})[CFBE_ID], name = this.st.a8ExceptionsField;
    // The two record fields, locked and described once like the exceptions field, quietly.
    if (api) [[this.st.a10NamespaceField, NAMESPACE_DESCRIPTION], [this.st.a11MutexField, MUTEX_DESCRIPTION]].forEach(function (x) {
      if (!x[0]) return;
      if (typeof api.lockOnce === 'function') api.lockOnce(x[0]).then(null, function () {});
      if (typeof api.describeField === 'function') api.describeField(x[0], x[1]).then(null, function () {});
    });
    if (!name || !api) return;
    // Locked once in its Locked Custom Fields where this plugin is installed - it is not shipped to everyone, so
    // that plugin's defaults never name the field: no bulk edit takes an exception off.
    if (typeof api.lockOnce === 'function') {
      api.lockOnce(name).then(function (wrote) {
        if (wrote && self.alive) {
          self.msg('INFO', '"' + name + '" is locked in ' + CFBE_NAME + '\'s Locked Custom Fields, once: no bulk edit takes an ' +
            'exception off. Take it off that list to unlock it; it is not added again.');
        }
      }, function () {});
    }
    if (typeof api.describeField !== 'function') return;
    api.describeField(name, FIELD_DESCRIPTION).then(function (outcome) {
      if (!self.alive) return;
      if (outcome === 'added') self.msg('INFO', 'Described the custom field "' + name + '" in ' + CFBE_NAME + '\'s description store.');
      else if (outcome === 'queued') {
        self.msg('INFO', 'A description of the custom field "' + name + '" is waiting for ' + CFBE_NAME + '\'s description ' +
          'store: open its "Manage Custom Field Descriptions and Locks..." and press Apply to file it.');
      }
    }, function () {});
  };

  // A log line: each entity it names as `Tag "name" [id]` - Scene, Image, Gallery, Performer, Studio, Group too - linked
  // with its hover card, the words as they are (Copy Log reads `logText`).
  var LOG_NAMED = /\b(Tag|Scene|Image|Gallery|Performer|Studio|Group) "(.*?)" \[(\d+)\]/g;
  var LOG_TYPES = { Tag: 'tags', Scene: 'scenes', Image: 'images', Gallery: 'galleries', Performer: 'performers', Studio: 'studios', Group: 'groups' };
  Run.prototype.msg = function (kind, message) {
    var line = el('div', 'thm-line thm-' + kind), text = String(message), at = 0, m;
    line.appendChild(document.createTextNode('[' + kind + '] '));
    LOG_NAMED.lastIndex = 0;
    while ((m = LOG_NAMED.exec(text))) {
      var a = el('a', 'thm-ent', m[2]), type = LOG_TYPES[m[1]];
      a.href = '/' + type + '/' + m[3];
      a.target = linkTarget();
      a.rel = 'noopener noreferrer';
      entityTip(a, type, m[3]);
      line.appendChild(document.createTextNode(text.slice(at, m.index) + m[1] + ' "'));
      line.appendChild(a);
      line.appendChild(document.createTextNode('"' + idTag(m[3], m[2])));
      at = m.index + m[0].length;
    }
    line.appendChild(document.createTextNode(text.slice(at)));
    idMarks(line);
    this.logText.push('[' + kind + '] ' + message);
    this.logDropped += keepLog(this.logText);
    var list = this.listEl;
    this.later(function () { list.appendChild(line); }, true);
    return line;
  };

  // **Changes to the list, a batch every `BATCH_MS`** - a line added to the log, a written line dimmed and flashed: each
  // one lays the whole grid of findings out again, and one at a time over an Apply of a thousand tags that was most of
  // its time (the user, 2026-10-18: 911 renames, slow). `scroll`: to the end once the batch is in.
  Run.prototype.later = function (fn, scroll) {
    var self = this;
    (this._batch = this._batch || []).push(fn);
    if (scroll) this._batchScroll = true;
    if (this._batchT) return;
    this._batchT = setTimeout(function () {
      self._batchT = null;
      self._batch.splice(0).forEach(function (f) { f(); });
      if (self._batchScroll) { self._batchScroll = false; self.listEl.scrollTop = self.listEl.scrollHeight; }
    }, BATCH_MS);
  };
  // The changes waiting, made now: before the list is cleared or drawn, so none lands among the wrong lines.
  Run.prototype.flushLater = function () {
    if (!this._batchT) return;
    clearTimeout(this._batchT);
    this._batchT = null;
    this._batch.splice(0).forEach(function (f) { f(); });
  };
  // A line written or left alone for good: dimmed, and flashed - with the next batch.
  Run.prototype.dimLine = function (row) {
    this.later(function () { row.style.opacity = '0.6'; C.updated(row); });
  };

  Run.prototype.logLines = function () {
    var lines = [this.progressEl.textContent, ''], last = null;
    this.found.forEach(function (f) {
      if (f.rule !== last) { last = f.rule; lines.push(RULE_BY[f.rule].label); }
      lines.push('  ' + (f.done ? '[done] ' : f.box ? (f.box.checked ? '[x] ' : '[ ] ') : '') + (f.tag ? (f.tag.gone ? f.tag.name + ' ' : '"' + f.tag.name + '" [' + f.tag.id + '] ') : '') +
        f.text + (f.to ? ' -> "' + f.to + '"' : '') + (f.desc != null ? ' -> description "' + f.desc + '"' : '') + (f.set ? ' -> ' + setWords(f.set) : '') + (f.create ? ' -> create "' + f.create.name + '"' + (f.region ? ' at the top level' : ' under "' + f.create.parent + '"') : '') + (f.ent ? ' - ' + f.ent.T.label + ' "' + f.ent.name + '" [' + f.ent.id + ']' + (f.pick && f.pick.value ? ' -> "' + pickedTag(f).name + '"' : '') : ''));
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
    this.disarm();
    C.unwireEscape(this);
    if (this.backdrop && this.backdrop.parentNode) this.backdrop.parentNode.removeChild(this.backdrop);
    _active = null;
  };

  // ── The settings page ─────────────────────────────────────────────────────
  //
  // The siblings' description treatment and stale-script banner from Core's `settingsPage`, and five
  // rows of its own, each Core's `settingsDialog`.
  var PAGE = C.settingsPage({
    id: PLUGIN_ID, name: PLUGIN_NAME, shortName: PLUGIN_SHORT_NAME, version: PLUGIN_VERSION,
    prefix: 'thm', keys: [], tasks: TASKS,
    readmeUrl: README_URL, readmeLabel: 'GTTx-TagHarmonizer/README.md', injectStyle: injectStyle,
  });

  // A mark's box, its side and its position on that side (the user, 2026-10-19). Moving one renumbers the rest of
  // its side 1 to N, the one moved taking the number picked; a mark leaving a side closes the gap behind it.
  var MARK_BASES = ['a1Important', 'a5Namespace', 'a7Mutex', 'a2Parent', 'a3Child', 'a4Personal', 'a9DoNotUse'];
  var SIDES = [['prefix', 'Prefix'], ['postfix', 'Postfix'], ['keep', 'Keep In Name']];
  var POSITIONS = MARK_BASES.map(function (b, i) { return [String(i + 1), String(i + 1)]; });
  function renumber(boxes, key) {
    var moved = key.replace(/(Side|Pos)$/, '');
    ['prefix', 'postfix'].forEach(function (side) {
      var on = MARK_BASES.filter(function (b) { return boxes[b + 'Side'] && boxes[b + 'Side'].value === side; });
      var rest = on.filter(function (b) { return b !== moved; }).sort(function (x, y) { return Number(boxes[x + 'Pos'].value) - Number(boxes[y + 'Pos'].value); });
      if (on.length !== rest.length) rest.splice(Math.min(Math.max(Number(boxes[moved + 'Pos'].value) - 1, 0), rest.length), 0, moved);
      rest.forEach(function (b, i) { boxes[b + 'Pos'].value = String(i + 1); });
    });
  }
  function markFields(base, label, short, what) {
    return [textField(markKey(base), label, '# ' + label + '\n' + what + ' Its side and position are on the line below: they place the drawn marks, and **Mark ' +
      'Order** moves a name\'s marks into them. Any side and position is read as the mark.'),
      { key: base + 'Side', label: short + ': Side', warn: 'semi', half: true, choices: SIDES, change: renumber,
        tip: '# ' + short + ': Side\nWhere the ' + label + ' goes:\nPrefix :: before the name\nPostfix :: after it\nKeep In Name :: wherever the name has it - ' +
          '**Mark Order** never moves it, and drawn, it comes last' },
      { key: base + 'Pos', label: short + ': Position', warn: 'semi', half: true, number: true, choices: POSITIONS, change: renumber,
        inactive: function (boxes) { return boxes[base + 'Side'].value === 'keep'; },
        tip: '# ' + short + ': Position\nIts place among the marks of its side, read left to right:\nprefix `1` :: opens the name\n' +
          'postfix `1` :: comes right after it\n\nPicking a number moves the others of that side to make room. Not used while it is ' +
          '**Keep In Name**.' }];
  }
  function textField(key, label, tip) { return { key: key, label: label, warn: 'semi', text: true, tip: tip }; }
  var MARK_FIELDS = [
    C.fieldHeading('Marks', 'The characters a tag name carries for what it is.'),
    markFields('a1Important', 'Important Tag Mark', 'Important', 'An important tag\'s mark - always shown, never pruned, high in order.'),
    markFields('a5Namespace', 'Namespace Tag Mark', 'Namespace', 'A namespace tag\'s mark: a grouping, never assigned to anything.'),
    markFields('a7Mutex', 'Mutually Exclusive Tag Parent Mark', 'Mutually Exclusive', 'In a namespace\'s name: its children are mutually ' +
      'exclusive - no scene, image, gallery or performer carries two of them, or their descendants.'),
    markFields('a2Parent', 'Multi-Parent Tags Mark', 'Multi-Parent', 'The mark of a tag with more than one parent.'),
    markFields('a3Child', 'Multi Sub-Tags Mark', 'Multi Sub-Tags', 'The mark of a tag with more than one sub-tag.'),
    markFields('a4Personal', 'Personal Tag Mark', 'Personal', 'The mark of a personal tag - one with no stash-box id - where it applies.'),
    markFields('a9DoNotUse', 'Do Not Use Tag Mark', 'Do Not Use', 'The mark of a tag not to be put on anything, or only for a while.'),
    { key: 'a6PersonalMarker', label: 'Personal Tag Description Marker', warn: 'semi', text: true, keepSpaces: true,
      tip: '# Personal Tag Description Marker\nWhat a personal tag\'s description opens with, its space included: what is typed is what is drawn, nothing added.\n\nA ' +
        'description holding the words without the space still opens with it.' },
    C.fieldHeading('Synthetic Marks', 'The marks drawn from the tag itself rather than stored in its name.'),
    { key: 'e1SyntheticMarks', label: 'Show Synthetic Marks', warn: 'semi',
      tip: '# Show Synthetic Marks\nOn: the parent and child marks, the personal mark and the personal description marker, where a tag ' +
        'calls for them and its stored name or description lacks them, are drawn dimmed on tag cards and on the tag\'s page.\n\n' +
        'Tag cards :: the Tags page and the hover card of every tag pill\n' +
        'Calls for them :: two or more parents, two or more children, no stash-box id\n\n' +
        'The **Strip** rules take the stored ones off.\n\nOff: only what is stored shows, wherever the three switches below say.' },
    { key: 'e3MarksPills', label: 'Marks on Tag Pills', warn: 'semi',
      tip: '# Marks on Tag Pills ((off by default))\nOn: the marks are drawn on the tag pills of scenes, images, galleries, performers, ' +
        'studios and groups too.\n\nNever on the Tags pages, where a tag\'s own page marks its parent tags and sub-tags whatever this says.' },
    { key: 'e4MarksPickers', label: 'Marks in Tag Pickers', warn: 'semi',
      tip: '# Marks in Tag Pickers ((on by default))\nOn: the marks are drawn in the list of a tag picker and on the tags it has chosen - ' +
        'an edit form, **Bulk Edit**, the **Tagger**.\n\n!! A drawn mark is not searched: typing it finds only the tags whose name holds it.' },
    { key: 'e5MarksFilters', label: 'Marks in Tag Filters', warn: 'semi',
      tip: '# Marks in Tag Filters ((on by default))\nOn: the marks are drawn in a list\'s tag filters - the tag sections of the sidebar, ' +
        'and the tag picker of **Edit Filter**.\n\nThe chips over a list are one sentence each and are left as they are.' },
    C.fieldHeading('Pulldowns', 'The tags offered when adding one to something else.'),
    { key: 'e2HideNamespaces', label: 'Hide Namespaces in Tag Pulldowns', warn: 'semi',
      tip: '# Hide Namespaces in Tag Pulldowns ((on by default))\nOn: a namespace - a tag whose name holds the namespace mark at either end, or whose Namespace custom field is set - ' +
        'is left out of the tags a tag pulldown offers while adding tags to a scene, image, gallery, performer, studio or group.\n\n' +
        '## Never\n- on a tag\'s own pages, where a namespace is picked as a parent\n- nor in a list\'s filter, where it picks its ' +
        'sub-tags\nA namespace already on something stays on it and shows.\n\nOff: Stash\'s pulldowns as they are.' },
    C.fieldHeading('Exceptions', 'Where a tag says which rules it breaks on purpose.'),
    { key: 'a8ExceptionsField', label: 'Exceptions Custom Field', warn: 'semi', text: true, wide: true, cf: true,
      mark: function (v) { return v ? C.cfTipMark(v) : null; },
      tip: '# Exceptions Custom Field\nRule keys, separated by commas, in this custom field on a tag keep it out of those rules.\n\n' +
        'The button on a line of the dialog - **Keep This Name**, **Allow Clash** and the like - adds one. Empty, no tag is kept out.' },
    { key: 'a10NamespaceField', label: 'Namespace Custom Field', warn: 'semi', text: true, wide: true, cf: true,
      mark: function (v) { return v ? C.cfTipMark(v) : null; },
      tip: '# Namespace Custom Field\nSet (`true`) on a namespace in this custom field: the tag is a namespace whether or not its name ' +
        'holds the mark, which is drawn from it, the tag\'s depth in the tree a superscript (ꗈ⁰ for a tag with no parent).\n\n' +
        '**Namespace Not Recorded** :: sets it\n**Strip Namespace Mark from Name** :: then takes the marks off the name\n\n' +
        'Empty, only the name says.' },
    { key: 'a11MutexField', label: 'Mutually Exclusive Custom Field', warn: 'semi', text: true, wide: true, cf: true,
      mark: function (v) { return v ? C.cfTipMark(v) : null; },
      tip: '# Mutually Exclusive Custom Field\nSet (`true`) on a namespace whose children exclude each other: a set whether or not its ' +
        'name holds the mark, which is drawn from it.\n\n**Mutually Exclusive Not Recorded** :: sets it\n' +
        '**Strip Mutually Exclusive Mark from Name** :: then takes the mark off the name\n\nEmpty, only the name says.' },
  ];
  MARK_FIELDS = [].concat.apply([], MARK_FIELDS);   // a mark's three fields in a row

  // Normalize Parent Tags' Never Remove Tags Whose Name Contains, beside the Important Tag Mark: where it is installed,
  // does not follow the mark and holds something else, a one-time copy each way, both red (the user, 2026-10-20).
  var NPT_ID = 'NormalizeParentTags', NPT_KEY = 'c3ExcludeRemoveTagNameContains', NPT_NAME = 'Normalize Parent Tags';
  var _npt = null;   // its stored settings, read as a dialog here opens
  var _copying = false, _copyFailed = '';
  var _redraw = null;   // the open dialog's, for a copy finishing after the one that started it closed
  function nptButtons(box, boxes, draw) {
    _redraw = draw || _redraw;
    if (!_npt || !coop().api[NPT_ID]) return [];
    var im = trim(box.value), own = C.splitTerms(_npt[NPT_KEY], trim(_npt.c4TagNameSeparator || ''));
    if (truthy(_npt.c8FollowImportantMark) || (own.length === 1 && own[0] === im)) return [];
    var theirs = NPT_NAME + '\'s Never Remove Tags Whose Name Contains';
    return [
      { label: 'Copy the Mark to ' + NPT_NAME, danger: true, disabled: !im || _copying,
        title: im ? '# Write "' + C.tipEsc(im) + '" into **' + theirs + '** now, in place of ' + (own.length ? '"' + own.map(C.tipEsc).join('", "') + '"' : 'nothing') +
          (_copyFailed ? '\n!! The last copy failed: ' + C.tipEsc(_copyFailed) : '') + '\n---\nUndo History records it when **Record Settings Changes** is on.'
          : (_copyFailed ? 'The last copy failed: ' + _copyFailed + '\n\n' : '') + 'The box is empty: there is no mark to copy.',
        click: function (redraw) { _copying = true; redraw(); copyToNpt(im).then(function () { _copying = false; (_redraw || redraw)(); }); } },
      { label: 'Copy from ' + NPT_NAME, danger: true, disabled: own.length !== 1,
        title: own.length === 1 ? '# Put "' + C.tipEsc(own[0]) + '", **' + theirs + '**, in this box\n---\nNothing is written until you press **Save**.'
          : '# **' + theirs + '**' + (own.length ? ' holds ' + own.length + ' words, and the mark is one' : ' is empty') + '\nNothing to copy.',
        click: function (redraw) { box.value = own[0]; redraw(); } }];
  }
  // Written into the map as it is now (`writePluginSettings` reads it first), not the dialog's copy.
  function copyToNpt(im) {
    var patch = {};
    patch[NPT_KEY] = im;
    // Recorded as any settings save is, where Record Settings Changes is on.
    return C.writePluginSettings(NPT_ID, patch, 'THMCopyMark').then(function () { _npt[NPT_KEY] = im; _copyFailed = ''; }, function (e) {
      // The buttons stay, the two still differing, and the button's tooltip says why.
      _copyFailed = e && e.message ? e.message : String(e);
      console.warn('[' + PLUGIN_ID + '] The Important Tag Mark could not be copied to ' + NPT_NAME + ': ' + (e && e.message ? e.message : String(e)));
    });
  }
  MARK_FIELDS.forEach(function (f) { if (f.key === 'a1ImportantMark') f.buttons = nptButtons; });
  var RULE_FIELDS = [C.fieldHeading('Rules', 'Which rules the dialog checks.', {
    onTip: 'Check every rule.', offTip: 'Check no rule.' })].concat(RULES.map(function (R) {
    return { key: R.key, label: R.label, warn: 'semi', tip: ruleTip(R).replace('\n', '\nOn: ') + '\n\n' +
      (R.fix ? 'A clear-cut fix is offered. ' : '') + 'Off: never checked.' };
  }));
  // A set row's mark: a 🔗 per name, to the tag the row resolves it to (Core's link and hover card), or Core's ? for a
  // name no tag has. Every tag's names read once a minute at most, as the rows match them.
  var _rowTags = { at: 0, p: null };
  function rowTagsRead() {
    if (!_rowTags.p || Date.now() - _rowTags.at > SYN_TTL_MS) {
      _rowTags.at = Date.now();
      _rowTags.p = gqlRequest('query THMRowTags { findTags(filter: { per_page: -1 }) { tags { id name aliases } } }', null).then(function (d) {
        var tags = (((d || {}).findTags) || {}).tags || [];
        return nameLookup(tags, marksOf(storedSettings()), tagIndex(tags));
      }, function (e) { _rowTags.p = null; throw e; });
    }
    return _rowTags.p;
  }
  function rowMark(v) {
    var names = String(v || '').split('|').map(function (x) { return trim(x); }).filter(Boolean);
    if (!names.length) return null;
    return rowTagsRead().then(function (find) {
      return Promise.all(names.map(function (x) { var t = find(x); return C.tagMark(t ? t.name : x); }));
    }).then(function (nodes) {
      var out = el('span', 'thm-rowmarks');
      nodes.forEach(function (n) { if (n) out.appendChild(n); });
      return out;
    }, function () { return null; });
  }
  var MUTEX_FIELDS = [C.fieldHeading('Sets', 'A namespace, whose children no scene, image, gallery or performer carries two ' +
    'of - one name, every pair of its children checked - or tags separated by |, by name or alias. A namespace holding the ' +
    'mutually exclusive mark is a set already, with no row.')];
  MUTEX_FIELDS.push({ warn: 'semi', list: { keys: MUTEX_KEY, add: '+ New Set', item: function (n) { return 'Set ' + n; },
    addTip: '# Add an empty set at the end\nA namespace, or tags separated by `|`.\n---\nNothing is written until you press **Save**.',
    // Every tag holding the mark, a set each (the user, 2026-10-19) - a namespace holding it is a set already; a row keeps it
    // one whatever the mark becomes.
    fill: { label: 'Add Tags Holding the Mark',
      tip: '# Add a set for every tag whose name holds the Mutually Exclusive Tag Parent Mark\nEach one a row of its own at the end - ' +
        'a tag a row holds already is skipped.\n---\nNothing is written until you press **Save**.',
      values: function () {
        var m = storedSettings().a7MutexMark;
        if (!m) return [];
        return gqlRequest('query THMMutexFill($m: String!) { findTags(filter: { per_page: -1, sort: "name", direction: ASC }, ' +
          'tag_filter: { name: { value: $m, modifier: INCLUDES } }) { tags { name } } }', { m: m }).then(function (d) {
          return (((d || {}).findTags || {}).tags || []).map(function (t) { return t.name; });
        });
      } },
    fields: function (n) {
      return [{ key: mutexKey(n), label: 'Set ' + n, warn: 'semi', text: true, wide: true, tags: '|', mark: rowMark,
        tip: '# Set ' + n + '\nA namespace, whose children are the set, or two or more tags separated by `|`, as `A | B | C`: a scene, ' +
          'image, gallery or performer carrying two of them, or their descendants, is listed.\n\nThe parent and child marks are left ' +
          'out of the match.\n---\nTyping lists the tags holding the name being typed; each name is linked after the box. Empty, the ' +
          'row is off.' }];
    } } });

  var REQUIRED_FIELDS = [C.fieldHeading('Sets', 'Sets a scene, group or gallery must carry a tag of - a namespace, whose children ' +
    'are the set, or tags separated by |, by name or alias - and which of those types each is asked of.')];
  REQUIRED_FIELDS.push({ warn: 'semi', list: { keys: REQUIRED_KEY, add: '+ New Set', item: function (n) { return 'Required Set ' + n; },
    addTip: '# Add an empty set at the end\nA namespace, or tags separated by `|`, then switch on the types it is asked of.\n---\nNothing is ' +
      'written until you press **Save**.',
    fields: function (n) {
      return [{ key: requiredKey(n), label: 'Required Set ' + n, warn: 'semi', text: true, wide: true, tags: '|', mark: rowMark,
        tip: '# Required Set ' + n + '\nA namespace, whose children are the set, or two or more tags separated by `|`: every item of a ' +
          'type switched on below must carry one of them or a descendant of one, or it is listed.\n\nThe parent and child marks are ' +
          'left out of the match.\n---\nTyping lists the tags holding the name being typed; each name is linked after the box. Empty, ' +
          'the row is off.' }]
        .concat(REQUIRED_TYPES.map(function (T) {
          return { key: requiredKey(n, T.key), label: 'Set ' + n + ' on ' + T.key, warn: 'semi', half: true,
            tip: '# Set ' + n + ' on ' + T.key + '\nOn: every ' + T.label + ' must carry a tag of **Required Set ' + n + '**.' };
        }));
    } } });

  var COUNTRY_FIELDS = [
    C.fieldHeading('Country Tags', 'The tag the Missing Country Tag fix creates for a country set on performers that no tag\'s flag ' +
      'names, under the tag of the first region of ᝯㄝₓ Performer Auto-Tag\'s Origin Tags that lists the code.'),
    { key: 'd11CountryNameTemplate', label: 'Name Template', warn: 'semi', text: true, wide: true,
      aside: function (v) { return nameTemplateProblem(v) ? 'No {flag}: no tag would be offered.' : !/\{code\}\{flag\}/.test(String(v || '')) ? 'No {code} right before {flag}: ᝯㄝₓ Performer Auto-Tag\'s scan would note each such tag.' : ''; },
      tip: '# Name Template\nThe new tag\'s name.\n\n`{dot}` :: the dot after 👫🌐 in its region\'s tag\n`{code}` :: the two-letter code\n' +
        '`{flag}` :: its flag\n`{country}` :: its name\n`{demonym}` :: its demonym\n' +
        '`👫🌐{dot}{code}{flag}` names Slovakia `👫🌐⚪SK🇸🇰`.\n' +
        '!! It must hold {flag}: a country\'s tag is found by the flag in its name, here and in ᝯㄝₓ Performer Auto-Tag, which also reads ' +
        '`{code}` right before it. Without `{flag}`, **Missing Country Tag** offers no tag and says why.\n---\n' +
        'The personal mark follows the name while **Strip Personal Mark from Name** is off.' },
    { key: 'd10CountryDescription', label: 'Description Template', warn: 'semi', text: true, wide: true,
      tip: '# Description Template\nThe new tag\'s description: `{demonym}` and `{country}` are replaced by the country\'s.' },
  ];

  // ── Namespaces out of the tag pulldowns ───────────────────────────────────
  //
  // The user, 2026-10-18: a namespace never goes on a scene, image, gallery, performer, studio or group, so the
  // pulldown that adds a tag to one leaves them out (Hide Namespaces in Tag Pulldowns). `FindTagsForSelect` is
  // the request of every tag pulldown, the filters' too, so it is filtered only while a tag pulldown of a form
  // has the focus (`.tag-select`) - not in a list's filter (`.edit-filter-dialog`, `.sidebar`), where a
  // namespace picks its sub-tags, and not on a tag's pages, where it is picked as a parent. Never the request by
  // id (`ids`): that one draws the tags already on the entity, and leaving one out there would take it off on
  // save (Custom Fields Bulk Editor's note on its own filter). Anything unexpected hands Stash's answer on as it is.
  function namespaceFilter(body, path, focus) {
    var req;
    try { req = JSON.parse(body); } catch (e) { return null; }
    if (!req || req.operationName !== 'FindTagsForSelect' || ((req.variables || {}).ids || []).length) return null;
    if (/^\/tags(\/|$)/.test(path || '') || !focus || !focus.closest || !focus.closest('.tag-select') ||
      focus.closest('.edit-filter-dialog, .sidebar')) return null;
    var st = storedSettings(), M = marksOf(st);
    return st.e2HideNamespaces && (M.ns || M.nsField) ? M : null;
  }
  // The tags of an answer less the namespaces, its count less as many; null where none is left out.
  function withoutNamespaces(json, M) {
    var res = ((json || {}).data || {}).findTags, list = res && res.tags;
    if (!list || !list.length) return null;
    var ids = _syn.nsIds || {};
    var kept = list.filter(function (t) { return !isNamespace(t, M) && !ids[String(t.id)]; });
    if (kept.length === list.length) return null;
    res.tags = kept;
    if (typeof res.count === 'number') res.count -= list.length - kept.length;
    return json;
  }
  function hideNamespacesInPulldowns() {
    if (typeof window.fetch !== 'function' || window.fetch._thmNamespaces || typeof Response !== 'function') return;
    var inner = window.fetch;
    var mine = function (url, init) {
      var M = init && typeof init.body === 'string' ? namespaceFilter(init.body, (window.location || {}).pathname, document.activeElement) : null;
      var p = inner.apply(this, arguments);
      if (!M) return p;
      // The tags whose field says namespace, read here whatever Show Synthetic Marks says: the synthetic marks'
      // read is the only other, and only while they are drawn.
      // Waited for only before the first read; a stale list is read again behind the answer, which uses the last one.
      if (M.nsField && _syn.nsIds && Date.now() - _syn.at > SYN_TTL_MS) synRead();
      var ids = M.nsField && !_syn.nsIds ? synRead() : null;
      return Promise.all([p, ids]).then(function (both) {
        var resp = both[0];
        return resp.clone().json().then(function (json) {
          var out = withoutNamespaces(json, M);
          // A real `Response`, because Apollo reads the body through it.
          return out ? new Response(JSON.stringify(out), { status: resp.status, statusText: resp.statusText, headers: resp.headers }) : resp;
        }).then(null, function () { return resp; });
      });
    };
    mine._thmNamespaces = true;
    window.fetch = mine;
  }

  var _stored = null, _storedRead = false;
  function storedSettings() {
    if (!_stored) _stored = settingsOf(null);
    loadSettings(false).then(function (S) {
      // The first real settings: the marks' settings are read again, and the tags too where the defaults read them
      // otherwise - a namespace or mutex field of the user's own (review 2026-10-24).
      if (!_storedRead) {
        _storedRead = true;
        _syn.stAt = 0;
        if (_stored && JSON.stringify(marksOf(_stored)) !== JSON.stringify(marksOf(S.st))) _syn.at = 0;
      }
      _stored = S.st;
    }, function () {});
    return _stored;
  }
  function count(keys, st) { return keys.filter(function (k) { return st[k]; }).length; }
  function dialogRow(key, title, line, fields, summary) {
    return C.settingsDialog({
      id: PLUGIN_ID, shortName: PLUGIN_SHORT_NAME, prefix: 'thm', key: key, title: title, line: line,
      fields: fields, summary: summary, settings: storedSettings,
      load: function () {
        _copyFailed = '';
        return loadSettings(true).then(function (S) {
          _npt = S.plugins[NPT_ID] || {};
          return S.st;
        });
      },
      saved: function (patch) { var c = storedSettings(); for (var k in patch) if (hasOwn(patch, k)) c[k] = patch[k]; },
    });
  }
  var ROWS = [
    dialogRow('marks', 'Marks', 'The characters a tag name carries for what it is, and the custom field naming a tag\'s ' +
      'exceptions. In a dialog.', MARK_FIELDS, function (st) {
      var M = marksOf(st), side = function (sd) {
        return M.list.filter(function (x) { return x.side === sd; }).sort(function (a, b) { return a.pos - b.pos; })
          .map(function (x) { return x.m; }).join(' ') || 'none';
      };
      return ['Prefixes ' + side('prefix') + ', postfixes ' + side('postfix') + ', kept in the name ' + side('keep') +
        '; exceptions in '].concat(st.a8ExceptionsField ? [{ cf: st.a8ExceptionsField, hl: 'semi' }] : ['none'], ['.']);
    }),
    dialogRow('rules', 'Rules', 'Which of the ' + RULES.length + ' rules the dialog checks. In a dialog.', RULE_FIELDS, function (st) {
      return plural(count(RULES.map(function (R) { return R.key; }), st), 'rule') + ' of ' + RULES.length + ' checked.';
    }),
    dialogRow('countries', 'Country Tags', 'The name and description of the country tags the Missing Country Tag fix creates, ' +
      'each under its region\'s tag from ᝯㄝₓ Performer Auto-Tag\'s Origin Tags. In a dialog.', COUNTRY_FIELDS, function (st) {
      return 'Named ' + (trim(st.d11CountryNameTemplate) || '(nothing)') + '; ' +
        (trim(st.d10CountryDescription) ? 'described as "' + trim(st.d10CountryDescription) + '".' : 'no description.');
    }),
    dialogRow('mutex', 'Mutually Exclusive Sets', 'Sets no entity carries two of: a namespace, whose children exclude each ' +
      'other - one name for every pair - or tags separated by |. A namespace holding the mutually exclusive mark is one with no row. ' +
      'In a dialog.', MUTEX_FIELDS, function (st) {
      var keys = [];
      for (var i = 1, last = lastSet(st, MUTEX_KEY); i <= last; i++) keys.push(mutexKey(i));
      return plural(keys.filter(function (k) { return trim(st[k] || ''); }).length, 'set') + ' set here.';
    }),
    dialogRow('required', 'Required Sets', 'Sets every scene, group or gallery must carry a tag of, each type switched on per ' +
      'set. In a dialog.', REQUIRED_FIELDS, function (st) {
      var on = [];
      for (var i = 1, last = lastSet(st, REQUIRED_KEY); i <= last; i++) {
        var types = REQUIRED_TYPES.filter(function (T) { return st[requiredKey(i, T.key)]; }).map(function (T) { return T.key.toLowerCase(); });
        if (trim(st[requiredKey(i)] || '') && types.length) on.push('"' + trim(st[requiredKey(i)]) + '" on ' + types.join(', '));
      }
      return on.length ? on.join('; ') + '.' : 'None asked.';
    }),
  ];

  // A field's default description - and its default lock - is filed as the plugin loads, as a default setting is seeded (the
  // user, 2026-11-23: "This is a default setting", initialized when default settings are), not as a dialog opens: once the
  // settings are read and Custom Fields Bulk Editor answers, once a page load. Quietly: there is no log to say it in.
  var _describeAsked = false, QUIET_RUN = { alive: false, msg: function () {} };
  function describeAtLoad() {
    if (_describeAsked) return;
    var api = (coop().api || {})[CFBE_ID];
    if (!api || typeof api.describeField !== 'function') return;
    _describeAsked = true;
    loadSettings(false).then(function (st) { Run.prototype.describeField.call({ st: st.st, alive: false, msg: QUIET_RUN.msg }); }, function () { _describeAsked = false; });
  }

  function tick() {
    try { describeAtLoad(); } catch (e) { console.error('[thm] describing the custom fields failed', e); }
    try {
      var group = PAGE.group();
      PAGE.decorate(group);
      if (group) ROWS.forEach(function (r) { r.tick(group); });
    } catch (e) { console.error('[thm] settings tick failed', e); }
    try {
      C.paintTaskButtons(PLUGIN_NAME, TASKS, function () { return PLUGIN_BTN_VARIANT; });
    } catch (e) { console.error('[thm] task paint failed', e); }
    scheduleSynthetic();
  }

  if (window.addEventListener) {
    window.addEventListener('load', function () { tick(); });
    window.addEventListener('popstate', function () { setTimeout(tick, 300); });
  }
  C.pageTick(tick);
  tick();
  // The marks on the frame after Stash's page changes, before it is painted unmarked.
  C.pageTick(syntheticNow, { mutations: true, timer: false });
  hideNamespacesInPulldowns();

  coop().api.tagMarks = { version: PLUGIN_VERSION, decorate: decorate, text: decoratedText, textIn: decoratedTextIn, quoted: decoratedQuoted, warm: warmMarks, refresh: refreshMarks, neverCarried: neverCarriedTest };
  window.__GTTx__.thm = {
    entityOf: entityOf, typedEnt: typedEnt,
    findings: findings,
    rowMark: rowMark,
    missingCountries: missingCountries,
    flagFiles: flagFiles,
    PAT_REGIONS: PAT_REGIONS,
    clashKey: clashKey,
    COUNTRIES: COUNTRIES,
    mutexPairs: mutexPairs,
    tagIndex: tagIndex,
    runsOf: runsOf,
    placeMarks: placeMarks,
    synSides: synSides,
    depths: depths,
    renumber: renumber,
    FIXES: FIXES,
    DESC_FIXES: DESC_FIXES,
    stripTail: stripTail,
    synMarks: synMarks,
    synHead: synHead,
    synthetic: synthetic,
    synState: _syn, requiredSets: requiredSets, renamedIn: renamedIn, namespaceFilter: namespaceFilter, withoutNamespaces: withoutNamespaces, setWords: setWords,
    marksOf: marksOf,
    settingsOf: settingsOf,
    DEFAULTS: DEFAULTS,
    open: startRun,
    dialog: function () { return _active; },
    rows: ROWS,
  };
}());
