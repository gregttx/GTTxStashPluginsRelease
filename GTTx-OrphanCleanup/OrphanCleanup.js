// Orphan Cleanup
//
// Requires Stash 0.31.0 or newer.
//
// Finds the tags, performers, studios and groups nothing uses - every count Stash keeps for them
// at 0 - and deletes the ones ticked, each delete recorded in ᝯㄝₓ Core's Undo History under this
// plugin's name. Stash's own lists sort by scene count one type at a time; this is the four at once.
//
// The rules - what counts as use, what is never listed - are in AGENTS.md next to this file, and
// the argument for them in NOTES.md.
(function gttxStart(gttxNamed) {
  'use strict';

  // ── The shared blocks, from ᝯㄝₓ Core ─────────────────────────────────────
  var C = (window.__GTTx__ || {}).core;
  // The Core floor, ᝯㄝₓ Core 6.61.6 or newer, told by the newest export it binds (`pressTwice`, a button that asks twice).
  // Below it nothing else in this file can run, and no shared code is left to say so.
  if (!C || typeof C.pressTwice !== 'function') {
    var NAME = 'ᝯㄝₓ Orphan Cleanup', NO_CORE = NAME + ' cannot start: it needs ᝯㄝₓ Core 6.61.6 or newer, installed and '
      + 'enabled. Install or update it from the same source and reload the page.';
    if (window.console && console.error) console.error('[oc] ' + NO_CORE);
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
  // The custom fields' names are settings (ᝯㄝₓ Core's Custom Field Names): this plugin starts once Core has read them and
  // keeps them for the page - Core says so across the page where one changes, until it is reloaded.
  var NAMES = C.fieldNamesNow();
  if (!NAMES) { if (!gttxNamed) C.whenFieldNames(function () { gttxStart(true); }); return; }
  // Shared with every ᝯㄝₓ plugin, from Core.
  var trim = C.trim, truthy = C.truthy, button = C.button, foldable = C.foldable;
  var tagQuoted = C.tagQuoted;
  var coop = C.coop, plural = C.plural, linkTarget = C.linkTarget, copyToClipboard = C.copyToClipboard,
    saveLogFile = C.saveLogFile, keepLog = C.keepLog, droppedLine = C.droppedLine, holdWidth = C.holdWidth,
    entityTip = C.entityTip, staleReloadButton = C.staleReloadButton, gqlRequest = C.gqlRequest, el = C.el,
    paintButton = C.paintButton, deleteRecorded = C.deleteRecorded, hasOwn = C.hasOwn;

  var PLUGIN_ID = 'OrphanCleanup';
  // The settings that name tags, which a tag rename made by a sibling plugin follows, and nothing else of ours (Core's
  // `tagSettings`; the user, 2026-11-03, review 2026-11-02 #57).
  C.tagSettings(PLUGIN_ID, { names: function (key) { return ['a3ExcludeWithTagName'].indexOf(key) !== -1; } });
  var PLUGIN_NAME = 'ᝯㄝₓ Orphan Cleanup';
  var PLUGIN_SHORT_NAME = 'ᝯㄝₓ Orphan Cleanup';
  // The one version that proves anything: the settings page reads the manifest, which can be
  // newer than the script the browser has cached.
  var PLUGIN_VERSION = '2.0.0';

  function oc(message) {
    if (typeof console !== 'undefined' && (console.info || console.log)) {
      (console.info || console.log).call(console, message);
    }
  }
  oc('[oc] OrphanCleanup.js ' + PLUGIN_VERSION + ' loaded. This is the running ' +
    'script\'s own version - the settings page reads the manifest instead, which can be ' +
    'newer than the script your browser has cached.');

  var README_URL = 'https://github.com/gregttx/GTTxStashPluginsRelease/blob/main/GTTx-OrphanCleanup/README.md';
  var STYLE_ID = 'oc-style';
  var PLUGIN_BTN_VARIANT = 'btn-warning';
  var LEASE_TTL_MS = 60000;
  var LEASE_CAP_MS = 3600000;   // how long a delete may keep renewing the lease
  var DELETE_CHUNK = 50;   // entities checked again and deleted per request

  // ── What an orphan is ─────────────────────────────────────────────────────
  //
  // Every count is read directly (depth 0): an entity anything carries is used, and never listed.
  // What hangs under it - a child tag, a child studio, a sub-group - and what it hangs under are
  // the Exclusion Filters' to decide, with favorites, stash-box links, a tag and a custom field.
  // The server narrows on the scene count alone (`orphanQuery`); `keptBecause` decides, here, on
  // everything that came back. Several count criteria at once are no narrower in effect and far
  // slower: Stash took over five minutes on 1,799 tags with all eight, 0.7 s with one.
  var TYPES = [
    { key: 'tags', label: 'Tag', plural: 'Tags', find: 'findTags', list: 'tags', filterArg: 'tag_filter', route: '/tags/', update: 'tagUpdate', input: 'TagUpdateInput',
      sel: 'id name aliases favorite stash_ids { endpoint stash_id } scene_count scene_marker_count image_count gallery_count ' +
        'performer_count studio_count group_count child_count parents { id } custom_fields',
      counts: ['scene_count', 'scene_marker_count', 'image_count', 'gallery_count', 'performer_count', 'studio_count',
        'group_count'],
      kids: function (e) { return e.child_count; }, parent: function (e) { return (e.parents || []).length; },
      tree: 'parents { id }', up: function (e) { return (e.parents || []).map(function (p) { return p.id; }); },
      // Anywhere under the exclusion tag: its subtree as the scan read it, or a parent read now.
      tagged: function (e, x) {
        return hasOwn(x.under, String(e.id)) || (e.parents || []).some(function (p) { return hasOwn(x.tagIds, String(p.id)); });
      } },
    { key: 'performers', label: 'Performer', plural: 'Performers', find: 'findPerformers', list: 'performers',
      filterArg: 'performer_filter', route: '/performers/', update: 'performerUpdate', input: 'PerformerUpdateInput',
      sel: 'id name disambiguation favorite stash_ids { endpoint stash_id } scene_count image_count gallery_count group_count ' +
        'tags { id } custom_fields',
      counts: ['scene_count', 'image_count', 'gallery_count', 'group_count'] },
    { key: 'studios', label: 'Studio', plural: 'Studios', find: 'findStudios', list: 'studios', filterArg: 'studio_filter',
      route: '/studios/', update: 'studioUpdate', input: 'StudioUpdateInput',
      sel: 'id name favorite stash_ids { endpoint stash_id } scene_count image_count gallery_count group_count child_studios { id } ' +
        'parent_studio { id } tags { id } custom_fields',
      counts: ['scene_count', 'image_count', 'gallery_count', 'group_count'],
      kids: function (e) { return (e.child_studios || []).length; }, parent: function (e) { return !!e.parent_studio; },
      tree: 'parent_studio { id }', up: function (e) { return e.parent_studio ? [e.parent_studio.id] : []; } },
    { key: 'groups', label: 'Group', plural: 'Groups', find: 'findGroups', list: 'groups', filterArg: 'group_filter',
      route: '/groups/', update: 'groupUpdate', input: 'GroupUpdateInput',
      sel: 'id name scene_count sub_group_count containing_groups { group { id } } tags { id } custom_fields',
      counts: ['scene_count'],
      kids: function (e) { return e.sub_group_count; }, parent: function (e) { return (e.containing_groups || []).length; },
      tree: 'containing_groups { group { id } }',
      up: function (e) { return (e.containing_groups || []).map(function (c) { return (c.group || {}).id; }).filter(Boolean); } },
  ];
  var TYPE_BY = {};
  TYPES.forEach(function (t) { TYPE_BY[t.key] = t; });

  // A tag whose name starts with ᝯㄝₓ's own mark is a plugin's, whatever the settings say.
  var OWNED_MARK = 'ᱜ╦╦🞮';

  // ── The settings: the Exclusion Filters ───────────────────────────────────
  //
  // Stored by the dialog alone (Core's `settingsDialog`), none in the .yml, and shown on Stash's
  // page from its first paint (`showDefaults`). The two names follow De-Spicer's pair.
  var DEFAULTS = {
    a1ExcludeFavorites: true,
    a2ExcludeStashBoxLinked: false,
    a3ExcludeWithTagName: '✅DoNotCleanUp⚠',
    a4ExcludeWithCustomFieldName: 'ᱜ╦╦🞮_Do_Not_Clean_Up_Orphan',
    a5ExcludeWithChildren: true,
    a6ExcludeWithParent: false,
  };
  // Every setting's default, for Core's Reset to Default Settings (an older Core has no reset to ask).
  C.settingDefaults(PLUGIN_ID, function () { return DEFAULTS; });
  var LEGACY_FIELD = 'ᱜ╦╦🞮_Do_Not_Clean_Up';
  // COMPAT: the exclusion tag's old default, with the plugins' mark and the synthetic ∙ (since OC 0.1.1); remove when no
  // library saved before OC 1.8.0 is left. Core's `movedDefaults` reads it as the new one and writes that once.
  var OLD_DEFAULTS = { a3ExcludeWithTagName: { from: ['ᱜ╦╦🞮✅DoNotCleanUp⚠∙'], to: DEFAULTS.a3ExcludeWithTagName } };
  function settingsOf(raw) {
    if (C.movedDefaults && raw) raw = C.movedDefaults(PLUGIN_ID, PLUGIN_SHORT_NAME, raw, OLD_DEFAULTS);
    var s = {};
    for (var k in DEFAULTS) {
      if (!hasOwn(DEFAULTS, k)) continue;
      var has = !!raw && hasOwn(raw, k) && raw[k] != null;
      s[k] = typeof DEFAULTS[k] === 'boolean' ? (has ? truthy(raw[k]) : DEFAULTS[k]) : has ? trim(raw[k]) : DEFAULTS[k];
    }
    return s;
  }
  function loadSettings(fresh) {
    return C.pluginConfig(fresh).then(function (d) {
      var all = ((d || {}).configuration || {}).plugins || {};
      var s = settingsOf(all[PLUGIN_ID]);
      s.others = all;
      return s;
    });
  }
  C.showDefaults(PLUGIN_ID, function () {
    var out = {};
    for (var k in DEFAULTS) if (hasOwn(DEFAULTS, k)) out[k] = DEFAULTS[k];
    return out;
  });

  // The filters as `keptBecause` reads them: the settings, the exclusion tag (`tag`: `ids`, from its
  // name or an alias - none where no tag has it - and `under`, every tag below it), the tags
  // the plugins work by (`owner`) and what keeps an entity by the custom field from above (`keeper`).
  // `alts`: the ids of the studios a scene names as an alternate (`altStudiosUsed`).
  function exclusionsOf(st, tag, owner, keeper, alts) {
    st = st || settingsOf(null);
    tag = tag || {};
    return { favorites: st.a1ExcludeFavorites, stashBox: st.a2ExcludeStashBoxLinked, tag: st.a3ExcludeWithTagName,
      tagIds: tag.ids || {}, under: tag.under || {}, field: st.a4ExcludeWithCustomFieldName,
      children: st.a5ExcludeWithChildren, parent: st.a6ExcludeWithParent, owner: owner || null, keeper: keeper || null, alts: alts || {} };
  }

  // The studios a scene names as an alternate - ᝯㄝₓ Alternate Titles & Studios' "Name [id]" lines (the user, 2026-11-09: alternate studios) - in
  // use, though Stash counts no scene for them. A failed read fails the scan: nothing in use is listed for want of it.
  var ALTS_FIELD = NAMES.altStudios;
  function altStudiosUsed() {
    return gqlRequest('query OCAltStudios($f: [CustomFieldCriterionInput!]) { findScenes(scene_filter: { custom_fields: $f }, filter: { per_page: -1 }) ' +
      '{ scenes { custom_fields } } }', { f: [{ field: ALTS_FIELD, value: [], modifier: 'NOT_NULL' }] }).then(function (d) {
      var ids = {};
      ((((d || {}).findScenes) || {}).scenes || []).forEach(function (sc) {
        String(((sc.custom_fields || {})[ALTS_FIELD]) || '').split('\n').forEach(function (l) { var m = /\[(\d+)\]\s*$/.exec(l); if (m) ids[m[1]] = true; });
      });
      return ids;
    });
  }

  // What keeps a tag, studio or group by the exclusion custom field from above (the user, 2026-10-29): every one
  // with its parents and fields, read with the orphans, and Core's `fieldKeeper` names the nearest carrier.
  // `(type, id)` → `{ id, name }` of that carrier, or null - the entity's own field is `keptBecause`'s first
  // test. Null where the filter is off. A failed read fails the scan: nothing a parent protects is ever listed
  // for want of it.
  function keepersOf(field) {
    if (!field) return Promise.resolve(null);
    var kinds = TYPES.filter(function (t) { return t.up; });
    return gqlRequest('query OCKeepers { ' + kinds.map(function (t) {
      return t.key + ': ' + t.find + '(filter: { per_page: -1 }) { ' + t.list + ' { id name custom_fields ' + t.tree + ' } }';
    }).join(' ') + ' }', null).then(function (d) {
      var rows = {}, memo = {};
      kinds.forEach(function (t) {
        var byId = rows[t.key] = {};
        (((d || {})[t.key] || {})[t.list] || []).forEach(function (e) { byId[String(e.id)] = e; });
      });
      var keeper = function (type, id) {
        var byId = rows[type], t = TYPE_BY[type], key = type + ':' + id;
        if (!byId) return null;
        if (!hasOwn(memo, key)) {
          var k = C.fieldKeeper(id, function (x) { return byId[x] ? t.up(byId[x]) : []; }, function (x) {
            var f = byId[x] && byId[x].custom_fields;
            return !!f && typeof f === 'object' && hasOwn(f, field);
          });
          memo[key] = k && k !== String(id) ? { id: k, name: byId[k].name } : null;
        }
        return memo[key];
      };
      // How many below a holder it keeps - those it is the nearest holder of - counted once: what Unprotect also takes.
      var tally = null;
      keeper.below = function (type, id) {
        if (!tally) {
          tally = {};
          kinds.forEach(function (t) {
            Object.keys(rows[t.key]).forEach(function (x) {
              var k = keeper(t.key, x);
              if (k) tally[t.key + ':' + k.id] = (tally[t.key + ':' + k.id] || 0) + 1;
            });
          });
        }
        return tally[type + ':' + id] || 0;
      };
      return keeper;
    });
  }

  // Every tag, performer, studio and group carrying the exclusion custom field (the user, 2026-10-29), each read as an
  // orphan is: the list Unprotect takes from. One aliased read, a `custom_fields` NOT_NULL filter per type.
  function carriersOf(field) {
    if (!field) return Promise.resolve(null);
    return gqlRequest('query OCCarriers { ' + TYPES.map(function (t) {
      return t.key + ': ' + t.find + '(' + t.filterArg + ': { custom_fields: [{ field: ' + JSON.stringify(field) +
        ', modifier: NOT_NULL }] }, filter: { per_page: -1, sort: "name", direction: ASC }) { ' + t.list + ' { ' + t.sel + ' } }';
    }).join(' ') + ' }', null);
  }
  // By Stash's EQUALS, a LIKE: ASCII letters in any case, and `_` and `%` match any character.
  function resolveTag(name) {
    if (!name) return Promise.resolve({ ids: {}, under: {} });
    return gqlRequest('query OCExclusionTag($n: String!) { byName: findTags(tag_filter: { name: { value: $n, modifier: EQUALS } }) ' +
      '{ tags { id } } byAlias: findTags(tag_filter: { aliases: { value: $n, modifier: EQUALS } }) { tags { id } } }', { n: name })
      .then(function (d) {
        var ids = {};
        ((d.byName || {}).tags || []).concat((d.byAlias || {}).tags || []).forEach(function (t) { ids[String(t.id)] = true; });
        if (!Object.keys(ids).length) return { ids: ids, under: {} };
        return gqlRequest('query OCUnderExclusion($ids: [ID!]) { findTags(tag_filter: { parents: { value: $ids, ' +
          'modifier: INCLUDES, depth: -1 } }, filter: { per_page: -1 }) { tags { id } } }', { ids: Object.keys(ids) })
          .then(function (u) {
            var under = {};
            (((u || {}).findTags || {}).tags || []).forEach(function (t) { under[String(t.id)] = true; });
            return { ids: ids, under: under };
          });
      });
  }

  // A default no tag has yet may be a tag still under the old default's name: what it carries must stay left out.
  function resolveExclusionTag(name) {
    return resolveTag(name).then(function (r) {
      if (Object.keys(r.ids).length || name !== DEFAULTS.a3ExcludeWithTagName) return r;
      var old = OLD_DEFAULTS.a3ExcludeWithTagName.from[0];
      return resolveTag(old).then(function (o) {
        if (Object.keys(o.ids).length) o.oldName = old;
        return o;
      });
    });
  }

  // Null where the entity is an orphan to list; else why not, in a few words.
  function keptBecause(type, e, x) {
    var t = TYPE_BY[type];
    x = x || exclusionsOf();
    for (var i = 0; i < t.counts.length; i++) {
      if (e[t.counts[i]]) return 'used';
    }
    if (type === 'studios' && x.alts && hasOwn(x.alts, String(e.id))) return 'an alternate studio of a scene';
    if (x.children && t.kids && t.kids(e)) return 'with children';
    if (x.favorites && e.favorite) return 'a favorite';
    if (x.stashBox && (e.stash_ids || []).length) return 'linked to a stash-box';
    if (type === 'tags') {
      if (String(e.name || '').indexOf(OWNED_MARK) === 0) return 'a ᝯㄝₓ plugin\'s';
      if (x.owner && x.owner(e)) return 'a tag ' + x.owner(e) + ' works by';
      if (hasOwn(x.tagIds, String(e.id))) return 'the exclusion tag';
    }
    if (x.tag && (t.tagged ? t.tagged(e, x) : (e.tags || []).some(function (g) { return hasOwn(x.tagIds, String(g.id)); }))) {
      return type === 'tags' ? 'under the exclusion tag' : 'carrying the exclusion tag';
    }
    if (x.field && e.custom_fields && typeof e.custom_fields === 'object' && hasOwn(e.custom_fields, x.field)) {
      return 'marked via the exclusion custom field';
    }
    var above = x.field && x.keeper ? x.keeper(type, String(e.id)) : null;
    if (above) {
      return 'under ' + (type === 'tags' ? 'tag ' + tagQuoted(above.name, above.id) : t.label.toLowerCase() + ' "' + above.name + '"') +
        ', which carries the exclusion custom field';
    }
    // COMPAT: the field's default name before 1.3.0 (since 0.1.1); remove when the user says no entity
    // carries it. An orphan protected under it stays protected - losing it would let it be deleted -
    // and the count names it.
    if (e.custom_fields && typeof e.custom_fields === 'object' && hasOwn(e.custom_fields, LEGACY_FIELD)) {
      return 'marked via the old field "' + LEGACY_FIELD + '" - rename it to the one the Exclusion Filters name';
    }
    if (x.parent && t.parent && t.parent(e)) return 'with a parent';
    return null;
  }

  // An orphan kept out by the old field alone: listed with the carriers, for Unprotect to take it off.
  function protectedByOld(why) {
    return !!why && why.indexOf('marked via the old field') === 0;
  }

  function orphanQuery(t, ids) {
    var crit = 'scene_count: { value: 0, modifier: EQUALS }';
    return t.key + ': ' + t.find + '(' + (ids ? 'ids: ' + JSON.stringify(ids.map(String)) + ', '
      : t.filterArg + ': { ' + crit + ' }, ') + 'filter: { per_page: -1, sort: "name", direction: ASC }) { ' +
      t.list + ' { ' + t.sel + ' } }';
  }

  // ── Styles ────────────────────────────────────────────────────────────────

  var CSS =
    // The shared dialog chrome, identical to the siblings' (`.tests/style.test.js` pins it).
    '.oc-backdrop{position:fixed;inset:0;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.6);' +
    'z-index:1600;display:flex;align-items:center;justify-content:center;}' +
    '.oc-modal{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);border-radius:4px;' +
    'width:min(100rem,94vw);max-height:88vh;display:flex;flex-direction:column;}' +
    '.oc-head{padding:.75rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);}' +
    '.oc-title{font-size:var(--gttx-fs-title,1.1rem);font-weight:600;}' +
    '.oc-warn{color:var(--gttx-highlight,#ffc107);margin-top:.35rem;}' +
    '.oc-note{color:var(--gttx-muted,#a7b6c2);margin-top:.35rem;}' +
    '.oc-legend{color:var(--gttx-dim,#a0b0bc);margin-top:.35rem;font-size:var(--gttx-fs-body,.8rem);}' +
    '.oc-progress{padding:.5rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);color:var(--gttx-muted,#a7b6c2);' +
    'white-space:pre-wrap;}' +
    '.oc-log{flex:1 1 auto;overflow:auto;padding:.5rem 1rem;font-family:monospace;font-size:var(--gttx-fs-body,.8rem);' +
    'line-height:1.35;min-height:14rem;}' +
    '.oc-line{white-space:pre-wrap;word-break:break-word;}' +
    '.oc-stale{margin:.5rem 0;padding:.6rem .75rem;border-left:4px solid var(--gttx-error,#ff7373);' +
    'background:rgba(255,115,115,.14);color:var(--gttx-error,#ff7373);font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;' +
    'font-weight:600;}' +
    '.oc-ERROR{color:var(--gttx-error,#ff7373);} .oc-WARN{color:var(--gttx-highlight,#ffc107);} .oc-INFO{color:var(--gttx-muted,#a7b6c2);}' +
    '.oc-DELETE{color:var(--gttx-bad,#ff7b72);} .oc-PROTECT{color:var(--gttx-good,#84d68a);} .oc-UNPROTECT{color:var(--gttx-highlight,#ffc107);} .oc-UNDO{color:var(--gttx-good,#84d68a);} .oc-SKIP{color:var(--gttx-muted,#a7b6c2);}' +
    '.oc-foot{padding:.75rem 1rem;border-top:1px solid var(--gttx-border,#394b59);display:flex;gap:.5rem;' +
    'flex-wrap:wrap;align-items:center;}' +
    '.oc-foot button{margin-right:.5rem;}' +
    '.oc-hidden{display:none !important;}' +
    '.oc-modal.oc-tall{height:88vh;}' +
    '.oc-spacer{flex:1 1 auto;}' +
    '.oc-spin{margin-left:.5em;}' +
    '.gttx-tipbox{display:none;position:fixed;left:0;top:0;z-index:2010;' +
    'width:20rem;max-width:90vw;padding:.5rem .65rem;background:var(--gttx-bg,#202b33);color:var(--gttx-fg2,#d6dee4);' +
    'border:1px solid var(--gttx-border-strong,#425a6b);border-radius:3px;font-size:var(--gttx-fs-body,.8rem);line-height:1.45;' +
    'white-space:pre-wrap;pointer-events:none;text-align:left;font-family:inherit;' +
    'box-shadow:0 2px 10px rgba(0,0,0,.55);}' +
    '.gttx-tipbox.gttx-tip-open{display:block;}' +
    '.gttx-tipbox img{display:block;width:100%;max-height:14rem;object-fit:contain;' +
    'margin-bottom:.4rem;border-radius:3px;background:var(--gttx-sunken,#111a20);}' +
    // ── This dialog's own: one heading per type, one row per orphan ────────
    // A row flows as text with a hanging indent, laid out in whole pixels (the `style` suite).
    '.oc-modal .oc-log{line-height:18px;}' +
    // The lines are short (the user, 2026-10-29: wasted space): the list in columns as wide as the dialog allows, each
    // read down then on to the next, a name too long cut short - its tooltip and card name it. Headings, messages
    // and the carriers' longer rows take the full width.
    '.oc-colflow{columns:20rem auto;column-gap:2rem;column-rule:1px solid var(--gttx-border,#394b59);}' +
    '.oc-colflow>.oc-typehead,.oc-colflow>.oc-line,.oc-colflow>.oc-prot{column-span:all;}' +
    '.oc-colflow>.oc-orphan:not(.oc-prot){break-inside:avoid;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
    '.oc-typehead{font-weight:600;margin:8px 0 2px;color:var(--gttx-fg2,#d6dee4);}' +
    '.oc-lv0{font-size:1.05em;margin-top:10px;}.oc-lv1{padding-left:1.2em;}.oc-lv2{padding-left:2.4em;font-weight:500;}' +
    '.oc-orphan{display:block;padding:1px 4px 1px 20px;text-indent:-16px;overflow-wrap:anywhere;cursor:pointer;margin:0;}' +
    '.oc-orphan:hover{background:var(--gttx-raised,#3c4f5d);}' +
    '.oc-filter{padding:.25rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);display:flex;gap:.35rem 1rem;' +
    'flex-wrap:wrap;align-items:center;font-size:var(--gttx-fs-body,.8rem);}' +
    '.oc-filter-label{color:var(--gttx-muted,#a7b6c2);}' +
    '.oc-filter-type{display:inline-flex;gap:.25rem;align-items:center;margin:0;cursor:pointer;}' +
    '.oc-orphan input{width:13px;height:13px;margin:0 3px 0 0;vertical-align:top;}' +
    '.oc-orphan>*{margin-right:8px;}' +
    '.oc-id{color:var(--gttx-dim,#a0b0bc);}' +
    '.oc-ent{text-decoration:none;}' +
    '.oc-ent:hover{text-decoration:underline;}' +
    // ── The settings page: the shared description rules ───────────────────
    '.oc-own-group .sub-heading{white-space:pre-wrap;}' +
    '.oc-own-group .sub-heading .oc-p{margin:0 0 .35em;}' +
    '.oc-own-group .sub-heading .oc-p:last-child{margin-bottom:0;}' +
    '.oc-desc-collapsed .oc-p:not(:first-child){display:none;}' +
    '.oc-desc-toggle{display:block;margin-top:.25rem;padding:0;border:0;' +
    'background:none;color:var(--gttx-accent,#7cc4ff);font-size:var(--gttx-fs-body,.8rem);cursor:pointer;' +
    'text-decoration:underline;}';

  function injectStyle() { C.styleOnce(STYLE_ID, CSS); }

  // ── The task ──────────────────────────────────────────────────────────────
  //
  // Handled here, never by the server: a capture-phase click on our own task button opens the
  // dialog and stops Stash queueing a job that has no `exec` behind it.
  var TASK_NAME = 'Find Orphans...';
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
    this.found = [];          // { type, e, box, row } per orphan listed, in list order
    this.runs = [];           // Undo History runs this dialog's deletes recorded, oldest first
    this.logText = [];
    this.logDropped = 0;
    this.state = 'idle';      // 'scanning', 'listing', 'deleting', 'protecting', 'unprotecting', 'undoing'
    this.stopping = false;
    this.stale = false;
    this.alive = true;
    var kept = keptChoices();
    this.remember = kept.remember;
    this.off = kept.off;      // the types the Show strip hides, kept across a Rescan
    this.fold = kept.fold;    // the headings folded, by key ('prot', 'orph:tags', 'orph:tags:leaf'), kept across a Rescan
    this.heads = [];          // the list's headings
    this.build();
  }

  Run.prototype.build = function () {
    injectStyle();
    var self = this;
    this.backdrop = el('div', 'oc-backdrop');
    this.modal = el('div', 'oc-modal oc-tall');
    this.backdrop.appendChild(this.modal);

    var head = el('div', 'oc-head');
    var foldTitle = head.appendChild(el('div', 'oc-title', PLUGIN_NAME));
    this.staleEl = el('div', 'oc-stale oc-hidden', '');
    head.appendChild(this.staleEl);
    head.appendChild(el('div', 'oc-warn', 'Backing up your database before proceeding is strongly recommended. ' +
      'A delete is recorded in ᝯㄝₓ Core\'s Undo History, which makes it again under a new id - not everything can be ' +
      'undone there.'));
    var foldPart1 = head.appendChild(el('div', 'oc-legend', 'Tags, performers, studios and groups nothing uses: no scene, marker, image, ' +
      'gallery, performer, studio or group carries them. A tag a ᝯㄝₓ plugin works by is never listed; what else is left ' +
      'out - favorites, stash-box links, a tag, a custom field, children, a parent - is set in Exclusion Filters on this ' +
      'plugin\'s settings. Nothing is ticked: tick what to delete.'));
    // The description folded under the title (Core's `foldDesc`; the user, 2026-11-11: "Can you do that on all busy task dialogs?").
    C.foldDesc(foldTitle, [foldPart1], 'oc');
    this.modal.appendChild(head);

    this.progressRow = this.modal.appendChild(el('div', 'oc-progress'));
    this.progressEl = this.progressRow.appendChild(el('span', null, 'Looking for orphans…'));
    this.filterEl = el('div', 'oc-filter oc-hidden');
    this.modal.appendChild(this.filterEl);
    this.listEl = el('div', 'oc-log oc-colflow');
    this.modal.appendChild(this.listEl);

    var foot = el('div', 'oc-foot');
    this.deleteBtn = button('Delete²', 'oc-delete');
    // Red: it destroys (the UI audit's C2; the user, 2026-11-23: "Red for destroy").
    paintButton(this.deleteBtn, 'btn-danger');
    this.protectBtn = button('Protect Unticked²', 'oc-protect');
    paintButton(this.protectBtn, PLUGIN_BTN_VARIANT);
    this.unprotectBtn = button('Unprotect²', 'oc-unprotect oc-hidden');
    paintButton(this.unprotectBtn, PLUGIN_BTN_VARIANT);
    this.undoBtn = button('Undo', 'oc-undo oc-hidden');
    paintButton(this.undoBtn, PLUGIN_BTN_VARIANT);
    this.undoBtn.title = '# Put back everything this dialog did, newest first, from Undo History\n' +
      '- what it deleted is made again, each under a new id\n' +
      '- what it protected loses the custom field, locked or not\n' +
      '- and what it unprotected gets the field back\n' +
      '---\n' +
      'The undo is recorded there too.';
    this.stopBtn = button('Stop', 'oc-stop oc-hidden');
    this.stopBtn.title = '# Stop after the batch in flight\nWhat is deleted or protected so far stays so, and **Undo** still reaches it.';
    this.copyBtn = button('Copy Log', 'oc-copy');
    this.copyBtn.title = '# Copy the counters, the list and every message as plain text';
    this.saveLogBtn = button('Save Log', 'oc-savelog');
    this.saveLogBtn.title = '# Download what **Copy Log** copies as a text file named by the date and time\nA long log ' +
      'may be too large to paste, and a file can be kept with the backup.';
    this.rescanBtn = button('Rescan', 'oc-rescan');
    this.rescanBtn.title = '# Look for orphans again, as the library is now\n**Undo** for what this dialog deleted is kept.';
    this.closeBtn = button('Close', 'oc-close');
    this.closeBtn.title = 'Close the dialog. Undo History keeps what was deleted.';
    this.unselAllBtn = button('Unselect All', 'oc-unselall');
    this.unselAllBtn.title = 'Untick every orphan shown.';
    this.selAllBtn = button('Select All', 'oc-selall');
    this.selAllBtn.title = '# Tick every row shown\nA type the **Show** strip hides is left alone.\n---\nNothing is deleted ' +
      'until **Delete²** is pressed twice, and nothing unprotected until **Unprotect²** is.';

    this.deleteBtn.addEventListener('click', function () { self.pressDelete(); });
    this.protectBtn.addEventListener('click', function () { self.pressProtect(); });
    this.unprotectBtn.addEventListener('click', function () { self.pressUnprotect(); });
    this.undoBtn.addEventListener('click', function () { if (C.pressTwice(self, self.undoBtn, 'write', 'undo')) self.undo(); });
    this.stopBtn.addEventListener('click', function () {
      if (!self.writing() || self.stopping) return;
      self.stopping = true;
      self.msg('INFO', 'Stopping after the batch in flight.');
      self.sync();
    });
    this.copyBtn.addEventListener('click', function () { self.copyLog(); });
    this.saveLogBtn.addEventListener('click', function () { saveLogFile('orphan-cleanup', self.logLines()); });
    this.rescanBtn.addEventListener('click', function () { self.scan(); });
    this.closeBtn.addEventListener('click', function () { self.close(); });
    this.unselAllBtn.addEventListener('click', function () { self.tickAll(false); });
    this.selAllBtn.addEventListener('click', function () { self.tickAll(true); });
    // The footer's one order (`.docs/decisions/dialog-chrome.md`; the user, 2026-11-23, the UI audit's A4): the write, the
    // way out, Stop, Undo, Rescan, Copy Log, Save Log, the dialog's own extras, then the selection pair at the right.
    [this.deleteBtn, this.protectBtn, this.unprotectBtn, this.closeBtn, this.stopBtn, this.undoBtn, this.rescanBtn, this.copyBtn, this.saveLogBtn]
      .forEach(function (b) { foot.appendChild(b); });
    foot.appendChild(el('div', 'oc-spacer'));
    foot.appendChild(this.unselAllBtn);
    foot.appendChild(this.selAllBtn);
    this.modal.appendChild(foot);

    C.wireEscape(this, 'oc');
    document.body.appendChild(this.backdrop);
  };

  Run.prototype.show = function (node, visible) {
    node.className = node.className.replace(/\s*oc-hidden/g, '') + (visible ? '' : ' oc-hidden');
  };

  Run.prototype.begin = function () {
    this.checkVersion();
    this.scan();
  };

  Run.prototype.checkVersion = function () {
    var self = this;
    C.installedVersion(PLUGIN_ID, 'OCPluginVersion').then(function (installed) {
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

  // The orphans of every type, read at once: one query naming the four.
  Run.prototype.scan = function () {
    if (this.writing() || this.state === 'undoing' || this.state === 'scanning') return;
    var self = this;
    this.disarm();
    this.state = 'scanning';
    this.protectedSinceScan = false;
    this.found = [];
    this.clearList();
    this.drawFilter();
    this.progressEl.textContent = 'Looking for orphans…';
    this.sync();
    // Unreadable, the settings and the tags the plugins work by are unknown, and nothing is listed.
    loadSettings(true).then(function (st) {
      return Promise.all([
        gqlRequest('query OCOrphans { ' + TYPES.map(function (t) { return orphanQuery(t); }).join(' ') + ' }', null),
        resolveExclusionTag(st.a3ExcludeWithTagName),
        keepersOf(st.a4ExcludeWithCustomFieldName),
        // Unread, the list of carriers is missing and said so; what is an orphan is decided without it.
        carriersOf(st.a4ExcludeWithCustomFieldName).then(null, function (e) {
          self.msg('WARN', 'The entities carrying "' + st.a4ExcludeWithCustomFieldName + '" could not be read, so they are not ' +
            'listed for Unprotect: ' + (e && e.message ? e.message : String(e)));
          return null;
        }),
        altStudiosUsed(),
      ]).then(function (both) {
        // The default names a tag a library may not have made yet: only a name typed in is warned of.
        var name = st.a3ExcludeWithTagName;
        if (both[1].oldName) {
          self.msg('WARN', 'No tag has the name or alias "' + name + '", but one still has this setting\'s old default name, "' + both[1].oldName +
            '", so the Exclusion Filters go by that tag. Rename it, or name it in the settings.');
          return both;
        }
        if (!name || name === DEFAULTS.a3ExcludeWithTagName || Object.keys(both[1].ids).length) return both;
        self.msg('WARN', 'No tag has the name or alias "' + st.a3ExcludeWithTagName + '" the Exclusion Filters name, so it ' +
          'leaves nothing out.');
        return both;
      }).then(function (both) { return [both[0], exclusionsOf(st, both[1], C.ownedTags(st.others), both[2], both[4]), both[3]]; });
    }).then(function (both) {
      if (!self.alive) return;
      self.excl = both[1];
      var kept = {}, keptN = 0, prot = [];
      var mines = TYPES.map(function (t) {
        var rows = (((both[0] || {})[t.key] || {})[t.list]) || [];
        return rows.filter(function (e) {
          var why = keptBecause(t.key, e, self.excl);
          if (why && why !== 'used') { kept[why] = (kept[why] || 0) + 1; keptN++; }
          if (protectedByOld(why)) prot.push({ t: t, e: e, field: LEGACY_FIELD, orphan: true });
          return !why;
        });
      });
      // Every entity carrying the field, an orphan but for it marked so: before the old field's, which none of them carries.
      var carried = [];
      TYPES.forEach(function (t) {
        (((both[2] || {})[t.key] || {})[t.list] || []).forEach(function (e) {
          carried.push({ t: t, e: e, field: self.excl.field, orphan: keptBecause(t.key, e, self.excl) === 'marked via the exclusion custom field',
            below: self.excl.keeper && t.up ? self.excl.keeper.below(t.key, String(e.id)) : 0 });
        });
      });
      prot = carried.concat(prot);
      // Above the orphans (the user, 2026-10-29), what carries the field, for Unprotect; both lists under a heading of their
      // own, open at first (2026-10-30). With no carriers the orphans need none.
      var orphanN = mines.reduce(function (n, m) { return n + m.length; }, 0);
      if (prot.length) {
        var fieldName = self.excl.field || LEGACY_FIELD;
        self.head('prot', 'Carrying "' + fieldName + '"', prot.length, 'Every tag, performer, studio and group carrying the ' +
          'exclusion custom field "' + fieldName + '", which keeps it - and on a tag, studio or group everything under it - ' +
          'from ever being listed. Tick one and press Unprotect² to take the field off. Nothing here is ever deleted.');
        self.drawTypes('prot', TYPES.map(function (t) { return prot.filter(function (p) { return p.t === t; }); }));
        if (orphanN) {
          self.head('orph', 'Not Carrying "' + fieldName + '"', orphanN, 'The orphans: used by no scene, image or gallery, ' +
            'and left out by no exclusion filter. Tick what to delete.');
        }
      }
      self.drawTypes(prot.length ? 'orph' : '', mines.map(function (m, i) { return m.map(function (e) { return { t: TYPES[i], e: e }; }); }));
      self.drawFilter();
      var why = Object.keys(kept).map(function (k) { return kept[k] + ' ' + k; }).join(', ');
      self.state = 'listing';
      var orphans = self.found.filter(function (f) { return !f.prot; }).length;
      self.progressEl.textContent = orphans
        ? plural(orphans, 'orphan') + ' found' + (keptN ? '; ' + keptN + ' more left out (' + why + ')' : '') +
          '. Tick what to delete.'
        : 'No orphans' + (keptN ? ': ' + keptN + ' unused left out (' + why + ')' : '') + '. Nothing to delete.';
      self.sync();
    }, function (e) {
      if (!self.alive) return;
      self.state = 'listing';
      self.progressEl.textContent = 'The orphans could not be read.';
      self.msg('ERROR', 'Reading the orphans failed: ' + (e && e.message ? e.message : String(e)));
      self.sync();
    });
  };

  // The exclusion custom field described in Custom Fields Bulk Editor's description store, as
  // De-Spicer's are: a sentence, so a failure says nothing.
  var CFBE_ID = 'CustomFieldsBulkEditor', CFBE_NAME = 'ᝯㄝₓ Custom Fields Bulk Editor';
  var FIELD_DESCRIPTION = 'Set to anything, keeps ' + PLUGIN_NAME + ' (OC) from listing this tag, ' +
    'performer, studio or group as an orphan - one used by no scene, image or gallery - so it is never deleted as one; ' +
    'on a tag, studio or group, every sub-tag, sub-studio or sub-group under it too. Read on tags, performers, studios ' +
    'and groups only.\n\nRead by OC, and written by its Protect Unticked, which says when, and taken off by its Unprotect.';
  // The texts this plugin filed before, word for word: one of them still in the store is replaced, and
  // a description the user wrote is never touched.
  var _oldDescSaid = false;
  var OLD_DESCRIPTIONS = [
    'Set to anything, keeps ' + PLUGIN_NAME + ' from listing this entity as an orphan, so it is never deleted as one.\n\n' +
      'Read by ' + PLUGIN_NAME + ', never written by it.',
    'Set to anything, keeps ' + PLUGIN_NAME + ' from listing this entity as an orphan, so it is never deleted as one.\n\n' +
      'Read by ' + PLUGIN_NAME + ', and written by its Protect Unticked, which says when.',
    'Set to anything, keeps ' + PLUGIN_NAME + ' (OC) from listing this tag, performer, studio or group as an orphan - one ' +
      'used by no scene, image or gallery - so it is never deleted as one. Read on tags, performers, studios and groups ' +
      'only.\n\nRead by OC, and written by its Protect Unticked, which says when.',
    'Set to anything, keeps ' + PLUGIN_NAME + ' (OC) from listing this tag, performer, studio or group as an orphan - one ' +
      'used by no scene, image or gallery - so it is never deleted as one. Read on tags, performers, studios and groups ' +
      'only.\n\nRead by OC, and written by its Protect Unticked, which says when, and taken off by its Unprotect.',
  ];
  Run.prototype.describeField = function (name) {
    var self = this, api = (coop().api || {})[CFBE_ID];
    if (!name || !api || typeof api.describeField !== 'function') return;
    api.describeField(name, FIELD_DESCRIPTION).then(function (outcome) {
      if (outcome === 'added') self.msg('INFO', 'Described the custom field "' + name + '" in ' + CFBE_NAME + '\'s description store.');
      else if (outcome === 'kept' && typeof api.descriptions === 'function' && typeof api.updateDescriptions === 'function') {
        return api.descriptions().then(function (all) {
          if (OLD_DESCRIPTIONS.indexOf(all[name]) === -1) return null;
          var patch = {}, was = {};
          patch[name] = FIELD_DESCRIPTION;
          was[name] = all[name];
          // The text it holds sent along: CFBE then writes past its own default lock for it.
          return api.updateDescriptions(patch, { ifCurrent: was }).then(function (res) {
            if (res && res.written && res.written.length) {
              self.msg('INFO', 'Updated the description of the custom field "' + name + '" in ' + CFBE_NAME + '\'s description store: ' +
                'it still held an older text of this plugin\'s.');
            } else if (res && (res.skipped || []).indexOf(name) !== -1 && !_oldDescSaid) {
              // Skipped: a lock the user put on, or a CFBE without `ifCurrent` (it writes past only its own default lock).
              _oldDescSaid = true;
              self.msg('INFO', 'The description of the custom field "' + name + '" in ' + CFBE_NAME + '\'s description store is an ' +
                'older text of this plugin\'s, and stays: the field is locked there, its description with it. Unlock it in Manage ' +
                'Custom Field Descriptions and Locks... and the next scan brings the description up to date.');
            }
          });
        });
      } else if (outcome === 'queued') {
        self.msg('INFO', 'A description of the custom field "' + name + '" is waiting for ' + CFBE_NAME + '\'s description ' +
          'store: open its "Manage Custom Field Descriptions and Locks..." and press Apply to file it.');
      }
    }, function () {});
  };

  // A dialog's choices, kept in this browser only while its Remember Choices box is ticked
  // (`.docs/decisions/what-persists.md`; the user, 2026-11-23: "Go ahead").
  var KEEP_KEY = '__GTTx__.ocChoices';
  function keptChoices() {
    var v = null, bag = function (x) { return x && typeof x === 'object' && !Array.isArray(x) ? x : {}; };
    try { v = JSON.parse(window.localStorage.getItem(KEEP_KEY)); } catch (e) { /* none kept */ }
    v = bag(v).remember === true ? v : {};
    return { remember: v.remember === true, off: bag(v.off), fold: bag(v.fold) };
  }
  Run.prototype.keepChoices = function () {
    try {
      if (this.remember) window.localStorage.setItem(KEEP_KEY, JSON.stringify({ remember: true, off: this.off, fold: this.fold }));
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

  // Show: a switch per type the list holds. A type switched off is hidden, and Select All, the
  // count and Delete leave it alone; its ticks wait for it to be shown again.
  Run.prototype.drawFilter = function () {
    var self = this, bar = this.filterEl;
    while (bar.firstChild) bar.removeChild(bar.firstChild);
    var types = TYPES.filter(function (t) { return self.found.some(function (f) { return f.type === t.key; }); });
    this.show(bar, types.length > 0);
    if (!types.length) { this.applyFilter(); return; }
    bar.appendChild(el('span', 'oc-filter-label', 'Show:'));
    types.forEach(function (t) {
      var n = self.found.filter(function (f) { return f.type === t.key; }).length;
      var box = el('input');
      box.type = 'checkbox';
      box.checked = !self.off[t.key];
      box.addEventListener('change', function () {
        if (box.checked) delete self.off[t.key]; else self.off[t.key] = true;
        self.applyFilter();
      });
      var label = el('label', 'oc-filter-type oc-filter-' + t.key);
      label.title = '# Turn off to hide the ' + t.label.toLowerCase() + ' orphans\n**Select All**, the count on **Delete** and ' +
        '**Delete** itself then leave them alone, ticked or not, until they are shown again.';
      label.appendChild(box);
      label.appendChild(el('span', null, t.plural + ' (' + n + ')'));
      bar.appendChild(label);
      // COMPAT: a Core with no `filterTick`, where a filter stays a tick (since GTTxCore 6.82.0); remove when the Core floor is 6.82.0.
      if (C.filterTick) C.filterTick(label, box);
    });
    this.keepBox(bar, 'oc-filter-type oc-keep', 'these filters and the folded headings');
    this.applyFilter();
  };

  // A heading of the list, through Core's fold: `key` names it, its parents' keys before it ('orph:tags' is under
  // 'orph'), so folding one hides everything under it.
  Run.prototype.head = function (key, label, n, tip, type) {
    var self = this;
    var node = this.listEl.appendChild(el('div', 'oc-typehead gttx-fold oc-lv' + (key.split(':').length - 1) + (key === 'prot' ? ' oc-prothead' : '')));
    var arrow = node.appendChild(el('span', 'gttx-twisty'));
    node.appendChild(el('span', null, label + ' (' + n + ')'));
    var H = { key: key, node: node, arrow: arrow, tip: tip, type: type || null };
    node.addEventListener('click', function () {
      if (self.state !== 'listing') return;
      if (self.fold[key]) delete self.fold[key]; else self.fold[key] = true;
      self.applyFilter();
    });
    this.heads.push(H);
  };
  // `side`'s heading for each type, and under it the rows; a tag, studio or group type holding both kinds split in two,
  // those with others under them and the leaves.
  Run.prototype.drawTypes = function (side, perType) {
    var self = this;
    TYPES.forEach(function (t, i) {
      var items = perType[i], key = (side ? side + ':' : '') + t.key, noun = t.label.toLowerCase();
      if (!items.length) return;
      var what = side === 'prot' ? ' carrying the field.' : ' that are orphans.';
      self.head(key, t.plural, items.length, 'The ' + t.plural.toLowerCase() + what, t.key);
      var up = t.kids ? items.filter(function (p) { return t.kids(p.e); }) : [];
      var add = function (sub) { return function (p) { self.addRow(t, p.e, p.field, p.field ? p : null, sub ? key + ':' + sub : key); }; };
      if (!up.length || up.length === items.length) { items.forEach(add('')); return; }
      self.head(key + ':up', 'With Others Under Them', up.length, 'Each has a sub-' + noun + ' under it' + (side === 'prot'
        ? ', which the field keeps too.' : ', which deleting it leaves without that parent.'), t.key);
      up.forEach(add('up'));
      self.head(key + ':leaf', 'Leaves 🍃', items.length - up.length, 'Each has no sub-' + noun + ' under it.', t.key);
      items.filter(function (p) { return up.indexOf(p) === -1; }).forEach(add('leaf'));
    });
  };

  // A key and every key above it: 'orph:tags:leaf' is under 'orph:tags', under 'orph'.
  function keysOf(key) { return key.split(':').map(function (k, i, all) { return all.slice(0, i + 1).join(':'); }); }
  // A type the strip hides is hidden in both lists, and a row under a folded heading is hidden: what is hidden is left
  // alone by Select All, the counts and the buttons, so nothing is done to a row out of sight.
  Run.prototype.shown = function (f) {
    var self = this;
    return !this.off[f.type] && !keysOf(f.key).some(function (k) { return self.fold[k]; });
  };

  Run.prototype.applyFilter = function () {
    this.keepChoices();
    var self = this;
    this.heads.forEach(function (H) {
      var above = keysOf(H.key).slice(0, -1), open = !self.fold[H.key];
      H.node.style.display = (H.type && self.off[H.type]) || above.some(function (k) { return self.fold[k]; }) ? 'none' : '';
      H.arrow.textContent = open ? '▾' : '▸';
      foldable(H.node, open, H.tip + '\n\n' + (open ? 'Click to fold it: its rows are hidden, and Select All, the counts and ' +
        'the buttons leave them alone until it is open again.' : 'Click to open it.'));
    });
    this.found.forEach(function (f) { f.row.style.display = self.shown(f) ? '' : 'none'; });
    this.sync();
  };

  Run.prototype.clearList = function () {
    this.heads = [];
    while (this.listEl.firstChild) this.listEl.removeChild(this.listEl.firstChild);
  };

  // `field`: a carrier's row, the custom field it carries; `p` what the scan said of it - `orphan` where nothing but
  // the field keeps it out, `below` how many under it it keeps. `key`: the heading it is under.
  Run.prototype.addRow = function (t, e, field, p, key) {
    var self = this, below = (p && p.below) || 0, noun = t.label.toLowerCase();
    var row = el('label', field ? 'oc-orphan oc-prot' : 'oc-orphan');
    row.title = field ? '# Tick to take the custom field "' + C.tipEsc(field) + '" off this ' + noun + ' with **Unprotect²**\n' +
      (below ? 'Taking it off unprotects the ' + below + ' under it that it keeps, too. ' : '') + 'It is never deleted from here.\n' +
      '---\n' +
      'It is checked again first.'
      : (e.name + (e.disambiguation ? ' (' + e.disambiguation + ')' : '')) + idTag(e.id, e.name) + '\n\nTick to delete this ' + noun +
        ' with Delete²; it is checked again first.';
    var box = el('input');
    box.type = 'checkbox';
    box.checked = false;
    box.addEventListener('change', function () { self.disarm(); self.sync(); });
    row.appendChild(box);
    var a = el('a', 'oc-ent', e.name + (e.disambiguation ? ' (' + e.disambiguation + ')' : ''));
    a.href = t.route + e.id;
    a.target = linkTarget();
    a.rel = 'noopener noreferrer';
    entityTip(a, t.key, String(e.id));
    row.appendChild(a);
    if (t.kids && !t.kids(e) && C.leafGlyph) row.appendChild(C.leafGlyph('A leaf: no sub-' + noun + ' under it.'));
    row.appendChild(el('span', 'oc-id', '[' + e.id + ']'));
    // Core's mark for a tag, a performer or a studio linked to a stash-box, its links in its tooltip (the user, 2026-12-05: "The stash-box
    // mark: OC, PAT and CFBE: Yes"; "OC's mark on performers only: no, should be on all").
    // COMPAT: a Core with no `boxMark`, where nothing gets the mark (since GTTxCore 6.67.0); remove when the Core floor is 6.67.0.
    var sb = C.boxMark ? C.boxMark(e.stash_ids, t.key) : null;
    if (sb) row.appendChild(sb);
    if (field) row.appendChild(el('span', 'oc-id', String((e.custom_fields || {})[field])));
    if (p && p.orphan) row.appendChild(el('span', 'oc-id', 'orphan'));
    if (below) row.appendChild(el('span', 'oc-id', 'keeps ' + below + ' under it'));
    this.listEl.appendChild(row);
    this.found.push({ type: t.key, e: e, box: box, row: row, prot: !!field, field: field, below: below, key: key || t.key });
  };

  Run.prototype.writing = function () { return this.state === 'deleting' || this.state === 'protecting' || this.state === 'unprotecting'; };

  // Deleted, protected or unprotected: what this dialog has already done with a row.
  function settled(f) { return f.gone || f.protected || f.unprotected; }

  // What Delete takes: the orphans ticked and shown - never a protected row.
  // Every row shown and still open, by type and id, ticked or not: what a first press counts for. Ticked rows alone left
  // Protect Unticked, which acts on the others, free to widen when a fold or the Show strip showed more (review 2026-11-03).
  Run.prototype.tickedKey = function () {
    var self = this;
    return this.found.filter(function (f) { return !settled(f) && self.shown(f); })
      .map(function (f) { return f.type + ':' + f.e.id + (f.box.checked ? '+' : '-'); }).join();
  };
  Run.prototype.ticked = function () {
    var self = this;
    return this.found.filter(function (f) { return !f.prot && f.box.checked && !settled(f) && self.shown(f); });
  };

  // What Protect Unticked marks: every orphan shown and still open that is not ticked.
  Run.prototype.unticked = function () {
    var self = this;
    return this.found.filter(function (f) { return !f.prot && !f.box.checked && !settled(f) && self.shown(f); });
  };

  // What Unprotect takes: the protected rows ticked and shown.
  Run.prototype.tickedProt = function () {
    var self = this;
    return this.found.filter(function (f) { return f.prot && f.box.checked && !settled(f) && self.shown(f); });
  };

  // Every orphan shown.
  Run.prototype.tickAll = function (on) {
    if (this.state !== 'listing') return;
    var self = this;
    this.found.forEach(function (f) { if (!settled(f) && self.shown(f)) f.box.checked = on; });
    this.disarm();
    this.sync();
  };

  // One place for the footer: what each control may do now, and why not.
  Run.prototype.sync = function () {
    var busy = this.state === 'scanning' || this.writing() || this.state === 'undoing';
    var self = this, n = this.ticked().length, u = this.unticked().length, p = this.tickedProt().length;
    // While reading or writing, Core's busy cursor turns at the end of the progress line.
    if (busy && !this.spinEl) this.spinEl = this.progressRow.appendChild(C.busyCursor('span', 'oc-spin'));
    else if (!busy && this.spinEl) { if (this.spinEl.parentNode) this.spinEl.parentNode.removeChild(this.spinEl); this.spinEl = null; }
    var open = this.found.filter(function (f) { return !settled(f) && self.shown(f); }).length;
    var why = this.stale ? '# This page is running an older script than Stash has installed\nReload first.'
      : busy ? 'Not while the dialog is working.'
        : !n ? 'Tick what to delete first.'
          : this.protectedSinceScan ? '# What you just protected keeps what is under it, which this list was read without\n**Rescan** first.' : '';
    this.deleteBtn.disabled = !!why;
    var whyUn = this.stale ? '# This page is running an older script than Stash has installed\nReload first.'
      : busy ? 'Not while the dialog is working.' : !p ? 'Tick a protected row first.' : '';
    this.unprotectBtn.disabled = !!whyUn;
    this.show(this.unprotectBtn, p > 0 || this.confirming === this.unprotectBtn || this.state === 'unprotecting');
    var under = this.tickedProt().reduce(function (sum, f) { return sum + f.below; }, 0);
    if (this.confirming !== this.unprotectBtn) {
      this.unprotectBtn.textContent = (p ? 'Unprotect ' + p : 'Unprotect') + C.pressDots('write');
      this.unprotectBtn.title = whyUn || '# Take the exclusion custom field off the ' + plural(p, 'row') + ' ticked' +
        (under ? ', and so off the ' + under + ' under ' + (p === 1 ? 'it' : 'them') + ' that ' + (p === 1 ? 'it keeps' : 'they keep') : '') +
        '\nA scan then lists whatever of them nothing uses as orphans.\n' +
        '---\n' +
        (C.asks('write') ? 'Asks for a second press · each' : 'Each') + ' is checked again first · recorded in Undo History; **Undo** here puts the field back, ' +
        'locked or not.';
    }
    if (this.confirming !== this.deleteBtn) {
      this.deleteBtn.textContent = (n ? 'Delete ' + n : 'Delete') + C.pressDots('danger');
      this.deleteBtn.title = why || '# Delete the ' + plural(n, 'orphan') + ' ticked\n---\n' + (C.asks('danger') ? 'Asks for a second press; each' : 'Each') + ' is ' +
        'checked again first, and one that is used by then is left alone.';
    }
    var field = this.excl && this.excl.field;
    var whyNot = this.stale ? '# This page is running an older script than Stash has installed\nReload first.'
      : busy ? 'Not while the dialog is working.'
        : !field ? '# **Leave Out Entities Marked via This Custom Field, and Everything Under Them** is empty in **Exclusion Filters**\nSo there is no field ' +
          'to mark them with.'
          : !u ? 'Every orphan shown is ticked, or done with already.' : '';
    this.protectBtn.disabled = !!whyNot;
    this.show(this.protectBtn, this.found.length > 0);
    if (this.confirming !== this.protectBtn) {
      this.protectBtn.textContent = (u ? 'Protect ' + u + ' Unticked' : 'Protect Unticked') + C.pressDots('write');
      this.protectBtn.title = whyNot || '# Mark the ' + plural(u, 'orphan') + ' shown and not ticked with the custom field "' +
        C.tipEsc(field) + '", so no scan lists them again\n' +
        '**Undo** here takes the field back off, and so does **Unprotect**. ' + CFBE_NAME + ' locks the field by default, which stops an edit by hand ' +
        'from taking the protection off - never this dialog.\n' +
        '---\n' +
        (C.asks('write') ? 'Asks for a second press · each' : 'Each') + ' is checked again first · recorded in Undo History.';
    }
    this.show(this.stopBtn, this.writing());
    this.stopBtn.disabled = this.stopping;
    this.show(this.undoBtn, this.runs.length > 0);
    this.undoBtn.textContent = 'Undo' + C.pressDots('write');
    this.undoBtn.disabled = busy;
    this.rescanBtn.disabled = busy;
    this.rescanBtn.title = busy ? 'Not while the dialog is working.'
      : '# Look for orphans again, as the library is now\n**Undo** for what this dialog deleted is kept.';
    // A scan can always be left; a delete or an undo cannot be walked away from halfway.
    this.closeBtn.disabled = this.writing() || this.state === 'undoing';
    paintButton(this.closeBtn, !busy && !n && !p && !this.stale ? 'btn-success' : 'btn-secondary');
    // One exit, two words (the UI audit's A3; the user, 2026-11-23: "Cancel"): Cancel while a press of the write button
    // would write, Close once there is nothing to decline.
    // Protect N Unticked is a standing offer on what is *not* ticked, so it does not make the exit a Cancel: what is ticked does.
    var exitWord = (this.deleteBtn.disabled && this.unprotectBtn.disabled) ? 'Close' : 'Cancel';
    if (this.closeBtn.textContent !== exitWord) this.closeBtn.textContent = exitWord;
    this.closeBtn.title = exitWord === 'Cancel' ? '# Close this dialog without writing what is ticked\nWhat is listed stays as it is in the library.' : 'Close the dialog. Undo History keeps what was deleted.';
    this.found.forEach(function (f) { f.box.disabled = busy || settled(f); });
    this.selAllBtn.disabled = busy || this.found.every(function (f) { return settled(f) || f.box.checked || !self.shown(f); });
    this.unselAllBtn.disabled = busy || !(n + p);
    if (!this.found.length) this.selAllBtn.disabled = true;
    this.show(this.selAllBtn, open > 0);
    var boxes = this.filterEl.getElementsByTagName ? this.filterEl.getElementsByTagName('input') : [];
    for (var i = 0; i < boxes.length; i++) boxes[i].disabled = busy;
    this.show(this.unselAllBtn, open > 0);
  };

  // Core's `pressTwice`: Delete asks as a destructive button does, Protect and Unprotect as any other write.
  Run.prototype.pressDelete = function () { this.press(this.deleteBtn, 'danger', 'delete', this.deleteTicked); };
  Run.prototype.pressProtect = function () { this.press(this.protectBtn, 'write', 'protect', this.protectUnticked); };
  Run.prototype.pressUnprotect = function () {
    var under = this.tickedProt().reduce(function (n, f) { return n + f.below; }, 0);
    this.press(this.unprotectBtn, 'write', 'unprotect' + (under ? ' (+' + under + ' under)' : ''), this.unprotectTicked);
  };
  Run.prototype.press = function (btn, kind, verb, go) {
    if (btn.disabled) return;
    // The second press acts only on the rows the first was made on: a tick, Select All, a fold or the Show strip
    // since makes it a first press again (review 2026-11-02: Select All between the two deleted every row).
    if (C.pressTwice(this, btn, kind, verb, this.tickedKey())) go.call(this);
  };

  // A first press counts for the list it was made on, and for its own button: a scan, an undo, a
  // write or the other button's first press takes it back.
  Run.prototype.disarm = function () { C.pressDisarm(this); };

  // A row named as the log names it: a tag by its quoted name, anything else in quotes, then its id.
  function rowName(t, f) { return t.label + ' ' + (t.key === 'tags' ? tagQuoted(f.e.name, f.e.id) : '"' + f.e.name + '"') + ' [' + f.e.id + ']'; }
  function said(e) { return e && e.message ? e.message : String(e); }

  // Delete, Protect and Unprotect's one loop (review 2026-11-02 #38: written three times, a check one had and another
  // lacked was a bug). Per type, a chunk at a time, each chunk read again as it is now: one gone or renamed since, or that
  // `o.why(t, e, f)` names a reason for, is left alone with a SKIP line; the rest, each with its entity as it is now in
  // `f.now`, go to `o.write(c, go, n)`. The lease is renewed on a clock as well as per chunk - Core reads each entity whole
  // before a delete goes, which on a slow server can outlast it - and not past an hour: a request that never comes back
  // must not keep every sibling standing down. `o.ready`: what to wait for before the first chunk; `o.end(n, notReached)`
  // when the chunks run out or Stop is pressed, `n` the counts { done, left, failed }.
  Run.prototype.inChunks = function (all, o) {
    var self = this, n = { done: 0, left: 0, failed: 0 };
    this.disarm();
    this.state = o.state;
    this.stopping = false;
    this.sync();
    var lease = C.lease(PLUGIN_ID, o.lease, LEASE_TTL_MS), since = Date.now();
    var renewing = setInterval(function () { if (Date.now() - since < LEASE_CAP_MS) lease.renew(); else clearInterval(renewing); }, LEASE_TTL_MS / 3);
    var chunks = [];
    TYPES.forEach(function (t) {
      var mine = all.filter(function (f) { return f.type === t.key; });
      for (var i = 0; i < mine.length; i += DELETE_CHUNK) chunks.push({ t: t, list: mine.slice(i, i + DELETE_CHUNK) });
    });
    var at = 0;
    function next() {
      if (at >= chunks.length || self.stopping) {
        clearInterval(renewing);
        lease.release();
        self.state = 'listing';
        self.stopping = false;
        o.end(n, chunks.slice(at).reduce(function (k, c) { return k + c.list.length; }, 0));
        self.sync();
        return;
      }
      lease.renew();
      var c = chunks[at++];
      // Against the filters the list was drawn by: the settings saved since are the next Rescan's.
      // `readByIds`: Stash refuses the whole lookup where one id was deleted since the scan, and a row gone is only left alone.
      C.readByIds(c.list.map(function (f) { return f.e.id; }), function (some) {
        return gqlRequest('query OCRecheck { ' + orphanQuery(c.t, some) + ' }', null);
      })
        .then(function (res) {
          var now = {};
          ((((res || {})[c.t.key] || {})[c.t.list]) || []).forEach(function (e) { now[String(e.id)] = e; });
          var go = c.list.filter(function (f) {
            var e = now[String(f.e.id)];
            // The name too: the listed row is the entity it names, not whatever holds its id now.
            var why = !e ? 'gone already' : e.name !== f.e.name ? 'renamed since to "' + e.name + '"' : o.why(c.t, e, f);
            if (why) {
              n.left++;
              self.msg('SKIP', rowName(c.t, f) + ': left alone - ' + why + '.');
              return false;
            }
            f.now = e;
            return true;
          });
          return go.length ? o.write(c, go, n) : null;
        }, function (e) {
          n.failed += c.list.length;
          self.msg('ERROR', 'Checking a batch again failed, so none of it was ' + o.past + ': ' + said(e));
        })
        // A slip in the handlers above is said and the loop goes on, so the dialog never sticks.
        .then(next, function (e) {
          self.msg('ERROR', 'A batch went wrong after its ' + o.noun + ': ' + said(e));
          next();
        });
    }
    (o.ready || Promise.resolve()).then(next);
  };

  // Per type, a chunk at a time: checked again as it is now, then deleted through Core, which
  // reads each entity whole before it goes and records the delete under this plugin's name.
  Run.prototype.deleteTicked = function () {
    var self = this, all = this.ticked(), unrecorded = 0;
    this.msg('INFO', 'Deleting ' + plural(all.length, 'orphan') + '.');
    this.inChunks(all, {
      state: 'deleting', lease: 'Orphan Cleanup', past: 'deleted', noun: 'delete',
      why: function (t, e) { var why = keptBecause(t.key, e, self.excl); return why === 'used' ? 'used by now' : why; },
      write: function (c, go, n) {
        var d = deleteRecorded(c.t.key, go.map(function (f) { return f.e.id; }),
          { plugin: PLUGIN_SHORT_NAME, label: c.t.plural + ' deleted as orphans' });
        return d.sent.then(function () {
          go.forEach(function (f) {
            n.done++;
            f.gone = true;
            f.box.checked = false;
            f.row.style.textDecoration = 'line-through';
            C.updated(f.row);
            self.msg('DELETE', rowName(c.t, f));
          });
          self.sync();
          // What the history could not read first is a gap in it, said here as Undo History says it.
          return d.recorded.then(function (run) {
            if (!run) {
              unrecorded += go.length;
              self.msg('WARN', plural(go.length, c.t.label.toLowerCase(), c.t.plural.toLowerCase()) +
                ' deleted but not recorded in Undo History, so Undo cannot make ' + (go.length === 1 ? 'it' : 'them') + ' again.');
              return null;
            }
            self.runs.push(run);
            return coop().journal.runs().then(function (runs) {
              var head = runs.filter(function (r) { return r.id === run; })[0];
              if (head && head.note) self.msg('WARN', 'Undo History: ' + head.note + '.');
            }, function () {});
          });
        }, function (e) {
          n.failed += go.length;
          self.msg('ERROR', plural(go.length, c.t.label.toLowerCase(), c.t.plural.toLowerCase()) + ' could not be deleted: ' + said(e));
        });
      },
      end: function (n, notReached) {
        self.msg('INFO', 'Delete ' + (notReached ? 'stopped: ' : 'finished: ') + plural(n.done, 'orphan') + ' deleted' +
          (n.left ? ', ' + n.left + ' left alone' : '') + (notReached ? ', ' + notReached + ' not reached' : '') +
          (n.failed ? ', ' + plural(n.failed, 'failure') : '') + (unrecorded ? ', ' + unrecorded + ' not recorded in Undo History' : '') + '.');
        self.progressEl.textContent = plural(n.done, 'orphan') + ' deleted. ' + (self.runs.length
          ? 'Undo makes them again from Undo History, as the ↶ button in Stash\'s top bar does.' : '');
        var rest = self.unticked().length;
        if (rest && self.excl && self.excl.field) {
          self.msg('INFO', plural(rest, 'listed orphan was', 'listed orphans were') + ' left unticked. Protect ' + rest +
            ' Unticked² marks ' + (rest === 1 ? 'it' : 'them') + ' with the custom field "' + self.excl.field +
            '", so no scan lists ' + (rest === 1 ? 'it' : 'them') + ' again.');
        }
      },
    });
  };

  // One entity at a time, as its own update: the field through `partial` (Protect) or `remove` (Unprotect), so nothing
  // else the entity holds is touched; `back` is what Undo History writes to take it back.
  Run.prototype.writeEach = function (c, go, n, op) {
    var self = this;
    return go.reduce(function (p, f) {
      return p.then(function () {
        var w = op.input(f);
        return gqlRequest(op.query, { input: w.input }).then(function () {
          n.done++;
          f[op.flag] = true;
          f.box.checked = false;
          f.row.style.opacity = '0.6';
          C.updated(f.row);
          op.pass.add(c.t.key, f.e.id, f.e.name, w.input, w.back);
          self.msg(op.tag, rowName(c.t, f) + (w.more || ''));
        }, function (e) {
          n.failed++;
          self.msg('ERROR', rowName(c.t, f) + ' could not be ' + op.past + ': ' + said(e));
        });
      });
    }, Promise.resolve()).then(function () { self.sync(); });
  };

  // The day a mark is written: this computer's, as the siblings date a note - never UTC's, a day ahead through the evening west of Greenwich.
  function today() {
    var d = new Date(), two = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  }

  // Per type, a chunk at a time, checked again as it is now: one gone, renamed, used, or carrying
  // the field already is left alone. Recorded as one Undo History run.
  Run.prototype.protectUnticked = function () {
    var self = this, all = this.unticked(), field = this.excl.field;
    var value = 'Protected by ' + PLUGIN_NAME + ' on ' + today();
    var pass = coop().journal.pass({ plugin: PLUGIN_SHORT_NAME, label: 'Orphans protected with "' + field + '"' });
    this.msg('INFO', 'Protecting ' + plural(all.length, 'orphan') + ' with the custom field "' + field + '".');
    this.inChunks(all, {
      state: 'protecting', lease: 'Orphan Cleanup (protect)', past: 'protected', noun: 'write',
      why: function (t, e) {
        var why = keptBecause(t.key, e, self.excl);
        return why === 'marked via the exclusion custom field' ? 'protected already' : why === 'used' ? 'used by now' : why;
      },
      write: function (c, go, n) {
        return self.writeEach(c, go, n, { query: 'mutation OCProtect($input: ' + c.t.input + '!) { ' + c.t.update + '(input: $input) { id } }', flag: 'protected', tag: 'PROTECT', past: 'protected', pass: pass,
          input: function (f) {
            var cf = {};
            cf[field] = value;
            return { input: { id: String(f.e.id), custom_fields: { partial: cf } }, back: { id: String(f.e.id), custom_fields: { remove: [field] } } };
          } });
      },
      end: function (n, notReached) {
        pass.finish().then(function (line) { if (line) self.msg('INFO', line); });
        if (n.done) self.runs.push(pass.id);
        if (n.done) self.protectedSinceScan = true;
        self.msg('INFO', 'Protect ' + (notReached ? 'stopped: ' : 'finished: ') + plural(n.done, 'orphan') + ' protected' +
          (n.left ? ', ' + n.left + ' left alone' : '') + (notReached ? ', ' + notReached + ' not reached' : '') +
          (n.failed ? ', ' + plural(n.failed, 'failure') : '') + '.');
        self.progressEl.textContent = plural(n.done, 'orphan') + ' protected: no scan lists them while they carry "' + field +
          '". Undo takes the field back off.';
      },
    });
  };

  // Protect's inverse, after the same recheck: gone, renamed or no longer holding the field is left alone. A locked field
  // comes off like any other. Recorded as one Undo History run, whose undo puts the value back.
  Run.prototype.unprotectTicked = function () {
    var self = this, all = this.tickedProt();
    var pass = coop().journal.pass({ plugin: PLUGIN_SHORT_NAME, label: 'Exclusion custom field taken off' });
    this.msg('INFO', 'Unprotecting ' + plural(all.length, 'entity', 'entities') + '.');
    this.inChunks(all, {
      state: 'unprotecting', lease: 'Orphan Cleanup (unprotect)', past: 'unprotected', noun: 'write',
      // The field is taken off locked or not: a lock stops edits by hand, never this plugin's own (the user, 2026-11-22).
      why: function (t, e, f) { return !hasOwn(e.custom_fields || {}, f.field) ? 'no longer carries "' + f.field + '"' : ''; },
      write: function (c, go, n) {
        return self.writeEach(c, go, n, { query: 'mutation OCUnprotect($input: ' + c.t.input + '!) { ' + c.t.update + '(input: $input) { id } }', flag: 'unprotected', tag: 'UNPROTECT', past: 'unprotected', pass: pass,
          input: function (f) {
            // The old field beside it would keep it out still: taken off with it.
            var also = f.field !== LEGACY_FIELD && hasOwn(f.now.custom_fields, LEGACY_FIELD) ? [LEGACY_FIELD] : [], back = {};
            back[f.field] = f.now.custom_fields[f.field];
            if (also.length) back[LEGACY_FIELD] = f.now.custom_fields[LEGACY_FIELD];
            return { input: { id: String(f.e.id), custom_fields: { remove: [f.field].concat(also) } },
              back: { id: String(f.e.id), custom_fields: { partial: back } },
              more: ': "' + f.field + '"' + (also.length ? ' and the old "' + LEGACY_FIELD + '"' : '') + ' taken off' };
          } });
      },
      end: function (n, notReached) {
        pass.finish().then(function (line) { if (line) self.msg('INFO', line); });
        if (n.done) self.runs.push(pass.id);
        self.msg('INFO', 'Unprotect ' + (notReached ? 'stopped: ' : 'finished: ') + plural(n.done, 'entity', 'entities') + ' unprotected' +
          (n.left ? ', ' + n.left + ' left alone' : '') + (notReached ? ', ' + notReached + ' not reached' : '') +
          (n.failed ? ', ' + plural(n.failed, 'failure') : '') + '.');
        self.progressEl.textContent = plural(n.done, 'entity', 'entities') + ' unprotected: Rescan lists whatever of ' +
          (n.done === 1 ? 'it' : 'them') + ', or under ' + (n.done === 1 ? 'it' : 'them') + ', nothing uses. Undo puts the field back.';
      },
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
    this.msg('INFO', 'Undoing ' + plural(runs.length, 'run') + ' from Undo History.');
    var made = 0, failed = 0, left = 0, J = coop().journal;
    var who = function (type, id, name) { return TYPE_BY[type] ? TYPE_BY[type].label + ' "' + (name || '') + '" [' + id + ']: ' : ''; };
    runs.reduce(function (p, id) {
      return p.then(function () {
        // Undo History's own plan, so what it will not undo is said here rather than passed over. A field Custom Fields
        // Bulk Editor locks - the protect's field, by default - is undone all the same, Undo History saying so in one INFO line per field.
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
      self.msg('INFO', 'Undo finished: ' + plural(made, 'entity', 'entities') + ' put back' +
        (left ? ', ' + left + ' not undone' : '') + (failed ? ', ' + plural(failed, 'failure') : '') +
        '. Rescan to list what is an orphan now.');
      self.progressEl.textContent = 'Undone: ' + plural(made, 'entity', 'entities') + ' put back - a deleted one under a new id' +
        (left ? '; ' + left + ' not undone, the log says why' : '') + '.';
      self.sync();
    });
  };

  Run.prototype.msg = function (kind, message) {
    var line = el('div', 'oc-line oc-' + kind);
    line.textContent = '[' + kind + '] ' + message;
    idMarks(line);
    this.listEl.appendChild(line);
    this.logText.push('[' + kind + '] ' + message);
    this.logDropped += keepLog(this.logText);
    if (this.listEl.scrollTop != null) this.listEl.scrollTop = this.listEl.scrollHeight;
    return line;
  };

  Run.prototype.logLines = function () {
    var lines = [this.progressEl.textContent, ''];
    var self = this;
    TYPES.forEach(function (t) {
      self.found.filter(function (f) { return f.type === t.key; }).forEach(function (f) {
        lines.push((f.gone ? '[deleted] ' : f.protected ? '[protected] ' : f.unprotected ? '[unprotected] ' : f.prot ? (f.box.checked ? '[x] protected ' : '[ ] protected ') : f.box.checked ? '[x] ' : '[ ] ') + t.label + ' ' + (t.key === 'tags' ? tagQuoted(f.e.name, f.e.id) : '"' + f.e.name + '"') + ' [' + f.e.id + ']');
      });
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

  // ── The settings page ─────────────────────────────────────────────────────
  //
  // The siblings' description treatment and stale-script banner from Core's `settingsPage`, and
  // one row of its own opening the Exclusion Filters (Core's `settingsDialog`).
  var PAGE = C.settingsPage({
    id: PLUGIN_ID, name: PLUGIN_NAME, shortName: PLUGIN_SHORT_NAME, version: PLUGIN_VERSION,
    prefix: 'oc', keys: [], tasks: TASKS,
    readmeUrl: README_URL, readmeLabel: 'GTTx-OrphanCleanup/README.md', injectStyle: injectStyle,
  });

  var EXCLUSION_FIELDS = [
    { key: 'a1ExcludeFavorites', label: 'Leave Out Favorites', warn: 'semi',
      tip: '# Leave Out Favorites ((on by default))\n' +
        'A favorite tag, performer or studio is **never listed**. Groups have no favorite.' },
    { key: 'a2ExcludeStashBoxLinked', label: 'Leave Out Anything Linked to a Stash-Box', warn: 'semi',
      tip: '# Leave Out Anything Linked to a Stash-Box ((off by default))\n' +
        'A tag, performer or studio holding a stash-id - linked to StashDB or another stash-box - is **never listed**.' },
    { key: 'a3ExcludeWithTagName', label: 'Leave Out Entities Carrying This Tag', warn: 'semi', text: true, wide: true, tag: true,
      mark: function (v) { return C.tagMark(v); },
      tip: '# Leave Out Entities Carrying This Tag\n' +
        'A performer, studio or group carrying this tag is **never listed**, nor any tag below it, however far. The tag itself is ' +
        'never listed either.\n\n' +
        'Matched by the tag\'s name or an alias as Stash\'s own filters match a name, where `_` and `%` match any character.\n' +
        '---\n' +
        '🔗 beside the box opens the tag; a red ? says no tag has that name or alias, so it leaves nothing out. Empty, this filter is off.' },
    { key: 'a4ExcludeWithCustomFieldName', label: 'Leave Out Entities Marked via This Custom Field, and Everything Under Them', warn: 'semi',
      text: true, wide: true, cf: true, mark: function (v) { return v ? C.cfTipMark(v) : null; },
      tip: '# Leave Out Entities Marked via This Custom Field, and Everything Under Them\n' +
        'A tag, performer, studio or group holding this custom field is **never listed**, nor any tag, studio or group under one ' +
        'that holds it, however far - a child tag, child studio or sub-group.\n\n' +
        'An entity only carrying a tag that holds it is still listed.\n\n' +
        'Only the presence of the field matters - any value at all, even an empty one.\n' +
        '---\n' +
        'Empty, this filter is off.' },
    { key: 'a5ExcludeWithChildren', label: 'Leave Out Anything With Children', warn: 'semi',
      tip: '# Leave Out Anything With Children ((on by default))\n' +
        'A tag with child tags, a studio with child studios, or a group with sub-groups is **never listed**.\nOff :: ' +
        'one is listed when nothing else uses it, and deleting it leaves its children without that parent - **Undo** ' +
        'puts them back under it' },
    { key: 'a6ExcludeWithParent', label: 'Leave Out Anything With a Parent', warn: 'semi',
      tip: '# Leave Out Anything With a Parent ((off by default))\n' +
        'A tag with a parent tag, a studio with a parent studio, or a group inside another group is **never listed**.' },
  ];
  function exclusionSummary(st) {
    var tag = trim(st.a3ExcludeWithTagName), field = trim(st.a4ExcludeWithCustomFieldName), parts = ['Leaving out: '], n = 0;
    function add(p) { parts = parts.concat(n++ ? ['; '] : [], p); }
    if (st.a1ExcludeFavorites) add(['favorites']);
    if (st.a2ExcludeStashBoxLinked) add(['stash-box links']);
    if (tag) add(['tagged ', { text: '"' + tag + '"', hl: 'semi', tag: true, mark: function () { return C.tagMark(tag); } }]);
    if (field) add(['holding ', { cf: field, hl: 'semi' }]);
    if (st.a5ExcludeWithChildren) add(['anything with children']);
    if (st.a6ExcludeWithParent) add(['anything with a parent']);
    return n ? parts.concat('.') : 'Nothing is left out but the tags ᝯㄝₓ plugins work by.';
  }
  var _stored = null;
  function storedSettings() {
    if (!_stored) _stored = settingsOf(null);
    loadSettings(false).then(function (st) { _stored = st; }, function () {});
    return _stored;
  }
  var EXCLUSIONS = C.settingsDialog({
    id: PLUGIN_ID, shortName: PLUGIN_SHORT_NAME, prefix: 'oc', key: 'exclusions', title: 'Exclusion Filters',
    line: 'What is never listed as an orphan: favorites, anything linked to a stash-box, a tag, a custom field, ' +
      'anything with children, anything with a parent. Six settings, in a dialog.',
    fields: EXCLUSION_FIELDS, summary: exclusionSummary, settings: storedSettings,
    load: function () { return loadSettings(true); },
    saved: function (patch) { var c = storedSettings(); for (var k in patch) if (hasOwn(patch, k)) c[k] = patch[k]; },
  });

  // A field's default description - and its default lock - is filed as the plugin loads, as a default setting is seeded (the
  // user, 2026-11-23: "This is a default setting", initialized when default settings are), not as a dialog opens: once the
  // settings are read and Custom Fields Bulk Editor answers, once a page load. Quietly: there is no log to say it in.
  var _describeAsked = false, QUIET_RUN = { alive: false, msg: function () {} };
  function describeAtLoad() {
    if (_describeAsked) return;
    var api = (coop().api || {})[CFBE_ID];
    if (!api || typeof api.describeField !== 'function') return;
    _describeAsked = true;
    loadSettings(false).then(function (st) { Run.prototype.describeField.call(QUIET_RUN, st.a4ExcludeWithCustomFieldName); }, function () { _describeAsked = false; });
  }

  function tick() {
    try { describeAtLoad(); } catch (e) { console.error('[oc] describing the custom fields failed', e); }
    try {
      var group = PAGE.group();
      PAGE.decorate(group);
      if (group) EXCLUSIONS.tick(group);
    } catch (e) { console.error('[oc] settings tick failed', e); }
    try {
      C.paintTaskButtons(PLUGIN_NAME, TASKS, function () { return PLUGIN_BTN_VARIANT; });
    } catch (e) { console.error('[oc] task paint failed', e); }
  }

  if (window.addEventListener) {
    window.addEventListener('load', function () { tick(); });
    window.addEventListener('popstate', function () { setTimeout(tick, 300); });
  }
  C.pageTick(tick);
  tick();

  coop();
  // The field this plugin's filter keeps by, for Normalize Parent Tags' hierarchy to mark what it keeps: '' where
  // the filter is off.
  coop().api[PLUGIN_ID] = {
    version: PLUGIN_VERSION,
    keepField: function () {
      return loadSettings(false).then(function (st) { return String(st.a4ExcludeWithCustomFieldName || '').trim(); });
    },
  };

  window.__GTTx__.oc = {
    keptBecause: keptBecause,
    exclusionsOf: exclusionsOf,
    open: startRun,
    dialog: function () { return _active; },
  };
}());
