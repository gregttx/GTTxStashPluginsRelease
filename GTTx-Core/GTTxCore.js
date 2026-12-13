// ᝯㄝₓ Core - the shared half of the ᝯㄝₓ plugins.
//
// Every other plugin in this repo used to carry its own copy of the blocks below: the
// hover card, the tag tooltip, the custom-field mark, the Reload UI button, the button
// placement and ordering rules, the lease protocol's shared object, the one
// MutationObserver. Byte-identity across eight files was pinned by a test and copied by
// hand, and the copies still could not be proved *runnable* - one of them spelled a
// helper differently and threw a ReferenceError that no fixture reached.
//
// So they live here once, and the others bind them at load. Stash makes that safe:
// `ui: requires:` in a plugin's `.yml` is topologically sorted by `plugins.tsx`, and
// `useScript` sets `script.async = false`, so this script has finished running before
// any plugin that names it begins. See "Reference: a UI plugin can depend on another"
// in the repo-root AGENTS.md.
//
// It also carries the features that belong to no single plugin: the Scene Tagger's
// duration mismatch, and the developer switches.
(function () {
  'use strict';

  var PLUGIN_ID = 'GTTxCore';
  var PLUGIN_NAME = 'ᝯㄝₓ Core';
  var PLUGIN_SHORT_NAME = 'ᝯㄝₓ Core';
  var PLUGIN_VERSION = '7.0.0';
  var README_URL = 'https://github.com/gregttx/GTTxStashPluginsRelease/blob/main/GTTx-Core/README.md';
  var STYLE_ID = 'gttxcore-style';
  var SETTINGS_TTL_MS = 10000;
  var OBSERVE_MS = 100;
  var TICK_MS = 1000;

  function log(msg) { if (window.console && console.info) console.info(msg); }
  log('[gttxcore] GTTxCore.js ' + PLUGIN_VERSION + ' loaded. This is the running ' +
    "script's own version - the settings page reads the manifest instead, which can be " +
    'newer than the script your browser has cached.');

  // ── Installed once, replaceable by a newer evaluation ─────────────────────
  //
  // A second evaluation of this script into one page is not something Stash's Reload
  // plugins does - measured, and recorded in the repo-root AGENTS.md - but the suites do
  // it on purpose, and a library that latched would leave every caller bound to the
  // previous release's closures while the console reported the new version. So the newest
  // evaluation always wins: it overwrites the export, and the older one stops here rather
  // than registering a second observer and a second timer.
  var ns = window.__GTTx__;
  if (!ns || typeof ns !== 'object') ns = window.__GTTx__ = {};
  var _previous = ns.core;

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  // "3 scenes", "1 scene" - the count is always known where it is printed, so the "(s)"
  // these plugins used to write everywhere was never carrying information. An irregular
  // plural passes its own; everything else takes an "s".
  function plural(n, one, many) {
    return n + ' ' + (n === 1 ? one : (many || one + 's'));
  }

  // A "name contains" setting is a list of substrings, and a tag is excluded when its
  // name contains any one of them. Whitespace separates them by default, which costs
  // the ability to write a substring containing a space; `sep` buys it back by
  // separating on something the user's tag names never contain instead.
  //
  // Split on a *string*, never a RegExp: `.` and `|` are plausible separators and
  // would otherwise have to be escaped by the user. Each term is trimmed, so a list
  // written as "a, b" does not carry a leading space into the match, and empty terms
  // are dropped - a setting of nothing but separators must leave an empty list, never
  // a term matching every tag in the library.
  function splitTerms(value, sep) {
    var raw = String(value == null ? '' : value);
    var out = [];
    (sep ? raw.split(sep) : raw.split(/\s+/)).forEach(function (term) {
      var t = term.trim();
      if (t) out.push(t);
    });
    return out;
  }

  // The term the name contains, or null - a term rather than a boolean so a log can
  // say which one did it.
  function nameMatchesAny(name, terms) {
    for (var i = 0; i < terms.length; i++) {
      if (name.indexOf(terms[i]) !== -1) return terms[i];
    }
    return null;
  }

  // ── Picking the form control a staged change goes into ────────────────────
  //
  // `TagSelect` and `PerformerSelect` are used all over Stash, so a plugin that stages
  // into one has to pick the capture belonging to the form in front of the user. Two
  // requirements pull against each other, and each was a live bug when the other was
  // solved alone:
  //
  //  - **Newest alone picks the wrong control.** A second multi-select rendered after the
  //    edit form wins, and the staged tags go into someone else's box - which is the worse
  //    of the two failures, because it writes somewhere the user was not looking.
  //  - **Matching the expected contents alone goes stale.** Staging mutates the capture's
  //    own `values`, so the capture we wrote to keeps matching for ever; the moment the
  //    user edits the box by hand the plugin diffs against a list the form no longer
  //    holds and reports nothing to do.
  //
  // One rule covers both, and it is shorter than either: **newest first, skipping any
  // capture that shares nothing with what the form is expected to hold.** Recency decides,
  // and the contents are used only to recognize a stranger. A hand edit leaves an overlap
  // and is followed; a decoy shares nothing and is skipped; a second click with no
  // re-render in between finds the capture we mutated, which overlaps itself.
  //
  // **Preferring an exact match is the trap**, and it is the one both siblings were in: the
  // capture we staged into matches exactly for ever, so it beats the newer capture that
  // actually reflects the user's edit. The remaining gap is a hand edit that empties the
  // box completely, where there is nothing left to recognize - and no rule without a real
  // discriminator can do better than the newest of ours.
  //
  // `isMine(capture)` is the caller's own test for "this page's control", since each keys
  // its captures differently.
  function pickControl(captures, isMine, expectedIds) {
    var want = {};
    var any = false;
    (expectedIds || []).forEach(function (id) { want[String(id)] = true; any = true; });
    var newest = null;
    for (var i = captures.length - 1; i >= 0; i--) {
      var c = captures[i];
      if (!isMine(c)) continue;
      if (!newest) newest = c;
      if (!any) return c;
      var ids = (c.values || []).map(function (t) { return String(t.id); });
      for (var k = 0; k < ids.length; k++) {
        if (want[ids[k]]) return c;
      }
    }
    return newest;
  }

  // "..." is what a *caption* promises; a title quotes the caption inside a sentence,
  // where trailing dots are punctuation in the middle of one. Three plugins wanted this
  // one line, which is the whole rule for what lives here.
  function stripEllipsis(label) {
    return String(label).replace(/\.+$/, '');
  }

  function hasClass(node, name) {
    return (' ' + String((node && node.className) || '') + ' ').indexOf(' ' + name + ' ') !== -1;
  }

  // `cls` taken off `node`, and put back on where `on`; the node's other classes are left as
  // they are. Not `classList`: the suites' fake DOM has none.
  function toggleClass(node, cls, on) {
    var c = String(node.className || '').replace(new RegExp('\\s*\\b' + cls + '\\b', 'g'), '');
    node.className = (on ? c + ' ' + cls : c).replace(/^\s+/, '');
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  // One read shared by everyone who asks: the read in flight while it runs, however long it takes, and
  // its answer for `ttl` ms after it landed - a number, or a function of the answer (a miss kept shorter
  // than a hit). A new `key`, `force` or `drop()` reads afresh, and an older read landing after a newer
  // one started changes nothing. A failed read rejects its callers and keeps nothing, so the next asks
  // again; a read that must not hammer a failing server answers its last value instead (`last()`).
  function sharedRead(read, ttl) {
    var key, has = false, value, at = 0, wait = null;
    function get(k, force) {
      if (k !== key) { key = k; has = false; value = undefined; wait = null; }
      if (wait && !force) return wait;
      if (has && !force && Date.now() - at < (typeof ttl === 'function' ? ttl(value) : ttl)) return Promise.resolve(value);
      var mine = wait = Promise.resolve(k).then(read);
      mine.then(function (v) { if (wait !== mine) return; value = v; has = true; at = Date.now(); wait = null; },
        function () { if (wait === mine) wait = null; });
      return mine;
    }
    // The last answer, or undefined: for a caller that draws now and cannot wait.
    get.last = function () { return value; };
    get.drop = function () { has = false; wait = null; };
    return get;
  }

  // A plugin's stylesheet, put in the page once under its id.
  function styleOnce(id, css) {
    if (document.getElementById(id)) return;
    var style = document.createElement('style');
    style.id = id;
    style.textContent = css;
    (document.head || document.body || document.documentElement).appendChild(style);
  }
  function escapeRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  // Normalize Parent Tags' published API, where it answers `prepare`; null where it is missing or older.
  function nptApi() {
    var api = coop().api && coop().api.NormalizeParentTags;
    return api && typeof api.prepare === 'function' ? api : null;
  }
  // A write job's input sent: through its own `write` where it has one, else as `spec.mutation`.
  function jobWrite(job, input, op) {
    if (job.write) return job.write(input);
    return gqlRequest('mutation ' + op + '($input: ' + job.spec.input + '!) { ' + job.spec.mutation +
      '(input: $input) { id } }', { input: input });
  }
  // The tag of `tags` named `wanted`, else the first holding it as an alias; null where none does.
  // Exact and case-sensitive, where the server's EQUALS is neither. **Every name is tried before any
  // alias**: a tag called X and a different tag carrying X as an alias is a library a user can build,
  // and the one they named is the one they meant. Two passes rather than one loop with a remembered
  // fallback, because that loop's answer would depend on the order the list arrives in. Aliases are
  // matched on the same terms as the name because Stash shows them beside it and refuses to let two
  // tags share one, so a box holding an alias names exactly one tag. The raw `aliases`, not a list
  // collapsed for display: a match here has to be the comparison the name gets.
  function pickTagByNameOrAlias(tags, wanted) {
    var i;
    for (i = 0; i < tags.length; i++) if (tags[i] && tags[i].name === wanted) return tags[i];
    for (i = 0; i < tags.length; i++) {
      if (tags[i] && ((tags[i].aliases || []).indexOf(wanted) !== -1)) return tags[i];
    }
    return null;
  }

  function byClass(root, name) {
    if (!root || typeof root.querySelector !== 'function') return null;
    try { return root.querySelector('.' + name) || null; } catch (e) { return null; }
  }

  // The user's own browser session is the credential; no token is needed.
  function gqlRequest(query, variables) {
    return fetch('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: query, variables: variables }),
    }).then(gqlAnswer);
  }

  // **A file renamed in its folder** (`moveFiles`), `current` the name it has now. One that changes only letter case goes in two
  // steps, through a name of its own: Stash refuses it on a disk that ignores case, as its exists check finds the file itself
  // (read: `pkg/file/move.go:89-92`; seen on both test servers' Windows disks 2026-11-16, "file ... already exists"; the user,
  // 2026-11-16: "(b) go ahead"). The second step refused, the first is undone, and the error rejects as it came; that undone
  // too, the error says where the file is. Resolves once the file has `basename`.
  function caseOnly(a, b) {
    return a != null && b != null && a !== b && String(a).normalize('NFC').toLowerCase() === String(b).normalize('NFC').toLowerCase();
  }
  function moveFile(op, fileId, folderId, basename, current) {
    var one = function (name) {
      return gqlRequest('mutation ' + op + '($input: MoveFilesInput!) { moveFiles(input: $input) }',
        { input: { ids: [String(fileId)], destination_folder_id: folderId, destination_basename: name } });
    };
    if (!caseOnly(basename, current)) return one(basename);
    var dot = basename.lastIndexOf('.'), ext = dot > 0 ? basename.slice(dot) : '';
    var via = basename.slice(0, basename.length - ext.length) + '.gttx-case-' + Date.now().toString(36) + ext;
    return one(via).then(function () {
      return one(basename).then(null, function (e) {
        var said = e && e.message ? e.message : String(e);
        return one(current).then(function () { throw e; }, function () {
          throw new Error(said + ' - and putting its name back failed, so the file is named "' + via + '"');
        });
      });
    });
  }

  // **An "Also Known As:" block in a scene's details** - its heading alone on a line, at the start or after a blank line, the colon or
  // none, then a title a line to the next blank line or the end - as Scene Variants, Stash-Box Sync and Group Organizer have written
  // and read it, and the libraries a scraper filled without the colon (81 scenes of the user's, 2026-11-09). Or the heading with one
  // title after its colon on the same line, that line alone the block: what follows it is the details' own text (2 scenes, one
  // followed by a running time). The user, 2026-11-09: "Widen Core's 'Also Known As:' parser to the two forms the survey found ...
  // Go ahead". `{ titles, rest, found }`: the blocks' titles, and the details with each block taken out, the text before and after
  // it kept with one blank line between them.
  // The heading is a setting, **Alternate Titles Heading in Details**, "Also Known As" unless changed (the user, 2026-12-08: "Can we
  // make the string 'Also Known As:', for parsing Alt-titles in scene deail, configurable in a setting?"): read in any letter
  // case, its words apart by any white space, a colon typed after it in the setting dropped.
  var AKA_DEFAULT = 'Also Known As', _akaRe = { key: null };
  function akaName() { return trim(String(settings().e3AlsoKnownAs == null ? '' : settings().e3AlsoKnownAs).replace(/:\s*$/, '')) || AKA_DEFAULT; }
  function akaRes() {
    var name = akaName();
    if (_akaRe.key !== name) {
      var words = name.split(/\s+/).map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('\\s+');
      _akaRe = { key: name, head: new RegExp('^' + words + '\\s*:?$', 'i'), inline: new RegExp('^' + words + '\\s*:\\s*(\\S.*)$', 'i') };
    }
    return _akaRe;
  }
  function akaOf(details) {
    var AKA_HEAD = akaRes().head, AKA_INLINE = _akaRe.inline;
    var lines = String(details == null ? '' : details).replace(/\r\n?/g, '\n').split('\n'), titles = [], out = [], found = false, i = 0;
    while (i < lines.length) {
      var inline = (i === 0 || !trim(lines[i - 1])) ? AKA_INLINE.exec(trim(lines[i])) : null;
      if (inline) {
        found = true;
        titles.push(trim(inline[1]));
        i++;
        while (out.length && !trim(out[out.length - 1])) out.pop();
        while (i < lines.length && !trim(lines[i])) i++;
        if (out.length && i < lines.length) out.push('');
        continue;
      }
      if (AKA_HEAD.test(trim(lines[i])) && (i === 0 || !trim(lines[i - 1]))) {
        found = true;
        i++;
        while (i < lines.length && trim(lines[i])) { titles.push(trim(lines[i])); i++; }
        while (out.length && !trim(out[out.length - 1])) out.pop();
        while (i < lines.length && !trim(lines[i])) i++;
        if (out.length && i < lines.length) out.push('');
        continue;
      }
      out.push(lines[i]);
      i++;
    }
    return { titles: titles, rest: out.join('\n'), found: found };
  }

  // **A lookup by ids a deleted entity cannot fail** (the user, 2026-11-09: "1. Yes"). Stash refuses a whole `find<Type>s(ids:)`
  // when one id names nothing - its FindMany, "<type> with id N not found" (`pkg/sqlite/<type>.go`) - and one
  // naming an id twice (`internal/api/input.go`, `validateIDList`). `ask(ids)` sends the lookup for the ids it is handed: each is
  // handed once, and on a "not found" the lookup is asked again without that id, so what is gone is only missing from the answer.
  // Never asked with none: Stash reads an empty `ids` as no filter at all, every entity. Resolves to `ask`'s answer, or null when
  // no id is left; any other error rejects as it came.
  function readByIds(ids, ask) {
    var left = [], seen = {};
    (ids || []).forEach(function (x) { var k = String(x); if (k && !hasOwn(seen, k)) { seen[k] = true; left.push(k); } });
    var round = function () {
      if (!left.length) return Promise.resolve(null);
      return Promise.resolve().then(function () { return ask(left.slice()); }).then(null, function (e) {
        var m = /\bwith id (\d+) not found\b/.exec((e && e.message) || ''), at = m ? left.indexOf(m[1]) : -1;
        if (at === -1) throw e;
        left.splice(at, 1);
        return round();
      });
    };
    return round();
  }

  // A GraphQL answer's data, or an error: GraphQL's own messages as they are, and an answer that is no GraphQL - a 401, a
  // proxy's 502 page - by its status, where it was "Unexpected token <" (review 2026-11-02). `ok === false`, not `!ok`: an
  // answer that does not say is read as before.
  // `unanswered` on that error: no GraphQL came back, so a write may have landed behind it - except a 4xx, a request Stash
  // (or what stands in front of it) refused (review 2026-11-03: NPT took a proxy's 504 for a write that failed).
  function gqlAnswer(resp) {
    var said = function () {
      return Object.assign(new Error('Stash answered HTTP ' + resp.status + (resp.statusText ? ' ' + resp.statusText : '') + ', not GraphQL'),
        { unanswered: !(resp.status >= 400 && resp.status < 500) });
    };
    return resp.json().then(function (json) {
      if (json && json.errors) throw new Error(json.errors.map(function (e) { return e.message; }).join('; '));
      if (!json || resp.ok === false) throw said();
      return json.data;
    }, function () { throw said(); });
  }

  // **The plugin id is a parameter here where it was a constant in every copy.** These
  // two find a *caller's* settings row, not this plugin's, so the one thing that made the
  // block plugin-specific becomes the one thing the caller passes.
  function settingElement(pluginId, key) {
    return document.getElementById('plugin-' + pluginId + '-' + key);
  }

  function settingRow(pluginId, key) {
    var node = settingElement(pluginId, key);
    for (var d = 0; node && d < 10; d++, node = node.parentElement) {
      if (hasClass(node, 'setting')) return node;
    }
    return null;
  }


  // The plugins' shared state, under the one global this repo takes. Never read off or written
  // to a bare `window.StashPluginCoop`: that name is anybody's, and adopting an object found
  // there would hand a stranger our leases.
  function coopObject() {
    var ns = window.__GTTx__;
    if (!ns || typeof ns !== 'object') ns = window.__GTTx__ = {};
    var c = ns.StashPluginCoop;
    if (!c || typeof c !== 'object') c = ns.StashPluginCoop = {};
    return c;
  }

  // **Every field, not the subset one caller happens to use.** The plugins each brought
  // the object into a slightly different shape - `order` in the three that place buttons,
  // `api` in the two that publish one - and whichever loaded first decided which fields
  // the next one found. One owner means one shape.
  function coop() {
    var c = coopObject();
    if (!c.leases) c.leases = [];          // [{ owner, label, until }]
    if (!c.respecters) c.respecters = {};  // { pluginId: true }
    if (!c.declares) c.declares = {};      // { pluginId: [pathId, ...] }
    if (!c.order) c.order = {};            // { pluginId: priority }
    if (!c.api) c.api = {};                // { pluginId: <what it answers for others> }
    if (!c.staleUI) c.staleUI = {};        // { pluginId: true } - and the Dev Mods demo
    if (!c.settling) c.settling = {};      // { 'type:id': [{ promise, done }] } - see `settle`
    if (!c.waiting) c.waiting = {};        // { 'type:id': [{ owner, until }] } - see `settled`
    return c;
  }

  // ── A save settles: reactions say so, and a watcher of the same save waits ──
  //
  // Two plugins can answer one save of one entity: one reacts to it by writing more
  // onto the entity, another reads what the save changed and offers to copy it
  // elsewhere. The second cannot see the first's write - it comes later, under a
  // lease, as a bulk mutation - so it offered the save's own changes and nothing a
  // sibling added. `settle(type, id)` is a reacting plugin saying "I am about to act
  // on this entity", registered synchronously in its fetch wrapper the moment it sees
  // the save, and returns the release to call when the reaction is over - written,
  // canceled or failed. `settled(type, ids, timeoutMs)` is the watcher waiting for
  // every registration on those ids before it reads the entity again; it resolves
  // true when they all released and false on the timeout, and at once when nothing
  // registered. A reaction that asks the user first holds its registration through
  // the question, which is the point: the watcher's offer comes after the answer.
  // `who`, where given, names the reaction, so a watcher that reacts too can wait for everyone but
  // itself (`settled`'s `owner`).
  function settle(type, id, who) {
    var c = coop(), key = type + ':' + id;
    var entry = { who: who || '' };
    entry.promise = new Promise(function (res) { entry.done = res; });
    (c.settling[key] = c.settling[key] || []).push(entry);
    var released = false;
    return function () {
      if (released) return;
      released = true;
      var list = c.settling[key] || [];
      var i = list.indexOf(entry);
      if (i !== -1) list.splice(i, 1);
      if (!list.length) delete c.settling[key];
      entry.done();
    };
  }

  function settled(type, ids, timeoutMs, owner) {
    var c = coop(), waits = [], keys = [];
    (ids || []).forEach(function (id) {
      var key = type + ':' + id;
      var list = (c.settling[key] || []).filter(function (e) { return !owner || !e.who || e.who !== owner; });
      list.forEach(function (e) { waits.push(e.promise); });
      if (list.length) keys.push(key);
    });
    if (!waits.length) return Promise.resolve(true);
    // Who waits, and until when, on `coop().waiting` under the same keys - so the
    // reaction holding the save can say so in its dialog, and say when the wait ran out.
    var ms = timeoutMs || 30000;
    var w = { owner: owner || '', until: Date.now() + ms };
    keys.forEach(function (k) { (c.waiting[k] = c.waiting[k] || []).push(w); });
    function forget() {
      keys.forEach(function (k) {
        var l = c.waiting[k] || [], i = l.indexOf(w);
        if (i !== -1) l.splice(i, 1);
        if (!l.length) delete c.waiting[k];
      });
    }
    return new Promise(function (res) {
      var t = setTimeout(function () { forget(); res(false); }, ms);
      Promise.all(waits).then(function () { clearTimeout(t); forget(); res(true); });
    });
  }

  // The waiter with the least time left on any of these ids, `{ owner, until }`, or null.
  function waitingOn(type, ids) {
    var c = coop(), best = null;
    (ids || []).forEach(function (id) {
      (c.waiting[type + ':' + id] || []).forEach(function (w) {
        if (!best || w.until < best.until) best = w;
      });
    });
    return best;
  }

  // ── A run's log, bounded ──────────────────────────────────────────────────
  //
  // The log a run keeps is for Copy Log, so it grows with the run rather than with the
  // screen: every dialog here renders only its last thousand lines and held all of
  // them. A library-wide pass can write millions - one Normalize Parent Tags run over
  // 100,000 scenes and 1,000,000 images kept 9.8 million, gigabytes of strings, next to
  // a plan that was already the largest thing in the page.
  //
  // So the array is bounded and says what it dropped, which the copy then says too. The
  // oldest tenth goes at once rather than a line per line, so a run pays for the trim
  // once every `cap / 10` lines instead of on every one of them.
  var LOG_KEEP = 200000;
  var LOG_KEEP_MIN = 1000;
  var LOG_KEEP_MAX = 5000000;

  // The setting, when it has been read and is a number in range; the default until then.
  // Read off the cache rather than awaited: this is called once per line written, and a
  // cap that starts at the default and moves on the next settings read is what a caller
  // can afford.
  function logKeep() {
    var n = parseInt(settings().a5LogLinesKept, 10);
    if (isNaN(n)) return LOG_KEEP;
    return Math.max(LOG_KEEP_MIN, Math.min(LOG_KEEP_MAX, n));
  }

  function keepLog(lines, cap) {
    var max = cap || logKeep();
    if (lines.length <= max) return 0;
    var drop = Math.max(1, Math.round(max / 10));
    lines.splice(0, drop);
    return drop;
  }

  // The line a copy opens with when the oldest lines are gone, or ''.
  function droppedLine(dropped, kind) {
    if (!dropped) return '';
    return '[' + (kind || 'INFO') + '] The first ' + dropped + ' lines of this log were dropped to keep it ' +
      'within ᝯㄝₓ Core\'s Maximum Log Lines Kept, so this copy begins after them.';
  }

  // **The two-argument shape, which is what seven of the eight callers used.**
  // `NormalizeParentTags` passed a button and two captions and did the flash in here; the
  // rest passed a callback and did their own, which is the one that composes - a caller
  // that wants to say something other than "Copied" can, and a caller with no button at
  // all still works.
  //
  // Stash is commonly served over plain HTTP on a LAN, where the async clipboard API does
  // not exist at all, so the textarea fallback is what makes this work for the users most
  // likely to press the button.
  function copyToClipboard(text, done) {
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        if (ta.select) ta.select();
        var ok = document.execCommand ? document.execCommand('copy') : false;
        document.body.removeChild(ta);
        return ok;
      } catch (e) {
        return false;
      }
    }
    var nav = window.navigator;
    if (nav && nav.clipboard && nav.clipboard.writeText) {
      nav.clipboard.writeText(text).then(function () { done(true); },
        function () { done(fallback()); });
      return;
    }
    done(fallback());
  }
  // **The player's current time, copied on a click** as `@<time>`, and on a double click with its scene before it, `Scene <id> @<time>`
  // (the user, 2026-11-25: "copy current time in playable scene, with 'Scene <id> @' prefix, when clicking on the current time"; then
  // 2026-11-28: "Single click: Copy "@<time>" only. Double Click: Copy "Scene <id> @<time>" as today"). Both are forms a note reads as
  // a link to that moment (`TIME_IN`): the first of the scene the note is on. **One copy a gesture**: a click waits `DOUBLE_MS` to
  // learn whether another follows on the same time, then copies the short form; a second click within it copies the long form
  // instead, and any more of the same gesture copy nothing. A double click once sent two copies a moment apart - the short one at
  // its first click, the long one after - and on the user's computer the second did not land (2026-11-29: "I cannot double click on
  // the current time. Only single click works.", "after one, paste give "@1:23"", then, with the two sent in order: "I am able to
  // occasionally get "Scene <id> @1:23", but not systematically, and after what seems like a tripple of quadruple click" - never
  // reproduced on the two test servers, where both landed; "go ahead with one copy per gesture"). The second click is told from the
  // clicks alone, never from the browser's double-click event. Both forms are read at the first click: the time meant is the one
  // pressed. The time takes no text selection, which a double click would start on it. A page with no async clipboard - one served
  // over plain http from another address - copies through a textarea, which a browser may refuse outside the click itself: there
  // nothing waits, and a double click sends its two copies as before. The
  // time as the player shows it, on a scene's own page; '' where it shows none yet or the page is no scene's - nothing is copied
  // then, and the click says so. **Copy the Player's Time on a Click** (`a4dPlayerTime`, on by default; the user, 2026-11-25: "Add a
  // setting for copy current time in core, On by default.") turns it off: its style is switched off with it, so the time takes no
  // press again, as Stash draws it. The setting comes with any settings read of the page (`applyLogMods`); a scene's page that has
  // made none makes one as the pointer first reaches the player. shortcut: on until that read answers, a few milliseconds.
  var _playerTimeStyle = null, _playerTimeOff = false;
  function playerTimeSet(raw) {
    _playerTimeOff = hasOwn(raw, 'a4dPlayerTime') && !truthy(raw.a4dPlayerTime);
    if (_playerTimeStyle) _playerTimeStyle.disabled = _playerTimeOff;
  }
  // `plain`: the time as the player shows it. Otherwise to the hundredth of a second, off the video's own clock (the user,
  // 2026-12-05: "on every click with decimal, on Shift held without") - cut, never rounded, so the link a note makes of it
  // does not land past the moment - and as shown where the page has no video to ask.
  function playerTimeText(node, withScene, plain) {
    var at = /^\/scenes\/(\d+)(?:[/?#]|$)/.exec((window.location || {}).pathname || '');
    var shown = node && node.querySelector ? node.querySelector('.vjs-current-time-display') : null;
    var t = shown ? String(shown.textContent || '').trim() : '';
    if (!at || !/^\d{1,3}(?::[0-5]\d){1,2}$/.test(t)) return '';
    var player = node.closest ? node.closest('.video-js') : null, video = player ? player.querySelector('video') : null, s = video ? Number(video.currentTime) : NaN;
    if (!plain && isFinite(s) && s >= 0) {
      var c = Math.floor(s * 100 + 1e-6), sec = Math.floor(c / 100), hh = Math.floor(sec / 3600), mm = Math.floor(sec % 3600 / 60);
      var two = function (n) { return (n < 10 ? '0' : '') + n; };
      t = (hh ? hh + ':' + two(mm) : String(mm)) + ':' + two(sec % 60) + '.' + two(c % 100);
    }
    return (withScene ? 'Scene ' + at[1] + ' ' : '') + '@' + t;
  }
  function installPlayerTime() {
    if (!document.addEventListener) return;
    // Its own few rules, in from the start: Stash's player takes no press on its times (`.video-js .vjs-time-control`,
    // `pointer-events: none`, ScenePlayer/styles.scss), so this one is given back its own before anything of Core's is drawn. Lit as
    // Custom Fields Bulk Editor lights a value copied, or one that could not be.
    var style = _playerTimeStyle = el('style'), asked = false;
    style.id = 'gttx-playtime-style';
    style.textContent = '.video-js .vjs-control-bar .vjs-current-time{pointer-events:auto;cursor:pointer;border-radius:3px;-webkit-user-select:none;user-select:none;}' +
      '.gttx-copied{background:var(--gttx-match-bg,#3f6b46);}.gttx-copy-failed{background:var(--gttx-error-bg,#7a3b3b);}';
    (document.head || document.documentElement).appendChild(style);
    style.disabled = _playerTimeOff;
    // Marked at its first hover or press, before the tooltips' own listener reads it: the class makes its tooltip Core's. No scene id
    // in the words: Stash keeps the player from one scene of a queue to the next. No example either: a tooltip draws one as a link,
    // to a scene that is not there (seen in the demo, 2026-11-25).
    var mark = function (e) {
      var n = e.target && e.target.closest ? e.target.closest('.vjs-current-time') : null;
      if (!asked && !_settings && e.target && e.target.closest && e.target.closest('.video-js')) { asked = true; loadSettings(); }
      if (_playerTimeOff) return null;
      if (!n || hasClass(n, 'gttx-playtime')) return n;
      toggleClass(n, 'gttx-playtime', true);
      n.title = '# Click to copy this time\nA click copies **@** and the time, to the hundredth of a second. A double click copies it with its scene before it - ' +
        '**Scene**, this scene\'s id, **@** and the time. With Shift held, either copies the time as shown here, without the hundredths.\n\nAn annotation or a review\'s reason shows either as a link to this ' +
        'moment: the short one where the note is on this scene, the long one anywhere.';
      return n;
    };
    document.addEventListener('mouseover', mark, true);
    var DOUBLE_MS = 300, first = null;   // the gesture under way: { n, at, short, long, timer, doubled }
    var put = function (n, text) {
      var done = function (ok) {
        toggleClass(n, ok ? 'gttx-copied' : 'gttx-copy-failed', true);
        setTimeout(function () { toggleClass(n, 'gttx-copied', false); toggleClass(n, 'gttx-copy-failed', false); }, 900);
      };
      if (text) copyToClipboard(text, done); else done(false);
    };
    document.addEventListener('click', function (e) {
      var n = mark(e), now = Date.now(), g = first;
      if (!n) return;
      if (g && g.n === n && now - g.at < DOUBLE_MS) {
        g.at = now;   // a third click, and a fourth, are of the same gesture
        if (g.doubled) return;
        g.doubled = true;
        clearTimeout(g.timer);
        put(n, g.long);
        return;
      }
      g = first = { n: n, at: now, short: playerTimeText(n, false, !!e.shiftKey), long: playerTimeText(n, true, !!e.shiftKey), timer: null, doubled: false };
      var nav = window.navigator;
      if (nav && nav.clipboard && nav.clipboard.writeText) g.timer = setTimeout(function () { put(n, g.short); }, DOUBLE_MS);
      else put(n, g.short);
    });
  }


  // **Custom Fields Bulk Editor's Locked Custom Fields list**, asked for every plugin that
  // writes a custom field. A lock means a field's name, description, presence and value
  // cannot change; adding it where an entity has none is allowed. Resolves to that
  // plugin's worker `{ names, isLocked(name) }`, to null where nothing publishes one -
  // nothing is locked, and a caller says so - or to false where the publisher is there and
  // could not answer, which a caller treats as every custom field locked: a lock that
  // could not be read is not one to guess past. The rule stays with its owner; this is
  // only the asking.
  function fieldLocks() {
    var api = coop().api && coop().api.CustomFieldsBulkEditor;
    if (!api || typeof api.locks !== 'function') return Promise.resolve(null);
    return Promise.resolve().then(function () { return api.locks(); })
      .then(function (w) { return w && typeof w.isLocked === 'function' ? w : false; },
        function () { return false; });
  }

  // **A button keeps its size through a temporary caption.** "Copied" is narrower than
  // "Copy Log" and "Working…" wider than "Add Tags", and either moves every button after
  // it in the row for as long as the caption stays - under a pointer that has just
  // clicked there, with Delete two buttons along. Called before the caption changes, it
  // pins `min-width` to the laid-out width, once; a zero width is a button not laid out
  // yet and is not pinned. A caption longer than the label still grows the button, so a
  // caller keeps those short - a sign and a count, one word.
  function holdWidth(btn) {
    if (btn && btn.style && !btn.style.minWidth && btn.offsetWidth > 0) {
      btn.style.minWidth = btn.offsetWidth + 'px';
    }
  }

  // **A button that asks twice** - one copy for every plugin (the user, 2026-11-25: "We need to harmonize double presses. They act as
  // a protection against accidental press of dangereous buttons ... make it an otional setting in Core, for each category found";
  // the classes agreed the same day). A button's class says whether it asks:
  //   `tick`    a line's own button, beside its tick box                       Ask Twice: Buttons Beside Ticks, on
  //   `danger`  it deletes what Undo History can bring back                    Ask Twice: Destructive Buttons, on
  //   `all`     an "All" button: lines nobody ticked one by one                Ask Twice: "All" Buttons, on
  //   `leave`   Cancel, Close or Escape discarding what was typed              Ask Twice: Leaving With Unsaved Changes, on
  //   `write`   any other write: Apply, Undo, Protect, Save                    Ask Twice: Other Writes, off
  //   `always`  what Undo History cannot take back: asked whatever is set      no switch
  // `if (!C.pressTwice(run, btn, kind, verb, key)) return;` opens a button's handler: true where the press is the one to act on -
  // its class does not ask, or this is the second press within `PRESS_MS` on the same `key` - else false, the button now reading
  // "Press again to <verb>" ("Press again" with no verb: a line's button has no room for more). `key` is what the first press was
  // made on - the ticked rows, say: changed since, the press is a first one again (review 2026-11-02: Select All between the two
  // presses deleted every row). `run` holds the one armed button of its dialog as `run.confirming`, for a redraw that reads it;
  // `run.sync()`, where it has one, redraws once the time is up. `pressDisarm(run)` takes a first press back: a scan, a write, an
  // undo, a close. `pressDots(kind)` is the "²" a caption ends in while its button asks, '' while not.
  //
  // While a button is armed its caption is held: a redraw writing the usual caption meanwhile is kept for when the arm ends, never
  // shown over the question - so a dialog's redraw needs no check of its own (a caption written over "Press again" left a button
  // armed and saying nothing of it).
  var PRESS_MS = 4000;
  var ASK_KEYS = { tick: 'a4eAskTicks', danger: 'a4fAskDestructive', all: 'a4gAskAll', leave: 'a4hAskLeaving', write: 'a4iAskWrites', native: 'a4jAskNative' };
  // Core's own settings as the last read that held them gave them: a read of other plugins alone leaves them as they were, never
  // back at their defaults (a switch turned off read as on again after such a read, in the suites, 2026-11-25).
  var _coreRaw = {};
  function coreRawTake(plugins) { if (plugins && hasOwn(plugins, PLUGIN_ID)) _coreRaw = plugins[PLUGIN_ID] || {}; }
  function asks(kind) {
    var k = ASK_KEYS[kind];
    return !k || truthy(hasOwn(_coreRaw, k) ? _coreRaw[k] : DEFAULTS[k]);
  }
  // "²", not "...": the dots say a dialog opens first, and nothing else (the user, 2026-12-07: "The ... is more an indicator of modal
  // dialog coming up first before any action taken"; "replace the '...' by '²' (exponent 2) added after the words or symbol of double
  // press button and keep the '...' to button leading to a modal dialog"). The name is from when it was dots.
  function pressDots(kind) { return asks(kind) ? '²' : ''; }
  function pressDisarm(run) {
    if (!run) return;
    clearTimeout(run.confirmTimer);
    var b = run.confirming;
    run.confirming = null;
    run.armedKey = undefined;
    if (b && b._gttxPressRest) b._gttxPressRest();
  }
  function pressTwice(run, btn, kind, verb, key) {
    if (run.confirming === btn && run.armedKey === key) { pressDisarm(run); return true; }
    pressDisarm(run);
    if (!asks(kind)) return true;
    var was = btn.textContent, shown = verb ? 'Press again to ' + verb : 'Press again';
    holdWidth(btn);
    btn.textContent = shown;
    // Its own `textContent` while armed, over the element's: what a redraw writes is kept, the question stays.
    Object.defineProperty(btn, 'textContent', { configurable: true, enumerable: true,
      get: function () { return shown; }, set: function (v) { was = v; } });
    btn._gttxPressRest = function () { btn._gttxPressRest = null; delete btn.textContent; btn.textContent = was; };
    run.confirming = btn;
    run.armedKey = key;
    run.confirmTimer = setTimeout(function () { pressDisarm(run); if (typeof run.sync === 'function') run.sync(); }, PRESS_MS);
    return false;
  }

  // **Stash's own red buttons ask twice** - Ask Twice: Stash's Red Buttons, on (the user, 2026-12-04: "a double press guard
  // option, On by default, for all native Stash Red buttons"). A person's press on a red button Stash drew - told by React's own
  // key on the node, so never a plugin's button, which asks by `pressTwice` - is stopped on its way down, before React hears of
  // it, and "Press again" lies over the button for `PRESS_MS`; a second press on that same node goes through untouched. Nothing
  // of Stash's is changed for it - no caption, class or attribute, which React would write over or trip on: the label is a
  // node of Core's own on the body, and takes no press. A press anywhere else, or a scroll, takes the first press back. A
  // script's `click()` is not a person's press and is never held.
  var _nativeArm = { btn: null, tip: null, timer: null };
  function nativeDisarm() {
    clearTimeout(_nativeArm.timer);
    var tip = _nativeArm.tip;
    _nativeArm.btn = _nativeArm.tip = null;
    if (tip && tip.parentNode) tip.parentNode.removeChild(tip);
  }
  function reactDrawn(node) {
    return Object.keys(node).some(function (k) { return k.indexOf('__reactFiber$') === 0 || k.indexOf('__reactInternalInstance$') === 0; });
  }
  // A dialog of Stash's own that a held red press opened is the second ask, and its red button acts at one press; a dialog
  // opened any other way - a menu's Delete... - has had no ask, so its red button is held as any is (the user, 2026-12-05:
  // "hold red dialog's button only when no red press opened it"). Which it is, is told by when the dialog came: a `.modal`
  // not on the page as the held press went through, and there within `NATIVE_OPENS_MS` of it. One slower than that asks twice.
  var NATIVE_OPENS_MS = 1500, _nativeOpen = null, _nativeAsked = [];   // the dialogs a held press opened, while on the page
  function nativeOpens() {
    var seen = document.querySelectorAll('.modal'), open = _nativeOpen = { at: Date.now(), had: [] };
    for (var i = 0; i < seen.length; i++) open.had.push(seen[i]);
    setTimeout(function () {
      var now = document.querySelectorAll('.modal');
      _nativeAsked = _nativeAsked.filter(function (m) { return document.contains(m); });
      for (var j = 0; j < now.length; j++) if (open.had.indexOf(now[j]) === -1) _nativeAsked.push(now[j]);
    }, NATIVE_OPENS_MS);
  }
  function nativeAsked(modal) {
    return _nativeAsked.indexOf(modal) !== -1 || (!!_nativeOpen && Date.now() - _nativeOpen.at < NATIVE_OPENS_MS && _nativeOpen.had.indexOf(modal) === -1);
  }
  function nativeAsk(ev) {
    var was = _nativeArm.btn, t = ev && ev.target, btn = t && typeof t.closest === 'function' ? t.closest('.btn.btn-danger, .btn.btn-outline-danger') : null;
    nativeDisarm();
    if (!btn || !ev.isTrusted || btn.disabled || !asks('native') || !reactDrawn(btn)) return;
    if (btn === was) { nativeOpens(); return; }
    var modal = btn.closest('.modal');
    if (modal && nativeAsked(modal)) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    var r = btn.getBoundingClientRect(), tip = document.createElement('div');
    tip.className = 'gttx-pressagain';
    tip.textContent = 'Press again';
    tip.style.cssText = 'position:fixed;z-index:2147483000;pointer-events:none;display:flex;align-items:center;justify-content:center;box-sizing:border-box;' +
      'padding:0 .5rem;white-space:nowrap;font-weight:600;border-radius:4px;background:var(--gttx-highlight,#ffc107);color:#10161a;' +
      'left:' + (r.left + r.width / 2) + 'px;top:' + r.top + 'px;min-width:' + r.width + 'px;height:' + r.height + 'px;transform:translateX(-50%);';
    document.body.appendChild(tip);
    _nativeArm.btn = btn;
    _nativeArm.tip = tip;
    _nativeArm.timer = setTimeout(nativeDisarm, PRESS_MS);
  }
  // One listener a page, whichever copy of Core is the newest: it calls through the namespace.
  ns.nativeAsk = nativeAsk;
  ns.nativeDisarm = nativeDisarm;
  if (!ns.nativeAskWired && document.addEventListener) {
    ns.nativeAskWired = true;
    document.addEventListener('click', function (ev) { ns.nativeAsk(ev); }, true);
    document.addEventListener('scroll', function () { ns.nativeDisarm(); }, true);
  }

  function domBus() {
    var ns = window.__GTTx__;
    if (!ns || typeof ns !== 'object') ns = window.__GTTx__ = {};
    var bus = ns.domBus;
    if (bus && typeof bus.subscribe === 'function') return bus;
    bus = ns.domBus = { subs: [], observing: false };
    bus.notify = function () {
      for (var i = 0; i < bus.subs.length; i++) {
        try { bus.subs[i](); } catch (e) { /* one subscriber must not silence the rest */ }
      }
    };
    bus.subscribe = function (fn) {
      if (bus.subs.indexOf(fn) === -1) bus.subs.push(fn);
      if (bus.observing || typeof MutationObserver !== 'function') return bus.observing;
      var root = document.getElementById('root') || document.body || document.documentElement;
      if (!root) return false;
      try {
        new MutationObserver(bus.notify).observe(root, { childList: true, subtree: true });
        bus.observing = true;
      } catch (e) {
        bus.observing = false;
      }
      return bus.observing;
    };
    return bus;
  }

  // **One page tick for every plugin** (the user, 2026-11-16: "Go ahead, both"; the measure: a plugin's button 200-400 ms after
  // Stash's own row, each plugin waiting on a timer of its own). `fn` runs on one shared one-second timer - typed text and what
  // else changes no node is still seen within a second - and, with `{ mutations: true }`, on the animation frame after a change
  // under Stash's `#root`, at most once every `PAGE_GAP_MS`: a button or a mark lands as Stash draws its row. `{ timer: false }`
  // leaves `fn` to the changes alone. None runs while a ᝯㄝₓ dialog is open (`dialogOpen`): the page under it needs nothing, and
  // each pass walked the dialog's lines too - a third of Stash-Box Sync's first compare's draw. On the frame after the last one
  // closes (`unwireEscape`), all run. Through the one observer, `domBus`.
  var PAGE_GAP_MS = 50;
  var _page = { subs: [], frame: null, last: 0, paused: false, started: false };
  function pageRun(kind) {
    if (dialogOpen()) { _page.paused = true; return; }
    if (_page.paused) { _page.paused = false; kind = 'all'; }
    _page.subs.forEach(function (s) {
      if (kind === 'timer' ? !s.timer : kind === 'change' ? !s.mutations : false) return;
      try { s.fn(); } catch (e) { console.error('[gttx] a page tick failed', e); }
    });
  }
  function pageChanged() {
    if (_page.frame) return;
    _page.frame = setTimeout(function () {
      var go = function () { _page.frame = null; _page.last = Date.now(); pageRun('change'); };
      // A tab out of sight draws no frame: there the change is taken at once.
      if (typeof requestAnimationFrame === 'function' && !document.hidden) requestAnimationFrame(go); else go();
    }, Math.max(0, PAGE_GAP_MS - (Date.now() - _page.last)));
  }
  function pageTick(fn, opts) {
    var o = opts || {};
    if (typeof fn !== 'function' || _page.subs.some(function (s) { return s.fn === fn; })) return;
    _page.subs.push({ fn: fn, mutations: !!o.mutations, timer: o.timer !== false });
    if (_page.started) return;
    _page.started = true;
    setInterval(function () { pageRun('timer'); }, TICK_MS);
    domBus().subscribe(pageChanged);
  }

  var TIP_BOX_ID = 'gttx-tipbox';
  var _tagTipImages = {};        // tag id -> Promise of a usable image url, or null

  function tagTipImage(id) {
    if (hasOwn(_tagTipImages, id)) return _tagTipImages[id];
    _tagTipImages[id] = gqlRequest(
      'query GTTxTagImage($id: ID!) { findTag(id: $id) { id image_path } }', { id: String(id) }
    ).then(function (d) {
      var p = ((d || {}).findTag || {}).image_path;
      // Stash answers for a tag with no image of its own as well - with a placeholder,
      // marked `default=true` on the url its own builder writes. The same generic icon on
      // every tooltip in the library is noise, so that answer counts as no image.
      return p && !/[?&]default=true/.test(String(p)) ? String(p) : null;
    }, function () {                         // a picture is not worth an error, nor
      delete _tagTipImages[id];              // a failed read worth keeping: the next hover asks again
      return null;
    });
    return _tagTipImages[id];
  }

  // The number a rating banner shows: the 5-star value `rating100` holds, with one
  // decimal where the rating has one.
  function tipRatingBadge(r) {
    if (r == null) return null;
    return '\u2605 ' + (Math.round(r / 2) / 10);
  }

  // One box for the page, not one per node: a log renders thousands of lines, and a
  // hidden box on each of them is the page-that-stops-responding the render cap exists to
  // prevent. Shared with any sibling drawing the same box, which is what the unprefixed
  // id says - and one built by a copy too old to hold an image is replaced rather than
  // reused, since what tells them apart is what is inside them.
  function tipBox() {
    var box = document.getElementById(TIP_BOX_ID);
    if (box && (!box._gttxImg || !box._gttxRate || !box._gttxVid || !box.querySelector('.gttx-tipcards')) && box.parentNode) { box.parentNode.removeChild(box); box = null; }
    if (!box) {
      box = el('div', 'gttx-tipbox');
      box.id = TIP_BOX_ID;
      box._gttxImg = el('img');
      box._gttxText = el('div');
      box.appendChild(box._gttxImg);
      box.appendChild(box._gttxText);
      box.appendChild(el('div', 'gttx-tipcards'));
      // The rating banner and the organized mark, laid over the picture's top corners.
      // The box itself is `position:fixed`, so it is already the containing block -
      // no wrapper, which is what keeps the img the box's first child for everything
      // that reads one back. Shown only over a picture; the text lines carry both
      // facts for a card without one.
      box._gttxRate = el('span', 'gttx-tip-rating');
      box._gttxOrg = el('span', 'gttx-tip-organized', '\ud83d\udce6');
      box.appendChild(box._gttxRate);
      box.appendChild(box._gttxOrg);
      // An image's preview, a short video, played in the picture's place: the last child
      // until it plays, so what reads the img and the text back finds them where it did.
      var vid = box._gttxVid = el('video');
      vid.muted = vid.loop = vid.autoplay = vid.playsInline = true;
      box.appendChild(vid);
      (document.body || document.documentElement).appendChild(box);
    }
    return box;
  }

  // Below the node, above it where there is no room below, beside it where there is room for neither, and
  // clamped onto the page each way. Measured
  // after the box is shown, since a `display:none` box has no size, and again when the
  // image lands, since until then the box is the height of its text alone.
  // `tipAt` (`extra.at`, the pointer): beside it instead of the node's box, for a shape
  // whose box is no guide (a country across the map's 180° line spans the map).
  // `tipIn` (`extra.within`): kept inside that element too, a dialog, where it fits.
  var tipAt = null, tipIn = null;
  // Stash's own hover card open over `a`'s width (`Shared/HoverPopover.tsx`, a Bootstrap `.popover`) - above a pill as Stash places it,
  // below one on a tag's page (`Tags/TagDetails/TagDetailsPanel.tsx`, `hoverPlacement="bottom"`): its box, or null.
  function stashCard(a) {
    var hit = null;
    Array.prototype.some.call(document.querySelectorAll ? document.querySelectorAll('.popover') : [], function (p) {
      var r = /(^|\s)show(\s|$)/.test(p.className || '') && p.getBoundingClientRect ? p.getBoundingClientRect() : null;   // open
      return !!(hit = r && r.width && r.right > a.left && r.left < a.right ? r : null);
    });
    return hit;
  }
  function tipPlace(node) {
    var box = tipBox();
    if (!node.getBoundingClientRect || !box.getBoundingClientRect) return;
    var a = tipAt ? { left: tipAt.x, top: tipAt.y, bottom: tipAt.y + 16 } : node.getBoundingClientRect();
    var b = box.getBoundingClientRect();
    var vw = window.innerWidth || 1024, vh = window.innerHeight || 768;
    var r = tipIn && tipIn.getBoundingClientRect ? tipIn.getBoundingClientRect() : { left: 0, top: 0, right: vw, bottom: vh };
    var lo = Math.max(8, r.left + 8), hi = Math.min(vw, r.right) - 8, up = Math.max(8, r.top + 8), down = Math.min(vh, r.bottom) - 8;
    var left = Math.min(Math.max(lo, a.left), Math.max(lo, hi - b.width)), below = a.bottom + 6, above = a.top - b.height - 6, at = null;
    // Never over Stash's own card (the user, 2026-11-18: "The Tooltips on tag pills sometimes overlap"; "shrink the browser vertically,
    // such that the tag pill go low enough ... that there isn't enough space to display our tooltip below the pill. In that case it will
    // overlap"): below the pill, above it, beside the card - right, then left - at the pill's height, then above the card or below it;
    // the first that fits the window and clears the card. None does: as with no card.
    // A plain tooltip opens at the pointer (`tipAt`): the card is over the element hovered, and ours goes by its edges, so it never
    // covers the pill either.
    var n = tipAt ? node.getBoundingClientRect() : a, c = stashCard(n);
    if (c) {
      var fits = function (t, l) { return t >= up && t + b.height <= down && l >= lo && l + b.width <= hi; };
      var clear = function (t, l) { return t + b.height <= c.top || t >= c.bottom || l + b.width <= c.left || l >= c.right; };
      var nBelow = n.bottom + 6, nAbove = n.top - b.height - 6, level = Math.max(up, Math.min(nAbove, down - b.height));
      [[nBelow, left], [nAbove, left], [level, c.right + 6], [level, c.left - b.width - 6], [c.top - b.height - 6, left], [c.bottom + 6, left]]
        .some(function (p) { return !!(at = fits(p[0], p[1]) && clear(p[0], p[1]) ? p : null); });
    }
    if (!at && below + b.height <= down) at = [below, left];
    if (!at && above >= up) at = [above, left];
    if (!at) {
      // Room neither below nor above (the user, 2026-11-29: "The position of hoverbox for Performers when displayed above overlap the
      // performer name, preventing the user to select it"; "Maybe nudging a little bit the position so that the selection is reachable
      // at least partially"): beside it - right, then left - so it stays whole under the pointer; no side with the room, slid to the
      // side that leaves more of it uncovered.
      var aRight = a.right === undefined ? a.left : a.right;
      var toRight = Math.min(aRight + 6, Math.max(lo, hi - b.width)), toLeft = Math.max(lo, a.left - b.width - 6);
      var right = toRight === aRight + 6 || (toLeft !== a.left - b.width - 6 && toRight - a.left >= aRight - toLeft - b.width);
      at = [Math.max(up, Math.min(a.top, down - b.height)), right ? toRight : toLeft];
    }
    box.style.top = at[0] + 'px';
    box.style.left = at[1] + 'px';
  }

  // ── Tooltip layout ────────────────────────────────────────────────────────
  // A tooltip whose text starts `# ` is laid out (the user, 2026-11-13: "make better use of the user attention, by using bold,
  // italic, better paragraph isolation, even different fonts and splitter when appropriate while keeping everything visible";
  // "(b) I love it"); any other shows as before, as typed. One line each:
  //   `# Lead`          the name, or the one fact the reader came for, in larger type
  //   (a blank line)    a new paragraph
  //   `## Heading`      a small heading; `## Heading :: what it holds`, the words after ` :: ` in plain case, quieter
  //   `- item`          a bullet
  //   `key :: value`    a row of a two-column table
  //   `~ item`          one of a run of short values laid out in as many columns as fit, four at most, top to bottom
  //   `!! Label: text`  an orange band, its label in capitals - a risk, a must-know
  //   `---`             a rule; the paragraphs after it in the quieter gray
  // and in a line: `**bold**`, `` `code` `` (monospace), `((pill))`, `((+pill))` green, `((-pill))` red, `((#ffff00))` a swatch; a pill
  // naming a color - green, yellow, orange, red, gray - drawn in it.
  // `\` before a mark keeps it as text; `tipEsc` writes a value from the library that way, so a name is never read as a mark. A
  // code span is taken as written, backslashes and all (a Windows path).
  // Drawn as text nodes alone: nothing in it is ever HTML.
  function tipIsRich(text) { return /^# /.test(String(text || '')); }
  function tipEsc(v) { return String(v == null ? '' : v).replace(/\\|`|\*\*|\(\(|\)\)|::|[{}]/g, function (m) { return m.replace(/./g, '\\$&'); }); }
  // `{{words}}` (group 6): an annotation's own words - a note, a reason - in the Highlighted Text Color (the user, 2026-11-18: "Display
  // all annotation text in tooltips in highlighted orange"); `tipNote` writes one.
  var TIP_INLINE = /\\(.)|\*\*((?:\\.|[^*])+)\*\*|`([^`]+)`|\(\(([+~-]?)((?:\\.|[^)])+)\)\)|\{\{((?:\\.|[^}])+)\}\}/g;
  function tipNote(v) { return '{{' + tipEsc(v) + '}}'; }
  function tipUnesc(t) { return String(t).replace(/\\(.)/g, '$1'); }
  // Any text as a pill, `sign` '+' green, '-' red, '~' the near ring's yellow: every mark in it escaped, a title's parentheses too.
  function tipPill(v, sign) { return '((' + (sign || '') + String(v == null ? '' : v).replace(/[\\`*():]/g, '\\$&') + '))'; }
  // A pill naming a color is drawn in it (the user, 2026-11-13: "In drift-score tooltip, yellow and orange pills looking texts are
  // not colored. Fix this and anywhere it may have also happened"): the colors the plugins rate by.
  var TIP_HUES = { green: 'good', yellow: 'yellow', orange: 'average', red: 'bad', gray: 'muted', grey: 'muted' };
  // A tooltip's words: a web address, a scene with a time, a time on the scene this page shows each a link (`linkText`, as ᝯㄝₓ
  // Annotator draws a note), so a tooltip holding evidence can be reached and clicked (`plainLive`; the user, 2026-11-18: "a quick
  // way to jump to an evidences (@, scene ID @, https://, ...) from a tag, fields... in detail pages. Clicking on the tooltip is not
  // doable as it disapears before reaching it" - "2. go ahead"); ⓕ, ⓣ and ⓢ their two letters in a circle (`circled`).
  // The suite's mark is kept whole (the user, 2026-12-08: "Its tooltip wrap in the middle of GTTx, never do that"): its middle letter is
  // a CJK one, and a browser may break a line on either side of one.
  function tipWords(into, t) {
    String(t).split(/(\u176f\u311d\u2093|[\u24d5\u24e3\u24e2])/).forEach(function (part, i) {
      if (!part) return;
      if (i % 2 && part.length === 3) { into.appendChild(el('span', 'gttx-nw', part)); return; }
      if (i % 2) { into.appendChild(circled(part)); return; }
      var at = /^\/scenes\/(\d+)(?:\/|$)/.exec((window.location || {}).pathname || '');
      linkText(into, part, { cls: 'gttx-tr-link', full: true, scene: at ? { id: at[1], len: Infinity } : null });
    });
  }
  // ⓕ, ⓣ and ⓢ - custom fields, alternate titles, alternate studios - drawn as their two letters in a circle (the user, 2026-11-18:
  // "Can you change ⓣ by (aT), ⓢ by (aS), ⓕ by (cF) with parentheses meaning 'a circle around' (both letters)"). The characters stay
  // in the text, so a plain copy and a browser's own tooltip still say them.
  var CIRCLED = { '\u24d5': 'cF', '\u24e3': 'aT', '\u24e2': 'aS' };
  function circled(ch, cls) { return el('span', 'gttx-circled' + (cls ? ' ' + cls : ''), CIRCLED[ch] || ch); }
  function tipInline(into, t) {
    var re = new RegExp(TIP_INLINE.source, 'g'), last = 0, m;
    while ((m = re.exec(t)) !== null) {
      if (m.index > last) tipWords(into, t.slice(last, m.index));
      if (m[1] != null) into.appendChild(document.createTextNode(m[1]));
      else if (m[2] != null) tipInline(into.appendChild(el('b', 'gttx-tr-b')), m[2]);
      else if (m[3] != null) into.appendChild(el('code', 'gttx-tr-code', m[3]));
      else if (m[6] != null) tipInline(into.appendChild(el('span', 'gttx-tr-note')), m[6]);
      else {
        // `((~text))`: a value a stash-box has as it is kept here in another field - Stash-Box Sync's near ring's color (the user,
        // 2026-11-18: "If they match (yellow alt-title in edit tab), they should be displayed yellow in the tooltip").
        var word = tipUnesc(m[5]), hue = m[4] === '+' ? 'good' : m[4] === '-' ? 'bad' : m[4] === '~' ? 'near' : TIP_HUES[word.toLowerCase()] || '';
        var pill = into.appendChild(el('span', 'gttx-tr-pill' + (hue ? ' gttx-tr-' + hue : '')));
        if (/^#[0-9a-f]{3,8}$/i.test(word)) { var sw = pill.appendChild(el('span', 'gttx-tr-swatch')); sw.style.background = word; }
        // The suite's mark whole here too (`tipWords`): a pill wraps where its line is short.
        word.split(/(\u176f\u311d\u2093)/).forEach(function (part, i) { if (part) pill.appendChild(i % 2 ? el('span', 'gttx-nw', part) : document.createTextNode(part)); });
      }
      last = re.lastIndex;
    }
    if (last < t.length) tipWords(into, t.slice(last));
    return into;
  }
  function tipRender(into, text) {
    var lines = String(text).split('\n'), list = null, table = null, para = null, cols = null, quiet = false;
    var flush = function () { list = table = para = null; };
    lines.forEach(function (raw, i) {
      var line = raw.replace(/\s+$/, ''), m;
      if (!/^~ /.test(line)) cols = null;
      if (!line) { flush(); return; }
      if (i === 0 && /^# /.test(line)) { flush(); tipInline(into.appendChild(el('div', 'gttx-tr-lead')), line.slice(2)); return; }
      if (line === '---') { flush(); into.appendChild(el('div', 'gttx-tr-rule')); quiet = true; return; }
      if (/^## /.test(line)) {
        flush();
        var hd = into.appendChild(el('div', 'gttx-tr-head')), say = /^(.*?) :: (.*)$/.exec(line.slice(3));
        tipInline(hd, say ? say[1] : line.slice(3));
        if (say) tipInline(hd.appendChild(el('span', 'gttx-tr-headnote')), ' - ' + say[2]);
        return;
      }
      // A run of values - Stash-Box Sync's aliases (the user, 2026-11-18: "spread the alias names on 2 (or even 3 or 4) columns when
      // possible (depends on the alias length), so that the tooltip does not spread too far down"): each column as wide as the longest.
      if ((m = /^~ (.*)$/.exec(line))) {
        flush();
        if (!cols) { cols = into.appendChild(el('div', 'gttx-tr-cols' + (quiet ? ' gttx-tr-quiet' : ''))); cols._w = 0; }
        cols._w = Math.max(cols._w, tipInline(cols.appendChild(el('div')), m[1]).textContent.length);
        cols.style.columns = (cols._w + 1) + 'ch 4';
        return;
      }
      if ((m = /^!! (?:([^:]{1,40}): )?(.*)$/.exec(line))) {
        flush();
        var band = into.appendChild(el('div', 'gttx-tr-warn'));
        if (m[1]) band.appendChild(el('span', 'gttx-tr-warnlabel', tipUnesc(m[1])));
        tipInline(band, m[2]);
        return;
      }
      if ((m = /^- (.*)$/.exec(line))) {
        para = table = null;
        if (!list) list = into.appendChild(el('ul', 'gttx-tr-list' + (quiet ? ' gttx-tr-quiet' : '')));
        tipInline(list.appendChild(el('li')), m[1]);
        return;
      }
      if ((m = /^(.*?) :: (.*)$/.exec(line))) {
        para = list = null;
        if (!table) table = into.appendChild(el('div', 'gttx-tr-kv' + (quiet ? ' gttx-tr-quiet' : '')));
        tipInline(table.appendChild(el('div', 'gttx-tr-k')), m[1]);
        tipInline(table.appendChild(el('div', 'gttx-tr-v')), m[2]);
        return;
      }
      list = table = null;
      if (para) para.appendChild(document.createTextNode(' '));
      else para = into.appendChild(el('div', 'gttx-tr-p' + (quiet ? ' gttx-tr-quiet' : '')));
      tipInline(para, line);
    });
    return into;
  }
  // The words alone, for a line of help or a search: marks off, a table's row `key: value`, a bullet `- item`.
  function tipPlain(text) {
    if (!tipIsRich(text)) return String(text == null ? '' : text);
    return String(text).split('\n').map(function (line, i) {
      if (line === '---') return '';
      line = i === 0 ? line.replace(/^# /, '') : line.replace(/^## |^~ /, '').replace(/^!! (?:([^:]{1,40}): )?/, function (a, l) { return l ? l + ': ' : ''; });
      return line.replace(/^(.*?) :: /, '$1: ').replace(new RegExp(TIP_INLINE.source, 'g'), function (a, e, b, c, sign, pill, note) {
        return e != null ? e : b != null ? tipUnesc(b) : c != null ? c : note != null ? tipUnesc(note) : tipUnesc(pill);
      });
    }).join('\n').replace(/\n{3,}/g, '\n\n');
  }
  // A setting's help line under its name: a tip's first `n` paragraphs - a laid-out one's after its lead, plain ones and a
  // band, up to its first list, table, heading or rule - so a row says as much as it said before it was laid out (seen in Tag
  // Harmonizer's rules, 2026-11-13), a risk on a band among it (Undo Takes It Out of the History's, seen live 2026-11-13).
  function tipHelp(text, n) {
    if (!tipIsRich(text)) return String(text).split('\n\n').slice(0, n).join(' ');
    var lines = String(text).split('\n').slice(1), paras = [], cur = [];
    for (var i = 0; i < lines.length && paras.length < n; i++) {
      var line = lines[i];
      if (!line.trim()) { if (cur.length) paras.push(cur.join(' ')); cur = []; continue; }
      if (/^(- |## |~ |---$)/.test(line) || / :: /.test(line)) break;
      if (/^!! /.test(line)) { if (cur.length) paras.push(cur.join(' ')); paras.push(line); cur = []; continue; }
      cur.push(line);
    }
    if (cur.length && paras.length < n) paras.push(cur.join(' '));
    return tipPlain('# \n' + paras.join('\n\n')).replace(/^\n/, '').replace(/\n+/g, ' ');
  }

  // Fills the shared box and puts it beside the node. `img` may be null - a card with no
  // picture is still the answer to "which one is that", and only `tagTip` treats an
  // absent picture as a reason not to open at all.
  function tipOpen(node, text, img, extra) {
    var box = tipBox();
    box._gttxFor = node;
    tipAt = (extra || {}).at || null;
    tipIn = (extra || {}).within || null;
    var rate = tipRatingBadge((extra || {}).rating100), vid = (extra || {}).video || null, pic = img || vid, v = box._gttxVid;
    // `extra.size`: 'large' - wider, in a font above the page's (`gttx-tip-large`, set with the open class below) - for a box read as
    // text rather than glanced at (Alternate Titles & Studios' list of a scene's titles; the user, 2026-11-09: "a larger hoover box, Use
    // larger than default font too").
    box._gttxRate.textContent = rate || '';
    box._gttxRate.style.display = pic && rate ? '' : 'none';
    box._gttxOrg.style.display = pic && (extra || {}).organized ? '' : 'none';
    // Last child of the body, every time. The box outlives the dialog it was first
    // opened over, and a backdrop appended after it paints above it wherever the two
    // carry the same z-index - which is how a tooltip could work once per page and
    // never again, the dialog having been closed and reopened in between. The z-index
    // above every modal here is the real fix; this is what makes it not depend on one.
    var host = document.body || document.documentElement;
    if (host && box.parentNode !== host) host.appendChild(box);
    else if (host && host.lastChild !== box) host.appendChild(box);
    // A tag, studio or group with nothing under it: the leaf after the head line, the text reading back the same.
    var lines = box._gttxText, cut = (extra || {}).leaf ? String(text).indexOf('\n') : -1, lead = (extra || {}).lead;
    // Laid out under a lead too (a filter's count over its laid-out tip; Stash-Box Sync's Stale reviews, 2026-11-13).
    // `extra.titles`: the ᝯㄝₓ tooltips on `node` and inside it after the text, each its own part - one box for all of them (the user,
    // 2026-11-17, of a scene's title showing its alternate titles, then Stash-Box Sync's mark instead: "I want both (either separately
    // unoverlapping, or in the same box)"); a plain one inside it then stays shut (`plainOpen`).
    if ((extra || {}).titles) text = tipJoin(text, innerTips(node));
    /** @type {any} */ (box)._gttxTitles = !!(extra || {}).titles;
    /** @type {any} */ (box)._gttxPlain = !!(extra || {}).plain;   // drawn from a held `title` (`plainOpen`): the one an emptied title shuts
    var rich = tipIsRich(text);
    lines.textContent = (extra || {}).leaf || lead || rich ? '' : text;
    // `extra.lead`: a first line in large type, above the text (a filter's count, `data-gttx-lead`) - inside the text, which
    // keeps the box's children where everything reading them back finds them.
    if (lead) {
      lines.appendChild(el('span', 'gttx-tip-lead', String(lead)));
      if (!(extra || {}).leaf && !rich) lines.appendChild(document.createTextNode(String(text)));
    }
    if (rich) tipRender(lines, text);
    // A laid-out card's leaf after its lead, as a plain one's after its head line.
    if (rich && (extra || {}).leaf) { var ld = lines.querySelector('.gttx-tr-lead'); if (ld) ld.appendChild(leafGlyph()); }
    if ((extra || {}).leaf && !rich) {
      if (cut < 0) cut = String(text).length;
      lines.appendChild(document.createTextNode(String(text).slice(0, cut)));
      lines.appendChild(leafGlyph());
      lines.appendChild(document.createTextNode(String(text).slice(cut)));
    }
    // `extra.cards`: [{ img, text }], small pictures each with a name under it, after the text - a country's performers.
    // A fixed size each, so a picture landing late moves nothing.
    var cards = /** @type {HTMLElement} */ (box.querySelector('.gttx-tipcards')), list = (extra || {}).cards || [];
    while (cards.firstChild) cards.removeChild(cards.firstChild);
    cards.style.display = list.length ? '' : 'none';
    if (list.length) injectStyle();
    list.forEach(function (c) {
      var card = cards.appendChild(el('div', 'gttx-tipcard'));
      var face = card.appendChild(el('img'));
      face.alt = '';
      if (c.img) face.src = c.img;
      card.appendChild(el('div', null, c.text));
    });
    box._gttxImg.style.display = img && !vid ? '' : 'none';
    v.style.display = vid ? '' : 'none';
    if (vid) {
      // A GIF, which Stash reads as a video file, can have a thumbnail of no bytes; its
      // preview is what Stash's own image card plays. On top while it plays; one that fails
      // falls back to the picture.
      if (box.firstChild !== v) box.insertBefore(v, box.firstChild);
      v.onloadeddata = function () { if (box._gttxFor === node) tipPlace(node); };
      v.onerror = function () {
        if (box._gttxFor === node) tipOpen(node, text, img, { rating100: (extra || {}).rating100, organized: (extra || {}).organized, leaf: (extra || {}).leaf, at: tipAt, within: tipIn });
      };
      // Set again after an error, which a media element otherwise keeps: the next hover reads it afresh.
      if (v.getAttribute('src') !== vid || v.error) v.src = vid;
      var playing = v.play && v.play();
      if (playing && playing.catch) playing.catch(function () {});
    } else {
      if (v.pause) v.pause();
      if (box.lastChild !== v) box.appendChild(v);
    }
    if (img && !vid) {
      // Placed again when the picture lands, since until then the box is the height of
      // its text alone - one measurement puts it in the wrong place exactly when it has
      // a picture in it. A picture that fails to load is taken back out rather than left
      // as a broken frame: a scene with no generated screenshot answers with a url that
      // does not resolve.
      box._gttxImg.onload = function () { if (box._gttxFor === node) tipPlace(node); };
      box._gttxImg.onerror = function () {
        box._gttxImg.style.display = 'none';
        box._gttxRate.style.display = 'none';
        box._gttxOrg.style.display = 'none';
        if (box._gttxFor === node) tipPlace(node);
      };
      box._gttxImg.src = img;
    }
    // Every box can be reached, with a link in it or none (the user, 2026-11-20: "make all the tooltips stay open like the one with @ and
    // links"): the pointer may cross to it, select in it and click (`plainOut`, `tipClose`). One lingering for another node is replaced.
    clearTimeout(_linger);
    _linger = 0;
    box.className = 'gttx-tipbox gttx-tip-open gttx-tip-live' + ((extra || {}).size === 'large' ? ' gttx-tip-large' : '') + ((extra || {}).plain ? ' gttx-tip-plain' : '') + (rich ? ' gttx-tip-rich' : '') + ((extra || {}).wide ? ' gttx-tip-wide' : '');
    tipPlace(node);
    // Placed again as Stash's card opens - 200 ms after the hover (`HoverPopover`'s `enterDelay`) - and grows with its picture.
    var B = /** @type {any} */ (box);
    (B._gttxAgain || []).forEach(clearTimeout);
    B._gttxAgain = [250, 600, 1200].map(function (ms) {
      return setTimeout(function () { if (B._gttxFor === node && /gttx-tip-open/.test(box.className)) tipPlace(node); }, ms);
    });
  }

  // The `title`s of `node` and of the ᝯㄝₓ elements inside it - one held empty while it shows, by the text it holds - each once.
  function innerTips(node) {
    var out = [], all = [node].concat(Array.prototype.slice.call(node.querySelectorAll ? node.querySelectorAll('[title]') : []));
    all.forEach(function (n) {
      // `data-gttx-part`: what it says inside another's box, in place of its title - nothing where empty (Stash-Box Sync's mark on a
      // scene's title, the user, 2026-11-17: "Remove the 'AS A STASH-BOX'S RECORDED ENTRY HAS IT' case").
      var part = n.hasAttribute && n.hasAttribute('data-gttx-part') ? n.getAttribute('data-gttx-part') : null;
      var t = part != null ? part : _plain && _plain.node === n ? _plain.text : n.getAttribute && n.getAttribute('title');
      if (t && (part != null || plainOurs(n)) && out.indexOf(t) === -1) out.push(t);
    });
    return out;
  }
  // `text` with `more` after it, each a part of its own: a laid-out one's lead a heading there.
  function tipJoin(text, more) {
    var parts = more.filter(function (t) { return t !== text; }).map(function (t) { return tipIsRich(t) ? '#' + t : t; });
    return parts.length ? [text].concat(parts).join('\n\n') : text;
  }

  // A box shut as the pointer leaves what holds it (`tipLeft`, within the same event) waits `PLAIN_GRACE_MS` for the pointer to reach
  // it, stays while the pointer is on it, and shuts on leaving it - a hover card as a plain tooltip does (`plainOut`). `now`: at once.
  var _left = null, _linger = 0;
  function tipLeft(e) {
    var box = /** @type {any} */ (document.getElementById(TIP_BOX_ID)), n = box && /\bgttx-tip-open\b/.test(box.className) ? box._gttxFor : null, to = e.relatedTarget;
    if (!n || !e.target) return;
    if (n.contains(e.target) && !(to && n.contains(to))) _left = { node: n, at: Date.now() };
    // Off the box, and not back onto what holds it: shut. A plain tooltip's own grace does the same (`plainOut`).
    else if (!_plain && box.contains(e.target) && !(to && (box.contains(to) || n.contains(to)))) tipClose(true);
  }
  function tipStay(e) {
    var box = document.getElementById(TIP_BOX_ID);
    if (_linger && box && e.target && box.contains(e.target)) { clearTimeout(_linger); _linger = 0; }
  }
  function tipClose(now) {
    var box = /** @type {any} */ (document.getElementById(TIP_BOX_ID));
    if (now !== true && box && /\bgttx-tip-open\b/.test(box.className) && _left && _left.node === box._gttxFor && Date.now() - _left.at < 50) {
      if (!_linger) _linger = setTimeout(function () { _linger = 0; tipClose(true); }, PLAIN_GRACE_MS);
      return;
    }
    clearTimeout(_linger);
    _linger = 0;
    if (box) box.className = 'gttx-tipbox';
    var v = box && box._gttxVid;
    if (v && v.pause) v.pause();
  }

  // Hover and keyboard focus open the same thing, and leaving either closes it.
  function hoverFocus(n, on, off) {
    n.addEventListener('mouseenter', on);
    n.addEventListener('mouseleave', off);
    n.addEventListener('focus', on);
    n.addEventListener('blur', off);
  }

  // ── Plain tooltips, in the shared box ─────────────────────────────────────
  // Every ᝯㄝₓ `title` - a dialog's line or button, a mark, a ring - opens in the shared box rather than the browser's, so UI
  // Customizations' Tooltip Text Size reaches it: the browser draws its own in a size no page sets (the user, 2026-11-11: "adjust the
  // base font size of tooltips and hoverboxes"; "1. b)"). Only the plugins' own - an element with a class or id of a ᝯㄝₓ prefix, or
  // inside one - never Stash's. While it is shown its `title` is held empty, which keeps an outer one from showing too (an empty
  // `title` ends the browser's search), and put back on leaving; one written meanwhile is taken over, one taken off stays off.
  // After a pause, beside the pointer, as the browser's; a press or a scroll shuts it until the pointer leaves. `data-gttx-lead`: a
  // first line in large type (Stash-Box Sync's filter counts).
  var PLAIN_DELAY_MS = 400;
  var _plainOurs = null;   // made on first use: `BRAND_PREFIXES` is set further down the file
  var _plain = null;       // { node, text, lead, x, y, timer, watch, shut }
  function plainOurs(n) {
    var re = _plainOurs = _plainOurs || new RegExp('(^|\\s)(gttx|' + BRAND_PREFIXES.join('|') + ')[-_]');
    for (; n && n.getAttribute; n = n.parentNode) {
      // A setting's name on Stash's settings page holding its description as a tooltip (`terse`) is Stash's element with a text of
      // ours: in the shared box too, so it can be reached and selected (the user, 2026-12-07: "not selectable like all others").
      if (n._gttxDesc) return true;
      var c = typeof n.className === 'string' ? n.className : n.getAttribute('class');   // an SVG's is an object
      if (re.test(c || '') || re.test(typeof n.id === 'string' ? n.id : '')) return true;
    }
    return false;
  }
  // The element whose `title` the browser would show over `t`, or null: none, an empty one first, or one of Core's own
  // tooltips first (`tagTip`, which opens the box itself).
  function plainHolder(t) {
    for (var n = t; n && n.getAttribute; n = n.parentNode) {
      if (_plain && n === _plain.node) return n;
      if (n._gttxTagTip || n._gttxEntTip) return null;
      if (n.hasAttribute && n.hasAttribute('title')) return n.getAttribute('title') ? n : null;
    }
    return null;
  }
  // `data-gttx-around`: an element of ours whose tooltip joins any of ours inside it, in one box after it - ᝯㄝₓ Annotator's note on a
  // scene's title, under Stash-Box Sync's mark on the title's text (the user, 2026-11-18: "show Stash-Box Sync's mark and Annotator's note
  // together in one box? Sure. Go ahead").
  function plainAround(n) {
    var out = [];
    for (var a = n.parentNode; a && a.getAttribute; a = a.parentNode) if (a.hasAttribute('data-gttx-around') && a.getAttribute('title')) out.push(a.getAttribute('title'));
    return out;
  }
  function plainOpen(p) {
    if (_plain !== p || p.shut || !p.text || !p.node.isConnected) return;
    if (titlesShow(p.node)) return;   // shown already, in the box of what holds it
    tipOpen(p.node, tipJoin(p.text, plainAround(p.node)), null, { at: { x: p.x, y: p.y }, plain: true, lead: p.lead, wide: p.wide });
  }
  // Whether the box open is one holding `n`'s tooltip with its own (`extra.titles`).
  function titlesShow(n) {
    var box = /** @type {any} */ (document.getElementById(TIP_BOX_ID));
    return !!box && box._gttxTitles && /\bgttx-tip-open\b/.test(box.className) && !!box._gttxFor && box._gttxFor.contains(n);
  }
  function plainShows(p) {
    var box = /** @type {any} */ (document.getElementById(TIP_BOX_ID));
    return !!box && box._gttxFor === p.node && /\bgttx-tip-open\b/.test(box.className);
  }
  function plainTake(n, e) {
    // `data-gttx-wide`: a box read as a table of long values - the 🗈 counter's notes - half as wide again (`gttx-tip-wide`).
    var p = _plain = { node: n, text: n.getAttribute('title'), lead: n.getAttribute('data-gttx-lead') || '', wide: n.hasAttribute('data-gttx-wide'), x: e.clientX, y: e.clientY,
      timer: 0, watch: null, shut: false };
    n.setAttribute('title', '');
    if (typeof MutationObserver === 'function') {
      // Only a write to `title` itself changes the text: a `data-gttx-lead` moving alone reads the held '' and must not take it as
      // emptied (seen live 2026-11-11, a filter's count moving under the pointer: its tooltip lost for good).
      p.watch = new MutationObserver(function (recs) {
        if (_plain !== p) return;
        var was = p.text + '\u0000' + p.lead;
        p.lead = n.getAttribute('data-gttx-lead') || '';
        if ((recs || []).some(function (r) { return r.attributeName === 'title'; })) {
          var t = n.getAttribute('title');
          if (t) {
            p.text = t;
            n.setAttribute('title', '');
            p.watch.takeRecords();          // the write just made is no news
          } else p.text = '';               // written empty, or taken off, by its plugin
        }
        // The same text written back - a plugin's tick reading the held '' - is no news: drawn again, a link reached in it would be
        // replaced under the press (review 2026-11-19 F1).
        if (p.text + '\u0000' + p.lead === was) return;
        // Emptied: the plain box drawn from it shuts - never a box its plugin opened on the node itself, emptying the title to say so
        // (the live suite, 2026-12-11: a Country Map row's card of performers closed as it opened).
        if (plainShows(p)) { if (p.text) plainOpen(p); else if (/** @type {any} */ (document.getElementById(TIP_BOX_ID))._gttxPlain) tipClose(); }
      });
      p.watch.observe(n, { attributes: true, attributeFilter: ['title', 'data-gttx-lead'] });
    }
    p.timer = setTimeout(function () { plainOpen(p); }, PLAIN_DELAY_MS);
  }
  // What the pointer reached while a box lingers (`plainOver`) has its `title` held empty at once and given back when the pointer moves
  // on: left readable for the grace, the browser took it and drew its own tooltip over the box (the user, 2026-12-09: "some tooltip on
  // top of hoverbox"; seen live, a link's title readable for 400 ms after a Kind cell's box).
  function plainWait(p, n) {
    var h = p.held;
    if (h && h.node === n) return;
    if (h && h.node.getAttribute('title') === '') h.node.setAttribute('title', h.text);
    p.held = null;
    if (n) { p.held = { node: n, text: n.getAttribute('title') }; n.setAttribute('title', ''); }
  }
  function plainRelease() {
    var p = _plain;
    if (!p) return;
    _plain = null;
    plainWait(p, null);
    clearTimeout(p.timer);
    clearTimeout(p.grace);
    if (p.watch) p.watch.disconnect();
    if (p.node.getAttribute('title') === '') p.node.setAttribute('title', p.text);
    if (plainShows(p) && !titlesShow(p.node)) tipClose(true);   // a box holding it with its own closes with that one; its grace is `plainOut`'s
  }
  // A shown box (`gttx-tip-live`, every one): the pointer leaving what holds it has `PLAIN_GRACE_MS` to reach it, as Stash's own
  // hover card waits for it; on the box it stays, and leaving the box shuts it. What the pointer crosses on the way waits its turn.
  var PLAIN_GRACE_MS = 400;
  function plainLive() {
    var box = document.getElementById(TIP_BOX_ID);
    return _plain && plainShows(_plain) && box && /\bgttx-tip-live\b/.test(box.className) ? box : null;
  }
  function plainOver(e) {
    var box = document.getElementById(TIP_BOX_ID), n;
    if (_plain && box && box.contains(e.target)) { clearTimeout(_plain.grace); _plain.grace = 0; _plain.next = null; plainWait(_plain, null); return; }
    n = plainHolder(e.target);
    if (_plain && _plain.node === n) { clearTimeout(_plain.grace); _plain.grace = 0; _plain.next = null; plainWait(_plain, null); return; }
    if (_plain && _plain.grace) {
      // The one held already is found by its empty title, which `plainHolder` reads as none.
      for (var w = e.target, hn = _plain.held && _plain.held.node; hn && w && w !== hn; w = w.parentNode);
      plainWait(_plain, hn && w === hn ? hn : n && plainOurs(n) ? n : null);
      _plain.next = { target: e.target, clientX: e.clientX, clientY: e.clientY };
      return;
    }
    plainRelease();
    if (n && plainOurs(n)) plainTake(n, e);
  }
  function plainOut(e) {
    if (!_plain) return;
    var to = e.relatedTarget, box = plainLive();
    if (to && (_plain.node.contains(to) || (box && box.contains(to)))) return;
    if (!box) { plainRelease(); return; }
    if (_plain.grace) return;
    var p = _plain;
    p.grace = setTimeout(function () {
      if (_plain !== p) return;
      var next = p.next;
      plainRelease();
      if (next) plainOver(next);
    }, PLAIN_GRACE_MS);
  }
  // Held, not let go: the browser's own would show the moment the `title` came back. A press inside a box holding a link is its link's.
  function plainShut(e) {
    var box = document.getElementById(TIP_BOX_ID);
    if (e && box && e.target && box.contains(e.target)) return;
    if (!_plain) return;
    _plain.shut = true;
    clearTimeout(_plain.timer);
    if (plainShows(_plain)) tipClose(true);
  }
  function installPlainTips() {
    if (!document.addEventListener) return;
    document.addEventListener('mouseout', tipLeft, true);
    document.addEventListener('mouseover', tipStay, true);
    document.addEventListener('mouseover', plainOver, true);
    document.addEventListener('mouseout', plainOut, true);
    document.addEventListener('mousemove', function (e) { if (_plain && !plainShows(_plain)) { _plain.x = e.clientX; _plain.y = e.clientY; } }, { capture: true, passive: true });
    document.addEventListener('mousedown', plainShut, true);
    document.addEventListener('wheel', plainShut, { capture: true, passive: true });
  }

  // `text` is the tooltip the node would otherwise carry, and it is passed in rather than
  // read back off the `title` because the ticks that draw these nodes re-assign it every
  // second: a block reading the node would be handed the browser's own tooltip back, on
  // top of the open box, one tick after opening it. So the text lives here, and the
  // `title` carries it for exactly as long as the box does not.
  function tagTip(node, id, text) {
    if (!node || !id) return;
    // Marked whether or not a tooltip follows: a tag with no aliases or description has none (review 2026-10-24).
    tagDecor(node, id);
    if (!text || !node.addEventListener) return;
    node._gttxTagTipText = text;
    if (!node._gttxTagTipOn) node.title = tipPlain(text);
    if (node._gttxTagTip) return;
    node._gttxTagTip = true;
    var open = function () {
      node._gttxTagTipOn = true;
      // Put away at once, not when the picture answers: until then the browser showed its own tooltip of it, and then both stood
      // (the user, 2026-12-08: "both the Stash default Tooltips and the GTTx Core tooltips simultaneously").
      node.title = '';
      // A stale answer arriving after the pointer has moved on must not open the box,
      // which is the same guard the propagate dialog's hover card keeps.
      // With no picture as well (the user, 2026-11-11: Hover Card Text Size): the browser's own box has a size no page sets.
      tagTipImage(id).then(function (src) {
        if (!node._gttxTagTipOn) return;
        tipOpen(node, node._gttxTagTipText, src);
      });
    };
    var shut = function () {
      node._gttxTagTipOn = false;
      node.title = tipPlain(node._gttxTagTipText);
      tipClose();
    };
    hoverFocus(node, open, shut);
  }


  // ── Glossary tooltips ─────────────────────────────────────────────────────
  //
  // An uncommon term gets a dotted underline and the shared tip box with its meaning, once
  // per scope: each ᝯㄝₓ group on Settings → Plugins and Settings → Tasks, and the head of
  // each ᝯㄝₓ dialog. The dialogs need nothing of their own - they all build the same
  // `<prefix>-modal` / `<prefix>-head` chrome, so the tick finds them the way it finds the
  // settings groups. Only where the word carries the glossary's meaning: a dashed compound
  // matches anywhere, a single word only inside a phrase GLOSSARY.src.yml lists for it, and
  // never inside a plugin's name - "Normalize Parent Tags" is not about a parent. Opens on
  // hover, focus and tap; a second tap, or a tap anywhere else, closes it.
  //
  // `glossaryFind` is the whole matcher and holds no DOM, so `.tools/build.js` loads this
  // file and runs the same function over the READMEs: one set of rules for every place a
  // tooltip is drawn.
  //
  // The terms are not in this file. `glossary.gen.js`, generated from GLOSSARY.src.yml, puts
  // them on `window.__GTTx__.glossary` and does nothing else, and this reads them when it
  // first needs them - so neither file cares which of the two Stash runs first. A table in
  // a format this copy does not know, which is a browser holding one of the two files from
  // an older release, draws no tooltips rather than wrong ones.
  var GLOSSARY_FORMAT = 1;


  var GLOSS_CLASS = 'gttx-gloss';
  var GLOSS_PREFIXES = ['gttxcore', 'npt', 'cpt2s', 'ptp2re', 'cfbe', 'enm', 'fretc', 'sfm', 'svr', 'tbc', 'dsp', 'oc', 'sbs', 'pat', 'thm', 'gro', 'ats', 'ann', 'fid', 'fdu'];
  var GLOSS_SKIP_TAGS = /^(A|BUTTON|INPUT|TEXTAREA|SELECT|OPTION|LABEL|H1|H2|H3|H4|H5|H6|CODE|PRE|SCRIPT|STYLE)$/;
  // The setting row's hover box and its ⓘ mark, a dialog's title and log, and a mark
  // already drawn. `-tip` is matched whole, so a row's `-tipped` summary is still read.
  var GLOSS_SKIP_CLASS = /(^|\s)(gttx-gloss|[a-z0-9]+-(tipbox|tip|title|log))(\s|$)/;
  var _gloss = null, _glossFrom = null;

  // The compiled table, or null while there is none this copy can read. Compiled again
  // only when a different table arrives.
  function glossaryCompiled() {
    var data = (window.__GTTx__ || {}).glossary;
    if (!data || data.format !== GLOSSARY_FORMAT || !data.terms || !data.names) return null;
    if (_gloss && _glossFrom === data) return _gloss;
    _glossFrom = data;
    // A name broken across two lines of a README is still the name.
    var names = data.names.map(function (n) { return n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+'); });
    _gloss = {
      // Case-sensitive: "Propagate" is the plugin, "propagate" the term.
      names: names.length ? new RegExp(names.join('|'), 'g') : null,
      terms: data.terms.map(function (t) {
        return {
          id: t.id, tip: t.tip, res: t.re.map(function (src) { return new RegExp(src, 'i'); }),
          not: (t.not || []).map(function (src) { return new RegExp(src, 'gi'); }),
        };
      }),
    };
    return _gloss;
  }

  // The earliest place in `text` where a term not yet in `used` carries its meaning:
  // `{ id, tip, start, end }`, or null. Plugin names are blanked first, same length, so
  // what is found still indexes the text as given.
  function glossaryFind(text, used) {
    var g = glossaryCompiled();
    if (!g) return null;
    var t = String(text == null ? '' : text);
    if (g.names) t = t.replace(g.names, function (m) { return new Array(m.length + 1).join('\u0001'); });
    var best = null;
    var blank = function (m) { return new Array(m.length + 1).join('\u0001'); };
    g.terms.forEach(function (term) {
      if (used && used[term.id]) return;
      var tt = t;
      term.not.forEach(function (re) { tt = tt.replace(re, blank); });
      term.res.forEach(function (re) {
        var m = re.exec(tt);
        if (!m) return;
        var start = m.index + m[1].length + m[2].length;
        if (!best || start < best.start) best = { id: term.id, tip: term.tip, start: start, end: start + m[3].length };
      });
    });
    return best;
  }

  function glossarySkip(node) {
    return !!node && node.nodeType !== 3 &&
      (GLOSS_SKIP_TAGS.test(String(node.tagName || '')) || GLOSS_SKIP_CLASS.test(String(node.className || '')));
  }

  function glossaryOpen(mark) {
    tipOpen(mark, mark._gttxGlossTip, null);
  }

  function glossaryIsOpen(mark) {
    var box = document.getElementById(TIP_BOX_ID);
    return !!box && box._gttxFor === mark && hasClass(box, 'gttx-tip-open');
  }

  function glossaryNode(hit, word) {
    var mark = el('span', GLOSS_CLASS, word);
    mark.setAttribute('data-gloss', hit.id);
    mark._gttxGlossTip = hit.tip;
    mark.tabIndex = 0;
    hoverFocus(mark, function () { glossaryOpen(mark); }, tipClose);
    // A tap: no hover on a touch screen, so the tap is what opens it - and it goes no
    // further, since the term can sit inside a row whose own click does something.
    mark.addEventListener('click', function (e) {
      if (e && e.preventDefault) e.preventDefault();
      if (e && e.stopPropagation) e.stopPropagation();
      if (glossaryIsOpen(mark)) tipClose(); else glossaryOpen(mark);
    });
    return mark;
  }

  // One text node: every term still unused in the scope, earliest first, each split out
  // into a mark with the text either side left as text nodes.
  function glossaryMarkText(node, used) {
    var n = 0;
    while (node && node.parentNode) {
      var text = node.textContent || '';
      var hit = glossaryFind(text, used);
      if (!hit) break;
      var parent = node.parentNode;
      var after = document.createTextNode(text.slice(hit.end));
      parent.insertBefore(document.createTextNode(text.slice(0, hit.start)), node);
      parent.insertBefore(glossaryNode(hit, text.slice(hit.start, hit.end)), node);
      parent.insertBefore(after, node);
      parent.removeChild(node);
      used[hit.id] = true;
      n++;
      node = after;
    }
    return n;
  }

  function glossaryMarkNode(node, used) {
    if (!node || glossarySkip(node)) return 0;
    if (node.nodeType === 3) return glossaryMarkText(node, used);
    var kids = node.childNodes || [];
    // An element holding only text and no nodes - the text lives on the element itself
    // rather than in a child - is given a text node of its own first.
    if (!kids.length) {
      var own = node.textContent || '';
      if (!own || !glossaryFind(own, used)) return 0;       // nothing to mark: left as it is
      node.textContent = '';
      return glossaryMarkText(node.appendChild(document.createTextNode(own)), used);
    }
    var list = [];
    for (var i = 0; i < kids.length; i++) list.push(kids[i]);
    var n = 0;
    for (var j = 0; j < list.length; j++) n += glossaryMarkNode(list[j], used);
    return n;
  }

  function glossaryUsed(node, used) {
    if (!node || node.nodeType === 3) return used;
    if (hasClass(node, GLOSS_CLASS) && node.getAttribute) used[node.getAttribute('data-gloss')] = true;
    var kids = node.childNodes || [];
    for (var i = 0; i < kids.length; i++) glossaryUsed(kids[i], used);
    return used;
  }

  // One scope: what is already marked in it counts as used, so a term is marked once
  // however many ticks pass. A root whose text has not changed since it was last read is
  // not read again - the matcher over every description, every second, is the cost this
  // avoids - and one that was re-rendered is, which is how a mark comes back after a
  // description is redrawn.
  function glossaryMark(scope, roots) {
    if (!scope || !glossaryCompiled()) return 0;
    // What the scope marks already, read only once a root needs marking: walked every tick, a dialog listing tens of
    // thousands of lines (Stash-Box Sync's) cost a second a tick for nothing.
    var used = null;
    var n = 0;
    for (var i = 0; roots && i < roots.length; i++) {
      var root = roots[i];
      var text = root && root.textContent;
      if (!root || root._gttxGlossRead === text) continue;
      if (!used) used = glossaryUsed(scope, {});
      n += glossaryMarkNode(root, used);
      root._gttxGlossRead = root.textContent;
    }
    return n;
  }

  function glossaryTick() {
    if (!document.querySelectorAll || !glossaryCompiled()) return;
    var prefix = PLUGIN_NAME.split(' ')[0];
    var groups = document.querySelectorAll('.setting-group');
    for (var i = 0; i < groups.length; i++) {
      var h3 = groups[i].querySelector ? groups[i].querySelector('h3') : null;
      var name = String(h3 ? h3.textContent : '').replace(/^\s+/, '');
      if (name.indexOf(prefix) === 0) glossaryMark(groups[i], groups[i].querySelectorAll('.sub-heading'));
    }
    GLOSS_PREFIXES.forEach(function (p) {
      var modals = document.querySelectorAll('.' + p + '-modal');
      for (var j = 0; j < modals.length; j++) glossaryMark(modals[j], modals[j].querySelectorAll('.' + p + '-head'));
    });
  }

  // A tap anywhere but the term closes a glossary tip it opened; any other tip is left.
  function glossaryOutsideTap(e) {
    var box = document.getElementById(TIP_BOX_ID);
    if (box && box._gttxFor && hasClass(box._gttxFor, GLOSS_CLASS) && e && e.target !== box._gttxFor) tipClose();
  }

  // ── The tooltip a resolved tag's link carries ─────────────────────────────
  //
  // The link answers "does this name anything at all"; the tooltip answers "is it the one
  // you meant", which a name alone cannot settle in a library holding three tags called
  // something similar. So it says what the tag *is*: its aliases, where it sits in the
  // hierarchy, and what it says about itself.
  //
  // Two caps, for the same reason the dialogs' own tag tooltips have them. A native
  // `title` is the browser's - no scrollbar, nowhere to put an overflow - so a tag with
  // forty children would push the description off the bottom of the screen.
  //
  // `note` is the caller's own second line, for what each plugin has to say there: which alias matched, that several
  // tags answer to the name, or that this one is found by a mark rather than by the name
  // in the box.
  // Shared by the tag tooltip and the custom-field mark: both are about a native
  // `title`, which is why neither this nor `tipText` wears a `tag` in its name.
  var TIP_DESC_CHARS = 240;   // characters of a description an excerpt carries
  var TAG_TIP_NAMES = 8;      // names listed before the rest become a count

  function tipText(v) {
    return String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  }

  // ── A tag's synthetic marks in a plugin's own dialog ──────────────────────
  //
  // The marks a tag's own shape calls for - more than one parent, more than one child, personal, and the rest a
  // marks plugin draws on Stash's pages - drawn the same way in every ᝯㄝₓ dialog, log and tooltip (the user,
  // 2026-10-24). `tagDecor`: on the tag's name in a node, dimmed - every tag `entityTip` and `tagTip` hang a card on
  // gets it so; `tagText`: the name with them written in, for a sentence or a tooltip. That plugin registers
  // `coop().api.tagMarks`; without one, or with its marks off, the node and the name stay as they are. `id` the tag's
  // where known; else the name finds it.
  function tagMarksApi() {
    var a = (coop().api || {}).tagMarks;
    return a && typeof a.decorate === 'function' && typeof a.text === 'function' ? a : null;
  }
  function tagDecor(node, id) {
    var a = tagMarksApi();
    if (a && node) a.decorate(node, id == null ? null : String(id));
    return node;
  }
  function tagText(name, id) {
    var a = tagMarksApi();
    return a ? a.text(name, id == null ? null : String(id)) : String(name == null ? '' : name);
  }
  // The marks read again now, for a dialog re-reading the tags after a change in another tab (the user, 2026-10-28: a
  // stash-id added, the tag still marked personal through every Rescan); resolves once read, at once with no marks plugin.
  // A marks plugin failing to read never fails its caller: the marks are drawn from the copy it had.
  function tagMarksRefresh() {
    var a = tagMarksApi();
    // COMPAT: a marks plugin from before Core 6.14.0 has no refresh (since Core 6.14.0); remove when every marks plugin has one.
    if (!a || typeof a.refresh !== 'function') return Promise.resolve(null);
    try {
      return Promise.resolve(a.refresh()).then(null, function () { return null; });
    } catch (e) {
      return Promise.resolve(null);
    }
  }
  // The name in quotes, the marks outside them - `"Name"⚞⚟` (the user, 2026-10-25: "Put them outside").
  function tagQuoted(name, id) {
    var a = tagMarksApi();
    return a && typeof a.quoted === 'function' ? a.quoted(name, id == null ? null : String(id)) : '"' + tagText(name, id) + '"';
  }
  // The same inside a longer text - `"Name" [12]` - by the tag's stored name, found by its id: outside its quotes.
  function tagTextIn(text, id) {
    var a = tagMarksApi();
    return a && typeof a.textIn === 'function' && id != null ? a.textIn(text, String(id)) : String(text == null ? '' : text);
  }
  // An entity named in quotes as a link - `Tag "Blonde" [12]` - the name alone the link, the quotes and the words around
  // them plain text beside it, so the quotes are not colored with the name (the user, 2026-10-24). `a` the link, its
  // text set here; returns a span holding the three, or `a` itself for a text with no quotes.
  function quotedLink(a, text) {
    var m = /^([^"]*")([\s\S]+)("[^"]*)$/.exec(String(text == null ? '' : text));
    if (!m) { a.textContent = String(text == null ? '' : text); return a; }
    a.textContent = m[2];
    var span = el('span');
    span.appendChild(document.createTextNode(m[1]));
    span.appendChild(a);
    span.appendChild(document.createTextNode(m[3]));
    return span;
  }

  // A list's names; `tags`: a list of tags, each named with its synthetic marks - never a list of aliases or of
  // performers, whose names may be a tag's too (review 2026-10-24).
  function tagTipNames(list, tags) {
    var names = [];
    for (var i = 0; list && i < list.length; i++) {
      var raw = list[i] && list[i].name != null ? list[i].name : list[i];
      var n = tipText(tags && list[i] && list[i].name != null ? tagText(raw, list[i].id) : raw);
      if (n) names.push(n);
    }
    if (names.length <= TAG_TIP_NAMES) return names.join(', ');
    return names.slice(0, TAG_TIP_NAMES).join(', ') + ', +' +
      plural(names.length - TAG_TIP_NAMES, 'more', 'more');
  }

  // Laid out, each name before its value a row - the name bold, the value regular (the user, 2026-11-18: "make the 'Tag' and
  // 'Reason:' a different font to distinguish from the following values? Do same in other places with name value"; "do scope (b)").
  function tagLinkTitle(tag, note) {
    var lines = ['# Tag ' + tipEsc(tipText(tagQuoted(tag.name, tag.id))) + idTag(tag.id, tag.name)];
    if (note) lines.push(tipEsc(note));
    var aliases = tagTipNames(tag.aliases);
    if (aliases) lines.push('Aliases :: ' + tipEsc(aliases));
    var parents = tagTipNames(tag.parents, true);
    if (parents) lines.push('Parents :: ' + tipEsc(parents));
    var kids = tagTipNames(tag.children, true);
    if (kids) lines.push('Children :: ' + tipEsc(kids));
    var desc = tipText(tag.description);
    if (desc) {
      lines.push('Description :: ' +
        tipEsc(desc.length > TIP_DESC_CHARS ? desc.slice(0, TIP_DESC_CHARS) + '…' : desc));
    }
    lines.push(linkTarget() ? 'Click to open it in a new tab.' : 'Click to open it.');
    return lines.join('\n');
  }

  // ── A tag named in a run's log ────────────────────────────────────────────
  //
  // The tooltip on a tag a run dialog's recap or a tree row names: what a name and an id
  // cannot say - the aliases and description that tell two similarly named tags apart.
  // Unlike `tagLinkTitle` it opens with the name and id, since a tree row cuts a long
  // name off, and it caps the alias list by width as well as by count.
  var TIP_ALIASES = 8;        // aliases named in a tooltip before the rest are a count
  var TIP_ALIAS_CHARS = 120;  // and the width that can cut the list shorter still

  // Cut on the last space before the limit so a word is never sliced in half - unless
  // the only space is near the start, where honoring it would throw most of the
  // excerpt away and say less than the blunt cut would.
  function excerpt(text, max) {
    var s = tipText(text);
    if (s.length <= max) return s;
    var cut = s.slice(0, max);
    var space = cut.lastIndexOf(' ');
    if (space > max * 0.6) cut = cut.slice(0, space);
    return cut.replace(/[\s,;:.\-]+$/, '') + '…';
  }

  function aliasList(t) {
    return (((t && t.aliases) || []).map(tipText)).filter(function (a) { return !!a; });
  }

  // Whether a tag has anything to say beyond its name and id. A recap's spans already
  // carry both, so a tooltip there would open on a hover and repeat the line underneath
  // it - and since nothing marks which tags have one, every hover that does open had
  // better say something new.
  function tagHasDetail(t) {
    return !!(aliasList(t).length || tipText(t && t.description));
  }

  // Both lists are capped rather than rendered whole, and the tail is counted rather than
  // dropped, so a truncated list still says there is more. `unnamed` is what a tag with
  // no name is called: each caller keeps the word its own log uses.
  function tagTooltip(t, id, unnamed) {
    var lines = ['# ' + tipEsc(tipText(t && t.name ? tagText(t.name, id) : unnamed)), 'Tag id :: ' + id];

    var aliases = aliasList(t);
    if (aliases.length) {
      var shown = [], used = 0;
      for (var i = 0; i < aliases.length; i++) {
        // The first alias is always named, excerpted if it has to be: "and 3 more"
        // on its own would leave the tooltip listing nothing at all.
        if (shown.length && (shown.length >= TIP_ALIASES || used + aliases[i].length > TIP_ALIAS_CHARS)) break;
        shown.push(shown.length ? aliases[i] : excerpt(aliases[i], TIP_ALIAS_CHARS));
        used += aliases[i].length + 2;
      }
      var rest = aliases.length - shown.length;
      lines.push('Aliases :: ' + tipEsc(shown.join(', ')) + (rest > 0 ? ', and ' + rest + ' more' : ''));
    }

    var desc = tipText(t && t.description);
    if (desc) lines.push('Description :: ' + tipEsc(excerpt(desc, TIP_DESC_CHARS)));
    return lines.join('\n');
  }

  // Compare ids as numbers where both parse, so 9 sorts below 10, and fall back to a
  // string compare so the order is total whatever Stash hands over.
  function lowerId(a, b) {
    var na = parseInt(a, 10), nb = parseInt(b, 10);
    if (!isNaN(na) && !isNaN(nb) && na !== nb) return na < nb;
    return String(a) < String(b);
  }

  // A log line built as parts, as the plain text Copy Log hands over: a tag's piece - `tip`, or a tag's `ent` - with
  // its synthetic marks written in.
  function partsText(parts) {
    return parts.map(function (p) {
      var tag = p.tip || (p.ent && p.ent.type === 'tags' ? p.ent.id : null);
      return tag ? tagTextIn(p.text, tag) : p.text;
    }).join('');
  }

  // ── The card an entity's name opens ───────────────────────────────────────
  //
  // A listing here names entities the user has not opened - a scene by its title, a
  // performer by name, an id in brackets - and "which one is that" is the question a tag
  // tooltip already answers, asked about the rest of the library. For a scene or a
  // performer the picture is more of the answer than any field on the card.
  //
  // One entry point: `entityTip(node, type, id)` fetches on hover, fills the shared box
  // with the entity's image above a few lines about it, and hands the node its own
  // `title` back on the way out. **A tag gets exactly the tooltip every other plugin here
  // draws for one** - `tagLinkTitle` builds it - so there is one answer in this repo to
  // "what is this tag" rather than a second one that drifts.
  //
  // It opens with no picture where there is none, which is where it differs from
  // `tagTip`: that one is decorating a `title` the caller already wrote, so a tag with no
  // image has nothing to add and is left alone. Here the text itself is what the hover
  // is for.
  //
  // Scene markers are deliberately absent. Stash has no `findSceneMarker(id)` - checked
  // against the schema, not guessed - and a marker has no page of its own either, so
  // there is nothing to open and nothing to ask.
  //
  // Cached per type and id for the life of the page. An entity renamed in another tab
  // keeps the card it had; the alternative is a query per hover, and this is a hover.
  function entityTipStars(r) { return r == null ? null : Math.round(r / 20) + '/5'; }

  // What to call an entity that has no title of its own. Stash's own lists fall back to
  // the primary file's name and so does every listing in this repo, so a card reading
  // `Scene "untitled" [12]` beside a row naming the file is the card being wrong alone.
  function entityTipName(o) {
    if (o.title) return o.title;
    var files = o.files || o.visual_files || [];
    if (files.length && files[0] && files[0].basename) return files[0].basename;
    return (o.folder || {}).basename || '';
  }
  // **An entity with no title, named** (the user, 2026-11-16, of "untitled": "Shouldn't we display the '[<filename>]' ... 'Untitled'
  // is not informative unless it is used to describe a state exclusive to the title", then "Go ahead as suggested"): by its first
  // file - a gallery's folder or zip - as Stash names it (read: `core/files.ts` `objectTitle`, `core/galleries.ts`). In plain text
  // marked "(no title)", so it never reads as a title; drawn, in italics (`gttx-file`), as Group Organizer has drawn it since
  // 2026-11-04. "(no title)" alone where there is no file either. `own`: its title or name.
  function entityFile(o) {
    var files = (o && (o.files || o.visual_files)) || [];
    return (files.length && files[0] && files[0].basename) || ((o && o.folder) || {}).basename || '';
  }
  function nameText(own, file) { return own ? '"' + own + '"' : file ? file + ' (no title)' : '(no title)'; }
  // **Named with its type's word** (the user, 2026-11-20, of a line: "It should read '[<Action>] Untitled Scene ' (in the color of the
  // action) + '<filename> [<id>]' (link color)", then "Every plugin, through Core"): `Scene "Beach Day"`; with no title
  // `Untitled Scene beach.mp4`, the word before the type's and the file bare, or `Untitled Scene` where no file is read either.
  // `nameLead` is the words before a drawn link, which is then the title quoted, or the file in italics. `nameText`'s "(no title)"
  // is left to a title's own state, and to a plugin older than these two.
  function nameLead(label, own) { return (own ? '' : 'Untitled ') + label + ' '; }
  function entityText(label, own, file) { return (nameLead(label, own) + (own ? '"' + own + '"' : file || '')).replace(/ $/, ''); }
  // **Two shown files of one name told apart** (the user, 2026-11-16: "Show the folder in the line when two entries in one list
  // share a file name? Sure"). A drawn link naming an entity by its file (`gttx-file`) is handed here. Once two on the page
  // name different entities by one file name, any case, each shows the file's path below its library folder in its place - read
  // for those alone, as no plugin's read asks for a path, and the library's folders once a page. Plain text keeps the name.
  var _fileLinks = {}, _fileWait = null, _filePaths = {}, _libRoots = null;
  var FILE_PATHS = {
    scenes: 'findScenes(ids: $ids, filter: { per_page: -1 }) { r: scenes { id files { path } } }',
    images: 'findImages(ids: $ids, filter: { per_page: -1 }) { r: images { id visual_files { ... on ImageFile { path } ... on VideoFile { path } } } }',
    galleries: 'findGalleries(ids: $ids, filter: { per_page: -1 }) { r: galleries { id files { path } folder { path } } }',
  };
  function fileLink(a, type, id, file) {
    if (!a || !file || !FILE_PATHS[type]) return a;
    var k = String(file).normalize('NFC').toLowerCase();
    (_fileLinks[k] = _fileLinks[k] || []).push({ a: a, type: type, id: String(id), file: String(file) });
    if (!_fileWait) _fileWait = setTimeout(fileLinksSettle, 0);   // once the list it is in is drawn
    return a;
  }
  // `path` below the library folder holding it: the folder's own separator kept, any case on a drive letter.
  function pathInLibrary(path, roots) {
    var p = String(path || ''), low = p.toLowerCase().replace(/\\/g, '/');
    for (var i = 0; i < (roots || []).length; i++) {
      var r = String(roots[i] || '').toLowerCase().replace(/\\/g, '/').replace(/\/+$/, '');
      if (r && low.indexOf(r + '/') === 0) return p.slice(r.length + 1);
    }
    return p;
  }
  // A closed dialog's links leave the list as it closes (`unwireEscape`), not when the next link is drawn: each holds its
  // dialog and all that hangs on it - a run's whole plan, 288 MB of one on the memory tool's library (2026-11-24).
  function fileLinksLeft() {
    if (!_fileWait && Object.keys(_fileLinks).length) _fileWait = setTimeout(fileLinksSettle, 0);
  }
  function fileLinksSettle() {
    _fileWait = null;
    var want = {}, twins = false;
    Object.keys(_fileLinks).forEach(function (k) {
      var on = _fileLinks[k] = _fileLinks[k].filter(function (x) { return x.a.isConnected !== false; });
      if (!on.length) { delete _fileLinks[k]; return; }
      var ents = {};
      on.forEach(function (x) { ents[x.type + ':' + x.id] = true; });
      if (Object.keys(ents).length < 2) return;
      twins = true;
      on.forEach(function (x) { if (!hasOwn(_filePaths, x.type + ':' + x.id)) (want[x.type] = want[x.type] || {})[x.id] = true; });
    });
    // No two entities share a file name: nothing to read, the library's folders included.
    if (!twins) return;
    var types = Object.keys(want);
    var roots = _libRoots || gqlRequest('query GTTxLibraryFolders { configuration { general { stashes { path } } } }').then(function (d) {
      return ((((d || {}).configuration || {}).general || {}).stashes || []).map(function (x) { return x.path; });
    }, function () { return []; });
    _libRoots = roots;
    Promise.all([roots].concat(types.map(function (t) {
      return gqlRequest('query GTTxFilePaths($ids: [ID!]) { ' + FILE_PATHS[t] + ' }', { ids: Object.keys(want[t]) }).then(function (d) {
        ((((d || {})[FILE_PATHS[t].split('(')[0]]) || {}).r || []).forEach(function (o) {
          var f = (o.files || o.visual_files || [])[0];
          _filePaths[t + ':' + o.id] = (f && f.path) || (o.folder || {}).path || '';
        });
      }, function () { /* named by the file alone */ });
    }))).then(function (got) {
      var libs = got[0];
      Object.keys(_fileLinks).forEach(function (k) {
        var on = _fileLinks[k], ents = {};
        on.forEach(function (x) { ents[x.type + ':' + x.id] = true; });
        if (Object.keys(ents).length < 2) return;
        on.forEach(function (x) {
          var full = _filePaths[x.type + ':' + x.id], rel = full ? pathInLibrary(full, libs) : '';
          if (!rel || rel === x.file || x.a.textContent.indexOf(rel) !== -1) return;
          var at = x.a.textContent.indexOf(x.file);
          if (at !== -1) x.a.textContent = x.a.textContent.slice(0, at) + rel + x.a.textContent.slice(at + x.file.length);
        });
      });
    });
  }

  // The full path of what an untitled entity is named by, for its card.
  function entityPath(o) {
    var files = (o && (o.files || o.visual_files)) || [];
    return (files.length && files[0] && files[0].path) || ((o && o.folder) || {}).path || '';
  }

  // Stash shows a country's name rather than the ISO code the field holds, through
  // `i18n-iso-countries` with the English locale - `getName` answers the first spelling
  // that list holds per code. This is that list.
  //
  // `Intl.DisplayNames` was the first answer here and is the wrong one by a hair that
  // matters: it says "United States" where Stash says "United States of America", so a
  // card would name a country differently from the performer page it links to. Carrying
  // the table is 3.7KB and no judgment; matching Stash is the whole job.
  //
  // One string rather than an object literal - 250 quoted keys is several times the
  // bytes - split on the first country a card actually names, and never at load.
  var _countryTable = null;
  function countryRows() {
    if (!_countryTable) {
      _countryTable = {};
      var rows = (
    'AD:Andorra|AE:United Arab Emirates|AF:Afghanistan|AG:Antigua and Barbuda|AI:Anguilla|' +
    'AL:Albania|AM:Armenia|AO:Angola|AQ:Antarctica|AR:Argentina|AS:American Samoa|' +
    'AT:Austria|AU:Australia|AW:Aruba|AX:Åland Islands|AZ:Azerbaijan|' +
    'BA:Bosnia and Herzegovina|BB:Barbados|BD:Bangladesh|BE:Belgium|BF:Burkina Faso|' +
    'BG:Bulgaria|BH:Bahrain|BI:Burundi|BJ:Benin|BL:Saint Barthélemy|BM:Bermuda|' +
    'BN:Brunei Darussalam|BO:Bolivia|BQ:Bonaire, Sint Eustatius and Saba|BR:Brazil|' +
    'BS:Bahamas|BT:Bhutan|BV:Bouvet Island|BW:Botswana|BY:Belarus|BZ:Belize|CA:Canada|' +
    'CC:Cocos (Keeling) Islands|CD:Democratic Republic of the Congo|' +
    'CF:Central African Republic|CG:Republic of the Congo|CH:Switzerland|CI:Cote d\'Ivoire|' +
    'CK:Cook Islands|CL:Chile|CM:Cameroon|CN:People\'s Republic of China|CO:Colombia|' +
    'CR:Costa Rica|CU:Cuba|CV:Cape Verde|CW:Curaçao|CX:Christmas Island|CY:Cyprus|' +
    'CZ:Czech Republic|DE:Germany|DJ:Djibouti|DK:Denmark|DM:Dominica|' +
    'DO:Dominican Republic|DZ:Algeria|EC:Ecuador|EE:Estonia|EG:Egypt|EH:Western Sahara|' +
    'ER:Eritrea|ES:Spain|ET:Ethiopia|FI:Finland|FJ:Fiji|FK:Falkland Islands (Malvinas)|' +
    'FM:Micronesia, Federated States of|FO:Faroe Islands|FR:France|GA:Gabon|' +
    'GB:United Kingdom|GD:Grenada|GE:Georgia|GF:French Guiana|GG:Guernsey|GH:Ghana|' +
    'GI:Gibraltar|GL:Greenland|GM:Republic of The Gambia|GN:Guinea|GP:Guadeloupe|' +
    'GQ:Equatorial Guinea|GR:Greece|GS:South Georgia and the South Sandwich Islands|' +
    'GT:Guatemala|GU:Guam|GW:Guinea-Bissau|GY:Guyana|HK:Hong Kong|' +
    'HM:Heard Island and McDonald Islands|HN:Honduras|HR:Croatia|HT:Haiti|HU:Hungary|' +
    'ID:Indonesia|IE:Ireland|IL:Israel|IM:Isle of Man|IN:India|' +
    'IO:British Indian Ocean Territory|IQ:Iraq|IR:Islamic Republic of Iran|IS:Iceland|' +
    'IT:Italy|JE:Jersey|JM:Jamaica|JO:Jordan|JP:Japan|KE:Kenya|KG:Kyrgyzstan|KH:Cambodia|' +
    'KI:Kiribati|KM:Comoros|KN:Saint Kitts and Nevis|KP:North Korea|KR:South Korea|' +
    'KW:Kuwait|KY:Cayman Islands|KZ:Kazakhstan|LA:Lao People\'s Democratic Republic|' +
    'LB:Lebanon|LC:Saint Lucia|LI:Liechtenstein|LK:Sri Lanka|LR:Liberia|LS:Lesotho|' +
    'LT:Lithuania|LU:Luxembourg|LV:Latvia|LY:Libya|MA:Morocco|MC:Monaco|' +
    'MD:Moldova, Republic of|ME:Montenegro|MF:Saint Martin (French part)|MG:Madagascar|' +
    'MH:Marshall Islands|MK:The Republic of North Macedonia|ML:Mali|MM:Myanmar|' +
    'MN:Mongolia|MO:Macao|MP:Northern Mariana Islands|MQ:Martinique|MR:Mauritania|' +
    'MS:Montserrat|MT:Malta|MU:Mauritius|MV:Maldives|MW:Malawi|MX:Mexico|MY:Malaysia|' +
    'MZ:Mozambique|NA:Namibia|NC:New Caledonia|NE:Niger|NF:Norfolk Island|NG:Nigeria|' +
    'NI:Nicaragua|NL:Netherlands|NO:Norway|NP:Nepal|NR:Nauru|NU:Niue|NZ:New Zealand|' +
    'OM:Oman|PA:Panama|PE:Peru|PF:French Polynesia|PG:Papua New Guinea|PH:Philippines|' +
    'PK:Pakistan|PL:Poland|PM:Saint Pierre and Miquelon|PN:Pitcairn|PR:Puerto Rico|' +
    'PS:State of Palestine|PT:Portugal|PW:Palau|PY:Paraguay|QA:Qatar|RE:Reunion|' +
    'RO:Romania|RS:Serbia|RU:Russian Federation|RW:Rwanda|SA:Saudi Arabia|' +
    'SB:Solomon Islands|SC:Seychelles|SD:Sudan|SE:Sweden|SG:Singapore|SH:Saint Helena|' +
    'SI:Slovenia|SJ:Svalbard and Jan Mayen|SK:Slovakia|SL:Sierra Leone|SM:San Marino|' +
    'SN:Senegal|SO:Somalia|SR:Suriname|SS:South Sudan|ST:Sao Tome and Principe|' +
    'SV:El Salvador|SX:Sint Maarten (Dutch part)|SY:Syrian Arab Republic|SZ:Eswatini|' +
    'TC:Turks and Caicos Islands|TD:Chad|TF:French Southern Territories|TG:Togo|' +
    'TH:Thailand|TJ:Tajikistan|TK:Tokelau|TL:Timor-Leste|TM:Turkmenistan|TN:Tunisia|' +
    'TO:Tonga|TR:Türkiye|TT:Trinidad and Tobago|TV:Tuvalu|TW:Taiwan, Province of China|' +
    'TZ:United Republic of Tanzania|UA:Ukraine|UG:Uganda|' +
    'UM:United States Minor Outlying Islands|US:United States of America|UY:Uruguay|' +
    'UZ:Uzbekistan|VA:Holy See (Vatican City State)|VC:Saint Vincent and the Grenadines|' +
    'VE:Venezuela|VG:Virgin Islands, British|VI:Virgin Islands, U.S.|VN:Vietnam|' +
    'VU:Vanuatu|WF:Wallis and Futuna|WS:Samoa|XK:Kosovo|YE:Yemen|YT:Mayotte|' +
    'ZA:South Africa|ZM:Zambia|ZW:Zimbabwe'
      ).split('|');
      for (var i = 0; i < rows.length; i++) {
        var at = rows[i].indexOf(':');
        _countryTable[rows[i].slice(0, at)] = rows[i].slice(at + 1);
      }
    }
    return _countryTable;
  }
  function entityTipCountry(code) {
    var raw = String(code == null ? '' : code);
    var c = raw.toUpperCase();
    if (c.length !== 2) return raw || null;
    return hasOwn(countryRows(), c) ? _countryTable[c] : raw;
  }
  // Every country Stash lists, `{ code: name }`, spelled as the performer page spells it: a copy, the caller's to add to.
  function countryTable() {
    var out = {}, rows = countryRows();
    for (var k in rows) if (hasOwn(rows, k)) out[k] = rows[k];
    return out;
  }

  // `TRANSGENDER_FEMALE` is what the API answers and not what anyone calls it. Stash's
  // own labels are the enum title-cased, with the one hyphen it spells by hand.
  function entityTipGender(g) {
    var s = String(g == null ? '' : g);
    if (!s) return null;
    if (s === 'NON_BINARY') return 'Non-Binary';
    return s.toLowerCase().split('_').map(function (w) {
      return w.charAt(0).toUpperCase() + w.slice(1);
    }).join(' ');
  }

  // The head line and the rows under it, in the shape `tagLinkTitle` writes so the two
  // kinds of card read as one design. A row whose value is absent or empty says nothing
  // rather than saying nothing twice.
  function entityTipLines(label, name, id, rows, file) {
    var lines = ['# ' + tipEsc(entityText(label, tipText(name), tipText(file || ''))) + idTag(id, name || file)];
    for (var i = 0; i < rows.length; i++) {
      if (rows[i][1] == null || rows[i][1] === '') continue;
      lines.push(rows[i][0] + ' :: ' + tipEsc(tipText(rows[i][1])));
    }
    lines.push(linkTarget() ? 'Click to open it in a new tab.' : 'Click to open it.');
    return lines.join('\n');
  }

  // A scene's card and an image's say the same things.
  function mediaTipText(label) {
    return function (o, id) {
      // An image's size in pixels, as its first file has it (the user, 2026-12-05: "An image tooltip should also provide its size WxH").
      var size = (o.visual_files || [])[0];
      return entityTipLines(label, o.title, id, [
        ['File', o.title ? null : entityPath(o)], ['Date', o.date], ['Size', size && size.width && size.height ? size.width + 'x' + size.height : null],
        ['Studio', (o.studio || {}).name],
        ['Performers', tagTipNames(o.performers)], ['Tags', tagTipNames(o.tags, true)],
        ['Rating', entityTipStars(o.rating100)],
        ['Organized', o.organized ? 'yes' : null]], entityFile(o));
    };
  }

  // Keyed by the plural Stash puts in a URL, which is what every plugin here already
  // calls a type. `fields` is read off `graphql/schema/types/*` rather than guessed: a
  // wrong name fails the whole query for that type, and an absent card is indistinguish-
  // able from an entity that has nothing to say.
  var ENTITY_TIPS = {
    scenes: {
      one: 'findScene',
      fields: 'title date rating100 organized studio { name } performers { name } ' +
        'tags { name } files { basename path } paths { screenshot }',
      img: function (o) { return (o.paths || {}).screenshot; },
      text: mediaTipText('Scene'),
    },
    images: {
      one: 'findImage',
      fields: 'title date rating100 organized studio { name } performers { name } ' +
        'tags { name } visual_files { ... on ImageFile { basename path width height } ' +
        '... on VideoFile { basename path width height } } paths { thumbnail preview }',
      img: function (o) { return (o.paths || {}).thumbnail; },
      video: function (o) { return (o.paths || {}).preview; },
      text: mediaTipText('Image'),
    },
    galleries: {
      one: 'findGallery',
      fields: 'title date rating100 organized image_count studio { name } ' +
        'performers { name } tags { name } files { basename path } folder { basename path } ' +
        'paths { cover }',
      img: function (o) { return (o.paths || {}).cover; },
      text: function (o, id) {
        return entityTipLines('Gallery', o.title, id, [
          ['File', o.title ? null : entityPath(o)], ['Date', o.date], ['Studio', (o.studio || {}).name],
          ['Images', o.image_count], ['Performers', tagTipNames(o.performers)],
          ['Tags', tagTipNames(o.tags, true)], ['Rating', entityTipStars(o.rating100)],
          ['Organized', o.organized ? 'yes' : null]], entityFile(o));
      },
    },
    performers: {
      one: 'findPerformer',
      fields: 'name disambiguation gender birthdate country favorite rating100 ' +
        'scene_count alias_list tags { name } image_path stash_ids { endpoint stash_id }',
      img: function (o) { return o.image_path; },
      text: function (o, id, boxes) {
        return entityTipLines('Performer',
          o.name + (o.disambiguation ? ' (' + o.disambiguation + ')' : ''), id, [
            ['Gender', entityTipGender(o.gender)], ['Born', o.birthdate],
            ['Country', entityTipCountry(o.country)],
            ['Scenes', o.scene_count], ['Rating', entityTipStars(o.rating100)],
            ['Favorite', o.favorite ? 'yes' : null],
            ['Aliases', tagTipNames(o.alias_list)], ['Tags', tagTipNames(o.tags, true)],
            ['Stash-Boxes', boxLinks(o.stash_ids, boxes).map(function (x) { return x[0]; }).join(', ')]]);
      },
    },
    studios: {
      one: 'findStudio',
      fields: 'name aliases favorite rating100 scene_count parent_studio { name } ' +
        'child_studios { id } tags { name } image_path',
      img: function (o) { return o.image_path; },
      leaf: function (o) { return !(o.child_studios || []).length; },
      text: function (o, id) {
        return entityTipLines('Studio', o.name, id, [
          ['Aliases', tagTipNames(o.aliases)], ['Parent', (o.parent_studio || {}).name],
          ['Scenes', o.scene_count], ['Rating', entityTipStars(o.rating100)],
          ['Favorite', o.favorite ? 'yes' : null], ['Tags', tagTipNames(o.tags, true)]]);
      },
    },
    groups: {
      one: 'findGroup',
      fields: 'name aliases date director rating100 scene_count sub_group_count studio { name } ' +
        'tags { name } front_image_path',
      img: function (o) { return o.front_image_path; },
      leaf: function (o) { return !o.sub_group_count; },
      text: function (o, id) {
        // `aliases` is a plain string on a Group and a list on a Studio, which is why
        // neither of them is read out of a table of field names.
        return entityTipLines('Group', o.name, id, [
          ['Aliases', o.aliases], ['Date', o.date], ['Studio', (o.studio || {}).name],
          ['Director', o.director], ['Scenes', o.scene_count],
          ['Rating', entityTipStars(o.rating100)], ['Tags', tagTipNames(o.tags, true)]]);
      },
    },
    tags: {
      one: 'findTag',
      fields: 'name description aliases parents { name } children { name } image_path',
      img: function (o) { return o.image_path; },
      leaf: function (o) { return !(o.children || []).length; },
      text: function (o, id) { o.id = id; return tagLinkTitle(o, null); },
    },
  };

  var _entityTips = {};        // 'type:id' -> Promise of { text, img } or null

  // ᝯㄝₓ Annotator's note on the entity itself, as the card's second line (the user, 2026-11-14: "an Annotation on the entity
  // itself" - "2. Entity note: go ahead a+b"): read apart from the card, so a Stash whose type has no custom fields still draws
  // the card; only where Annotator is installed and shows the type's notes (`shows`). Resolves to the line, or null.
  function entityNote(type, spec, id) {
    var ann = coop().api && coop().api.Annotator;
    if (!ann || typeof ann.shows !== 'function' || !ann.shows(type)) return Promise.resolve(null);
    // The field's name is a setting: read first where no read has landed yet.
    return (_fieldNames ? Promise.resolve() : loadSettings()).then(function () {
      return gqlRequest('query GTTxEntityNote($id: ID!) { ' + spec.one + '(id: $id) { custom_fields } }', { id: String(id) });
    }).then(function (d) {
      var cf = ((d || {})[spec.one] || {}).custom_fields || {};
      var n = notesOf(cf[(_fieldNames || {}).notes]).list.filter(function (x) { return x.key === (ann.entityKey || 'entity'); })[0];
      return n ? 'Annotation :: ' + tipNote(tipText(n.note)) : null;
    }, function () { return null; });
  }

  // **Linked to a stash-box** (the user, 2026-12-05: "We should indicatte a perfomer tooltip that they are linked to SBs ... a
  // rounded square glyph (SB/ID) SB and ID on top of each other, after the link in the list. The tooltip for the glyph should
  // show the exact Stash Box existing links"). The boxes' names are the ones Stash's settings give them, read once a page
  // - `endpoint name`, never a key - and a box Stash no longer lists is named by its host. Nothing is asked of a stash-box.
  // A read that fails resolves to null and is asked again by the next mark: the mark stays, names each box by its host, and
  // its tooltip says the names could not be read - a hover detail is not worth a line in a dialog's log.
  var _boxNames = null;
  function stashBoxNames() {
    if (_boxNames) return _boxNames;
    _boxNames = gqlRequest('query GTTxStashBoxes { configuration { general { stashBoxes { endpoint name } } } }').then(function (d) {
      var out = {};
      ((((d || {}).configuration || {}).general || {}).stashBoxes || []).forEach(function (b) { if (b && b.endpoint) out[b.endpoint] = b.name || ''; });
      return out;
    }, function () { _boxNames = null; return null; });
    return _boxNames;
  }
  // [[the box's name, the entity's page there]], a line a link. `kind`: the page's path on the box, 'performers' unless said.
  function boxLinks(stashIds, names, kind) {
    return (stashIds || []).filter(function (e) { return e && e.endpoint && e.stash_id; }).map(function (e) {
      var site = String(e.endpoint).replace(/\/graphql\/?$/, '');
      return [(names || {})[e.endpoint] || site.replace(/^https?:\/\//, '').replace(/\/.*$/, ''), site + '/' + (kind || 'performers') + '/' + e.stash_id];
    });
  }
  // The mark that goes after a link to an entity a stash-id names - SB over ID in a rounded square - or null with none. In
  // three colors (the user, 2026-12-06: "Full linked stashbox-stash-ID (not just CF): Green. Only CF stashbox-stash-ID:
  // Orange/highlight. Only pseudo-stash-ID: Red"): linked in Stash, the good color; not linked, but a stash-id kept in the
  // variant custom field - `lines`, that field's lines of a scene - the highlight; only a `pseudo:` line there, a set id made
  // here that no stash-box knows, the bad color. The tooltip says which, and lists what it stands on.
  function boxMark(stashIds, kind, lines) {
    var n = boxLinks(stashIds).length, held = (lines || []).map(function (v) { return String(v == null ? '' : v).trim(); }).filter(function (v) { return !!v; });
    var real = held.filter(function (v) { return v.indexOf('pseudo:') !== 0; });
    if (!n && !held.length) return null;
    injectStyle();
    // A field line as a table row: a stash-box's page where the line names one (`stashdb.org:<id>`, as ᝯㄝₓ Scene Variants writes it), its text otherwise.
    var lineRow = function (v) {
      var at = /^([^\/\s:]+\.[^\/\s:]+):([^\s:\/]+)$/.exec(v);
      return at ? tipEsc(at[1]) + ' :: ' + tipEsc('https://' + at[1] + '/' + (kind || 'scenes') + '/' + at[2]) : tipEsc(v);
    };
    var m = el('span', 'gttx-sbid' + (n ? '' : real.length ? ' gttx-sbid-field' : ' gttx-sbid-pseudo'));
    // VS over ID where no stash-box is in it: a variant set's own id (the user, 2026-12-07: "the SB means stashbox, which is not true for
    // Local/pseudo ones ... we could make the glyph (VS/ID). Still displayed in red").
    m.appendChild(el('span', '', n || real.length ? 'SB' : 'VS'));
    m.appendChild(el('span', '', 'ID'));
    if (!n) {
      m.title = (real.length ? '# A stash-id in its custom field only\nNot linked to a stash-box in Stash: the stash-id is kept in the variant custom field, where ᝯㄝₓ Scene Variants keeps the one a ' +
        'partial-duration scene shares with its full scene.' : '# A variant set ID only\nNo stash-box knows this one: its variant custom field holds an id made in this Stash, which names its variant set and nothing on a stash-box.') +
        '\n' + (real.length ? real : held).map(lineRow).join('\n');
      return m;
    }
    var head = '# Linked to ' + (n === 1 ? 'a stash-box' : n + ' stash-boxes');
    m.title = head;
    stashBoxNames().then(function (names) {
      m.title = head + '\n' + boxLinks(stashIds, names, kind).map(function (x) { return tipEsc(tipText(x[0])) + ' :: ' + tipEsc(x[1]); }).join('\n') +
        (names ? '' : '\n---\nThe names of the stash-boxes could not be read from Stash: each is named by its site.');
    });
    return m;
  }

  function entityTipDetail(type, id) {
    var key = type + ':' + id;
    if (hasOwn(_entityTips, key)) return _entityTips[key];
    var spec = ENTITY_TIPS[type], note = entityNote(type, spec, id);
    _entityTips[key] = gqlRequest('query GTTxEntityTip($id: ID!) { ' + spec.one +
      '(id: $id) { id ' + spec.fields + ' } }', { id: String(id) }).then(function (d) { return note.then(function (n) {
      var o = (d || {})[spec.one];
      return o && o.stash_ids && o.stash_ids.length ? stashBoxNames().then(function (names) { return [o, n, names]; }) : [o, n, {}];
    }); }).then(function (got) {
      var o = got[0], n = got[1];
      if (!o) return null;
      var img = spec.img(o), text = spec.text(o, id, got[2]), at = text.indexOf('\n');
      if (n) text = at < 0 ? text + '\n' + n : text.slice(0, at) + '\n' + n + text.slice(at);
      return { text: text, rating100: o.rating100, organized: !!o.organized, leaf: !!(spec.leaf && spec.leaf(o)),
        video: spec.video && spec.video(o) ? String(spec.video(o)) : null,
        // Stash answers for an entity with no image of its own as well - with a
        // placeholder it marks `default=true`. The same generic icon on every card is
        // noise, so that answer counts as no image.
        img: img && !/[?&]default=true/.test(String(img)) ? String(img) : null };
    }).then(null, function () {              // a card is not worth an error, nor
      delete _entityTips[key];               // a failed read worth keeping: the next hover asks again
      return null;
    });
    return _entityTips[key];
  }

  // `note`: the caller's own line under the card, after a rule - what the link is, where the card says what it leads to.
  function entityTip(node, type, id, note) {
    if (!node || !id || !hasOwn(ENTITY_TIPS, type) || node._gttxEntTip ||
        !node.addEventListener) return;
    if (type === 'tags') tagDecor(node, id);
    node._gttxEntTip = true;
    var open = function () {
      node._gttxEntTipOn = true;
      // A stale answer arriving after the pointer has moved on must not open the box.
      // Whatever the caller put there - "Open this scene in a new tab" - is put away at once, or the browser shows its own tooltip of
      // it while the answer is on its way and the card then opens beside it; where the query fails it is shown in the shared box.
      if (node.title) node._gttxEntTipTitle = node.title;
      node.title = '';
      entityTipDetail(type, id).then(function (d) {
        if (!node._gttxEntTipOn) return;
        if (!d) { if (node._gttxEntTipTitle) tipOpen(node, node._gttxEntTipTitle, null, { plain: true }); return; }
        tipOpen(node, note ? d.text + '\n---\n' + tipEsc(note) : d.text, d.img, d);
      });
    };
    var shut = function () {
      node._gttxEntTipOn = false;
      if (node._gttxEntTipTitle) node.title = node._gttxEntTipTitle;
      tipClose();
    };
    hoverFocus(node, open, shut);
  }


  // ── The tooltip a custom-field setting carries ────────────────────────────
  //
  // A setting that names a custom field names a string in a flat, unowned map, and the
  // page says nothing at all about it: not what it is for, and not whether anything in
  // the library carries it. Both are things a user checks by leaving the settings page.
  // So the mark beside the value answers them where the question is asked.
  //
  // **Hover-lazy, which is the whole reason this is affordable.** The carriers come from
  // seven `custom_fields: NOT_NULL` filters - one aliased round trip, and every
  // `*FilterType` carries that criterion - but a NOT_NULL match is a scan over a JSON
  // column, seven times. `CustomFieldsBulkEditor`'s own dropdown filter makes the same
  // query and its comment already prices it: affordable once per page, not on a timer.
  // The settings tick runs every second, so it draws the mark and nothing else, and the
  // read happens on the first pointer that comes near it. Cached per field name for the
  // page afterwards.
  //
  // **The description is free.** `CustomFieldsBulkEditor` publishes it through
  // `coop().api`, answered from a store it has already read; an absent or older sibling
  // simply contributes no line, which is the same degradation `describeField` has.
  //
  // **Ten carriers in total, not ten per type.** Seventy names in a native `title` is a
  // wall nobody reads, and the count says the rest. Each is named with its type, because
  // "Beach day" alone does not say what it is.
  var CF_TIP_HITS = 10;      // carriers named before the rest become a count
  var CF_TIP_MARK = 'ⓕ';     // circled Latin small letter f - the custom-field glyph, as on the cards' counter

  // `id` and what names a row per type, and the filter argument each `find*` takes.
  // The alias is the list field's own name, so `data.scenes.scenes` is the rows and
  // `data.scenes.count` is how many there are altogether. A scene, image or gallery
  // with no title is named by its file, as the card is (`entityTipName`): "untitled"
  // says nothing about which one it is.
  var CF_FILE_NAMES = {
    scenes: 'title files { basename }',
    images: 'title visual_files { ... on ImageFile { basename } ... on VideoFile { basename } }',
    galleries: 'title files { basename } folder { basename }',
  };
  var CF_TIP_TYPES = [
    { label: 'Scene', plural: 'Scenes', list: 'scenes', arg: 'scene_filter', name: 'title' },
    { label: 'Image', plural: 'Images', list: 'images', arg: 'image_filter', name: 'title' },
    { label: 'Gallery', plural: 'Galleries', list: 'galleries', arg: 'gallery_filter', name: 'title' },
    { label: 'Performer', plural: 'Performers', list: 'performers', arg: 'performer_filter', name: 'name' },
    { label: 'Studio', plural: 'Studios', list: 'studios', arg: 'studio_filter', name: 'name' },
    { label: 'Group', plural: 'Groups', list: 'groups', arg: 'group_filter', name: 'name' },
    { label: 'Tag', plural: 'Tags', list: 'tags', arg: 'tag_filter', name: 'name' },
  ];

  var _cfCarriers = {};

  function cfTipCarriers(field) {
    if (hasOwn(_cfCarriers, field)) return _cfCarriers[field];
    var parts = CF_TIP_TYPES.map(function (t) {
      return t.list + ': find' + t.plural + '(filter: { per_page: ' + CF_TIP_HITS + ' }, ' +
        t.arg + ': { custom_fields: [{ field: ' + JSON.stringify(field) +
        ', modifier: NOT_NULL }] }) { count ' + t.list + ' { id ' + (CF_FILE_NAMES[t.list] || t.name) + ' } }';
    });
    _cfCarriers[field] = gqlRequest('query GTTxCarriers { ' + parts.join(' ') + ' }', null)
      .then(function (data) {
        var total = 0;
        var names = [];
        CF_TIP_TYPES.forEach(function (t) {
          var block = (data && data[t.list]) || {};
          total += block.count || 0;
          (block[t.list] || []).forEach(function (o) {
            if (names.length >= CF_TIP_HITS) return;
            names.push((CF_FILE_NAMES[t.list] ? entityText(t.label, tipText(o.title), tipText(entityFile(o)))
              : t.label + ' "' + (tipText(o[t.name]) || 'unnamed') + '"') + idTag(o.id, CF_FILE_NAMES[t.list] ? o.title || entityFile(o) : o[t.name]));
          });
        });
        return { total: total, names: names };
      }, function () { return null; });   // a tooltip is not worth an error
    return _cfCarriers[field];
  }

  function cfTipTitle(field, desc, hits) {
    var lines = ['Custom field "' + field + '"'];
    var text = tipText(desc);
    if (text) {
      lines.push(text.length > TIP_DESC_CHARS ? text.slice(0, TIP_DESC_CHARS) + '…' : text);
    }
    if (!hits) {
      lines.push('What carries it could not be read.');
    } else if (!hits.total) {
      lines.push('Nothing in your library carries it.');
    } else {
      lines.push('Carried by ' + plural(hits.total, 'entity', 'entities') + ':');
      lines.push(hits.names.join(', ') + (hits.total > hits.names.length
        ? ', +' + plural(hits.total - hits.names.length, 'more', 'more') : ''));
    }
    return lines.join('\n');
  }

  function cfTipLoad(node) {
    var field = node._gttxCfField;
    if (!field || node._gttxCfLoaded === field) return;
    node._gttxCfLoaded = field;
    var api = coop().api && coop().api.CustomFieldsBulkEditor;
    var described = api && typeof api.descriptions === 'function'
      ? api.descriptions().then(null, function () { return {}; })
      : Promise.resolve({});
    Promise.all([described, cfTipCarriers(field)]).then(function (both) {
      // The box may have moved on while the two were in flight.
      if (node._gttxCfField !== field) return;
      node._gttxCfBox.textContent = cfTipTitle(field, (both[0] || {})[field], both[1]);
    });
  }

  // Above the mark by preference, because that is the half of the page the help cursor is
  // not in; below it where there is no room above, and clamped horizontally so the whole
  // box is on screen either way. Measured after it is shown, since a `display:none` box
  // has no size. Re-measured on every open: the panel scrolls.
  function cfTipPlace(node) {
    var box = node._gttxCfBox;
    var mark = node._gttxCfMark || node.firstChild;
    if (!box || !mark || !mark.getBoundingClientRect || !box.getBoundingClientRect) return;
    var a = mark.getBoundingClientRect();
    var b = box.getBoundingClientRect();
    var vw = window.innerWidth || 1024;
    var vh = window.innerHeight || 768;
    var top = a.top - b.height - 6;
    if (top < 8) top = Math.min(a.bottom + 6, Math.max(8, vh - b.height - 8));
    // Right-aligned to the mark, which sits at the right-hand end of the row - then
    // pulled back onto the page if that puts either edge off it.
    var left = Math.min(Math.max(8, a.right - b.width), Math.max(8, vw - b.width - 8));
    box.style.top = top + 'px';
    box.style.left = left + 'px';
  }

  function cfTipOpen(node, on) {
    toggleClass(node, 'gttx-cftip-open', on);
    if (on) cfTipPlace(node);
  }

  // The row is wired as well as the mark, and only for the lead time: the box is filled
  // when the read lands, so loading on the mark alone would show the bare name for as
  // long as the round trip takes. Entering the row happens a moment earlier, which is
  // usually enough for the box to be complete before it is opened. The flag is on the row
  // rather than on us because React hands back its own element on every re-render, and
  // the listener goes with it.
  function cfTipArm(node, row) {
    if (!node._gttxCfArmed) {
      node._gttxCfArmed = true;
      hoverFocus(node, function () { cfTipLoad(node); cfTipOpen(node, true); },
        function () { cfTipOpen(node, false); });
    }
    if (row && !row._gttxCfArmed) {
      row._gttxCfArmed = true;
      row.addEventListener('mouseenter', function () { cfTipLoad(node); });
    }
  }

  // The id is built from the plugin id and the setting key, so two plugins' rows never
  // collide - the same reasoning the shared Reload UI button's id follows.
  //
  // `field` may be a list - a setting naming several fields, Custom Fields Bulk Editor's
  // Locked Custom Fields - and then every name gets a mark of its own, drawn after the
  // name so it is plain which one it describes, the names separated by commas as the
  // box is, and Stash's own text of the value hidden under `.gttx-cflisted` rather than
  // shown twice. The first mark carries the bare id and the rest `-2`, `-3`, …, so a
  // list that shrinks takes its spare marks off.
  function cfTipTick(pluginId, key, field) {
    var row = settingRow(pluginId, key);
    var named = Array.isArray(field);   // not instanceof: a list from another realm is a list
    var list = named ? field.filter(Boolean) : field ? [field] : [];
    var base = 'gttx-cffield-' + pluginId + '-' + key;
    if (row) toggleClass(row, 'gttx-cflisted', named && list.length > 0);
    for (var i = 0; ; i++) {
      var id = i ? base + '-' + (i + 1) : base;
      var node = document.getElementById(id);
      if (!row || i >= list.length) {
        if (!node) break;
        if (node.parentNode) node.parentNode.removeChild(node);
        continue;
      }
      cfTipNode(node, id, row, list[i], named, i);
    }
  }

  function cfTipShell(node) {
    var mark = circled(CF_TIP_MARK, 'gttx-cftip');
    // Reachable without a mouse, like the setting descriptions' own mark.
    mark.tabIndex = 0;
    node.appendChild(mark);
    node._gttxCfMark = mark;
    node._gttxCfBox = el('span', 'gttx-cftipbox', '');
    node.appendChild(node._gttxCfBox);
    return node;
  }

  // The tag icon Stash draws on its cards, as a mark in the Highlighted Text Color: after a tag's
  // name in a summary, inside the quotes, and after a box that names one, as ⓕ follows a field's.
  var TAG_SVG = '<svg viewBox="0 0 448 512" aria-hidden="true" focusable="false"><path d="M0 80V229.5c0 17 6.7 33.3 ' +
    '18.7 45.3l176 176c25 25 65.5 25 90.5 0L418.7 317.3c25-25 25-65.5 0-90.5l-176-176c-12-12-28.3-18.7-45.3-18.7H48C21.5 ' +
    '32 0 53.5 0 80zm112 32a32 32 0 1 1 0 64 32 32 0 1 1 0-64z"/></svg>';
  function tagGlyph() {
    injectStyle();
    var g = el('span', 'gttx-tagglyph');
    g.innerHTML = TAG_SVG;
    g.title = 'The name or an alias of a tag';
    return g;
  }
  // An outlined leaf in the Good Color: a tag, studio or group with nothing under it (the user, 2026-10-29), in a
  // plugin's rows and on the hover card. `title` what the plugin's row says it means.
  var LEAF_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M2.5 13.5C2.5 7 7 2.5 13.5 2.5c0 ' +
    '6.5-4.5 11-11 11zM2.5 13.5l7-7"/></svg>';
  function leafGlyph(title) {
    injectStyle();
    var g = el('span', 'gttx-leaf');
    g.innerHTML = LEAF_SVG;
    g.title = title || 'A leaf: nothing hangs under it.';
    return g;
  }

  // The tag a name names, by its name or an alias as Stash's EQUALS reads it: `{ id, name }`, null
  // where none does, a rejection where the read failed. One read per name in flight, so a mark
  // and its plugin's own lookup of the same name share it.
  var _tagNamed = {};
  function tagNamed(name) {
    var n = String(name == null ? '' : name).trim();
    if (!n) return Promise.resolve(null);
    if (hasOwn(_tagNamed, n)) return _tagNamed[n];
    var done = function () { delete _tagNamed[n]; };
    // Stash's EQUALS is a LIKE - `_` and `%` stand for any characters - so only a tag holding the name itself, as its name
    // or failing that an alias, any case, is the one meant (review 2026-11-02: "Top_10" found "Top-10" first).
    var same = function (x) { return String(x == null ? '' : x).trim().toLowerCase() === n.toLowerCase(); };
    var p = _tagNamed[n] = gqlRequest('query GTTxTagMark($n: String!) { byName: findTags(tag_filter: { name: { value: $n, ' +
      'modifier: EQUALS } }, filter: { per_page: -1 }) { tags { id name } } byAlias: findTags(tag_filter: { aliases: { value: $n, ' +
      'modifier: EQUALS } }, filter: { per_page: -1 }) { tags { id name aliases } } }', { n: n }).then(function (d) {
      var tag = (((d || {}).byName || {}).tags || []).filter(function (t) { return same(t.name); })[0] ||
        (((d || {}).byAlias || {}).tags || []).filter(function (t) { return (t.aliases || []).some(same); })[0];
      return tag ? { id: String(tag.id), name: tag.name } : null;
    });
    p.then(done, done);
    return p;
  }

  // The mark beside a box naming a tag: 🔗, linked to the tag and carrying its hover card, when a
  // tag has that name or alias; a big red ? when none has. Null for an empty box.
  // `withGlyph`: the tag icon before the link, for a box no field of Core's draws (`tag: true` there).
  function tagMark(name, withGlyph) {
    var n = String(name == null ? '' : name).trim();
    if (!n) return Promise.resolve(null);
    return tagNamed(n).then(function (tag) {
      injectStyle();
      if (!tag) {
        var none = el('span', 'gttx-tagmark gttx-tagmark-none', '?');
        none.title = '# No tag is named "' + tipEsc(n) + '"\nBy its name or an alias.';
        return none;
      }
      var node = el('a', 'gttx-tagmark', '🔗');
      node.href = '/tags/' + tag.id;
      node.target = linkTarget();
      node.rel = 'noopener noreferrer';
      entityTip(node, 'tags', String(tag.id));
      if (!withGlyph) return node;
      var both = el('span', 'gttx-tagmarks');
      both.appendChild(tagGlyph());
      both.appendChild(node);
      return both;
    }, function () { return null; });
  }

  // ── Suggestions under a box: tags by name or alias, custom field names in use ──
  //
  // A list opened under a box as you type in it, each row a value to put there: a click, or ↑/↓
  // and Enter, puts it in; Escape closes the list (the dialog only on a second press). Typing
  // anything else stays allowed - a name for a tag not made yet, say. Fixed to the window, so a
  // dialog's scrolling body cannot clip it, and closed when anything scrolls.
  var SUGGEST_MAX = 20, SUGGEST_MS = 250;
  // A box React draws keeps its own copy of the value: set through the element's own setter, the
  // `input` event then tells React, as typing would. Exported: ATS's ⇆ puts an alternate title in Stash's Title box.
  function putValue(box, v) {
    var proto = window.HTMLInputElement && window.HTMLInputElement.prototype;
    var desc = proto && Object.getOwnPropertyDescriptor ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
    if (desc && desc.set && proto && box instanceof window.HTMLInputElement) desc.set.call(box, v); else box.value = v;
    var fire = function (type) {
      var ev;
      try { ev = new Event(type, { bubbles: true }); } catch (e) { ev = document.createEvent('Event'); ev.initEvent(type, true, true); }
      box.dispatchEvent(ev);
    };
    fire('input');
    fire('change');
  }
  // `source(text)`: a Promise of rows `{ value, note, tip }`; `onEmpty`: whether an empty box is
  // asked too (a few dozen field names, yes; every tag in the library, no).
  // `glyph()`: the kind's mark at the head of each row - the tag icon, or ⓕ.
  // `sep`: the box holds a list, as `A | B`: the name after the last `sep` is the one asked for and replaced.
  // `max`: the most rows shown, twenty unless given - ATS's studio box shows as many as Stash's own Studio box.
  // `press`: a list too long to show on focus still opens at a press on the box or the down arrow, empty box included,
  // and the box wears the arrow that says so (the UI audit's F7: a tag box gave no sign that a list follows). `'all'`: the
  // press shows the list whole, whatever the box holds - a history, which nothing but a press should open: a box focused
  // as its dialog opens would cover the dialog with it.
  // The box wears its look at once and is wired at its first press or focus: a run's log holds a box per line, 105,000 in
  // the memory report of 2026-11-24, nearly all never touched, and their wiring was a fifth of that run's weight.
  function suggestBox(box, source, onEmpty, glyph, sep, max, press) {
    if (!box || box._gttxSuggest) return box;
    injectStyle();
    box.setAttribute('autocomplete', 'off');
    if (onEmpty || press) toggleClass(box, 'gttx-suggest-box', true);
    box._gttxSuggestWith = [source, onEmpty, glyph, sep, max, press];
    box._gttxSuggest = suggestLater;
    box.addEventListener('mousedown', suggestWake);
    box.addEventListener('focus', suggestWake);
    return box;
  }
  // Called as the box's `_gttxSuggest` before its first use: wired, then asked.
  function suggestLater(all, pressed) { return suggestWire(this)(all, pressed); }
  // The first press or focus: wired, then this very event handed on - a listener added during an event is not run for it.
  function suggestWake(e) {
    var box = e.currentTarget;
    if (!box || !box._gttxSuggestWith) return;
    suggestWire(box);
    var on = box._gttxSuggestOn[e.type];
    if (on) on(e);
  }
  function suggestWire(box) {
    var w = box._gttxSuggestWith;
    if (!w) return box._gttxSuggest;
    box._gttxSuggestWith = null;
    box.removeEventListener('mousedown', suggestWake);
    box.removeEventListener('focus', suggestWake);
    suggestWired(box, w[0], w[1], w[2], w[3], w[4], w[5]);
    return box._gttxSuggest;
  }
  function suggestWired(box, source, onEmpty, glyph, sep, max, press) {
    var list = null, items = [], at = -1, asked = 0, wait = null, picked = false, pressing = false;
    // Anything scrolling closes the list, which is fixed to the window - listened for only while it is open.
    function onScroll(e) { if (list && !(list.contains && list.contains(e.target))) close(); }
    function close() {
      if (list && list.parentNode) list.parentNode.removeChild(list);
      if (list && window.removeEventListener) window.removeEventListener('scroll', onScroll, true);
      list = null; items = []; at = -1;
    }
    function paint() {
      if (!list) return;
      for (var i = 0; i < list.childNodes.length; i++) toggleClass(list.childNodes[i], 'gttx-suggest-on', i === at);
      var on = list.childNodes[at];
      if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
    }
    function cut() { var w = String(box.value || ''), c = sep ? w.lastIndexOf(sep) : -1; return { head: c < 0 ? '' : w.slice(0, c + sep.length) + ' ', last: c < 0 ? w : w.slice(c + sep.length) }; }
    // The `input` a pick sends, as typing would, is not typing: it asks for no list.
    function put(v) { close(); picked = true; putValue(box, cut().head + v); picked = false; }
    function show(rows) {
      close();
      if (!rows.length || document.activeElement !== box) return;
      items = rows;
      list = el('div', 'gttx-suggest');
      rows.forEach(function (r) {
        var o = list.appendChild(el('div', 'gttx-suggest-row'));
        var head = o.appendChild(el('span', 'gttx-suggest-val'));
        if (glyph) head.appendChild(glyph());
        head.appendChild(document.createTextNode(r.value));
        if (r.note) o.appendChild(el('span', 'gttx-suggest-note', r.note));
        o.title = r.tip || 'Put "' + r.value + '" in the box.';
        // On the press, not the click: the box keeps its focus, so the list is still there.
        o.addEventListener('mousedown', function (e) { if (e.preventDefault) e.preventDefault(); put(r.value); });
      });
      // A press on the list itself - its scrollbar, its padding - keeps the box's focus, so the list stays.
      list.addEventListener('mousedown', function (e) { if (e.preventDefault) e.preventDefault(); });
      var at0 = box.getBoundingClientRect ? box.getBoundingClientRect() : null;
      if (at0) {
        list.style.left = Math.round(at0.left) + 'px';
        list.style.top = Math.round(at0.bottom + 2) + 'px';
        list.style.minWidth = Math.round(at0.width) + 'px';
      }
      document.body.appendChild(list);
      // Above the box where there is no room under it, so every row can be reached.
      var room = window.innerHeight || 0, tall = list.offsetHeight || 0;
      if (at0 && room && tall && at0.bottom + 2 + tall > room && at0.top - 2 - tall >= 0) list.style.top = Math.round(at0.top - 2 - tall) + 'px';
      if (window.addEventListener) window.addEventListener('scroll', onScroll, true);
    }
    // `all`: on focus, a list that is short enough (`onEmpty`) shows whole, whatever the box holds
    // - one name in it is no reason to hide the others; typing narrows it.
    function ask(all, pressed) {
      if (document.activeElement !== box) return;   // a box left asks nothing
      var text = all === true && (onEmpty || (pressed === true && press === 'all')) ? '' : cut().last.trim(), n = ++asked;
      if (!text && !onEmpty && pressed !== true) { close(); return; }
      Promise.resolve(source(text)).then(function (rows) { if (n === asked) show((rows || []).slice(0, max > 0 ? max : SUGGEST_MAX)); },
        function () { if (n === asked) close(); });
    }
    box._gttxSuggest = ask;
    // A list shown whole is a pull-down: its arrow at the box's right, and a press on the box, its list shut, opens it again (the user,
    // 2026-11-20: "does not have an arrow down to reopen ... only way to reopen is to lose focus and select again").
    // A press on a box not focused yet focuses it after this: the focus below opens the list for it.
    var onPress = onEmpty || press ? function () { if (document.activeElement !== box) pressing = true; else if (!list) ask(true, true); } : null;
    var onFocus = function () { var p = pressing; pressing = false; if (press !== 'all' || p) ask(true, p); };
    box._gttxSuggestOn = { mousedown: onPress, focus: onFocus };
    if (onPress) box.addEventListener('mousedown', onPress);
    box.addEventListener('input', function () { if (picked) return; clearTimeout(wait); wait = setTimeout(ask, SUGGEST_MS); });
    box.addEventListener('focus', onFocus);
    box.addEventListener('blur', function () { clearTimeout(wait); asked++; pressing = false; close(); });
    box.addEventListener('keydown', function (e) {
      // Not a key another handler of the box took (Normalize Parent Tags' find box walks its matches with the arrows), nor
      // one an IME composes with, nor an arrow with a modifier, which selects text.
      if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
      var arrow = (e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey;
      if (!list) {
        if (arrow && e.key === 'ArrowDown') { if (e.preventDefault) e.preventDefault(); ask(true, true); }
        return;
      }
      if (arrow) {
        at = (at + (e.key === 'ArrowDown' ? 1 : items.length - 1) + (at < 0 && e.key === 'ArrowUp' ? 1 : 0)) % items.length;
        paint();
      } else if (e.key === 'Enter' && at >= 0) {
        put(items[at].value);
      } else if (e.key === 'Escape') {
        close();
      } else return;
      // The list's key, not the dialog's: Enter would save Stash's setting, Escape close the dialog.
      if (e.preventDefault) e.preventDefault();
      if (e.stopPropagation) e.stopPropagation();
    });
    return box;
  }

  // Tags whose name or an alias holds the text - Stash's own tag search, as its Tags page's box
  // searches - the name put in the box; a row found by an alias says which.
  function tagSuggestions(text) {
    var low = text.toLowerCase();
    // The tag the text names exactly, asked only where the rows are full without it: sorted by name,
    // twenty others holding the text could come before it ("Ash Blonde" ahead of "Blonde").
    return gqlRequest('query GTTxTagSuggest($q: String!) { findTags(filter: { q: $q, per_page: ' + SUGGEST_MAX +
      ', sort: "name", direction: ASC }) { tags { name aliases } } }', { q: text }).then(function (d) {
      var got = ((d || {}).findTags || {}).tags || [];
      var named = function (t) { return String(t.name).toLowerCase() === low || (t.aliases || []).some(function (a) { return String(a).toLowerCase() === low; }); };
      if (got.length < SUGGEST_MAX || got.some(named)) return d;
      return tagNamed(text).then(function (hit) {
        return hit ? { findTags: { tags: [{ name: hit.name, aliases: [text] }].concat(got) } } : d;
      }, function () { return d; });
    }).then(function (d) {
      var rows = ((((d || {}).findTags || {}).tags) || []).map(function (t) {
        var alias = String(t.name).toLowerCase().indexOf(low) === -1
          ? (t.aliases || []).filter(function (a) { return String(a).toLowerCase().indexOf(low) !== -1; })[0] : null;
        var exact = String(t.name).toLowerCase() === low || (t.aliases || []).some(function (a) { return String(a).toLowerCase() === low; });
        return { value: t.name, note: alias ? 'alias: ' + alias : '', exact: exact,
          tip: '# Put the tag ' + tipEsc(tagQuoted(t.name, t.id)) + ' in the box' + (alias ? '\nFound by its alias "' + tipEsc(alias) + '".' : '') };
      });
      return rows.filter(function (r) { return r.exact; }).concat(rows.filter(function (r) { return !r.exact; }));
    });
  }
  function tagSuggest(box, sep) { return suggestBox(box, tagSuggestions, false, tagGlyph, sep, 0, true); }
  // A box with a history, as a pull-down of Core's own (the UI audit's F6): `listEl` holds the entries as `option`s - the
  // `datalist` these boxes had, which drew no arrow, hid every entry not matching what the box held, and took Escape
  // from the dialog. A press on the box, or the down arrow, shows them all, newest first as kept; typing narrows them. The plugin fills `listEl`
  // as before and no longer names it in the box's `list`.
  // `clear`: the box has a × at its right end, and the arrow stands left of it.
  function historyBox(box, listEl, clear) {
    if (clear) toggleClass(box, 'gttx-suggest-clear', true);
    if (box && box.removeAttribute) { box.removeAttribute('list'); box.setAttribute('data-gttx-list', listEl.id || ''); }   // still named, for whoever looks for the entries
    return suggestBox(box, function (text) {
      var low = String(text || '').toLowerCase(), rows = [];
      for (var i = 0; i < listEl.childNodes.length; i++) {
        var v = String(listEl.childNodes[i].value || '');
        if (v && v.toLowerCase().indexOf(low) !== -1) rows.push({ value: v, tip: 'Put "' + tipEsc(v) + '" back in the box.' });
      }
      return rows;
    }, false, null, null, 50, 'all');
  }

  // Every custom field name the library uses, with how many entities of each type hold it, and
  // the ones Custom Fields Bulk Editor describes; read once a minute at most, one read in flight.
  var CF_TYPES = [['scenes', 'findScenes'], ['images', 'findImages'], ['galleries', 'findGalleries'],
    ['performers', 'findPerformers'], ['studios', 'findStudios'], ['tags', 'findTags'], ['groups', 'findGroups']];
  var CF_NAMES_MS = 60000;
  var customFieldNames = sharedRead(function () {
    var api = coop().api && coop().api.CustomFieldsBulkEditor;
    var described = api && typeof api.descriptions === 'function' ? api.descriptions().then(null, function () { return {}; }) : Promise.resolve({});
    var read = gqlRequest('query GTTxFieldNames { ' + CF_TYPES.map(function (t) {
      return t[0] + ': ' + t[1] + '(filter: { per_page: -1 }) { ' + t[0] + ' { custom_fields } }';
    }).join(' ') + ' }', null);
    return Promise.all([read, described]).then(function (both) {
      var by = {};
      CF_TYPES.forEach(function (t) {
        ((((both[0] || {})[t[0]] || {})[t[0]]) || []).forEach(function (e) {
          Object.keys(e.custom_fields || {}).forEach(function (k) {
            var n = by[k] = by[k] || { name: k, total: 0, types: {} };
            n.total++;
            n.types[t[0]] = (n.types[t[0]] || 0) + 1;
          });
        });
      });
      Object.keys(both[1] || {}).forEach(function (k) { if (!hasOwn(by, k)) by[k] = { name: k, total: 0, types: {} }; });
      return Object.keys(by).map(function (k) { return by[k]; })
        .sort(function (a, b) { return (b.total - a.total) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0); });
    });
  }, CF_NAMES_MS);
  function fieldSuggestions(text) {
    var low = text.toLowerCase();
    return customFieldNames().then(function (all) {
      return all.filter(function (n) { return n.name.toLowerCase().indexOf(low) !== -1; }).map(function (n) {
        var where = Object.keys(n.types).map(function (t) { return plural(n.types[t], t === 'galleries' ? 'gallery' : t.replace(/s$/, ''), t); }).join(', ');
        return { value: n.name, note: n.total ? n.total.toLocaleString() : 'unused',
          tip: '# Put the custom field "' + tipEsc(n.name) + '" in the box\n' + (n.total ? 'Held by ' + where + '.'
            : 'No entity holds it; Custom Fields Bulk Editor describes it.') };
      });
    });
  }
  function fieldGlyph() {
    var g = circled(CF_TIP_MARK, 'gttx-cftip gttx-cfinline');
    g.title = 'The name of a custom field';
    return g;
  }
  function fieldSuggest(box) { return suggestBox(box, fieldSuggestions, true, fieldGlyph); }

  // A setting on Stash's own settings page, edited in Stash's dialog (`#setting-dialog`, headed by
  // the setting's name): its box gets the list once it is focused. `kind`: 'tag' or 'field'.
  var _nativeSuggest = {}, _nativeSuggestOn = false;
  function headingOf(dlg) {
    var h = dlg.querySelector ? dlg.querySelector('.modal-header') : null;
    if (!h) return '';
    var t = '';
    for (var i = 0; i < h.childNodes.length; i++) if (h.childNodes[i].nodeType === 3) t += h.childNodes[i].textContent;
    return t.trim();
  }
  // Beside the box, as a settings dialog of Core's draws it: the tag icon and 🔗, or a red ? where no
  // tag has the name; ⓕ with the field's description. Redrawn as the box changes.
  function nativeMark(box, kind) {
    // On the box's own line, at its end, as a ᝯㄝₓ dialog draws it: Stash's box spans the dialog, so it
    // gives up the room by its own style - React sets none there - and is not moved, which React would not survive.
    var slot = el('span', 'gttx-nativemark');
    box.style.display = 'inline-block';
    box.style.width = 'calc(100% - ' + NATIVE_MARK_ROOM + ')';
    box.style.verticalAlign = 'middle';
    box.parentNode.insertBefore(slot, box.nextSibling);
    var asked = 0, wait = null;
    function draw() {
      var v = String(box.value || '').trim(), n = ++asked;
      Promise.resolve(v ? (kind === 'tag' ? tagMark(v) : cfTipMark(v)) : null).then(function (node) {
        if (n !== asked) return;
        while (slot.firstChild) slot.removeChild(slot.firstChild);
        // The tag icon whatever the answer, as a Core dialog draws it beside a tag box: the box names a tag.
        if (kind === 'tag') slot.appendChild(tagGlyph());
        if (node) slot.appendChild(node);
      }, function () {});
    }
    box.addEventListener('input', function () { clearTimeout(wait); wait = setTimeout(draw, 400); });
    draw();
  }
  var NATIVE_MARK_ROOM = '4rem';   // the tag icon and 🔗, or ⓕ, beside the box
  function suggestSetting(heading, kind) {
    _nativeSuggest[heading] = kind;
    if (_nativeSuggestOn || !document.addEventListener) return;
    _nativeSuggestOn = true;
    // The dialog is mounted into the page's body, outside Stash's root, and takes no focus as it
    // opens: the body is watched - one lookup by id per change, so cheap - and the box's mark is
    // there before it is clicked; the list opens once the box itself is focused.
    var attach = function (dlg) {
      var k = dlg ? _nativeSuggest[headingOf(dlg)] : null;
      var t = k && dlg.querySelector ? dlg.querySelector('.modal-body input') : null;
      if (!t || t._gttxSuggest) return t;
      (k === 'tag' ? tagSuggest : fieldSuggest)(t);
      nativeMark(t, k);
      return t;
    };
    if (typeof MutationObserver === 'function' && document.body) {
      new MutationObserver(function () {
        var all = document.querySelectorAll('#setting-dialog');
        for (var i = 0; i < all.length; i++) attach(all[i]);
      }).observe(document.body, { childList: true, subtree: true });
    }
    document.addEventListener('focusin', function (e) {
      var dlg = e.target;
      while (dlg && dlg.id !== 'setting-dialog') dlg = dlg.parentNode;
      var fresh = dlg && !(dlg.querySelector && (dlg.querySelector('.modal-body input') || {})._gttxSuggest);
      var t = attach(dlg);
      // A box attached on this very focus missed its own focus listener: asked once here, never twice.
      if (t && fresh && e.target === t) t._gttxSuggest(true);
    }, true);
  }

  // The same mark and box for a custom field named anywhere but a settings row - a
  // plugin's own dialog, or a summary line it draws. A field named always shows its ⓕ, as a
  // tag its icon: with the box where Custom Fields Bulk Editor holds a description of it, and
  // plain, saying so on hover, where it holds none, is not installed, or could not be read.
  // Resolves to the node to place after the name, or null for no field at all.
  function cfTipMark(field) {
    if (!field) return Promise.resolve(null);
    var api = coop().api && coop().api.CustomFieldsBulkEditor;
    function plain() {
      injectStyle();
      var node = circled(CF_TIP_MARK, 'gttx-cftip gttx-cfinline');
      node.title = '# Custom field "' + tipEsc(field) + '"' + (api ? '\nNo description of it in Custom Fields Bulk Editor yet.' : '');
      return node;
    }
    if (!api || typeof api.descriptions !== 'function') return Promise.resolve(plain());
    return api.descriptions().then(function (d) {
      if (!d || !tipText(d[field])) return plain();
      injectStyle();
      var node = cfTipShell(el('span', 'gttx-cftipped gttx-cfinline'));
      node._gttxCfField = field;
      node._gttxCfBox.textContent = 'Custom field "' + field + '"';
      cfTipArm(node, null);
      return node;
    }, plain);
  }

  function cfTipNode(node, id, row, field, named, index) {
    if (!node) {
      // A wrapper holding the mark and the box: it carries the id and the open-state
      // class, and nothing else - the box is fixed to the viewport, so it is not
      // positioned against this.
      node = el('span', 'gttx-cftipped');
      node.id = id;
      if (named) {
        if (index) node.appendChild(el('span', 'gttx-cfsep', ', '));
        node._gttxCfName = el('span', 'gttx-cfname', '');
        node.appendChild(node._gttxCfName);
      }
      cfTipShell(node);
    }
    if (node._gttxCfField !== field) {
      node._gttxCfField = field;
      if (node._gttxCfName) node._gttxCfName.textContent = field;
      // Honest until the read lands rather than a promise about what is coming: the
      // name is the one thing known without asking anything.
      node._gttxCfBox.textContent = 'Custom field "' + field + '"';
    }
    cfTipArm(node, row);
    // At the end of Stash's own `.value`, so the mark is on the same line as the name it
    // describes and to the left of the Edit button - the placement the reference note in
    // the repo-root AGENTS.md settles for every one of these.
    var host = byClass(row, 'value') || row;
    if (node.parentNode !== host) host.appendChild(node);
  }


  // The banner says to reload, and until now nothing inside the dialog did it: the
  // Reload UI button lives on Settings → Plugins, which is not where someone reading a
  // dialog is. Same red, same tooltip, one per dialog - deliberately *not* wearing
  // `RELOAD_UI_ID`, which names the settings page's single shared button. Appended
  // after the text, because the text is set with `textContent` and would wipe it.
  function staleReloadButton(box) {
    var b = reloadButton('btn btn-danger btn-sm', 'margin-left:.6rem;');
    box.appendChild(b);
    return b;
  }

  // The red Reload UI button, both kinds: it reloads the page.
  function reloadButton(cls, style) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = 'Reload UI';
    b.title = RELOAD_UI_TIP;
    b.style = style;
    b.addEventListener('click', function () {
      if (window.location && window.location.reload) window.location.reload();
    });
    return b;
  }

  var RELOAD_UI_ID = 'gttx-reload-ui';
  var RELOAD_UI_TIP = '# ⚠ This page is running a mismatching version of plugin/s ' +
    'installed\nPress to solve issue. Every other opened tab on Stash may require a ' +
    'similar UI refresh.\n---\nPress `Ctrl+Shift+R` (`⌘+Shift+R` on a Mac) if you still see ' +
    'this afterward.';

  // One flag per plugin rather than one shared boolean: a plugin that has caught up
  // must be able to say so without clearing a sibling's claim.
  function anyStale() {
    var m = coop().staleUI, k;
    for (k in m) if (hasOwn(m, k) && m[k]) return true;
    return false;
  }

  // Stash's own Reload plugins button, found by *where* it is rather than by its
  // caption, which is translated - the last button in our section that is not inside a
  // plugin's own group. Two shapes have to match: a released Stash puts it in a
  // `.setting` row of its own, and `develop` puts it in a flex row beside a filter box
  // whose clear button is a second button in that row. "Outside any `.setting-group`"
  // is what both have in common, and taking the last one is what keeps the filter box's
  // clear button from winning. Scoping to our own section is what keeps the
  // package-manager sections above it from matching at all.
  function reloadUiAnchor(group) {
    var sec = group;
    while (sec && !hasClass(sec, 'setting-section')) sec = sec.parentNode;
    if (!sec || !sec.querySelectorAll) return null;
    var all = sec.querySelectorAll('button'), i, p, b = null;
    for (i = 0; i < all.length; i++) {
      if (all[i].id === RELOAD_UI_ID) continue;
      for (p = all[i].parentNode; p && p !== sec; p = p.parentNode) {
        if (hasClass(p, 'setting-group')) break;
      }
      if (p === sec) b = all[i];
    }
    return b;
  }

  // Re-added rather than tracked, like everything else this tick puts on the page:
  // React drops it on the next render of the panel.
  function ensureReloadUiButton(pluginId, group, stale) {
    coop().staleUI[pluginId] = !!stale;
    var node = document.getElementById(RELOAD_UI_ID);
    var anchor = anyStale() ? reloadUiAnchor(group) : null;
    if (!anchor) {
      if (node && node.parentNode) node.parentNode.removeChild(node);
      return;
    }
    if (node && node.parentNode === anchor.parentNode) return;
    if (node && node.parentNode) node.parentNode.removeChild(node);
    // `margin-left:auto` rather than a class: the row is `justify-content-between`, so
    // a third child would otherwise sit alone in the middle of it. This puts our
    // button and Stash's together at the right, with the filter box still at the left.
    var b = reloadButton('btn btn-danger', 'margin-left:auto;margin-right:.5rem;');
    b.id = RELOAD_UI_ID;
    anchor.parentNode.insertBefore(b, anchor);
  }


  function computedStyleOf(node) {
    if (typeof window.getComputedStyle !== 'function' || !node) return null;
    try { return window.getComputedStyle(node) || null; } catch (e) { return null; }
  }

  function findActionByLabel(root, label) {
    var kids = root.childNodes || [];
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      if ((k.tagName === 'BUTTON' || k.tagName === 'A') &&
          (k.textContent || '').trim() === label) return k;
      var found = findActionByLabel(k, label);
      if (found) return found;
    }
    return null;
  }

  function insertOrdered(container, button, anchor) {
    if (!anchor) { container.appendChild(button); return; }
    var order = coop().order;
    // **The priority comes off the button, not off an ambient plugin id.** Every plugin
    // already stamps `_coopOwner` on the element before inserting it - it is what a
    // sibling's scan reads back - so the inserting plugin is a property of the thing
    // being inserted. It had to be: this function is Core's now, and Core's own id is
    // not the id of whoever is placing a button.
    var myPriority = (button && button._coopOwner ? order[button._coopOwner] : 0) || 0;
    var ref = anchor;
    var scan = anchor.previousSibling;
    while (scan) {
      var ownerPriority = scan._coopOwner ? (order[scan._coopOwner] || 0) : null;
      if (ownerPriority === null || ownerPriority <= myPriority) break;
      ref = scan;
      scan = scan.previousSibling;
    }
    container.insertBefore(button, ref);
  }

  function applyButtonSpacing(container, button) {
    // `align-self:flex-start` first, and the assignment unconditional, so this is the
    // same three lines as the two sibling plugins: it opts the button out of a flex
    // row's `align-items: stretch`, and a row that spaces its own children with
    // `column-gap` still needs it even though it needs no margin from us.
    var parts = ['align-self:flex-start'];
    var cs = computedStyleOf(container);
    if (!cs || !nonZeroLength(cs.columnGap)) {
      var m = stashButtonMargins(container);
      if (m) parts = parts.concat(fillNeighbourGaps(container, button, m));
      else if (!hasClass(button, SPACING_CLASS)) button.className += ' ' + SPACING_CLASS;
    }
    if (container._cpt2sBlockRow) parts.push('margin-bottom:' + ROW_GAP);
    button.style = parts.join(';') + ';';
  }

  function insertBeforeImportantAction(container, button) {
    var node = container.querySelector('button.delete')
            || findActionByLabel(container, 'Delete')
            || findActionByLabel(container, 'Save');
    while (node && node.parentNode !== container) node = node.parentNode;
    ensureRowSpacing(container);
    insertOrdered(container, button, node);
    applyButtonSpacing(container, button);
  }

  // Where a plugin's button goes on an entity's detail view, `rowClass` naming its own row - from
  // PropagateTagsAndPerformers, shared with Tag Bundle Clipboard and Merge Performer Tags.
  //
  // The other half of the swap `findEditContainer` already reads: the
  // detail-view navbar carrying a Delete button, rather than the edit form a target
  // button wants. This is where a source button belongs, on the page *about* the
  // source entity rather than inside its edit form.
  // MergePerformerTagsToScenes' own performer button already depends on exactly this
  // container. Confirmed live only for Group (via the edit-container fallback's own
  // rejected half) and, through that plugin's precedent, for Performer; Studio,
  // Scene, Gallery and Image are the same guess, unverified - see AGENTS.md.
  // ── The tab strip: where a source button goes on a page with no navbar ──────
  //
  // The navbar is a `.details-edit` carrying a Delete button, and live
  // use confirmed that **only Performer and Group render one**. Scene and Gallery show
  // a tab strip instead - Details / File Info / Chapters / Edit - and no action row at
  // all, so five of the eleven source buttons had nowhere to go and had never once
  // appeared. Image is untested and handled by the same rule either way.
  //
  // Read off a live Stash rather than guessed, which is §6's rule and the one four
  // releases of placement churn were spent learning:
  //
  //   <div class="scene-tabs order-xl-first order-last">      <- grandparent, flex
  //     <div>                                                  <- parent, block, 1 child
  //       <div class="mr-auto nav nav-tabs" role="tablist">    <- the strip, flex
  //         <div class="nav-item"><a data-rb-event-key="scene-details-panel" …>
  //         … <a data-rb-event-key="scene-edit-panel">Edit</a>
  //
  // **The strip is found by its Edit tab's key, not by its class.** Gallery renders
  // *two* `.nav-tabs` strips - its own panels, and an Images/Add strip for the image
  // list - and only the entity's own carries a `*-edit-panel` key. A class match alone
  // picks the wrong one on that page. Scene also renders a second element whose text is
  // exactly "Edit" (a `button.btn-link` in the details panel), so matching on the label
  // the way `findActionByLabel` does would be ambiguous too. The key is the one signal
  // that is unambiguous on both pages, and it names what it is.
  //
  // The walk is hand-rolled rather than `querySelectorAll('[data-rb-event-key$=…]')`
  // for the reason `findActionByLabel` is: the shared test harness's fake DOM answers
  // class selectors and nothing more.
  //
  // A row of our own, immediately after the strip inside the strip's own block-level parent. Not
  // *inside* the strip: it is `role="tablist"`, whose children are meant to be tabs, and it is the
  // flex row the tabs are laid out in. A button in there would be wrong to a screen reader and would
  // sit on the tab line rather than under it.
  function hasEditPanelTab(node) {
    if (!node) return false;
    var key = node.getAttribute && node.getAttribute('data-rb-event-key');
    if (typeof key === 'string' && key.length > 11 && key.slice(-11) === '-edit-panel') return true;
    var kids = node.childNodes || [];
    for (var i = 0; i < kids.length; i++) if (hasEditPanelTab(kids[i])) return true;
    return false;
  }
  var SRC_ROW = 'gttx-src-row';
  function detailButtonContainer(rowClass) {
    var navs = document.querySelectorAll('.details-edit');
    for (var i = 0; i < navs.length; i++) if (navs[i].querySelector('button.delete')) return navs[i];
    var lists = document.querySelectorAll('.nav-tabs') || [], strip = null;
    for (var j = 0; j < lists.length && !strip; j++) if (hasEditPanelTab(lists[j])) strip = lists[j];
    if (!strip || !strip.parentNode) return null;
    // One row for every plugin's buttons, so they share a line (the user, 2026-11-20, of Stash-Box Sync's button: "on the one above
    // with the [Tags]"): the first to ask makes it, and each asker's class goes on it - its own style and its own checks hold.
    var row = byClass(strip.parentNode, SRC_ROW);
    if (!row) { row = el('div', SRC_ROW); strip.parentNode.insertBefore(row, strip.nextSibling); }
    if (!hasClass(row, rowClass)) row.className += ' ' + rowClass;
    return row;
  }

  // The edit form's own button row, on any entity page. `.edit-buttons` is Scene's row,
  // confirmed live. Every other page checked so far renders its edit form inside
  // `.details-edit` instead, a container Stash swaps between two states: a detail-view
  // navbar carrying a Delete button, and the edit form itself carrying Cancel/Save in its
  // place. The edit-form instance is the one wanted, so a `.details-edit` carrying a
  // Delete is skipped. Null where no edit form is open.
  function findEditContainer() {
    var c = document.querySelector('.edit-buttons');
    if (c) return c;
    var candidates = document.querySelectorAll('.details-edit');
    for (var i = 0; i < candidates.length; i++) {
      if (!candidates[i].querySelector('button.delete')) return candidates[i];
    }
    return null;
  }

  // **Unsaved edits in the open Edit form**: its Save live. Stash grays Save while nothing differs from the saved entity
  // (`saveDisabled`, `(!isNew && !formik.dirty) || ...`) - Alternate Titles and Studios turns it on while its lists differ.
  // A Save after a plugin's write puts the form's values back over it, every field and the custom fields whole; a write that
  // refreshes the page throws the typing away: a button that writes the entity at once is gray while this holds (the user,
  // 2026-11-11: "It should only be enabled if nothing needs to be saved"). Save is `button.save` in a studio's, tag's or group's
  // row (`DetailsEditNavbar`); a performer's row is its own - Cancel blue, Clear Image red, Save the green one last, no class of
  // its own (`PerformerEditPanel`'s `renderButtons`; seen live 2026-11-11); a scene's the primary `.edit-button`.
  function editSaveButton(row) {
    if (!row || !row.querySelector || !row.querySelectorAll) return null;
    var b = row.querySelector('button.save');
    if (b) return b;
    var list = row.querySelectorAll('.btn-success');
    if (list.length) return list[list.length - 1];
    list = row.querySelectorAll('.edit-button');
    for (var i = 0; i < list.length; i++) if (hasClass(list[i], 'btn-primary')) return list[i];
    return null;
  }
  function formUnsaved() {
    var b = editSaveButton(findEditContainer());
    return !!b && !b.disabled;
  }
  var UNSAVED_TIP = '# Off while this page\'s Edit form holds unsaved edits\n**Save** or **Cancel** them first - a Save after this button ' +
    'writes would put the form\'s values back over what it wrote.';


  // ── The Scene Tagger's duration mismatch ──────────────────────────────────
  //
  // Stash's tagger prints "Duration off by at least Ns" as a plain sentence among the
  // other result fields, in the same weight and color as everything beside it - and it
  // is the one line on that card that decides whether a match is the right file. Read off
  // `ui/v2.5/src/components/Tagger/scenes/StashSearchResult.tsx`: `getDurationStatus`
  // returns a wrapped, bolded, icon-carrying element when the duration *matches*, and a
  // **bare `FormattedMessage`** when it does not - so the failing case is the one with no
  // element and no class of its own to style.
  //
  // Off by default, because it changes a page this plugin does not own.
  var DUR_RE = /Duration off by at least (\d+)s/;
  var DUR_CLASS = 'gttx-durwarn';

  // Red past five seconds, orange above one. Both bands are the user's, and the upper one
  // is where Stash's own threshold already sits: `getDurationStatus` takes the match
  // branch as soon as any fingerprint is within 5s, so in practice a printed number below
  // 5 is rare and 5 itself is the orange band's whole population. Stated as asked rather
  // than narrowed to what today's Stash can produce - the bands are about the seconds,
  // not about which branch printed them.
  function durationBand(n) {
    if (!(n >= 0)) return null;
    if (n > 5) return 'red';
    if (n > 1) return 'orange';
    return null;
  }

  // Every text node under `node` that says it, without a TreeWalker: the fake DOM the
  // suites run on has no node types, and a plain recursion is what both can walk.
  function durationTextNodes(root, out) {
    if (!root || !root.childNodes) return out;
    for (var i = 0; i < root.childNodes.length; i++) {
      var kid = root.childNodes[i];
      if (kid.nodeType === 3) {
        if (DUR_RE.test(String(kid.nodeValue || ''))) out.push(kid);
      } else if (kid.nodeType === 1 && !hasClass(kid, DUR_CLASS)) {
        durationTextNodes(kid, out);
      }
    }
    return out;
  }

  // **React's own node is never moved and never removed.** Wrapping the text node would
  // put our element where React expects to find a text node and throw on its next
  // reconcile - the `modeFieldTick` self-append bug in a subtree we own even less. So a
  // span of ours is inserted *before* it carrying the emphasized copy, and React's node
  // is blanked in place.
  //
  // Returns whether the sentence ended up emphasized, so the caller knows whether to keep
  // the record.
  function durationPaint(e) {
    var band = durationBand(parseInt((DUR_RE.exec(e.text) || [])[1], 10));
    if (!band) {
      if (e.span && e.span.parentNode) e.span.parentNode.removeChild(e.span);
      if (e.node.nodeValue === '') e.node.nodeValue = e.text;
      e.node._gttxDur = null;
      e.span = null;
      return false;
    }
    if (!e.span || e.span.parentNode !== e.node.parentNode) {
      // **Here, because this is the first place on the tagger that needs it.** The
      // stylesheet used to be injected only from the settings tick and the dialog, which
      // are the two places this plugin draws something *of its own* - and the tagger is
      // neither. So the span appeared with both its classes and no rules behind them, and
      // the sentence came back in the page's ordinary white. `injectStyle` is idempotent,
      // and a page that emphasizes nothing still pays for no stylesheet.
      injectStyle();
      e.span = el('span', DUR_CLASS);
      e.node.parentNode.insertBefore(e.span, e.node);
    }
    e.span.className = DUR_CLASS + ' ' + DUR_CLASS + '-' + band;
    e.span.textContent = e.text;
    e.node.nodeValue = '';
    e.node._gttxDur = e.span;
    return true;
  }

  // What has been emphasized, and the sentence each one displaced. Held as records rather
  // than found again by class, so that turning the feature off puts every sentence back
  // exactly as Stash wrote it.
  var _durSpans = [];

  function durationClear() {
    for (var i = 0; i < _durSpans.length; i++) {
      var e = _durSpans[i];
      if (e.node && e.node.nodeValue === '') e.node.nodeValue = e.text;
      if (e.node) e.node._gttxDur = null;
      if (e.span && e.span.parentNode) e.span.parentNode.removeChild(e.span);
    }
    _durSpans = [];
  }

  // `cards` is passed rather than found again: the tick has already asked, because whether
  // any exist is what decides that the settings are worth reading at all. The class is
  // Stash's own (`scene-metadata` in `StashSearchResult.tsx`) and it is the smallest
  // container that holds the sentence.
  //
  // **The records are what carry an emphasized sentence between ticks, not the scan.**
  // This tick rescanned every time and dropped any span whose text node no longer
  // matched - which is every span it had just made, because blanking the node is how the
  // emphasis works. One tick emphasized the sentence and the next deleted it *and* left
  // the node blank, so the line vanished from the card. The scan now only finds what is
  // not already ours; everything already emphasized is kept or dropped on its own
  // evidence.
  function durationTick(cards) {
    if (!settings().a1TaggerDuration) {
      if (_durSpans.length) durationClear();
      return;
    }
    var live = [];
    var i;
    for (i = 0; i < _durSpans.length; i++) {
      var e = _durSpans[i];
      // React dropped the card, or the sentence with it.
      if (!e.node.parentNode || !e.span || e.span.parentNode !== e.node.parentNode) {
        if (e.span && e.span.parentNode) e.span.parentNode.removeChild(e.span);
        continue;
      }
      // React re-rendered and wrote the sentence back - possibly a different number.
      var now = String(e.node.nodeValue || '');
      if (now && DUR_RE.test(now)) {
        e.text = now;
        if (!durationPaint(e)) continue;
      }
      live.push(e);
    }
    for (var c = 0; c < cards.length; c++) {
      var found = durationTextNodes(cards[c], []);
      for (var k = 0; k < found.length; k++) {
        if (found[k]._gttxDur) continue;
        var fresh = { node: found[k], span: null, text: String(found[k].nodeValue) };
        if (durationPaint(fresh)) live.push(fresh);
      }
    }
    _durSpans = live;
  }

  // ── Dev Mods ──────────────────────────────────────────────────────────────
  //
  // Switches that change no behavior of their own: each one sets a flag on the shared
  // object that the other plugins already read, or that this one does. They are a
  // *setting* rather than a console incantation because the console line was the thing
  // nobody could remember - but they are all off by default and none of them is meant to
  // be left on. The first three are about the plugins' chrome; the rest are each plugin's
  // console logging, which was a row of that plugin's own group until the groups were
  // made smaller - five rows of the same switch, for working on a plugin rather than using it.
  //
  // Stored as one string in one key, the shape `NormalizeParentTags` settled on for its
  // own modes: parsing forgives - any order, any spacing, unknown names carried through
  // untouched - and formatting is strict.
  // The console logs first - why each control shows or hides, then each plugin's own - and the
  // two switches that change what the page shows last, so the logs read as one group.
  var LOG_BUTTON_VIS = { key: 'LOG_BUTTON_VIS', flag: 'logButtonVisInfo',
    label: 'Log Button Visibility to the Browser Console',
    tip: '# Log Button Visibility to the Browser Console\n' +
      'Print to the browser console why each control a ᝯㄝₓ plugin draws into Stash\'s pages - its buttons, and Scene ' +
      'Variants\' **Variants** tab - is shown or hidden, under each plugin\'s `[<prefix> gate]` prefix.\n\n' +
      'One line per control, and again only when its answer changes. It says why a control is there or not, never what a ' +
      'plugin wrote: that is each plugin\'s own switch below.\n' +
      '---\n' +
      'Read at call time, so it takes effect on the next tick. `__GTTx__.StashPluginCoop.logButtonVisInfo = true` does the ' +
      'same from the console.' };
  var DEV_MODS = [
    { key: 'LAYOUT', flag: 'layoutEdit', label: 'Layout edit mode',
      tip: '# Layout edit mode\n' +
        'Outlines every control these plugins have injected into Stash\'s own chrome and labels it with the plugin that put it ' +
        'there. For working out which plugin owns a button in a row that holds several.\n\n' +
        'On: as well, the **System** view of Propagate Tags and Performers\' **Paths** dialog shows an **Edit Layout** switch; ' +
        'switched On, its boxes and toggles can be dragged, with **Copy layout** and **Reset layout** beside it.\n' +
        '---\n' +
        'The layout is kept in this browser.' },
    { key: 'STALEDEMO', flag: 'staleDemo', label: 'Stale UI demo',
      tip: '# Stale UI demo\n' +
        'Pretends a plugin\'s script is out of date, so the red **Reload UI** button appears beside Stash\'s own **Reload ' +
        'plugins** without waiting for a real mismatch.\n' +
        '---\n' +
        'Nothing else changes, and no plugin\'s own banner is affected.' },
  ];
  // Each plugin's console logging. `legacy` is the plugin's own setting it replaced, read
  // while Dev Mods has never been saved with this switch in it.
  var LOG_MODS = [
    { key: 'LOG_PTP2RE', plugin: 'PropagateTagsAndPerformers', legacy: 'g1LogToConsole',
      label: 'Log Propagate Tags and Performers to the Browser Console',
      tip: '# Log Propagate Tags and Performers to the Browser Console\n' +
        'Log each tag and performer Propagate Tags and Performers copies to the browser\'s JavaScript console, at Info level.\n\n' +
        'That is `F12` - Console, not the Stash server log or the Logs page.' },
    { key: 'LOG_SVR', plugin: 'SceneVariants', legacy: 'b1LogToConsole',
      label: 'Log Scene Variants to the Browser Console',
      tip: '# Log Scene Variants to the Browser Console\n' +
        'Print each variant lookup Scene Variants makes to the browser console.\n\n' +
        'It names the scene, how many variants were found and what they were matched on, under the `[svr]` prefix.\n' +
        '---\n' +
        'A failed variant query is always reported, with or without this switch.' },
    { key: 'LOG_MPTTS', plugin: 'MergePerformerTagsToScenes', legacy: 'd1LogMergesToConsole',
      label: 'Log Merge Performer Tags to the Browser Console',
      tip: '# Log Merge Performer Tags to the Browser Console\n' +
        'Log each performer tag Merge Performer Tags merges to the browser\'s JavaScript console, at Info level.\n\n' +
        'That is `F12` - Console, not the Stash server log or the Logs page.' },
    { key: 'LOG_ENM', plugin: 'EntityNameMaintainer', legacy: 'd1LogToConsole',
      label: 'Log Entity Name Maintainer to the Browser Console',
      tip: '# Log Entity Name Maintainer to the Browser Console\n' +
        'Print every message the Entity Name Maintainer dialog shows to the browser console as well.\n\n' +
        'The lines are the same ones the dialog logs, under the `[enm]` prefix, so a session can be read back after the dialog ' +
        'has been closed.\n' +
        '---\n' +
        'It is separate from **Copy Log**, which hands over the counters, the whole listing and the messages as text.' },
    { key: 'LOG_TBC', plugin: 'TagBundleClipboard', legacy: 'b1LogToConsole',
      label: 'Log Tag Bundle Clipboard to the Browser Console',
      tip: '# Log Tag Bundle Clipboard to the Browser Console\n' +
        'Print each copy and each paste Tag Bundle Clipboard makes to the browser console.\n\n' +
        'It names the entity, the number of tags and which bundle was used, under the `[tbc]` prefix, so a session can be read ' +
        'back after the dialog has been closed.\n' +
        '---\n' +
        'It is separate from the log inside the dialog, which **Copy Log** hands over as text.' },
    { key: 'LOG_DSP', plugin: 'DeSpicer',
      label: 'Log De-Spicer to the Browser Console',
      tip: '# Log De-Spicer to the Browser Console\n' +
        'Print every message the De-Spicer dialog shows to the browser console as well.\n\n' +
        'The lines are the same ones the dialog logs, under the `[dsp]` prefix, so a long run can be read back after the ' +
        'dialog has been closed.\n' +
        '---\n' +
        'It is separate from **Copy Log**, which hands over the dialog\'s log as text.' },
  ];
  DEV_MODS = [LOG_BUTTON_VIS].concat(LOG_MODS, DEV_MODS);
  // Every plugin's stored settings, as the last read of them found them: where a log switch
  // falls back to the plugin's own setting it replaced.
  var _pluginsRaw = {};

  function parseDevMods(raw) {
    var out = {}, named = {};
    DEV_MODS.forEach(function (m) { out[m.key] = false; });
    String(raw == null ? '' : raw).split(',').forEach(function (piece) {
      var bits = piece.split('=');
      if (bits.length !== 2) return;
      var k = bits[0].replace(/\s+/g, '').toUpperCase();
      if (hasOwn(out, k)) { out[k] = bits[1].replace(/\s+/g, '').toUpperCase() === 'ON'; named[k] = true; }
    });
    // COMPAT: each plugin's own "Log to the Browser Console" setting (since GTTxCore 4.4.0);
    // remove when every plugin's map has been through a Dev Mods save, which names every switch.
    LOG_MODS.forEach(function (m) {
      if (!named[m.key]) out[m.key] = truthy((_pluginsRaw[m.plugin] || {})[m.legacy]);
    });
    // COMPAT: `DEBUG`, this switch's name when it was "Debug mode" (since GTTxCore 4.4.6);
    // remove when every stored Dev Mods string has been saved since, which names the new key.
    if (!named.LOG_BUTTON_VIS) {
      var old = /(?:^|,)\s*DEBUG\s*=\s*ON\s*(?:,|$)/i.test(String(raw == null ? '' : raw));
      if (old) out.LOG_BUTTON_VIS = true;
    }
    return out;
  }

  function formatDevMods(state) {
    return DEV_MODS.map(function (m) {
      return m.key + '=' + (state[m.key] ? 'ON' : 'OFF');
    }).join(', ');
  }

  // **One flag, `logButtonVisInfo`.** It was `debugButtons`, then `debugMode` as well, and
  // "debug" said nothing about what it does - log why each control shows or hides - nor that
  // it is not the plugins' own logging. Neither old name is read or written any more.
  function applyDevMods(state) {
    var c = coop();
    c.logButtonVisInfo = !!state.LOG_BUTTON_VIS;
    c.layoutEdit = !!state.LAYOUT;
    // A key in the same map every plugin's `anyStale` already scans, so the demo needs no
    // plugin to know about it: one entry that is not a plugin id, cleared when it is off.
    if (state.STALEDEMO) c.staleUI.demo = true;
    else delete c.staleUI.demo;
    c.logConsole = {};
    LOG_MODS.forEach(function (m) { c.logConsole[m.plugin] = !!state[m.key]; });
  }

  // The log switches from every plugin's settings as read, on whichever read brings them:
  // Core reads its own only on a page that draws something of its own, and a plugin logging
  // on a scene page must not wait for one. Every plugin's settings read comes through
  // `pluginConfig`, so the switches are as fresh as the plugin's own settings.
  function applyLogMods(plugins) {
    _pluginsRaw = plugins || {};
    coreRawTake(_pluginsRaw);
    applyColors(_pluginsRaw[PLUGIN_ID] || {});
    playerTimeSet(_coreRaw);
    var state = parseDevMods((_pluginsRaw[PLUGIN_ID] || {}).b1DevMods), c = coop();
    c.logConsole = {};
    LOG_MODS.forEach(function (m) { c.logConsole[m.plugin] = !!state[m.key]; });
  }

  // **The UI / UX Customizations colors**: the Highlighted Text Color - the glyphs (ⓕ, 🖬, ⸎) and
  // the highlighted text and warnings every ᝯㄝₓ plugin draws - and the result and background
  // colors beside it. Each is one CSS variable on the page's root, which every plugin's CSS
  // reads as `var(--gttx-highlight,#ffc107)` and so on, so a plugin needs nothing of Core's
  // for them and a page where the settings are not read yet shows the defaults. The highlight
  // keeps the key it was first stored under. Anything but `#rrggbb` is the default.
  var HIGHLIGHT_DEFAULT = '#ffc107';
  var COLORS = [
    { key: 'a9HighlightColour', css: '--gttx-highlight', dflt: HIGHLIGHT_DEFAULT },
    { key: 'd1GoodColor', css: '--gttx-good', dflt: '#84d68a' },
    { key: 'd2AverageColor', css: '--gttx-average', dflt: '#ffb648' },
    { key: 'd3BadColor', css: '--gttx-bad', dflt: '#ff7b72' },
    { key: 'd6AccentColor', css: '--gttx-accent', dflt: '#7cc4ff' },
    { key: 'd4ErrorBgColor', css: '--gttx-error-bg', dflt: '#7a3b3b' },
    { key: 'd5MatchBgColor', css: '--gttx-match-bg', dflt: '#3f6b46' },
  ];
  function colorOf(v, dflt) {
    v = String(v == null ? '' : v).trim();
    return /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : dflt;
  }
  function applyColors(s) {
    var st = document.documentElement && document.documentElement.style;
    if (!st || typeof st.setProperty !== 'function') return;
    COLORS.forEach(function (c) {
      var v = colorOf(s[c.key], c.dflt);
      if (typeof st.getPropertyValue !== 'function' || st.getPropertyValue(c.css) !== v) st.setProperty(c.css, v);
    });
    // Hover Card and Tooltip Text Size, as the factors the boxes' type and width are drawn at (`injectStyle`).
    [['--gttx-hovercard-scale', 'a9eTipTextSize'], ['--gttx-tip-scale', 'a9fTooltipTextSize']].forEach(function (p) {
      var k = String(tipSize(s, p[1]) / 100);
      if (typeof st.getPropertyValue !== 'function' || st.getPropertyValue(p[0]) !== k) st.setProperty(p[0], k);
    });
  }
  // Hover Card or Tooltip Text Size, by its key: a whole percentage, 80 to 200; anything else stored, the default.
  function tipSize(s, key) {
    var n = Math.round(Number(String((s || {})[key] == null ? '' : s[key]).trim() || NaN));
    return isFinite(n) ? Math.max(TIP_SIZE_MIN, Math.min(TIP_SIZE_MAX, n)) : TIP_SIZE_DEFAULT;
  }

  // **The grays, from the Stash theme**, where Follow the Stash Theme is on. Stash publishes
  // no theme color to read, and a theme restyles through selectors, so Core asks the page: a
  // hidden sample of Stash's own dialog, card and muted text, read with `getComputedStyle`
  // under whatever theme is active, and the grays every plugin's CSS reads as
  // `var(--gttx-bg,#202b33)` and so on derived from it and put on the page root. Off, the
  // variables are taken away, so every site shows its own hex. Read every tick, so a theme
  // switched live follows within a second; written only when a value moves. The sample sits
  // in `<body>`, outside `#root`, where the shared observer does not look.
  var THEME_VARS = ['--gttx-bg', '--gttx-fg', '--gttx-fg2', '--gttx-muted', '--gttx-dim', '--gttx-card',
    '--gttx-sunken', '--gttx-raised', '--gttx-border', '--gttx-border-faint', '--gttx-border-strong', '--gttx-chosen'];
  var _probe = null, _themeKey = '';
  function rgbOf(v) {
    var m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?/.exec(String(v || ''));
    if (!m || (m[4] !== undefined && Number(m[4]) < 0.5)) return null;   // transparent, or near it
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  function hexOf(c) {
    return '#' + c.map(function (v) {
      var x = Math.round(Math.max(0, Math.min(255, v))).toString(16);
      return x.length < 2 ? '0' + x : x;
    }).join('');
  }
  function mixOf(a, b, t) { return [0, 1, 2].map(function (i) { return a[i] + (b[i] - a[i]) * t; }); }
  function lumOf(c) { return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255; }
  function followsTheme() {
    var raw = _pluginsRaw[PLUGIN_ID];
    return truthy(raw && hasOwn(raw, 'd7FollowTheme') ? raw.d7FollowTheme : settings().d7FollowTheme);
  }
  function themeTick() {
    var st = document.documentElement && document.documentElement.style;
    if (!st || typeof st.setProperty !== 'function') return;
    if (!followsTheme() || !document.body || typeof window.getComputedStyle !== 'function') {
      if (_probe && _probe.parentNode) _probe.parentNode.removeChild(_probe);
      _probe = null;
      if (_themeKey && typeof st.removeProperty === 'function') THEME_VARS.forEach(function (k) { st.removeProperty(k); });
      _themeKey = '';
      return;
    }
    if (!_probe || !_probe.parentNode) {
      _probe = el('div', 'gttx-probe');
      _probe.setAttribute('aria-hidden', 'true');
      _probe.style.cssText = 'position:absolute;left:-9999px;top:0;width:40px;visibility:hidden;pointer-events:none;';
      // Nested as Stash's own dialogs are: a theme colors `.modal .modal-body`, and Stash's own
      // leaves `.modal-content` transparent. `.modal` is display:none, which computes colors all
      // the same.
      var content = _probe.appendChild(el('div', 'modal')).appendChild(el('div', 'modal-dialog'))
        .appendChild(el('div', 'modal-content'));
      _probe._content = content;
      _probe._modal = content.appendChild(el('div', 'modal-body'));
      _probe._muted = _probe._modal.appendChild(el('span', 'text-muted', 'x'));
      _probe._card = _probe.appendChild(el('div', 'card'));
      document.body.appendChild(_probe);
    }
    var cs = function (n) { return window.getComputedStyle(n) || {}; };
    var body = cs(document.body), modal = cs(_probe._modal), card = cs(_probe._card);
    var bg = rgbOf(modal.backgroundColor) || rgbOf(card.backgroundColor) || rgbOf(body.backgroundColor) || [32, 43, 51];
    var fg = rgbOf(modal.color) || rgbOf(body.color) || [245, 248, 250];
    var cardBg = rgbOf(card.backgroundColor) || mixOf(bg, fg, 0.08);
    var border = rgbOf(cs(_probe._content).borderTopColor);
    // A border that is the text color is `currentColor`, not a border a theme chose.
    if (!border || hexOf(border) === hexOf(bg) || hexOf(border) === hexOf(fg)) border = mixOf(bg, fg, 0.2);
    var muted = rgbOf(cs(_probe._muted).color) || mixOf(fg, bg, 0.3);
    var light = lumOf(bg) > 0.5;
    // Dim sits a step below muted, as #a0b0bc does below #a7b6c2: still readable on a card.
    var vals = [bg, fg, mixOf(fg, bg, 0.15), muted, mixOf(muted, bg, 0.05), cardBg,
      // A log pane sits below the dialog: darker on a dark theme, a shade darker on a light one.
      mixOf(bg, [0, 0, 0], light ? 0.06 : 0.4), mixOf(cardBg, fg, 0.1),
      border, mixOf(bg, fg, 0.1), mixOf(bg, fg, 0.3),
      // A chosen row stands a step above a hovered one (`--gttx-raised`).
      mixOf(cardBg, fg, 0.2)].map(hexOf);
    var key = vals.join();
    if (key === _themeKey) return;
    _themeKey = key;
    THEME_VARS.forEach(function (k, i) { st.setProperty(k, vals[i]); });
  }

  // **ᝯㄝₓ in a font that has it.** A theme that asks first for a font claiming these three
  // characters with an empty box (Pulsar asks for Helvetica, and some installed Helvetica does)
  // leaves the browser nothing to fall back from, so the name shows as boxes. Core carries the
  // three glyphs itself - Noto Sans Tagbanwa's ᝯ, Noto Sans TC's ㄝ and Noto Sans' ₓ, each cut
  // to its one character and renamed GTTx Brand (`.tools/cut-fonts.py brand`; SIL Open Font
  // License 1.1, `OFL.txt`) - as a family whose faces cover those three code points and nothing
  // else, put first wherever the name is drawn: every other character keeps the theme's font.
  var BRAND_FONT = {
    ta: 'd09GMgABAAAAAANQAAsAAAAAB2AAAAMEAAIAQgAAAAAAAAAAAAAAAAAAAAAAAAAABmAANBEICoEYgS4BNgIkAwgLBgAEIAWJRAcgG68GyB4HzukrRrxIhU4UXlK/gudpv19n7puPi1aShEL0BFW0mWXTBElEduMSyopfruUWbIWjLdGRLDCHDh6yN0nuUVWZGln98pUvUAzvvgAgwgHSrP5eNaViBDYFH2A0ohErpd4EI1QqvXDpILEG9Csl3SyxjMcgABrf69eJ9RFZ+jyqK3nOTJ45ewIthw1jAumVBkD19maqUVQREGuTaJMW0QAAOACA8jvfh447uZOO/fcKOlaFAigA8ZATEAAAAQzARR8KcNFPAECjUeD+/v8X5mMUBRBV17Q9eBk0oIB0QBUoggAq3br3RvU8qqB13/2B78H40olV751W6B475x+rbwXonvSwmphRPXsP/ySje7eVbhOdOGVKa29Vum1H62tnoT/7P1ufLMPTy3Gs9pItJ4EfYQPr9n4tIY36sSJs6bzsMBz8Ljgpus7DR8FDZy63AZ8nbeEAAAoQiv7J1y9N9jlfLfqMD8B9wr8zAHzOfi6CM2A4SBfADAFAAbuYsWqieXrQJkCkwVsJdE+nExqip+zZw0BpS2AaKhQuviDYsQaDAh1oQgImvAqBGUHlwZySmmFBVIuwJKILWFHUN1iTNxmwIWfaYKuCZO2V7EjbO8VIrsnIJFIOigQiEXQjpaAzxCHogkFKFMFBmwpOihgWmpFynJy1xOdLZK+/eYHzCKTKpxGHxIjmWD6HSXCMVsfM2nfjRgPaYjCadEVJFCoYM43Cxeco7J5hFTi7uTOLsncUw8rUNRTxBAKhhMWDxV5LNmMhBgUMRlKq3l3LEImf30dIokJBhzTBc4pYNTTlTR90/ERGSz7RDuVan+y+oTDVxqcUCXFNiLpLo0t7AQckXt/nPIn33phtCRWOexw+yFWN+2HWcgpSVr+RckzujQ2ha3bk1FmmFWm5ioygaPaP0aJqpJVJusEWuHboBDpnyOuu/AmsWRg8CJrQdwSSMtwyHLusGiZTwfB4k/VkEGIzbbqs250lmCOyREoFco7lsTp9Cw8xEr5ze06AfB/q7f+kJAA=',
    e: 'd09GMk9UVE8AAAZgAA8AAAAADXQAAAYMAAIBBgAAAAAAAAAAAAAAAAAAAAAAAAAAGYFSDYMmGyAcQgZgDggANAE2AiQDBgQGBZBCByAXJBgGG2cMEcXEJvhDgXaEZRfmHcUjgpNujdBq/9Go77qB1cURqcCxM6oU+KPII47op6xub2IUfAmeaoz9273DVULCE0MUbWrVG0PVRmhE74SG/3//x7xbRdF/o49bg0aJDSStOKlK1+ITrODhY+335759mGTR0DwRJXkVsek0PDE0Kpko9l1K0ekmO3Xz8e31d+EQzArksaFhlwWYyNhA4dbesGW2u2270dOujBMPPKIPMfFI27Xv9DPXSai6lnNroD+3r4s5iZI4w8qT9RdgR3ABoZ26+WsWRRAlmvWBB7wGZpFlHIZd1tbJOX676LcLZdQCS+I0gxJZltn//8vU/DNAA5jyUnDOgi1iLHf+1ruFkr5V/wmV1rx7wHqnVoAWKAIdNBgQiT/t1cztv5D1hIhDCLFI29s+9U0hwNmAAhbHjq6pDjxTR64COsdYBnTeOBt4lowzgWfZiAsoRwDKihQr0S4OAMNy583fIkwXmNTCdMQSyC5MpdH5zhCbIDHVjtN7an4wkZl3dx0gJoPNICG+Sa0Pz1b0x68yofeU8jd7nCLLW8in1NMc2Sf2HwfmYfNqq4ltCVByPHC3muH/aRpelfTVitxvhvjXIOcY4ug5uPKUX+rzf26r3+1E3IQzPnq4AyvBervD4x2OetzHZVU7M7qThODfQLr3F1/c0F+gyXouVldBmCOn1cY4rzvlbOyHSw3VlNIQ35+K/UMBhjh8zFwhjvsQGqLjpb9oTeru1wMHrMLyLz/a0G/rl4xb/de5f9DN1KuoZvhKOWH3zxvbR1G7vaXLlSPn+kb6ycX/A5TR3/4744euq54/y8L4sixfTHdi+/W3+Sp+pPfO4vB98easeMVL0RAXn7eBxPY7zE8z3aPxjvI7b6/qiwOBAFfhIokjruKxgP8/ALS5laodYxGLWMQikxGI4nKTPMYhNvQgkwK0pSfLqGA0AC1ygBPBGbRr6lsMglCjmOfETKQjsHthAxCA1jLeIJojgVkHgAID/BmS2la0ss0FOdX/04XHuw8CcF8NR7bP7wO//QET8w68bo5G0qbx9MAniYYjXwE/ALv3f8V80SmRnEAnISG8ZlocdAMFXu4wSdYF6AdtIvz1i/I0Jka1kljxrsTBkIs4io1KcVIf4+LMNc7FJfZjJa7hamrFTWW2XdzlZ1fFI3OYPV3HU35evymbXNly5OP6sQidj58LWhIkgsBnOSEa90Kh/VlKMdTfXomRWugLZUDTDkAbM5zEGspsVQxeTAZj8Ntz9P4J8LYiHhJfMM6fEPMsXbEhtVSn9Q9yPGOC2QFny5BKDz5z60HNKCG5ZQodIOjkK8q1K9dOXcjpt/Dyo38hTssDBpA1JPKVZSVAXw0GCMlUEBhxYsqSpmtHpMQ+Z25kY2jkr0cTLbBfuLnOUDxlKewg4zsQIY1R4AOEH6eQUk+y3UWNnPfFA7BkCrkIdClgaMsRvJoaYbllzwGGUIm+quOIWZWKFWOjG5VI/SBDEms4Jhp8feJ48GDTXx9uK9pzeeh8BxlCfuiA7NtkwFjL3AA8Hy5+hkLi44woOiA22bU4Dfyf7s6mgeliPVEF1ZCeGT0JIW7SHMY7qgxmRMv3vugqxQmkHkxlRpMKek2DkQKKCWCwWM6SPnDCeB6NiILXCSCmesetSlpMWbKDWKuquezE1p+h9VczepVpfAFD2fLuVQtrIzBnpy2Z2meSB8cNyzFDaTedL2ERy7w9cM+s2ETI1clshVFD0awlCml5fSX6yKn5GyTlXvMEAqL2JURDaZX47erKgMghpOnIFFgwTXQME6cg9X3QqFFnOJ89EMgktQU3RrZEpkbTJM63WjbAiG/jD+1YqO8H/zKiDS080mPTsrb2v9FGeghYjxoMLXpVFwS06b3qI49/PM0RFRwJZFUit+YfNJi+BFKvbdX1FbujKnn5Eeq7EqTIGvpcE7PSjBSoqjhhZJZYjaohMBAqOoC0D1zSJBI61bK6Sjg2YHTYQIq95f0xPVMxdzLl6D/QizGrITzFsyoKYZnQQt/UcyBtnDtpGuVOvv43H0zKO6hIcoGoSMKDAAAA',
    x: 'd09GMgABAAAAAANMAA4AAAAACAQAAAL8AAID1wAAAAAAAAAAAAAAAAAAAAAAAAAAGhQbIBw2BmAANBEICjBOATYCJAMICwYABCAFijQHIBspBxGVnHoEXyZwmyp8Vg9U1HF8vMXWtoNOCJ1WY5d+BDXNe83xEL/ftzPz7oo6EDWp1bWEeSompZBFE3lDQTUUiPxLncolHNYfg3LiAlCIpvYMMgQkn/QO8LRkagDk5O05bMCFiWLiww3A5Tg9/0E57ftL9S5dDziz428CdMQRq8U3BeiDpFS6YGsgsQCHS7NMyL4FLBSwjMe2GTb4S0MRESJHhMhzeEagFRD6Gs1GjYt9B3I10qhADQRswY02K580fHoku2T2vGQdMnvFRE5mnY9Byd1xh2yS19ZaOLpqFsdsjD1kS12WupJZAAFwsFj8IK/ApJL+v3ImrhMiIAdzjUkFiQq9KoFexSSKIpi8X6PinIB0nM4dgwSFbGp9iB4QrSvL+0sr+4tLe8uLe1dfBqun1qg1ehqu5v9Pv4u/xSMBgaxer511x4+3/XW7+oOPy893uxzU1nK+EfUSBDFLuWoKaI25k0MdmauOaU0Fcs1Tu2MdXq6L0oSnZIfQ6ylSuzVUdpE3KGZjEHUWtW2oNx130GCf9hCNNsQ/NFmXk2h2Yu0QWuzIB2i1LX+hLaarae3bbS37ZryIcCQDz0cwMoYBNZ9BQaCAkhRtZiM8RegLqSDmI4bqWte9AP3Iorbo6Rz8r7uCo9K7JgY87UnGOml7JINuN7DjH7XaEJ6lyZ0K86KuKY3D4FuAWEChIkttj3GMbDCpguc5GDSTPbsBRNeMUPj92wixfpZe0lN6kT5zzqyWlBFp6X5cBgpMaJSmw3rCDmQs4UMI7xiDXO6F5sVPcBQasl+ArPes9OCL2wMcfGXR3d7+GjN7x3cxB6wRYOyOF0NT8CUZoRHasv1aROmKaXYwLVAvZDdjlseSrE2iQxy9F3tBUmHkBJEqxBLPvzNLqKZMHKReYWCMcaoYV2kw4sGVBCzVoepXDoph77ngzIGMVH/amKVzrKSD7ncTwr5Zn4ppkZAflJJg3udTebcbr6HCvwFlyyBERVXQpUJ6evE95+b6EE4GAA==',
  };
  var BRAND_CHARS = /[\u176F\u311D\u2093]/;
  var BRAND_PREFIXES = ['gttxcore', 'cfbe', 'enm', 'fretc', 'cpt2s', 'npt', 'ptp2re', 'sfm', 'svr', 'tbc', 'dsp', 'oc', 'sbs', 'pat', 'thm', 'gro', 'ats', 'ann', 'fid', 'fdu'];
  var _brandBody = null;
  function brandFont(ff) { return '"GTTx Brand", ' + (ff || 'sans-serif'); }
  // Our own dialogs and tooltips read the page's fonts behind GTTx Brand from a variable, so one
  // opened between ticks has it at once; Stash's own text holding the name - on the settings
  // pages, where the plugins' names and descriptions are - takes it on the element, once.
  function brandTick() {
    if (typeof window.getComputedStyle !== 'function' || !document.body) return;
    injectStyle();                        // the faces and the dialogs' rule, whoever opens first
    var root = document.documentElement, st = root && root.style;
    var ff = (window.getComputedStyle(document.body) || {}).fontFamily || '';
    if (ff !== _brandBody && st && typeof st.setProperty === 'function') {
      _brandBody = ff;
      st.setProperty('--gttx-brand-font', brandFont(ff));
    }
    if (!/^\/settings\b/.test(String((window.location || {}).pathname || ''))) return;
    var app = document.getElementById('root');
    if (app) brandWalk(app);
  }
  function brandMark(el) {
    if (!el || el._gttxBrand || !el.style) return;
    var have = (window.getComputedStyle(el) || {}).fontFamily || '';
    if (have.indexOf('GTTx Brand') === -1) el.style.fontFamily = brandFont(have);
    el._gttxBrand = true;
  }
  function brandWalk(node) {
    var kids = node.childNodes || [];
    // An element whose text is its own, with no nodes under it, is read by its text.
    if (!kids.length && node.tagName && BRAND_CHARS.test(node.textContent || '')) brandMark(node);
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      if (k.nodeType === 3) { if (BRAND_CHARS.test(k.nodeValue || '')) brandMark(k.parentNode); }
      else if (k.tagName && k.tagName !== 'SCRIPT' && k.tagName !== 'STYLE') brandWalk(k);
    }
  }

  // **The plugins' own glyphs, where the machine has no font for them.** Their defaults write
  // ᱜ, 🞮, 🛈 and 🖫 into custom field and tag names, Stash's pages show them, and the plugins draw
  // ⓕ, 🖬, ⸎ and ⮺: Windows has them all, a Mac or a Linux desktop without Noto may not. Core
  // carries them as GTTx Symbols - cut from Noto Sans Symbols 2, Ol Chiki, Symbols and Sans
  // (`.tools/cut-fonts.py symbols`; `OFL.txt`) - and names it last after the page's fonts and
  // the marks' monospace, so it only fills a gap: every character a font before it has keeps
  // that font. Off Windows only: there the fonts are known to be there, and the family named
  // last with no face behind it is skipped, so nothing on a Windows screen changes.
  var SYMBOL_FONT = {
    sym2: 'd09GMgABAAAAAASwAA4AAAAACiwAAAReAAICDAAAAAAAAAAAAAAAAAAAAAAAAAAAGyAcIAZgAIEQCoREg3kBNgIkAxgLDgAEIAWJUgcgFyQYDhveCBHFzCP4cRi7oRfCtXGtA4MTDaNNY9TqW7oHD71OfR9MkhwvAaXx5RSGMpNdWnEiwIkQKKLd7HkqIUYpCCXK+H1zeWVjvyxu0qi+c2W0wVkITZYOlD+nerZmdrcsV8jSFNUJ2SpbY5hk2QFaAnWnS6rxdRTfB0AjUNh/xUKheSLRTMv8WyJiTp2aqn3Uf3sIwCBIPKJGrQYt8KIB/v8HALa/VpXFInaQIdkGqO9nE50oFNVQIMHhydZu3Li2OJq1//9/nfM3hM6RowABIG21DThIQAMKSAY0UAOFAJJRGEANNA6g0Qggm92pr9RHAGAB0AAAcEHmjxouxNcN6tCIrxvVoRDfzqqDQHzf3AwJgJt+dCRwAHwDANoLBRrPqpGRpra8OmBFxGil6HW7ddfQNSKmXidm+CphyhXSKnydiKnXiBG6QphytaRzaL+YegAt597bRpmydSuDWqIWJ29V1xXAwNSjAiKiZ/jCDjF1+3kjdHZrf6KlGRaH3QjtlJO2bOWaesQMhA+xphw0BpliqukPA8SuA6WljBCrvV9ZLYVJC3vyNqYwaitT+KWBwlQWbfzCEEbL+2V/m3ZeVWvSpFqrOne2eq+PmDrHyzq1bDirbK9eZWc1bCh60QtTQzlpg5hoHYxPjCxVEIystXxIzyFsjh8//oIKjRvnSsefv3D+/Phx9dgkv32zqKBCQcIJJ2ZlTMOjTqXHjvOokuOXPXLyq1XLuuiJixt5mmQ71kWOGlU6mBgcHCwMDomT0pSUMUdtO6oIj/a17SGpxpWvVa533TptTupce27ltvYb+3Vh7KrYlQX2dXvxgwa7GpBy9e27q0Vx35GxY4++WW3ff93pm9C88DwACEBKa8W3r3weqPDVq9QLgCsfqoQBDxtd+UjR/83qnKoBuJHd5t/cr/5AAorM31aVccs2dC4B+aU5CJpZ3AKlh2zxomUdtM7qQKf9FLF84EEEgm0DUoSdoNTwD1p6bnApUS64pVYHPGo0gldm28EnvTtgqDa7YKo0tcBSYWaAv0R59KlGKLU9co1N1hxD0QLIpDIZ+KEReMMCBh8c1iK1AC5FgcYcDw5ZekMx8eaSsGLAg6KKUGODxEj+rxIbBV7CWxtUWM87cu/HjxX4Bl7eF6JEvZKDmdBG4XAeZS+q+PEERyzqH+J45oARZIRU6kLtVLWctT6DanhQQrVTapABVe4Akxe/x5jSI/BoVBNe8RKjaxNgJCxeMUaqI3yDpmCr6T9Iabh9LtKAyho4mg03+MTbm6traUYENUdrAohCLUnoRUKhDY9oJ1G9IGqY6A+9Us9dosLwvcZwsFwrJjO4Uc+okZGf1xEj3GDnCZmv/vboBbwPp48D6C8kdNo5GejcaM071HV8awYcC3GZhHiqt/Ysd8ZcsncufUaTgzlsWNir99c17REWRupXITBHSby789Id2qF0/huFXr+Lrfez1ItjhZeTrCf/H+0B/uqWbHK/xtkA',
    olck: 'd09GMgABAAAAAANsAAsAAAAAB+QAAAMfAAIAxQAAAAAAAAAAAAAAAAAAAAAAAAAABmAANBEICoEwgUYBNgIkAwgLBgAEIAWKLgcgGzEHEYWUUfxMiMccTSUIxswvFCu/u/euj6eHk727/U2TIAginAVBnEQcJxClEmXQft9m34mZxasiJpgmGkR+AGzq8ttOi8ZHOwWemPeADAErZ8lJ/n/u5+sibRO4C3yAG+lEMjGaI4uTdny8442RFCk6m+YH+m9TSmrPCIew1iREQjzELUx1SQ1W6JsKBtxGv/KELrHFGDRwvXs5YUc8vHnRa/x/B3oXogAI0BN1BhcABQs4gg4BZnrSgAkmcA6n0Qri2yACyMhCwyWxmAEBO3hAGQzZY8qenkjuMw5mK398FPFvGts6Yy17QApyHrk19Pl+ngycsP7VsbHhxb6B1+W3/VzIpId9qTCWmIIo+8EUN5kCh4RUExfbGB0z+/RgfnpxXmU5U3dD9UDeRG1DQfJg/t46pgrW0vTroq03Yup2agoOiiYGNt6iSpPuayrFsipMsmK2vEUNzyEKWbahCfoABNTh9IefdFFc5n+Zueh+g98T73fwN/L5qEP7R2VTj7ChAAF3tf1ySNDoBIEJaIMRWYQ6GmsP88NMB2tYkGEBfGAChDC6gMJpCejYOwB6yoQZGPhHGxgpkgJgYp8xYKZK/gAL5woDK9tGAxtLqg/YmVOfgSOydOIPz8mQ3hJ2cOq30VsncJAdHMCvQ3gnIfiMVGMpcJXEUWSYO5GeL7S2XlwqVEmdDrL3NhSENbWb0vnGLx5+fyf42XYF89X4G21q83jVA3YnzO0wcyq4O7IQQv5jZL9vgAOVZYeXIGLyJHQbg6h7D/vqjJCPmE83x1VVcUC+zmaTfT7SM+SQGPMKOyZzA2R2fyCyLcJTKNUb+W/e9mv+fv+tD5ZvvEXzWBv7i3m3BvQrevxLhrfyIRnjcfdZWEGxBRXWCi8aFSphV4xPh7Ims6NFtSiJWCNaoqY7IVcGyZIqz8+A0JrqPqpU+HEYGV1Ho5A3rfUlBjZrTMGYIloSpinx5+kVPrRrg3ztqwxqnT9wqH0+EaazoHp2QBxD7uNjLNq1akyjsDrur74mveUCsitjQMf/QS+s2LeKotUf96+7xj3kROs4AAAA',
    sym: 'd09GMgABAAAAAAN4AA8AAAAACFgAAAMjAAIAxQAAAAAAAAAAAAAAAAAAAAAAAAAAGhYbIAZgADQRCAqBJIFDATYCJAMICwYABCAFigwHIBckGAYbbAdRVEh+UvxIsG3RpytEHwjVq3vx8P7a57lvZgtAEE8kfyuJ3NY2ja9C1ADoiGZ/um9aM57SbzKd644EqaUPQiUAri7VlIYHmrIp+IAhjsimNvvJzXuw2pdG/5xGGU8oYB0bYANt45WUs8jucsQSb0agGiCQhBCoopkWYtyEafNUkkNRAPJsSRxQRtqVFmFqOGGs0CfGkKqWpbwsTykHcgATZ86c6EK7O66l7Ma/a7irpCEISI3SLbQCCRnqyQSJzLVC3hu0u1MUmPGom4B8NFRrQnjJkTMMi8AtkNWLyepdd0nsuEeq7r5DlG7XF+wuRRKvr1fZRepKuLkwqxJTKbZl+/c67o+hqirpy4D5R0euXz/y6PwFI48UsAJx4Ugle2TB/AbEliMLBk4pDVi9ekBpypQMFrDCbAq9ydqlWoOab6qzfU3LYx437jam/pw+c2oBgeRqz2cbmq6sOexbpZrZe7j97fYbeH7hkLKouJkdyAIVJBAcLQ7BLh6LLJQxDyktsgKn5uGGyYZr051qOiUTeWWUUwGhkXJIajgJmXEuQa5TVIAy86IHVNAhdkJF4+IEVNIlPkNlnVIDqGJMGgFVjUglqGZYOgfVo036/V/XMCBvZqzF1E0xOM+wmC0W8OsR3okJPiOVqBmuMnuKCU48c5cOReEC+6yEpqZoiclSy6lIU6OoTqcPv78j/DS/3ze6XMvY1QzkOJzsJjJllSbDp0D0H3f7RIFaWIjZbHkEZiszkw8tw0k/FzuxEtvLtVkroSVMLrFy/cyQQAI/SoNNx8gKyF7vgcjVCK+vN+KNWuKpQ3gaXnTrtbrZT63uTm9x93Y3/xdl0/QqNKAmAIk2Tq6KN5MSxSEZE24XypdDHCpeUD8FhKFZgxqGmTibwP36Ey3fv0QKP6dIeTjVKp75tjpobNNu87nCYkgs81/h/zy9wsfcxhbe+ApjudB+UZZ5IpP6e7qzK1/Atl6GWqqbLg9/jYKk9OqrYjof4GfSpP99sft/FhERavELoisYM00wbSiViWMW5X2cI2qJr/+rZe9J139HWUEAgGhu/E/XAQAA',
    sans: 'd09GMgABAAAAAAQMAA0AAAAACOgAAAO7AAID1wAAAAAAAAAAAAAAAAAAAAAAAAAAGyAcNgZgADQRCAqCKIISATYCJAMICwYABCAFikQHIBvpBxGVnJxkPw9jY+XhkVD3Hcny8seuSHQvB/F8XVbv9x+2AnYmycK98IlWzwK+wkcZdx0zqJN1D0LRgYuKWC/niuQbs/IwPQLFLH8m2HI6yeZAm3fq/+dyer+tZ3nvN+gWUMSJzI33fuP5ATU23WmTel4UUIdNoA24gSINSDNdbi5PYGI3s6ZnI0CcBEVIi1YdehBFA6RSANDnqE1dtJ43fO60CZQbPW3k+Ng+YeiMSb1GA/u1aiqbCIFaowa0j9fKIGpLM1BmSOmQVh4nAOC9aN25c2suV3eqO7payTvoEbIWEACVp+4CpdCAAgwgCwMBstCUAjQagepOKmUKnvwRQELq17gAKAA0YAKjgRmgAVWmo7VOmKZ+W3d+sje3CfbvJ4j/RA8xGSI2E8RlSPKS2QWCbVk21vbtBOc7114UuZbYOyoG2eZOcaSme4jgsNlRkRPfBoHL2Lpi0iPoIfckeeBAGT/ady/HCzMvdp7oleqasPuMz6hYLf9rwQr/pN9wqX/T77jef+kfauc1z/fqeJEG2ef8c9kNIvl1vfwW+U7/O/6d/g/ST1c5ne6UcQp5ol3WjzsV/+hC2xVIYGLy5hwfeNL313WaWFCqacLuMyA9c3qW9xUABFDGq40v93qD3Qb/ohHjN8CH4NkvwLfhl0/hlnw+Q3+rxAdhCoDge+LfY+OGgc5MUevj15AKUEb7GSD0Q66zDHIx4CQEijx/qDgeoqGFf9QqVQpDetQGwyq0DyNadBWjqiyMMZVWE+OGrA+aGu00WhrsP9qVMWr/U0f962FCy70ZIV8AgYaahgZwFZDAnoY0cGRoEYlDYMRBAc2wQEEAoZw14PH4QijgMASnpTwZDWmKlkGWJ0GhUKbKZ0hSrIof7ddLJEJc0cLV1Qu4eEsxWsI6k3xOgjIjtMCdBoXLeVoOY2eDirjwTjKs8PgMaCBq6tqGAEIK5SAtiFO45RUPdUQP0UJ0VbUJbUzcy9Co6p2HFoYsQEG9QQlS2k8xeGYhWNA0/5AEtrYmiB39GfSWt6ZWUMo/JPiLVzJ8FE3JKxv95VcSlbZ8SxIA8waotzCjtAKsGJLA/aIsF1QcQrCwk3rmU4R/sU6asT4Zo9swPFCVHqsbFlrIEcLSVfDImTltCVweltDzoUGGe8NUDR4/Yx8g4QQIMBlkVv3FyhY4bKjOFlVvYaj0JBnUg2WYqf227CQFPVAOlSj2+ZknM8OUUeZGTmI+GgAek8VZKOdQsISlBGH+Kvg8B3NbgHzLfKX2qQ0AAA=='
  };
  var SYMBOL_RANGES = { sym2: 'U+1F7AE,U+1F6C8,U+1F5AB,U+1F5AC,U+2BBA', olck: 'U+1C5C', sym: 'U+24D5', sans: 'U+2E0E' };
  var SYMBOLS = '"GTTx Symbols"';
  var SYMBOLS_ON = !/^win/i.test(String((window.navigator || {}).platform || ''));
  var SYMBOL_FACES = SYMBOLS_ON ? Object.keys(SYMBOL_RANGES).map(function (k) {
    return '@font-face{font-family:"GTTx Symbols";font-display:block;unicode-range:' + SYMBOL_RANGES[k] + ';' +
      'src:url(data:font/woff2;base64,' + SYMBOL_FONT[k] + ') format("woff2");}';
  }).join('') : '';
  var _symbolsLoading = false;

  // **Country flags on Windows**, which has none: Chrome and Edge draw a flag as its two letters, so
  // `US🇺🇸` reads "US US". Core serves Twemoji Country Flags (the country-flag-emoji-polyfill package; the
  // code MIT, the flags CC BY 4.0: `fonts/TwemojiCountryFlags-LICENSE.md`) as GTTx Flags, its face
  // covering the flag characters alone, and names it **first**: Windows has a glyph for each letter,
  // so a font named after one it has is never asked - the reverse of GTTx Symbols. The file is fetched
  // only when a page draws a flag. Monospace text reads `--gttx-mono`, the flags then monospace: Core's
  // lists, and every plugin's log - each sets plain monospace, which would replace the flags' font, not add to it.
  // The file is the package's with 0.1 em added to each side of every flag (`.tools/flag-font.py`), and drawn 20%
  // bigger (the user, 2026-10-29: a flag touched the letter before it).
  var FLAGS = '"GTTx Flags"';
  var FLAG_FACE = SYMBOLS_ON ? '' : '@font-face{font-family:"GTTx Flags";font-display:swap;size-adjust:120%;' +
    'unicode-range:U+1F1E6-1F1FF,U+1F3F4,U+E0062-E0063,U+E0065,U+E0067,U+E006C,U+E006E,U+E0073-E0074,U+E0077,U+E007F;' +
    'src:url(/plugin/GTTxCore/assets/fonts/TwemojiCountryFlags.woff2) format("woff2");}' +
    ':root{--gttx-mono:' + FLAGS + ',monospace;}' +
    BRAND_PREFIXES.map(function (p) { return ':root .' + p + '-log'; }).join(',') + '{font-family:var(--gttx-mono);}';
  // Stash's page font, from `<body>`, with GTTx Symbols after it - once: the theme's fonts are
  // read as the page loads, and a change of them shows after a reload. The faces are loaded
  // outright, once: Chrome loads a face named after an installed font only when that face is
  // asked for first, so behind monospace or a theme's font it stayed unloaded and the gap a box.
  // On Windows, GTTx Flags before it instead.
  function symbolsTick() {
    var b = document.body, fonts = document.fonts;
    if (typeof window.getComputedStyle !== 'function' || !b || !b.style) return;
    if (!SYMBOLS_ON) {
      if (String(b.style.fontFamily || '').indexOf('GTTx Flags') !== -1) return;
      injectStyle();
      b.style.fontFamily = FLAGS + ', ' + ((window.getComputedStyle(b) || {}).fontFamily || 'sans-serif');
      return;
    }
    if (!_symbolsLoading && fonts && typeof fonts.load === 'function') {
      _symbolsLoading = true;
      injectStyle();
      fonts.load('1em ' + SYMBOLS, '\u1C5C\uD83D\uDFAE\uD83D\uDEC8\uD83D\uDDAB\uD83D\uDDAC\u2BBA\u24D5\u2E0E')
        .then(null, function () {});
    }
    if (String(b.style.fontFamily || '').indexOf('GTTx Symbols') !== -1) return;
    b.style.fontFamily = ((window.getComputedStyle(b) || {}).fontFamily || 'sans-serif') + ', ' + SYMBOLS;
  }

  // Whether `pluginId`'s Dev Mods switch has it log to the browser console. Read at call time.
  function logsToConsole(pluginId) {
    var l = coop().logConsole;
    return !!(l && l[pluginId]);
  }

  // Outline what these plugins put on the page, and say whose it is. `_coopOwner` is
  // already on every button they inject, for the ordering protocol; this reads it back.
  function layoutTick() {
    var on = !!coop().layoutEdit;
    var marked = document.querySelectorAll ?
      document.querySelectorAll('[data-gttx-owner]') : [];
    for (var i = 0; i < marked.length; i++) {
      if (!on) {
        marked[i].removeAttribute('data-gttx-owner');
        toggleClass(marked[i], 'gttx-layoutmark', false);
      }
    }
    if (!on || !document.querySelectorAll) return;
    injectStyle();     // the same reason: nothing else on this page draws ours
    var all = document.querySelectorAll('button, a, span, div');
    for (var k = 0; k < all.length; k++) {
      var owner = all[k]._coopOwner;
      if (!owner || all[k].getAttribute('data-gttx-owner')) continue;
      all[k].setAttribute('data-gttx-owner', owner);
      toggleClass(all[k], 'gttx-layoutmark', true);
    }
  }


  // ── Right-click Paste in a Tags / Performers / Groups box ─────────────────
  //
  // stashapp/stash#7139: those boxes offer no **Paste** in the browser's context menu,
  // while Title and Details do. Ctrl+V works from the same box, which is the whole clue -
  // there is a real `<input>` in there and the paste reaches it.
  //
  // **The input is a sliver, and the right-click misses it.** react-select v5 sizes the
  // search input to what has been typed: `.react-select__input-container` is a grid whose
  // second column is `min-content`, so with nothing typed the input is about two pixels
  // wide. Right-clicking "in the field" lands on the value container - a `div` - and a
  // browser offers Paste on editable elements only. Nothing was removed; the pointer
  // never reaches the input.
  //
  // So the fix is one rule widening that column, and the paste then goes down the exact
  // path Ctrl+V already uses. **No clipboard read and no menu of our own**: a custom item
  // would need `navigator.clipboard.readText()` behind a permission prompt, and then a
  // write into React's controlled input through the native value setter - machinery to
  // reproduce something the browser does correctly the moment the pointer is over an
  // input. The chips are flex siblings *before* the container, so the widened input takes
  // the empty tail of the row and never covers a chip's remove button.
  //
  // `classNamePrefix: "react-select"` is set in `Shared/Select.tsx` and
  // `Shared/FilterSelect.tsx`, so the class is Stash's own and stable; the rule is
  // theirs to break, not ours, which is why it is a toggle and off by default.
  var PASTE_CLASS = 'gttx-selectpaste';

  // On `documentElement` rather than a node inside the app: React owns everything under
  // `#root` and would drop a class of ours on its next render, and this one has to hold
  // for as long as the setting does.
  function selectPasteTick(boxes) {
    var root = document.documentElement;
    if (!root) return;
    var on = !!(boxes.length && settings().a2SelectPaste);
    if (on === hasClass(root, PASTE_CLASS)) return;
    if (on) injectStyle();     // nothing else on a Scene edit page draws ours
    toggleClass(root, PASTE_CLASS, on);
  }

  // ── The counts on the Tags, Performers and Custom Fields headings ─────────
  //
  // "Tags" above a tag list says nothing about how long the list is, and on a scene
  // carrying forty the number is what is worth knowing before reading them. With the
  // one setting on, the heading reads `Tags (40)`: Stash's own word, the count in
  // parentheses after it, on the details view and the edit form of every entity that has
  // one - and the same for `Performers (3)` and `Custom Fields (5)`.
  //
  // Three shapes, read off Stash's source (.docs/stash-reference.md):
  //   Scene, Gallery, Image details    `<h6>Tags</h6>` with the `.tag-item` badges as
  //                                    its following siblings; `<h6>Performers</h6>` with
  //                                    a `.row` of `.performer-card`s after it
  //   Performer, Studio, Group details `DetailItem id="tags"`: `.detail-item.tags`
  //                                    holding `.detail-item-title` and `.detail-item-value`
  //                                    (nothing there lists performers)
  //   Tag details                      `DetailItem id="parent_tags"` and `id="sub_tags"`,
  //                                    the same badges - a tag's own two lists count
  //                                    under the tags setting
  //   every edit form                  `renderField("tag_ids" | "performer_ids" |
  //                                    "parent_ids" | "child_ids", …)`: a `.form-group`
  //                                    with `data-field`, its `<label>`, and the select
  //                                    whose chips are `.react-select__multi-value`
  //   Custom Fields, details           `.custom-fields`, a `CollapseButton` whose word is
  //                                    the `<span>` in `.collapse-button`, over one
  //                                    `DetailItem` per field
  //   Custom Fields, edit form         `.custom-fields-input`, the same button, over one
  //                                    `.custom-fields-row` per field plus the empty
  //                                    `.custom-fields-new` row for the next one
  //
  // **The count is read off the page, never off the server.** This plugin reads no
  // library, and the page already holds everything it is about to count: a badge or a
  // card in the details, a chip in the form. A tag badge is `TagLink`'s
  // `SortNameLinkComponent`, the one `.tag-item` that carries `data-sort-name`; a
  // performer's or a group's badge is the same class without it. **Not the link's
  // target**: on a scene a tag badge links to the scenes list filtered by that tag,
  // `/scenes?…`, and a first version that looked for `/tags/` in the href counted
  // nothing there - seen live. An `<h6>` is the tags heading because tag badges follow
  // it, and the performers heading because performer cards do - never by what it says,
  // so the locale does not matter.
  //
  // **The text node is left as React wrote it.** React holds the text node it rendered
  // and writes the next value into that same node; `textContent = …` on the heading
  // would swap it for one React does not know, and Stash's next update - "Tag" becoming
  // "Tags" as a second one is picked - would land in a node no longer on the page. So
  // the count is a span of Core's own after that node (`headCountPaint`). A DetailItem's
  // trailing colon is a text node of its own, so `Tags:` reads `Tags (3):`.
  var TAG_BADGE = '.tag-item[data-sort-name]';

  function isTagBadge(node) {
    return node.nodeType === 1 && hasClass(node, 'tag-item') &&
      node.getAttribute && node.getAttribute('data-sort-name') != null;
  }

  function countIn(root, sel) {
    return root.querySelectorAll ? root.querySelectorAll(sel).length : 0;
  }
  // A row a plugin hides - its own `.<prefix>-hidden`, `display:none` - is not counted: the count says what the fold shows (the
  // user, 2026-12-02: "CF counts still include the hidden CF. It looks like a mistake.").
  var HIDDEN_ROW = /(^|\s)(\w+-)?hidden(\s|$)/;
  function countShown(root, sel) {
    var all = root.querySelectorAll ? root.querySelectorAll(sel) : [], n = 0, i;
    for (i = 0; i < all.length; i++) if (!HIDDEN_ROW.test(String(all[i].className || ''))) n++;
    return n;
  }

  // One row per heading counted, all under the one setting: the edit form's field, how
  // many of its things one sibling after an `<h6>` holds (none where no page draws it as
  // an `<h6>`), and the DetailItem that lists them where one does - or, for a heading
  // that is neither, the `box` holding it, the `head` inside it and how to `count` it.
  // A tag's parents and sub-tags are tag lists; custom fields count their rows.
  var HEAD_COUNTS = [
    { field: 'tag_ids', item: '.detail-item.tags', itemSel: TAG_BADGE,
      after: function (s) { return isTagBadge(s) ? 1 : 0; } },
    { field: 'parent_ids', item: '.detail-item.parent_tags', itemSel: TAG_BADGE },
    { field: 'child_ids', item: '.detail-item.sub_tags', itemSel: TAG_BADGE },
    { field: 'performer_ids',
      after: function (s) { return s.nodeType === 1 ? countIn(s, '.performer-card') : 0; } },
    { box: '.custom-fields', head: '.collapse-button span',
      count: function (b) { return countShown(b, '.detail-item'); } },
    { box: '.custom-fields-input', head: '.collapse-button span',
      count: function (b) { return countShown(b, '.custom-fields-row') - countIn(b, '.custom-fields-new'); } },
  ];

  var _headCountNodes = [];

  function firstTextNode(node) {
    for (var c = node.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3 && /\S/.test(c.nodeValue || '')) return c;
    }
    return null;
  }

  // `{ node, n }` for every counted heading on the page. Cheap, and asked before the
  // settings are read: a page with none of these needs no answer (§8).
  function headCountTargets() {
    if (!document.querySelectorAll) return [];
    var out = [], i, j, c;
    var h6 = document.querySelectorAll('h6');
    for (i = 0; i < h6.length; i++) {
      for (j = 0; j < HEAD_COUNTS.length; j++) {
        c = HEAD_COUNTS[j];
        if (!c.after) continue;
        var n = 0;
        for (var s = h6[i].nextSibling; s && s.tagName !== 'H6'; s = s.nextSibling) n += c.after(s);
        if (n) { out.push({ node: h6[i], n: n }); break; }
      }
    }
    for (j = 0; j < HEAD_COUNTS.length; j++) {
      c = HEAD_COUNTS[j];
      if (c.item) {
        var items = document.querySelectorAll(c.item);
        for (i = 0; i < items.length; i++) {
          var title = items[i].querySelector('.detail-item-title');
          var value = items[i].querySelector('.detail-item-value');
          if (title && value) out.push({ node: title, n: countIn(value, c.itemSel) });
        }
      }
      if (c.field) {
        var groups = document.querySelectorAll('.form-group[data-field="' + c.field + '"]');
        for (i = 0; i < groups.length; i++) {
          var label = groups[i].querySelector('label');
          if (label) out.push({ node: label, n: countIn(groups[i], '.react-select__multi-value') });
        }
      }
      if (c.box) {
        var boxes = document.querySelectorAll(c.box);
        for (i = 0; i < boxes.length; i++) {
          var head = boxes[i].querySelector(c.head);
          if (head) out.push({ node: head, n: c.count(boxes[i]), box: boxes[i] });
        }
      }
    }
    return out;
  }

  // **A glyph before a section's heading** (the user, 2026-12-05: "Custom Files (c) / Face samples (s) / Annotations (a) ...
  // Should be preceded by their respective glyphs for better association. Which means we need a glyph for face samples", and
  // of that one: "a drawn mark: viewfinder corners around a face, with a second frame offset behind it as the stack"). The
  // marks are the cards' own - cF in its circle, the note - so a heading and a counter read as one thing. A plugin puts its
  // own inside its heading's word (`headGlyph`); Core puts cF into Stash's Custom Fields headings alone: a box with an id, or
  // a class Stash does not give it (`Shared/CustomFields.tsx`: `custom-fields`, `full-width`, `custom-fields-input`), is a
  // plugin's. Not tied to the counts' setting: a mark is not a count.
  var SAMPLES_GLYPH = '<svg viewBox="0 0 24 24" width="1.15em" height="1.15em" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" ' +
    'stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M8 3h11a2 2 0 0 1 2 2v11"/>' +
    '<path d="M3 11V9a2 2 0 0 1 2-2h2M13 7h2a2 2 0 0 1 2 2v2M17 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7.6 16.2q2.4 1.8 4.8 0"/>' +
    '<circle cx="7.8" cy="12.6" r=".9" fill="currentColor" stroke="none"/><circle cx="12.2" cy="12.6" r=".9" fill="currentColor" stroke="none"/></svg>';
  var FACE_SAMPLES_FIELD = 'ᱜ╦╦🞮_Face_Samples';   // ᝯㄝₓ Face Identifier's, a name it never changes
  // `kind`: 'fields' (custom fields), 'notes' (annotations) or 'samples' (face samples).
  function headGlyph(kind) {
    injectStyle();
    var g = kind === 'fields' ? circled('\u24d5', 'gttx-headglyph') : el('span', 'gttx-headglyph' + (kind === 'notes' ? ' gttx-headglyph-note' : ''), kind === 'notes' ? '\ud83d\uddc8' : '');
    if (kind === 'samples') g.innerHTML = SAMPLES_GLYPH;
    g.setAttribute('aria-hidden', 'true');
    return g;
  }
  var STASH_FIELDS_BOX = /^(custom-fields|custom-fields-input|full-width|\s)+$/;
  function headGlyphPaint(node, box) {
    var t = firstTextNode(node);
    if (!t || box.id || !STASH_FIELDS_BOX.test(String(box.className || ''))) return;
    // Once: a heading that has a mark - Core's from an earlier pass, or a plugin's own - is left as it is.
    for (var c = node.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && hasClass(c, 'gttx-headglyph')) return;
    t.parentNode.insertBefore(headGlyph('fields'), t);
  }

  // Returns the text node written, or null where the heading has none.
  // The count a span of its own after the word, in the Highlighted Text Color (the user, 2026-11-17: "The numbers in parentheses
  // added by Core should be highlighted orange everywhere they show (only the '(n)')"): the text node React wrote is left as it is, so
  // a word React writes back ("Tag" for "Tags") needs nothing; React writing the whole heading anew takes the span with it, and the
  // next tick puts one back.
  function headCountPaint(node, n) {
    var t = firstTextNode(node);
    if (!t) return null;
    var c = t._gttxCount, want = (/\s$/.test(String(t.nodeValue)) ? '' : ' ') + '(' + n + ')';
    if (!c) { injectStyle(); c = t._gttxCount = el('span', 'gttx-headcount'); }
    if (c.parentNode !== t.parentNode || c.previousSibling !== t) t.parentNode.insertBefore(c, t.nextSibling);
    if (c.textContent !== want) c.textContent = want;
    return t;
  }

  // Stash's own word alone again: the count taken off.
  function headCountRestore(t) {
    var c = t._gttxCount;
    if (c && c.parentNode) c.parentNode.removeChild(c);
    t._gttxCount = null;
  }

  function headCountClear() {
    _headCountNodes.forEach(headCountRestore);
    _headCountNodes = [];
  }

  function headCountTick(targets) {
    targets.forEach(function (tg) { if (tg.box) headGlyphPaint(tg.node, tg.box); });
    if (!settings().a4HeadingCounts) {
      if (_headCountNodes.length) headCountClear();
      return;
    }
    var live = [];
    targets.forEach(function (tg) {
      var t = headCountPaint(tg.node, tg.n);
      if (t) live.push(t);
    });
    // A node React dropped went with its page; one still on the page but no longer
    // over a list gets its word back.
    _headCountNodes.forEach(function (t) {
      if (live.indexOf(t) === -1) headCountRestore(t);
    });
    _headCountNodes = live;
  }

  // Whether the headings carry their count, for a plugin drawing a heading of its own beside Stash's - ᝯㄝₓ Annotator's
  // Notes under Custom Fields - in the same `Word (n)`.
  function headCountsOn() { return !!settings().a4HeadingCounts; }

  // ── Undo History: the journal's store ─────────────────────────────────────
  //
  // What a write changed, kept in this browser's IndexedDB so it can be undone after the
  // dialog that wrote it has closed. The design is in `NOTES.md` §12; this is its store: a run per Apply N Changes or per save, an entry
  // per entity and field, trimmed oldest first by age and by size.
  //
  // Two object stores. `runs` is small - one row per Apply N Changes or hand save - and is read
  // whole to trim and to count, which keeps every total exact without a running tally a
  // crashed tab could leave wrong. `entries` is keyed `<run>:<n>`, so an import merges by
  // id, and indexed by run (to drop one) and by entity (to undo newest first per entity).
  //
  // Sizes are the entry's JSON length, an estimate of what the browser stores and the
  // number the limits and the history's heading both use - browsers report only a whole
  // site's usage, never one store's.
  var JOURNAL_DB = 'gttx-journal';
  var JOURNAL_DB_VERSION = 1;
  var JOURNAL_KEEP_DAYS = 90;
  var JOURNAL_SIZE_MB = 256;
  var DAY_MS = 86400000;
  var _journalDb = null;
  // Orders runs recorded in the same millisecond - a save and its capture, two quick saves.
  var _journalSeq = 0;
  function journalOrder(a, b) { return (a.at - b.at) || ((a.seq || 0) - (b.seq || 0)); }

  function idbRequest(req) {
    return new Promise(function (ok, no) {
      req.onsuccess = function () { ok(req.result); };
      req.onerror = function () { no(req.error); };
    });
  }

  function idbDone(tx) {
    return new Promise(function (ok, no) {
      tx.oncomplete = function () { ok(); };
      tx.onerror = tx.onabort = function () { no(tx.error || new Error('the journal write was aborted')); };
    });
  }

  function journalDb() {
    if (_journalDb) return _journalDb;
    var idb = window.indexedDB;
    if (!idb) return Promise.reject(new Error('this browser offers no IndexedDB'));
    _journalDb = new Promise(function (ok, no) {
      var req = idb.open(JOURNAL_DB, JOURNAL_DB_VERSION);
      req.onupgradeneeded = function () {
        var db = req.result;
        db.createObjectStore('runs', { keyPath: 'id' });
        var entries = db.createObjectStore('entries', { keyPath: 'id' });
        entries.createIndex('run', 'run');
        entries.createIndex('entity', 'entity');
      };
      req.onsuccess = function () { ok(req.result); };
      req.onerror = function () { _journalDb = null; no(req.error); };
    });
    return _journalDb;
  }

  function truthy(v) { return v === true || v === 'true'; }
  // Text with its ends trimmed; null and undefined read as empty.
  function trim(v) { return v == null ? '' : String(v).trim(); }
  // The limits in force, off the settings: Keep for is 1 to 999 days, or Forever (also
  // 0), and anything else is the default; the size is 16 MB to 4 GB, clamped. `since` is
  // the last backup's time when Only since the last backup is on, else 0.
  function journalLimits() {
    var s = settings();
    var d = String(s.c1JournalKeepDays == null ? '' : s.c1JournalKeepDays).trim();
    var days = /^(forever|0)$/i.test(d) ? 0 : parseInt(d, 10);
    if (days !== 0) days = isNaN(days) ? JOURNAL_KEEP_DAYS : Math.max(1, Math.min(999, days));
    var mb = parseInt(s.c2JournalSizeMB, 10);
    mb = isNaN(mb) ? JOURNAL_SIZE_MB : Math.max(16, Math.min(4096, mb));
    return { days: days, bytes: mb * 1048576, imageRuns: truthy(s.c5JournalImageRuns),
      since: truthy(s.c3JournalSinceBackup) ? stampAt(JOURNAL_BACKUP_KEY) : 0 };
  }

  // When this browser last saw something happen, or 0. Per browser, like the journal.
  function stampAt(key) {
    try { return parseInt(window.localStorage.getItem(key), 10) || 0; } catch (e) { return 0; }
  }
  function stampSaw(key, at) {
    try { window.localStorage.setItem(key, String(at)); } catch (e) { /* per page, then */ }
  }
  // A backup finishing; and the history saved to a file - what Clear History asks about
  // before it deletes runs no file holds.
  var JOURNAL_BACKUP_KEY = 'gttx-journal-backup';
  var JOURNAL_EXPORT_KEY = 'gttx-journal-export';

  // `run` is { plugin, label, source ('plugin' | 'hand'), libraryWide }; each entry is
  // { type ('scenes', 'tags', …), id, name, field, action ('update' | 'create' |
  // 'delete' | 'rename'), before, after, updatedAt } - `updatedAt` the entity's own time
  // right after this write, which is what an undo checks it against. Resolves to
  // { recorded, run, bytes }, or { recorded: 0, tooLarge } for a run that would fill
  // more than half the size limit, which is not kept.
  function journalRecord(run, entries) {
    return loadSettings(false).then(function () { return journalRecordNow(run, entries); },
      function () { return journalRecordNow(run, entries); });
  }

  // A run's time is strictly after the last one this page recorded: its entries carry the
  // time and no sequence, and two runs in one millisecond - a save and the automatic pass
  // it set off - would otherwise tie, and an undo could not tell which came first.
  var _journalLastAt = 0;
  function journalHead(run) {
    var at = Math.max(Date.now(), _journalLastAt + 1);
    _journalLastAt = at;
    return { id: at.toString(36) + '-' + Math.random().toString(36).slice(2, 8), at: at, seq: ++_journalSeq,
      source: run.source === 'hand' || run.source === 'undo' || run.source === 'replay' ? run.source : 'plugin',
      plugin: run.plugin || null, label: String(run.label || ''), note: String(run.note || ''),
      count: 0, bytes: 0, remap: run.remap || null };
  }

  function journalRow(id, at, i, x) {
    var row = {
      id: id + ':' + i, run: id, at: at,
      type: String(x.type), eid: String(x.id), entity: x.type + ':' + x.id,
      name: x.name == null ? null : String(x.name), field: x.field == null ? null : String(x.field),
      action: x.action || 'update',
      before: x.before === undefined ? null : x.before,
      after: x.after === undefined ? null : x.after,
      updatedAt: x.updatedAt || null,
    };
    if (x.undoes) row.undoes = String(x.undoes);
    if (x.replays) row.replays = String(x.replays);   // the change a replay wrote again (`journalReplayPlan`)
    if (x.folder != null) row.folder = String(x.folder);
    if (x.file) row.file = true;   // `name` is the file an entity with no title goes by (`nameText`)
    // A delete or a merge keeps what it takes to put the entity back (`journalSnapshot`).
    if (x.snapshot) row.snapshot = x.snapshot;
    if (x.carriers) row.carriers = x.carriers;
    if (x.markers) row.markers = x.markers;   // a scene's markers, made again on it (`journalMarkersBack`)
    if (x.merge) row.merge = x.merge;
    if (x.lost) row.lost = String(x.lost);
    if (x.split) row.split = true;   // a merge put back, which a redo cannot merge again (`journalUndo`)
    // A custom field that was, or is, not there at all - distinct from one holding null.
    if (x.before === undefined && x.action !== 'create') row.beforeAbsent = true;
    if (x.after === undefined && x.action !== 'create') row.afterAbsent = true;
    row.bytes = JSON.stringify(row).length;
    return row;
  }

  // A run's head and rows, in one transaction.
  function journalPut(head, rows) {
    return journalDb().then(function (db) {
      var tx = db.transaction(['runs', 'entries'], 'readwrite');
      tx.objectStore('runs').put(head);
      var store = tx.objectStore('entries');
      rows.forEach(function (r) { store.put(r); });
      return idbDone(tx);
    });
  }

  function journalRecordNow(run, entries) {
    run = run || {};
    var limits = journalLimits();
    var list = (entries || []).filter(function (x) { return x && x.type && x.id != null; });
    if (run.libraryWide && !limits.imageRuns) {
      list = list.filter(function (x) { return x.type !== 'images'; });
    }
    if (!list.length) return Promise.resolve({ recorded: 0 });
    var head = journalHead(run), id = head.id, at = head.at, bytes = 0;
    var rows = list.map(function (x, i) {
      var row = journalRow(id, at, i, x);
      bytes += row.bytes;
      return row;
    });
    if (bytes > limits.bytes / 2) return Promise.resolve({ recorded: 0, tooLarge: true, bytes: bytes });
    head.count = rows.length;
    head.bytes = bytes;
    return journalPut(head, rows).then(function () {
      // A settings run changed nothing another tab has listed: its Rescans stay unmarked. Any run
      // recorded drops the redo shelf, as typing again drops an editor's redo.
      if (!_shelfRedoing && !run.keepsShelf) shelfWrite(null);
      journalChanged(rows.some(function (r) { return r.type !== 'settings'; }), run.keepsShelf);
      journalProtect();
      return journalTrim();
    }).then(function () { return { recorded: rows.length, run: id, bytes: bytes }; });
  }

  function journalRunsOf(db) {
    return idbRequest(db.transaction('runs').objectStore('runs').getAll());
  }

  // Oldest first, while a run is past the age limit, older than the last backup where
  // only what came after it is kept, or the whole is past the size limit. An imported run
  // is kept past the age limit and the backup: it was brought back on purpose, to be
  // undone, so the trim steps past it to the newer runs rather than stopping there.
  // Passes still being written, which a trim leaves whole: a backup taken mid-pass would otherwise
  // drop the head and the chunks so far, the later chunks then landing on their own. This tab's
  // are in `_openPasses`; another tab's say so in their head (`open`, written with every chunk and
  // cleared by `finish`), honored for a day past the last chunk, so a closed tab's pass still goes.
  var _openPasses = {};
  function journalTrim() {
    var limits = journalLimits(), cutoff = Date.now() - limits.days * DAY_MS;
    return journalDb().then(function (db) {
      return journalRunsOf(db).then(function (runs) {
        runs.sort(journalOrder);
        var total = 0, drop = [];
        runs.forEach(function (r) { total += r.bytes; });
        for (var i = 0; i < runs.length; i++) {
          var r = runs[i], full = total > limits.bytes;
          // A pass that ran on past the backup is not in it: the backup is weighed against its last write.
          var old = (limits.days && r.at < cutoff) || (limits.since && (r.end || r.at) < limits.since);
          if (!old && !full) break;
          if (r.imported && !full) continue;
          if (_openPasses[r.id] || (r.open && Date.now() - (r.end || r.at) < DAY_MS)) continue;
          drop.push(r.id);
          total -= r.bytes;
        }
        return drop.length ? journalDropRuns(db, drop) : 0;
      });
    });
  }

  // A run and every entry it holds, inside the caller's transaction.
  function dropRunRows(runs, entries, id) {
    runs.delete(id);
    var keys = entries.index('run').getAllKeys(id);
    keys.onsuccess = function () { keys.result.forEach(function (k) { entries.delete(k); }); };
  }

  function journalDropRuns(db, ids) {
    var tx = db.transaction(['runs', 'entries'], 'readwrite');
    var runs = tx.objectStore('runs'), entries = tx.objectStore('entries');
    ids.forEach(function (id) { dropRunRows(runs, entries, id); });
    return idbDone(tx).then(function () { journalChanged(); return ids.length; });
  }

  // Takes whole runs and single changes out of the history; nothing in the library changes.
  // A run left with no changes goes with them, and one left with some is recounted.
  function journalRemove(runIds, entries) {
    return journalDb().then(function (db) {
      var tx = db.transaction(['runs', 'entries'], 'readwrite');
      var runs = tx.objectStore('runs'), store = tx.objectStore('entries'), touched = {};
      runIds.forEach(function (id) { dropRunRows(runs, store, id); });
      entries.forEach(function (e) {
        e = e._orig || e;
        store.delete(e.id);
        if (runIds.indexOf(e.run) === -1) touched[e.run] = true;
      });
      Object.keys(touched).forEach(function (rid) { journalRecount(runs, store, rid); });
      return idbDone(tx);
    }).then(journalChanged);
  }

  // A run's count and size from the changes it holds now; a run left with none goes.
  function journalRecount(runs, store, rid) {
    var g = runs.get(rid), left = store.index('run').getAll(rid);
    left.onsuccess = function () {
      if (!g.result) return;
      if (!left.result.length) { runs.delete(rid); return; }
      g.result.count = left.result.length;
      g.result.bytes = left.result.reduce(function (n, x) { return n + (x.bytes || 0); }, 0);
      runs.put(g.result);
    };
  }

  // Newest first, which is the order the history lists them in.
  function journalRuns() {
    return journalDb().then(journalRunsOf).then(function (runs) {
      return runs.sort(function (a, b) { return journalOrder(b, a); });
    });
  }

  // In the order they were recorded. A browser returns them by key, and the key is
  // `<run>:<n>` as text, so `:10` would come before `:2`.
  function journalEntries(runId) {
    return journalDb().then(function (db) {
      return idbRequest(db.transaction('entries').objectStore('entries').index('run').getAll(runId));
    }).then(function (rows) {
      var seq = function (e) { return +String(e.id).slice(String(e.id).lastIndexOf(':') + 1); };
      return (rows || []).sort(function (a, b) { return seq(a) - seq(b); });
    });
  }

  // What the history's heading says: how many, how much, since when.
  function journalStats() {
    return journalRuns().then(function (runs) {
      var s = { runs: runs.length, entries: 0, bytes: 0, oldest: null };
      runs.forEach(function (r) {
        s.entries += r.count;
        s.bytes += r.bytes;
        if (s.oldest == null || r.at < s.oldest) s.oldest = r.at;
      });
      return s;
    });
  }

  function journalClear() {
    return journalDb().then(function (db) {
      var tx = db.transaction(['runs', 'entries'], 'readwrite');
      tx.objectStore('runs').clear();
      tx.objectStore('entries').clear();
      return idbDone(tx);
    }).then(function () {
      // A redo has nothing left to go back into.
      shelfWrite(null);
      journalChanged();
    });
  }

  // Asked once a page, on the first write, while Protect the journal's storage is on. The
  // answer is the browser's to give - Chrome grants it quietly to a site in use, Firefox
  // asks, Safari may ignore it - and the history says which it was.
  var _journalProtectAsked = false;
  function journalProtect() {
    if (_journalProtectAsked || !truthy(settings().c6JournalProtect)) return;
    _journalProtectAsked = true;
    try {
      var st = window.navigator && window.navigator.storage;
      if (st && typeof st.persist === 'function') st.persist().then(null, function () {});
    } catch (e) { /* the history reports the state it finds */ }
  }

  // Every tab of this Stash shares the store; a history open in another one redraws
  // when this one writes. Where the channel is missing it redraws on its next open.
  // `recorded`: a change to the library was recorded, not the history tidied - which is
  // what marks another tab's Rescan (`watchOtherTabs`). `from` tells this page's own
  // messages apart: a channel hears every other one of its name, in this tab too.
  var _journalChannel = null;
  var PAGE_ID = Math.random().toString(36).slice(2);
  function journalChanged(recorded, keepsShelf) {
    if (recorded === true && !_shelfRedoing && !keepsShelf) shelfWrite(null);
    if (recorded === true) navFlash();
    tabsPost({ changed: Date.now(), recorded: recorded === true });
  }
  function tabsPost(m) {
    try {
      if (!_journalChannel && typeof window.BroadcastChannel === 'function') {
        _journalChannel = new window.BroadcastChannel(JOURNAL_DB);
      }
      m.from = PAGE_ID;
      if (_journalChannel) _journalChannel.postMessage(m);
    } catch (e) { /* another tab catches up on its next open */ }
  }

  // A change another tab recorded, while a ᝯㄝₓ dialog is open here: what it lists was read
  // before, so its Rescan - Refresh, in Find & Replace - says so, bold in the highlight and breathing,
  // until it is pressed. Found by the class every dialog gives it, `<prefix>-rescan`.
  var STALE_TIP = '# Another tab of this Stash changed your library after this listing was read\n' +
    'So what it shows may be out of date. Press this to read it again.';
  function markRescans() {
    var all = document.querySelectorAll ? document.querySelectorAll('button') : [];
    Array.prototype.slice.call(all).filter(function (b) {
      return /(^|\s)[a-z0-9]+-(rescan|refresh)(\s|$)/.test(String(b.className || ''));
    }).forEach(markStale);
  }
  // A plugin's settings saved in another tab (`journalSettingsSave`; the user, 2026-11-11: "Changing the setting does not make the
  // [Rescan] glow"): the Rescan of every open dialog reading them marked as `markRescans` marks one - its own plugin's, by the
  // prefix of its class, and each named in its `data-gttx-reads` (Stash-Box Sync's names the siblings whose settings it reads).
  var SETTINGS_TIP = '# Settings this listing reads were changed in another tab after it was read\nSo what it shows may be out of ' +
    'date. Press this to read it again.';
  var PREFIX_IDS = { gttxcore: 'GTTxCore', cfbe: 'CustomFieldsBulkEditor', enm: 'EntityNameMaintainer', fretc: 'FindEntitiesByTextContent',
    cpt2s: 'MergePerformerTagsToScenes', npt: 'NormalizeParentTags', ptp2re: 'PropagateTagsAndPerformers', sfm: 'SceneFilenameManager',
    svr: 'SceneVariants', tbc: 'TagBundleClipboard', dsp: 'DeSpicer', oc: 'OrphanCleanup', sbs: 'StashBoxSync', pat: 'PerformerAutoTag',
    thm: 'TagHarmonizer', gro: 'GroupOrganizer', ats: 'AlternateTitlesAndStudios', ann: 'Annotator', fid: 'FaceIdentifier', fdu: 'FindDuplicateUrls' };
  function markReaders(pid) {
    var all = document.querySelectorAll ? document.querySelectorAll('button') : [];
    Array.prototype.slice.call(all).forEach(function (b) {
      var m = /(^|\s)([a-z0-9]+)-(rescan|refresh)(\s|$)/.exec(String(b.className || ''));
      var reads = String((b.getAttribute && b.getAttribute('data-gttx-reads')) || '').split(/\s+/);
      if (m && (PREFIX_IDS[m[2]] === pid || reads.indexOf(pid) !== -1)) markStale(b, SETTINGS_TIP);
    });
  }
  // One button marked, or marked again after its owner retitled it: the tip goes back in front of
  // the title it has now. Exported, with `clearStale`, for a dialog that moves the mark between two
  // buttons - Find & Replace, whose Refresh is hidden while Search does the same thing. `tip`: why, the
  // other tab's change by default; a dialog's own reason where it marks its Rescan itself.
  function markStale(b, tip) {
    // Its title held empty while its plain tooltip shows (`plainTake`): the text held is its own.
    var own = (_plain && _plain.node === b ? _plain.text : b.title) || '', why = tip || STALE_TIP;
    if (hasClass(b, 'gttx-stale-rescan')) {
      if (own.indexOf(b._gttxStaleTip) === 0) {
        if (b._gttxStaleTip === why) return;
        own = b._gttxTitle;
      }
    } else {
      injectStyle();
      toggleClass(b, 'gttx-stale-rescan', true);
      b._gttxClear = b._gttxClear || function () { clearStale(b); };
      b.addEventListener('click', b._gttxClear);
    }
    b._gttxTitle = own;
    b._gttxStaleTip = why;
    // A laid-out title under a laid-out reason: its lead a heading, so it is not drawn as text.
    b.title = why + (own ? '\n\n' + (tipIsRich(why) && tipIsRich(own) ? '#' + own : own) : '');
  }
  function clearStale(b) {
    if (!hasClass(b, 'gttx-stale-rescan')) return;
    toggleClass(b, 'gttx-stale-rescan', false);
    // Its title held empty while its plain tooltip shows (`plainTake`), as `markStale` reads it: pressed under the pointer, the text held
    // is what comes back as the pointer leaves, so that is where its own words go.
    var held = _plain && _plain.node === b;
    if (String(held ? _plain.text : b.title).indexOf(b._gttxStaleTip || STALE_TIP) === 0) { if (held) _plain.text = b._gttxTitle; else b.title = b._gttxTitle; }
    b.removeEventListener('click', b._gttxClear);
  }
  function watchOtherTabs() {
    if (typeof window.BroadcastChannel !== 'function') return;
    try {
      var ch = new window.BroadcastChannel(JOURNAL_DB);
      ch.onmessage = function (ev) {
        var m = ev && ev.data;
        if (m && m.recorded && m.from !== PAGE_ID) { markRescans(); navFlash(); }
        if (m && m.settings && m.from !== PAGE_ID) markReaders(m.settings);
        // Settings naming a custom field, saved elsewhere: a name plugins here hold may have changed (`namesRead` says so across the page).
        if (m && m.from !== PAGE_ID && FIELD_NAMES.some(function (f) { return f.id === m.settings; })) { configChanged(); loadSettings(true); }
        if (m && m.written && m.from !== PAGE_ID) otherTabWrote(m.written);
      };
    } catch (e) { /* no channel: no mark */ }
  }

  // ── Undo History: the entity-types, and reading a field the way it is written ──
  //
  // A change is recorded, and undone, in the shape of the update input that makes it:
  // `tag_ids` as a sorted list of ids, `studio_id` as one id or null, a custom field by
  // its own name. So an undo is the same mutation with `before` in it, and "is it still
  // what we wrote" is one comparison of the current value, read in that same shape.
  //
  // Only the fields listed here are recorded. Anything else a save sends is left out
  // and the run says which, so nothing claims an undo it
  // cannot give. Each read selects only the fields the input named, and every one of
  // those exists on the entity under the same name, read off Stash's schema.
  var JOURNAL_TYPES = {
    scenes: { label: 'Scene', labels: 'Scenes', one: 'findScene', update: 'sceneUpdate',
      input: 'SceneUpdateInput', name: 'title', destroy: 'sceneDestroy', destroyInput: 'SceneDestroyInput',
      destroyArgs: { delete_file: false, delete_generated: false } },
    images: { label: 'Image', labels: 'Images', one: 'findImage', update: 'imageUpdate',
      input: 'ImageUpdateInput', name: 'title', destroy: 'imageDestroy', destroyInput: 'ImageDestroyInput',
      destroyArgs: { delete_file: false, delete_generated: false } },
    galleries: { label: 'Gallery', labels: 'Galleries', one: 'findGallery', update: 'galleryUpdate',
      input: 'GalleryUpdateInput', name: 'title', destroy: 'galleryDestroy', destroyInput: 'GalleryDestroyInput',
      destroyArgs: { delete_file: false, delete_generated: false }, destroyIds: true },
    performers: { label: 'Performer', labels: 'Performers', one: 'findPerformer', update: 'performerUpdate',
      input: 'PerformerUpdateInput', name: 'name', destroy: 'performerDestroy', destroyInput: 'PerformerDestroyInput' },
    studios: { label: 'Studio', labels: 'Studios', one: 'findStudio', update: 'studioUpdate',
      input: 'StudioUpdateInput', name: 'name', destroy: 'studioDestroy', destroyInput: 'StudioDestroyInput' },
    groups: { label: 'Group', labels: 'Groups', one: 'findGroup', update: 'groupUpdate',
      input: 'GroupUpdateInput', name: 'name', destroy: 'groupDestroy', destroyInput: 'GroupDestroyInput' },
    tags: { label: 'Tag', labels: 'Tags', one: 'findTag', update: 'tagUpdate',
      input: 'TagUpdateInput', name: 'name', destroy: 'tagDestroy', destroyInput: 'TagDestroyInput' },
    // A scene's marker: no `findSceneMarker(id)` - read by `findSceneMarkers(ids:)` (`many`), deleted
    // by a bare id (`destroyBare`), and with no page of its own to link to (`noPage`).
    markers: { label: 'Marker', labels: 'Markers', many: 'findSceneMarkers', list: 'scene_markers', update: 'sceneMarkerUpdate',
      input: 'SceneMarkerUpdateInput', name: 'title', destroy: 'sceneMarkerDestroy', destroyBare: true, noPage: true },
    // A file deleted in Stash's pages: recorded, never undone - it is gone from the disk. Read only to
    // name it and to see it gone, by `findFiles(ids:)`.
    files: { label: 'File', labels: 'Files', many: 'findFiles', list: 'files', name: 'basename', noPage: true },
    // A plugin's settings, by its id: read and written as the whole map `configurePlugin`
    // replaces (`journalRead`, `journalUndo`), each key a field `settings.<key>`.
    settings: { label: 'Plugin settings', labels: 'Plugin settings', name: 'id', settings: true },
  };

  var JOURNAL_RELATIONS = { tag_ids: 'tags', performer_ids: 'performers', gallery_ids: 'galleries',
    scene_ids: 'scenes', parent_ids: 'parents', child_ids: 'children' };
  var JOURNAL_SCALARS = ['title', 'code', 'details', 'director', 'date', 'rating100', 'organized',
    'name', 'disambiguation', 'gender', 'birthdate', 'death_date', 'country', 'ethnicity',
    'eye_color', 'hair_color', 'height_cm', 'weight', 'measurements', 'fake_tits',
    'penis_length', 'circumcised', 'career_length', 'tattoos', 'piercings', 'favorite',
    'ignore_auto_tag', 'description', 'sort_name', 'duration', 'photographer', 'urls',
    'alias_list', 'aliases', 'synopsis', 'career_start', 'career_end', 'o_counter', 'play_count',
    'resume_time', 'play_duration', 'seconds', 'end_seconds'];

  // The pictures an entity shows, by the update input's key: where Stash serves each, and the
  // key per type. Its bytes are what is recorded - a data URL, which the same key takes back -
  // and only with Record Pictures on (`c7bJournalPictures`) - from a plugin's pass too, only where it
  // hands the data URLs it read from Stash and says so (`pass.add`'s `{ pictures: true }`).
  var JOURNAL_PICTURES = { image: 'image_path', cover_image: 'paths { screenshot }', front_image: 'front_image_path',
    back_image: 'back_image_path' };
  var JOURNAL_PICTURE_OF = { scenes: ['cover_image'], tags: ['image'], studios: ['image'], performers: ['image'],
    groups: ['front_image', 'back_image'] };
  // Where a read put a picture's address: a scene's under `paths`, the rest by the selection's name.
  function picturePath(k, o) { return k === 'cover_image' ? (o.paths || {}).screenshot : o[JOURNAL_PICTURES[k]]; }
  var JOURNAL_HAND_ONLY = { stash_ids: true, containing_groups: true, sub_groups: true, cover: true };
  // Lists undone as what they added and took away, as a relation is (`journalDelta`), but written
  // back through mutations of their own (`journalSpecial`): a scene's O and play timestamps, and the
  // files a scene has - one moved to another scene is assigned back.
  var JOURNAL_DELTAS = { o_history: true, play_history: true, file_ids: true };
  // Fields written back by `journalSpecial` though not deltas: a gallery's chapters, and a scene's resume
  // point - `sceneUpdate` takes `resume_time` and ignores it (seen live), `sceneSaveActivity` sets it.
  var JOURNAL_OWN_WRITE = { chapters: true, resume_time: true };
  function ownWrite(f) { return hasOwn(JOURNAL_DELTAS, f) || hasOwn(JOURNAL_OWN_WRITE, f); }
  function isDelta(f) { return hasOwn(JOURNAL_RELATIONS, f) || hasOwn(JOURNAL_DELTAS, f); }

  function sortedIds(list) {
    return (list || []).map(function (x) { return String(x.id); }).sort();
  }
  function chapterOrder(a, b) {
    return (a.image_index - b.image_index) || (a.title < b.title ? -1 : a.title > b.title ? 1 : 0);
  }

  // `{ sel, read }` for an update input key: what to select, and the value read back in
  // the input's own shape. Null for a key that is not recorded. `type` matters only to a selection
  // that differs by type: an image's files are `visual_files`.
  function journalField(key, type) {
    // The primary file: the first of the entity's files, as Stash lists them.
    if (key === 'primary_file_id') {
      return { sel: type === 'images' ? 'pfiles: visual_files { ... on ImageFile { id } ... on VideoFile { id } }' : 'pfiles: files { id }',
        read: function (o) { return o.pfiles && o.pfiles[0] ? String(o.pfiles[0].id) : null; } };
    }
    if (key === 'file_ids') {
      return { sel: 'fids: files { id }', read: function (o) { return sortedIds(o.fids); } };
    }
    // A scene's O and play timestamps, sorted: one added or deleted is the change.
    if (key === 'o_history' || key === 'play_history') {
      return { sel: key, read: function (o) { return (o[key] || []).map(String).sort(); } };
    }
    // A gallery's chapters, without their ids: an undo makes a deleted one again under a new id.
    if (key === 'chapters') {
      return { sel: 'chapters { title image_index }', read: function (o) {
        return (o.chapters || []).map(function (c) { return { title: c.title, image_index: c.image_index }; }).sort(chapterOrder);
      } };
    }
    if (hasOwn(JOURNAL_RELATIONS, key)) {
      var rel = JOURNAL_RELATIONS[key];
      return { sel: rel + ' { id }', read: function (o) { return sortedIds(o[rel]); } };
    }
    if (key === 'studio_id') {
      return { sel: 'studio { id }', read: function (o) { return o.studio ? String(o.studio.id) : null; } };
    }
    if (key === 'parent_id') {
      return { sel: 'parent_studio { id }',
        read: function (o) { return o.parent_studio ? String(o.parent_studio.id) : null; } };
    }
    // A gallery's cover: the image Stash shows for it, chosen or not - Stash answers the chosen one,
    // else its fallback (cover.jpg, then the first image), and says nothing of which it is.
    if (key === 'cover') {
      return { sel: 'cover { id }', read: function (o) { return o.cover ? String(o.cover.id) : null; } };
    }
    // A marker's scene and primary tag, by id like a studio.
    if (key === 'scene_id' || key === 'primary_tag_id') {
      var one = key === 'scene_id' ? 'scene' : 'primary_tag';
      return { sel: one + ' { id }', read: function (o) { return o[one] ? String(o[one].id) : null; } };
    }
    // Stash-box ids, a whole list; sorted, since Stash keeps no order among them. Each one's `updated_at` - when the link
    // was made or last confirmed - is kept and written back as it was, as Stash's own Tagger does: one sent without it
    // is stamped now (`pkg/models/stash_ids.go:59-72`; the user, 2026-11-03). Never compared (`journalSameAt`).
    if (key === 'stash_ids') {
      return { sel: 'stash_ids { endpoint stash_id updated_at }', read: function (o) {
        return (o.stash_ids || []).map(function (x) {
          var out = { endpoint: x.endpoint, stash_id: x.stash_id };
          if (x.updated_at) out.updated_at = x.updated_at;
          return out;
        })
          .sort(function (a, b) { var x = a.endpoint + ' ' + a.stash_id, y = b.endpoint + ' ' + b.stash_id; return x < y ? -1 : x > y ? 1 : 0; });
      } };
    }
    // A group's containing groups and sub-groups, a whole list in Stash's order - a reorder is a
    // change - each with its description.
    if (key === 'containing_groups' || key === 'sub_groups') {
      return { sel: key + ' { group { id } description }', read: function (o) {
        return (o[key] || []).map(function (g) {
          return { group_id: String(g.group.id), description: g.description == null ? null : g.description };
        });
      } };
    }
    if (key === 'groups') {
      return { sel: 'groups { group { id } scene_index }', read: function (o) {
        return (o.groups || []).map(function (g) {
          return { group_id: String(g.group.id), scene_index: g.scene_index == null ? null : g.scene_index };
        }).sort(function (a, b) { return a.group_id < b.group_id ? -1 : a.group_id > b.group_id ? 1 : 0; });
      } };
    }
    // Filled in by `journalRead`, which reads the bytes once the address is known.
    if (hasOwn(JOURNAL_PICTURES, key)) {
      return { sel: JOURNAL_PICTURES[key], read: function (o) { return o[key] === undefined ? null : o[key]; } };
    }
    if (JOURNAL_SCALARS.indexOf(key) !== -1) {
      return { sel: key, read: function (o) {
        var v = o[key];
        return v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : (v === undefined ? null : v);
      } };
    }
    return null;
  }

  // One text for "the same value": lists of ids are already sorted, so JSON is enough.
  function journalSame(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  // As `journalSame`, for what `field` holds now against what an entry recorded: Stash hands aliases back
  // sorted, whatever order a save wrote them in.
  // A stash-id's time is left out: Identify confirming a link again moves it, and changes nothing an undo puts back.
  function journalSameAt(field, a, b) {
    var sorted = function (x) {
      if (field === 'stash_ids' && Array.isArray(x)) return x.map(function (e) { return { endpoint: e && e.endpoint, stash_id: e && e.stash_id }; });
      return (field === 'aliases' || field === 'alias_list') && Array.isArray(x) ? x.slice().sort() : x;
    };
    return journalSame(sorted(a), sorted(b));
  }

  // `fn` over `items`, at most `n` at a time; resolves to the results in order, and rejects with
  // the first failure, as Promise.all does.
  var JOURNAL_LANES = 4;
  function inLanes(items, n, fn) {
    var out = [], next = 0;
    function lane() {
      if (next >= items.length) return Promise.resolve();
      var i = next++;
      return Promise.resolve(fn(items[i], i)).then(function (r) { out[i] = r; return lane(); });
    }
    var lanes = [];
    for (var k = 0; k < Math.min(n, items.length); k++) lanes.push(lane());
    return Promise.all(lanes).then(function () { return out; });
  }

  // Reads each id's fields, fifty aliased lookups a request. `send` is the fetch to go
  // through - the one under every wrapper, for the capture, so a read is never mistaken
  // for a save by another plugin's wrapper. Resolves to { id: entity or null }.
  function journalRead(send, type, ids, fields, customFields, files) {
    var t = JOURNAL_TYPES[type];
    if (t.settings) {
      // The plugins asked by id, ᝯㄝₓ or not: the shared read names only ours, and a settings save of
      // any plugin is recorded.
      return gqlRequest('query GTTxJournalSettings($ids: [ID!]) { configuration { plugins(include: $ids) } }', { ids: ids }).then(function (d) {
        var all = ((d || {}).configuration || {}).plugins || {}, out = {};
        ids.forEach(function (id) { out[id] = { id: id, settings: all[id] || {} }; });
        return out;
      });
    }
    var sel = ['id', 'updated_at', t.name].concat(fields.map(function (k) { return journalField(k, type).sel; }));
    if (customFields) sel.push('custom_fields');
    // A file renamed is `files.<file id>`; an image's files are read under the same name.
    if (files) {
      sel.push(type === 'images' ? 'files: visual_files { ... on ImageFile { id basename } ... on VideoFile { id basename } }'
        : 'files { id basename }');
    }
    var out = {}, chunks = [];
    for (var i = 0; i < ids.length; i += 50) chunks.push(ids.slice(i, i + 50));
    // A few chunks at once: a bulk edit of thousands waits on them, before its save and after.
    return inLanes(chunks, JOURNAL_LANES, function (chunk) {
      return Promise.resolve().then(function () {
        var q = t.many ? 'query GTTxJournalRead { r: ' + t.many + '(ids: ' + JSON.stringify(chunk.map(String)) + ') { ' +
          t.list + ' { ' + sel.join(' ') + ' } } }' : 'query GTTxJournalRead { ' + chunk.map(function (id, n) {
          return 'e' + n + ': ' + t.one + '(id: ' + JSON.stringify(String(id)) + ') { ' + sel.join(' ') + ' }';
        }).join(' ') + ' }';
        var ask = function (query) {
          return send('/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: query, variables: {} }) }).then(function (r) { return r.json(); });
        };
        // `findSceneMarkers(ids:)` fails whole when one id is gone (`scene marker with id N not found`),
        // where `find<Type>(id:)` answers null - so a failed batch is asked again one id at a time, and
        // "not found" is that id gone. Seen live: a marker's delete, re-read to confirm, was a gap.
        var many = function () {
          return ask(q).then(function (json) {
            if (!json.errors || chunk.length === 0) return json;
            return Promise.all(chunk.map(function (id) {
              return ask(q.replace(/\(ids: \[[^\]]*\]\)/, '(ids: ' + JSON.stringify([String(id)]) + ')')).then(function (one) {
                if (!one.errors) return ((one.data || {}).r || {})[t.list] || [];
                // `findFiles(ids:)` says a gone file differently: "getting file by id N: sql: no rows" (seen live).
                if (one.errors.every(function (e) { return /not found|no rows/i.test(e.message); })) return [];
                throw new Error(one.errors.map(function (e) { return e.message; }).join('; '));
              });
            })).then(function (lists) { var r = {}; r[t.list] = [].concat.apply([], lists); return { data: { r: r } }; });
          });
        };
        return (t.many ? many() : ask(q))
          .then(function (json) {
            if (json.errors) throw new Error(json.errors.map(function (e) { return e.message; }).join('; '));
            var rows = t.many ? ((json.data || {}).r || {})[t.list] || [] : null;
            chunk.forEach(function (id, n) {
              out[String(id)] = rows ? rows.filter(function (r) { return String(r.id) === String(id); })[0] || null
                : (json.data || {})['e' + n] || null;
            });
          });
      });
    }).then(function () {
      var pics = fields.filter(function (k) { return hasOwn(JOURNAL_PICTURES, k); });
      if (!pics.length) return out;
      return inLanes(Object.keys(out), JOURNAL_LANES, function (id) {
        var o = out[id];
        return o && Promise.all(pics.map(function (k) {
          return journalPicture(send, picturePath(k, o))
            .then(function (d) { o[k] = d; });
        }));
      }).then(function () { return out; });
    });
  }

  // A picture's bytes as the data URL an update input takes back, or null for none. Stash marks a
  // tag's, studio's or performer's missing picture `default=true`, and serves a scene with no cover
  // its default one - told apart by comparing with that, read once a page. A read that fails
  // throws, so the save it was for is a gap, as any failed read makes one. Never from the browser's
  // cache: the address changes only with `updated_at`, in whole seconds, and Stash marks it immutable,
  // so two saves in one second read the first one's picture back - seen live, recording the old
  // picture as the new one.
  var _defaultCover = null;
  function journalPicture(send, url) {
    if (!url || /[?&]default=true(&|$)/.test(url)) return Promise.resolve(null);
    var get = function (u) {
      return send(u, { credentials: 'same-origin', cache: 'no-store' }).then(function (r) {
        if (!r || !r.ok) throw new Error('the picture could not be read (' + (r ? r.status : 'no answer') + ')');
        var type = ((r.headers && r.headers.get('Content-Type')) || 'image/jpeg').split(';')[0];
        return r.arrayBuffer().then(function (buf) { return 'data:' + type + ';base64,' + bytesBase64(new Uint8Array(buf)); });
      });
    };
    if (!/\/scene\/[^/?]+\/screenshot/.test(url)) return get(url);
    _defaultCover = _defaultCover || get(url + (url.indexOf('?') === -1 ? '?' : '&') + 'default=true')
      .then(null, function (e) { _defaultCover = null; throw e; });
    return Promise.all([get(url), _defaultCover]).then(function (both) { return both[0] === both[1] ? null : both[0]; });
  }

  function bytesBase64(b) {
    var s = '';
    for (var i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(s);
  }

  // The changes between two reads of one entity, over the fields an input named: one
  // entry a field whose value moved, and one a custom field added, changed or removed.
  function journalDiff(type, id, before, after, fields, customFields) {
    var entries = [];
    var name = (after && after[JOURNAL_TYPES[type].name]) || (before && before[JOURNAL_TYPES[type].name]) || '';
    var stamp = after ? after.updated_at : null;
    fields.forEach(function (k) {
      var f = journalField(k), b = before ? f.read(before) : null, a = after ? f.read(after) : null;
      // `journalSameAt`: a stash-id re-stamped alone (Stash's Tagger saving a scene) is no change (review 2026-11-03).
      if (!journalSameAt(k, b, a)) {
        entries.push({ type: type, id: id, name: name, field: k, before: b, after: a, updatedAt: stamp });
      }
    });
    if (customFields) {
      var bc = (before && before.custom_fields) || {}, ac = (after && after.custom_fields) || {};
      var keys = Object.keys(bc).concat(Object.keys(ac).filter(function (k) { return !hasOwn(bc, k); }));
      keys.forEach(function (k) {
        var had = hasOwn(bc, k), has = hasOwn(ac, k);
        if (had && has && journalSame(bc[k], ac[k])) return;
        entries.push({ type: type, id: id, name: name, field: 'custom_fields.' + k,
          before: had ? bc[k] : undefined, after: has ? ac[k] : undefined, updatedAt: stamp });
      });
    }
    return entries;
  }

  // **What a plugin hands the journal, from what it already keeps.** Every writing dialog
  // here keeps, per entity, the input it wrote and the input that puts it back, for its
  // own Undo. This turns that pair into entries - one a field, in the shape `journalField`
  // reads - so a plugin records with one call and no second model of its writes. A key
  // either input cannot state as a whole value (`{ ids, mode }`, an image) is left out;
  // `skipped` names them. A custom field is read off `partial` / `remove` / `full`, the
  // last being the whole map, where a key it lacks was absent.
  function journalFromInputs(type, id, name, forward, undo, updatedAt, pictures, stashIds) {
    var out = { entries: [], skipped: [] };
    forward = forward || {};
    undo = undo || {};
    var keys = Object.keys(forward).concat(Object.keys(undo).filter(function (k) { return !hasOwn(forward, k); }));
    var isList = function (v) { return Object.prototype.toString.call(v) === '[object Array]'; };
    var norm = function (k, v) {
      if (v === undefined) return undefined;
      if (hasOwn(JOURNAL_RELATIONS, k)) return isList(v) ? v.map(String).sort() : undefined;
      if (k === 'studio_id' || k === 'parent_id') return v == null || v === '' ? null : String(v);
      if (k === 'stash_ids') return isList(v) ? journalField('stash_ids').read({ stash_ids: v }) : undefined;
      if (k === 'groups') {
        return isList(v) ? v.map(function (g) {
          return { group_id: String(g.group_id), scene_index: g.scene_index == null ? null : g.scene_index };
        }).sort(function (a, b) { return a.group_id < b.group_id ? -1 : a.group_id > b.group_id ? 1 : 0; }) : undefined;
      }
      return v;
    };
    var cfSide = function (cf, k) {
      if (!cf) return undefined;
      if (cf.full && typeof cf.full === 'object') return hasOwn(cf.full, k) ? cf.full[k] : JOURNAL_ABSENT;
      if (cf.partial && hasOwn(cf.partial, k)) return cf.partial[k];
      if (cf.remove && cf.remove.indexOf(k) !== -1) return JOURNAL_ABSENT;
      return undefined;
    };
    keys.forEach(function (k) {
      if (k === 'id' || k === 'ids') return;
      if (k === 'custom_fields') {
        var f = forward.custom_fields || {}, u = undo.custom_fields || {}, names = [];
        [f.partial, u.partial, f.full, u.full].forEach(function (m) {
          if (m) Object.keys(m).forEach(function (n) { if (names.indexOf(n) === -1) names.push(n); });
        });
        [f.remove, u.remove].forEach(function (l) {
          (l || []).forEach(function (n) { if (names.indexOf(n) === -1) names.push(n); });
        });
        names.forEach(function (n) {
          var a = cfSide(f, n), b = cfSide(u, n);
          if (a === undefined || b === undefined || journalSame(a, b)) return;
          out.entries.push({ type: type, id: String(id), name: name, field: 'custom_fields.' + n,
            before: b === JOURNAL_ABSENT ? undefined : b, after: a === JOURNAL_ABSENT ? undefined : a,
            updatedAt: updatedAt || null });
        });
        return;
      }
      // A relation given as ids added or taken away - a bulk input's `{ ids, mode }` - is
      // that delta already, whatever the other side says.
      var fk = forward[k];
      if (hasOwn(JOURNAL_RELATIONS, k) && fk && !isList(fk) && isList(fk.ids) &&
          (fk.mode === 'ADD' || fk.mode === 'REMOVE')) {
        var ids = fk.ids.map(String).sort();
        out.entries.push({ type: type, id: String(id), name: name, field: k,
          before: fk.mode === 'ADD' ? [] : ids, after: fk.mode === 'ADD' ? ids : [], updatedAt: updatedAt || null });
        return;
      }
      // A picture in a plugin's input is an address or bytes it alone holds, not what Stash serves -
      // unless the plugin says it read both sides from Stash (`pictures`), as data URLs or null, which
      // is the shape a hand edit records; a group's sub-groups and containing groups, and stash-ids
      // but a list a plugin read from Stash (`stashIds`), are recorded from Stash's pages only - a plugin hands them in shapes of its own, and De-Spicer tells
      // its users they are not kept.
      var dataUrl = function (v) { return v === null || (typeof v === 'string' && /^data:[^,]*;base64,/.test(v)); };
      var pic = hasOwn(JOURNAL_PICTURES, k);
      var known = journalField(k) && (!hasOwn(JOURNAL_HAND_ONLY, k) || (k === 'stash_ids' && stashIds)) &&
        (!pic || (pictures && dataUrl(forward[k]) && dataUrl(undo[k])));
      var after = known ? norm(k, forward[k]) : undefined;
      var before = known ? norm(k, undo[k]) : undefined;
      if (after === undefined || before === undefined) {
        if (out.skipped.indexOf(k) === -1) out.skipped.push(k);
        return;
      }
      if (journalSameAt(k, after, before)) return;
      out.entries.push({ type: type, id: String(id), name: name, field: k, before: before, after: after,
        updatedAt: updatedAt || null, picture: pic || undefined });
    });
    return out;
  }

  // One pass of a plugin's dialog, recorded as it writes: `add(type, id, name, forward,
  // undo)` after each write that landed, `entries(list)` for ones already in the journal's
  // shape, and `finish()` once, which resolves to a sentence for the dialog's log - or ''.
  //
  // **Written in chunks as it goes, never held whole.** A library-wide pass is a million
  // entries; kept until the end they were a second copy of the plan in memory, and
  // gathered by copying the list at each batch they took minutes. So every
  // `JOURNAL_CHUNK` entries go to the store in one transaction, the run's head with them,
  // and a pass holds one chunk at a time. Past half the size limit it stops, drops what it
  // wrote, and says so: a run is recorded whole or not at all. Recording never fails the
  // pass: a failure is the sentence.
  //
  // **A dialog's own Undo is recorded from the history, not from memory.** `reverse(run,
  // type, id)` names an entity whose writes in an earlier pass - `pass.id` - this pass
  // put back; `finish` reads that pass's entries from the store, records them reversed,
  // and marks them undone there. `reverse(run, type, id, field)` names one field of it
  // alone, for an Undo that put back only part of what an entity had in that pass - the
  // rest stays done, and says so (`journal.reversesFields` tells a plugin it may). A field named
  // once reverses that field's newest entry not yet undone, named twice its two newest, and so on:
  // one call a write, so where a pass wrote a field twice and the Undo put back one, the other
  // stays done. So a plugin keeps nothing extra for it: keeping each
  // forward input on the dialog's Undo list cost hundreds of megabytes on a large pass.
  // `drain()` resolves once everything handed over so far is written, for a caller that
  // feeds a large pass in slices.
  var JOURNAL_CHUNK = 2000;
  function journalPass(run) {
    var buf = [], skipped = [], head = journalHead(run), n = 0, over = false, failed = null;
    var written = false, reversals = {}, marked = [];
    _openPasses[head.id] = true;
    head.open = true;
    var ready = loadSettings(false).then(null, function () { return null; });
    var chain = ready;
    var flush = function () {
      // Over the limit, or a chunk refused: nothing more is written, so nothing more is held (review 2026-11-02).
      if (over || failed) { buf = []; return chain; }
      if (!buf.length) return chain;
      var list = buf;
      buf = [];
      chain = chain.then(function () {
        if (over || failed) return null;
        var limits = journalLimits();
        if (run.libraryWide && !limits.imageRuns) list = list.filter(function (x) { return x.type !== 'images'; });
        // A plugin's picture, with Record Pictures off, is named in the run's note as not recorded.
        if (!truthy(settings().c7bJournalPictures)) {
          list = list.filter(function (x) {
            if (!x || !x.picture) return true;
            if (skipped.indexOf(x.field) === -1) skipped.push(x.field);
            return false;
          });
        }
        list = list.filter(function (x) { return x && x.type && x.id != null; });
        if (!list.length) return null;
        written = true;
        var rows = list.map(function (x) { return journalRow(head.id, head.at, n++, x); });
        rows.forEach(function (r) { head.bytes += r.bytes; });
        head.count += rows.length;
        if (head.bytes > limits.bytes / 2) { over = true; return null; }
        head.note = skipped.length ? 'not recorded: ' + skipped.join(', ') : '';
        head.end = Date.now();   // the last write: what a backup taken since holds, or does not
        return journalPut(head, rows);
      }).then(null, function (e) { failed = e; });
      return chain;
    };
    // A chunk is cut inside the loop, so one large hand-over - a dialog's Undo of a big pass - is
    // written as chunks too, not as one transaction.
    var push = function (list) {
      if (over || failed) return;
      for (var i = 0; i < list.length; i++) {
        buf.push(list[i]);
        if (buf.length >= JOURNAL_CHUNK) flush();
      }
    };
    // Each earlier pass named in `reverse`, read back, its entities' entries swapped and
    // handed over in chunks; the originals are marked undone by this run only once every chunk
    // of it is written, so a run that is then dropped leaves none marked by it.
    // ponytail: each earlier pass is read whole (`journalEntries`); a cursor in pages is the
    // upgrade if one pass's entries ever outgrow memory on their own.
    var reverseAll = function () {
      var runs = Object.keys(reversals), toMark = [];
      reversals = {};
      var swap = function (e) {
        return { type: e.type, id: e.eid, name: e.name, file: e.file, field: e.field, folder: e.folder,
          action: e.action === 'create' ? 'delete' : e.action,
          before: e.afterAbsent ? undefined : e.after, after: e.beforeAbsent ? undefined : e.before,
          undoes: e.id };
      };
      return runs.reduce(function (p, runId) {
        var keys = reversalsOf[runId];
        return p.then(function () {
          return journalEntries(runId).then(function (entries) {
            // Newest first, so each field's count takes its newest entries; kept in the run's order.
            var n = function (e) { return +e.id.slice(e.id.lastIndexOf(':') + 1); };
            var left = {}, take = {};
            entries.slice().sort(function (a, b) { return n(b) - n(a); }).forEach(function (e) {
              var w = keys[e.entity];
              if (!w || e.undone) return;
              if (w === true) { take[e.id] = true; return; }
              var f = String(e.field), k = e.entity + '\n' + f, vk = '\u0000value:' + f;
              // Named with the value its entry recorded: that entry, whichever is newest (review 2026-11-03).
              if (hasOwn(w, vk)) {
                var at = w[vk].indexOf(JSON.stringify(e.after));
                if (at === -1) at = w[vk].indexOf(JSON.stringify(e.before));
                if (at !== -1) { w[vk].splice(at, 1); take[e.id] = true; return; }
              }
              if (!hasOwn(w, f)) return;
              if (!hasOwn(left, k)) left[k] = w[f];
              if (left[k]-- > 0) take[e.id] = true;
            });
            var mine = entries.filter(function (e) { return take[e.id]; });
            for (var i = 0; i < mine.length; i += JOURNAL_CHUNK) push(mine.slice(i, i + JOURNAL_CHUNK).map(swap));
            if (mine.length) toMark.push(mine);
            return flush();
          });
        });
      }, Promise.resolve()).then(function () {
        if (over || failed) return null;
        return toMark.reduce(function (p, mine) {
          return p.then(function () { return journalMark(mine, head.id); })
            .then(function (cleared) { marked.push({ list: mine, cleared: cleared }); });
        }, Promise.resolve());
      });
    };
    var reversalsOf = {};
    return {
      id: head.id,
      // A bulk input names its entities in `ids`; each gets the same entries. `opts.pictures`: the
      // picture keys in both inputs are data URLs read from Stash (or null), recorded as a hand edit's
      // are, while Record Pictures is on. `opts.stashIds`: `stash_ids` in both is the list read from
      // Stash, `{ endpoint, stash_id }` each - recorded as a hand edit's is.
      add: function (type, id, name, forward, undo, opts) {
        var ids = forward && Object.prototype.toString.call(forward.ids) === '[object Array]'
          ? forward.ids : [id];
        for (var i = 0; i < ids.length; i++) {
          var r = journalFromInputs(type, ids[i], name, forward, undo, null, !!(opts && opts.pictures), !!(opts && opts.stashIds));
          // `opts.file`: `name` is the file an entity with no title goes by.
          if (opts && opts.file) r.entries.forEach(function (e) { e.file = true; });
          push(r.entries);
          for (var k = 0; k < r.skipped.length; k++) {
            if (skipped.indexOf(r.skipped[k]) === -1) skipped.push(r.skipped[k]);
          }
        }
      },
      entries: function (more) { push(more || []); },
      // `value`: the side the entry being undone recorded (its after, or its before), so that of two writes of one field the
      // one this undo reversed is marked - not the newest, which may be the one whose undo failed (review 2026-11-03).
      reverse: function (runId, type, id, field, value) {
        if (!runId) return;
        reversals[runId] = true;
        var of = reversalsOf[runId] = reversalsOf[runId] || {}, k = type + ':' + id;
        // The whole entity once named whole; otherwise the fields named so far, each with how often or with its values.
        if (field == null) of[k] = true;
        else if (of[k] !== true) {
          var fs = of[k] = of[k] || {}, fk = String(field);
          if (value !== undefined) (fs['\u0000value:' + fk] = fs['\u0000value:' + fk] || []).push(JSON.stringify(value));
          else fs[fk] = (fs[fk] || 0) + 1;
        }
      },
      drain: function () { return window.indexedDB ? flush() : Promise.resolve(); },
      // How many entries wait to be written: for the suites.
      buffered: function () { return buf.length; },
      finish: function () {
        // A browser with no IndexedDB has no history to add to, so there is nothing to say.
        if (!window.indexedDB) { buf = []; delete _openPasses[head.id]; return Promise.resolve(''); }
        // A pass not recorded whole is not recorded at all: the chunks it did write go.
        var drop = function (why) {
          delete _openPasses[head.id];
          return marked.reduce(function (p, m) { return p.then(function () { return journalUnmark(m.list, m.cleared); }); }, Promise.resolve())
            .then(function () { return journalDb(); }).then(function (db) { return journalDropRuns(db, [head.id]); })
            .then(null, function () {}).then(function () { return 'Not recorded in Undo History: ' + why; });
        };
        return flush().then(reverseAll).then(function () {
          delete _openPasses[head.id];
          if (failed) return drop((failed.message || String(failed)) + '.');
          if (over) {
            return drop('this pass is more than half its size limit. Its Undo here still works while this dialog is open.');
          }
          if (!written) return '';
          delete head.open;
          return journalPut(head, []).then(function () {
            journalChanged(true);
            journalProtect();
            return journalTrim();
          }).then(function () {
            return 'Recorded in Undo History: ' + plural(head.count, 'change') +
              (head.note ? ' (' + head.note + ')' : '') + '.';
          });
        }).then(null, function (e) {
          return drop((e && e.message ? e.message : String(e)) + '.');
        });
      },
    };
  }

  // ── Undo History: recording the edits Stash's own pages save ────────────────
  //
  // Stash's pages send every save through Apollo, which names the operation in the body;
  // no ᝯㄝₓ plugin does - they send `query` and `variables` alone and record their own
  // writes. So a request is Stash's own save exactly when its `operationName` is one of
  // these, and nothing else is looked at.
  var JOURNAL_OPS = {};
  [['Scene', 'scenes', 'Scenes'], ['Image', 'images', 'Images'], ['Gallery', 'galleries', 'Galleries'],
    ['Performer', 'performers', 'Performers'], ['Studio', 'studios', 'Studios'],
    ['Group', 'groups', 'Groups'], ['Tag', 'tags', 'Tags']].forEach(function (t) {
    JOURNAL_OPS[t[0] + 'Update'] = { type: t[1], mode: 'one' };
    JOURNAL_OPS['Bulk' + t[0] + 'Update'] = { type: t[1], mode: 'bulk' };
    JOURNAL_OPS[t[2] + 'Update'] = { type: t[1], mode: 'many' };
    JOURNAL_OPS[t[0] + 'Create'] = { type: t[1], mode: 'create', field: t[0].charAt(0).toLowerCase() + t[0].slice(1) + 'Create' };
    JOURNAL_OPS[t[0] + 'Destroy'] = { type: t[1], mode: 'destroy' };
    JOURNAL_OPS[t[2] + 'Destroy'] = { type: t[1], mode: 'destroy' };
  });
  JOURNAL_OPS.TagsMerge = { type: 'tags', mode: 'merge' };
  JOURNAL_OPS.SceneMerge = { type: 'scenes', mode: 'merge' };
  JOURNAL_OPS.PerformerMerge = { type: 'performers', mode: 'merge' };
  // A marker's create and edit spell their input out as variables (`flat`), as its delete does.
  JOURNAL_OPS.SceneMarkerCreate = { type: 'markers', mode: 'create', field: 'sceneMarkerCreate', flat: true };
  JOURNAL_OPS.SceneMarkerUpdate = { type: 'markers', mode: 'one', flat: true };
  JOURNAL_OPS.BulkSceneMarkerUpdate = { type: 'markers', mode: 'bulk' };
  JOURNAL_OPS.SceneMarkerDestroy = { type: 'markers', mode: 'destroy' };
  JOURNAL_OPS.SceneMarkersDestroy = { type: 'markers', mode: 'destroy' };
  // A group's sub-groups added, removed or reordered on its page: an edit of that group's
  // `sub_groups` (`mode: 'field'`), the group named by `idKey`.
  JOURNAL_OPS.AddGroupSubGroups = { type: 'groups', mode: 'field', idKey: 'containing_group_id', field: 'sub_groups' };
  JOURNAL_OPS.RemoveGroupSubGroups = { type: 'groups', mode: 'field', idKey: 'containing_group_id', field: 'sub_groups' };
  JOURNAL_OPS.ReorderSubGroups = { type: 'groups', mode: 'field', idKey: 'group_id', field: 'sub_groups' };
  // A gallery's cover chosen or reset on its page: an edit of its `cover`, spelled out as variables.
  JOURNAL_OPS.SetGalleryCover = { type: 'galleries', mode: 'field', idKey: 'gallery_id', field: 'cover', flat: true };
  JOURNAL_OPS.ResetGalleryCover = { type: 'galleries', mode: 'field', idKey: 'gallery_id', field: 'cover', flat: true };
  // Images put in a gallery or taken out of it: an edit of each image's galleries (`idsKey`).
  JOURNAL_OPS.AddGalleryImages = { type: 'images', mode: 'field', idsKey: 'image_ids', field: 'gallery_ids', flat: true,
    label: 'Images added to a gallery' };
  JOURNAL_OPS.RemoveGalleryImages = { type: 'images', mode: 'field', idsKey: 'image_ids', field: 'gallery_ids', flat: true,
    label: 'Images removed from a gallery' };
  // A gallery's chapters. A delete names only the chapter, so its gallery is the page's (`page`); one not
  // on it changes nothing there, and nothing is recorded.
  JOURNAL_OPS.GalleryChapterCreate = { type: 'galleries', mode: 'field', idKey: 'gallery_id', field: 'chapters', flat: true,
    label: 'Gallery chapter added' };
  JOURNAL_OPS.GalleryChapterUpdate = { type: 'galleries', mode: 'field', idKey: 'gallery_id', field: 'chapters', flat: true,
    label: 'Gallery chapter edited' };
  JOURNAL_OPS.GalleryChapterDestroy = { type: 'galleries', mode: 'field', page: 'galleries', field: 'chapters', flat: true,
    label: 'Gallery chapter deleted' };
  // A scene's O-counter and plays, by their timestamps, and its resume point and play time reset. Not
  // `SceneSaveActivity`: the player sends it every few seconds while a scene plays.
  ['SceneAddO', 'SceneDeleteO', 'SceneResetO'].forEach(function (op) {
    JOURNAL_OPS[op] = { type: 'scenes', mode: 'field', idKey: 'id', field: 'o_history', flat: true, label: 'O-counter changed' };
  });
  ['SceneAddPlay', 'SceneDeletePlay', 'SceneResetPlayCount'].forEach(function (op) {
    JOURNAL_OPS[op] = { type: 'scenes', mode: 'field', idKey: 'id', field: 'play_history', flat: true, label: 'Play history changed' };
  });
  // The player adds a play by itself once a scene has played a while: watching is no edit, so it
  // leaves Redo... as it was (`keepsShelf`).
  JOURNAL_OPS.SceneAddPlay.keepsShelf = true;
  JOURNAL_OPS.SceneResetActivity = { type: 'scenes', mode: 'field', idKey: 'id', flat: true, label: 'Resume point reset',
    field: function (v) { return [v.reset_resume && 'resume_time', v.reset_duration && 'play_duration'].filter(Boolean); } };
  // A file moved to another scene, recorded on the scene it left - the page's, where the dialog is.
  JOURNAL_OPS.SceneAssignFile = { type: 'scenes', mode: 'field', page: 'scenes', field: 'file_ids',
    label: 'File moved to another scene' };
  // A cover made from the video: a job, so the picture is read again once it ends (`job`).
  JOURNAL_OPS.SceneGenerateScreenshot = { type: 'scenes', mode: 'field', idKey: 'id', field: 'cover_image', flat: true,
    job: 'sceneGenerateScreenshot', label: 'Cover generated' };
  JOURNAL_OPS.DeleteFiles = { type: 'files', mode: 'destroy' };

  // The id in the page's address, for a save that names no entity of its own.
  function pageId(type) {
    var m = new RegExp('^/' + type + '/(\\d+)').exec((window.location && window.location.pathname) || '');
    return m ? [m[1]] : [];
  }

  // The saves in one request body, as { op, type, mode, inputs, ids, fields, customFields }.
  function journalSaves(init) {
    if (!init || typeof init.body !== 'string') return [];
    var parsed;
    try { parsed = JSON.parse(init.body); } catch (e) { return []; }
    var ops = Object.prototype.toString.call(parsed) === '[object Array]' ? parsed : [parsed];
    var out = [];
    ops.forEach(function (o) {
      var spec = o && o.operationName && hasOwn(JOURNAL_OPS, o.operationName) ? JOURNAL_OPS[o.operationName] : null;
      var input = spec && o.variables ? o.variables.input : null;
      // A delete names its ids as the input or, for the bulk ones, as bare variables; a
      // merge its sources and its destination either way.
      if (spec && (spec.mode === 'destroy' || spec.mode === 'merge')) {
        var v = (o.variables && (o.variables.input || o.variables)) || {};
        var gone = spec.mode === 'merge' ? [].concat(v.source || [])
          : v.ids ? [].concat(v.ids) : v.id != null ? [v.id] : [];
        if (!gone.length) return;
        // A performer merge can also set the destination's fields (`values`): read before and after, as an edit.
        var values = v.values && typeof v.values === 'object' && Object.keys(v.values).length ? journalInputFields([v.values]) : null;
        // A plugin's own delete names itself (`deleteRecorded`): recorded under its name, whatever Record Deletes says.
        var by = o.extensions && o.extensions.gttxBy && typeof o.extensions.gttxBy === 'object' ? o.extensions.gttxBy : null;
        out.push({ op: o.operationName, spec: spec, type: spec.type, ids: gone.map(String), fields: [],
          skipped: [], customFields: false, into: spec.mode === 'merge' ? String(v.destination) : null,
          // A scene merge's own choices - the sources' play and O history moved too - kept for its replay.
          flags: spec.mode === 'merge' && spec.type === 'scenes' ? { play_history: !!v.play_history, o_history: !!v.o_history } : null,
          filesGone: !!v.delete_file, values: values, by: by });
        return;
      }
      if (spec && spec.flat) input = o.variables || null;
      if (!input) return;
      if (spec.mode === 'field') {
        var fids = spec.idsKey ? [].concat(input[spec.idsKey] || []) : spec.page ? pageId(spec.page)
          : input[spec.idKey] != null ? [input[spec.idKey]] : [];
        var named = typeof spec.field === 'function' ? spec.field(input) : [spec.field];
        if (!fids.length || !named.length) return;
        out.push({ op: o.operationName, spec: spec, type: spec.type, ids: fids.map(String), fields: named,
          skipped: [], customFields: false });
        return;
      }
      var inputs = spec.mode === 'many' ? [].concat(input) : [input];
      var ids = spec.mode === 'bulk' ? (input.ids || []).map(String)
        : spec.mode === 'create' ? [] : inputs.map(function (x) { return String(x.id); });
      var f = journalInputFields(inputs);
      out.push({ op: o.operationName, spec: spec, type: spec.type, ids: ids, fields: f.fields,
        skipped: f.skipped, customFields: f.customFields });
    });
    return out;
  }

  // The fields some inputs set: those the journal reads, those it cannot, and the custom fields.
  function journalInputFields(inputs) {
    var fields = [], skipped = [], customFields = false;
    inputs.forEach(function (x) {
      Object.keys(x).forEach(function (k) {
        if (k === 'id' || k === 'ids') return;
        if (k === 'custom_fields') { customFields = true; return; }
        if (journalField(k)) { if (fields.indexOf(k) === -1) fields.push(k); }
        else if (skipped.indexOf(k) === -1) skipped.push(k);
      });
    });
    return { fields: fields, skipped: skipped, customFields: customFields };
  }

  // Record Pictures off: a picture the save sets is named in the run's note as not recorded,
  // as any field the journal does not read; on: a delete's snapshot reads the picture too.
  function journalPicturesOn(sv, on) {
    sv.pictures = on;
    if (on) return;
    [sv, sv.values].forEach(function (f) {
      if (!f) return;
      f.fields = f.fields.filter(function (k) {
        if (!hasOwn(JOURNAL_PICTURES, k)) return true;
        if (f.skipped.indexOf(k) === -1) f.skipped.push(k);
        return false;
      });
    });
  }

  function journalLabel(save) {
    var t = JOURNAL_TYPES[save.type];
    if (save.spec.label) return save.spec.label;
    if (save.spec.mode === 'create') return t.label + ' created';
    if (save.spec.mode === 'destroy') return (save.ids.length > 1 ? t.labels : t.label) + ' deleted';
    if (save.spec.mode === 'merge') return t.labels + ' merged';
    if (save.spec.mode === 'bulk') return t.labels + ' edited in bulk';
    return (save.ids.length > 1 ? t.labels : t.label) + ' edited';
  }

  // A plugin's settings saved - on Stash's settings page, or from a plugin's own dialog -
  // recorded key by key, where Record Settings Changes is on: the map as it was, read just
  // before, against the map the save sends, which is the whole of it. Not a seeded default
  // written on first load, not a plugin's own state - an operation named `…State`, such as De-Spicer's
  // salt and its record of the pseudonyms it wrote, which an undo would only corrupt - not an
  // undo's own write, which its run already records, and not a write a plugin records in its own
  // run (`…Journaled`: a plugin's rewrite of the settings that name what it renamed, undone with the renames).
  function journalSettingsSave(send, input, init, op) {
    var v = {};
    try { v = JSON.parse(init.body).variables || {}; } catch (e) { v = {}; }
    var pid = v.plugin_id || v.id, next = v.input;
    // ᝯㄝₓ plugins' alone: another author's settings may hold a key or a password, and the history
    // is kept in plain text and exported.
    var record = pid && GTTX_IDS.indexOf(pid) !== -1 && next && typeof next === 'object' &&
      !/mutation\s+\w*(Seed|State|GTTxUndo|Journaled)/.test(op);
    // Its own query, not the shared read: the save about to go out drops that anyway.
    var prior = !record ? Promise.resolve(null) : gqlRequest('query GTTxSettingsBefore($ids: [ID!]) { configuration { plugins(include: $ids) } }', { ids: [PLUGIN_ID, pid] }).then(function (d) {
      var all = ((d || {}).configuration || {}).plugins || {}, core = all[PLUGIN_ID] || {};
      var on = hasOwn(core, 'c9JournalSettings') ? truthy(core.c9JournalSettings) : DEFAULTS.c9JournalSettings;
      return on ? all[pid] || {} : null;
    }, function () { return null; });
    return prior.then(function (was) {
      var sent = send(input, init);
      sent.then(configChanged, configChanged);
      // Said to the other tabs whether or not it is recorded: a dialog open there may read these settings (`markReaders`).
      if (record) sent.then(function (resp) { if (resp && resp.ok !== false) tabsPost({ settings: pid }); }, function () {});
      if (was) {
        sent.then(function (resp) {
          if (!resp || resp.ok === false) return null;
          var copy = typeof resp.clone === 'function' ? resp.clone() : null;
          return (copy ? copy.json() : Promise.resolve({})).then(function (j) {
            if (j && j.errors && j.errors.length) return null;
            var keys = {}, entries = [];
            Object.keys(was).concat(Object.keys(next)).forEach(function (k) { keys[k] = true; });
            Object.keys(keys).sort().forEach(function (k) {
              var b = hasOwn(was, k) ? was[k] : undefined, a = hasOwn(next, k) ? next[k] : undefined;
              if (JSON.stringify(b) === JSON.stringify(a)) return;
              // De-Spicer's secret and records stay out, as Export Settings leaves them (`TRANSFER_SECRET`).
              if (isSecret(pid, k)) return;
              entries.push({ type: 'settings', id: pid, name: pid, field: 'settings.' + k, before: b, after: a });
            });
            return entries.length ? journalRecord({ source: 'hand', label: pid + ' settings changed' }, entries) : null;
          });
        }).then(null, function () { /* a settings save is never held back by its record */ });
      }
      return sent;
    });
  }

  // ── Animated GIF pictures: no change goes through unasked ────────────────
  //
  // The user, 2026-10-16: "Block any change of anim GIF, even in Performers, even manually." Every save
  // this page sends that changes a performer's or studio's picture - Stash's own forms and tagger, every
  // plugin, Undo History - is held while the entity's current picture is read; an animated GIF refuses it,
  // and so does a picture that cannot be read to tell (a GIF written over is gone; a refused save is
  // pressed again). Allow Changing an Animated GIF Image, Once (`GIF_KEY`) lets the next one through and is
  // turned off after it - or, held by a dialog (`gifHold`), lets every one through until the dialog closes.
  // Not covered: Stash's server tasks and a picture written inline in the query text.
  var GIF_KEY = 'a6bAllowGifChange';
  var GIF_SAVES = { performerUpdate: 'performers', studioUpdate: 'studios', performerMerge: 'performers' };
  var _gifSpent = false, _gifHolds = 0, _gifWrittenOff = false;
  // GIF blocks walked, every length bounded by the bytes there are: more than one image is animated.
  function isAnimatedGif(b) {
    if (!b || b.length < 13 || String.fromCharCode(b[0], b[1], b[2], b[3]) !== 'GIF8') return false;
    var i = 13, frames = 0;
    if (b[10] & 0x80) i += 3 * (1 << ((b[10] & 7) + 1));
    var subBlocks = function () { while (i < b.length && b[i] !== 0) i += b[i] + 1; i++; };
    while (i < b.length) {
      var c = b[i++];
      if (c === 0x21) { i++; subBlocks(); }
      else if (c === 0x2C) {
        if (++frames > 1) return true;
        var packed = b[i + 8];
        i += 9;
        if (packed & 0x80) i += 3 * (1 << ((packed & 7) + 1));
        i++;
        subBlocks();
      } else break;   // the trailer, or bytes that are no GIF block
    }
    return false;
  }
  function animatedGifAt(url) {
    // Never from the browser's cache: Stash marks the address immutable, and it moves only by the second.
    return fetch(url, { credentials: 'same-origin', cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.arrayBuffer();
    }).then(function (buf) { return isAnimatedGif(new Uint8Array(buf)); });
  }
  // `[{ type, id }]` of the pictures a save changes or deletes - a merge's sources go with it - or null.
  function gifSaveOf(init) {
    var body = null;
    try { body = init && typeof init.body === 'string' ? JSON.parse(init.body) : null; } catch (e) { body = null; }
    var m = body && typeof body.query === 'string' && /\b(performerUpdate|studioUpdate|performerMerge)\s*\(/.exec(body.query);
    var input = m && body.variables && body.variables.input;
    if (!input) return null;
    var merge = m[1] === 'performerMerge', values = merge ? input.values : input, out = [];
    if (values && hasOwn(values, 'image')) out.push(merge ? input.destination : input.id);
    if (merge) out = out.concat(input.source || []);
    out = out.filter(function (id) { return id != null; }).map(function (id) { return { type: GIF_SAVES[m[1]], id: String(id) }; });
    return out.length ? out : null;
  }
  // On - spent or not is for the caller to ask at once, so two saves waiting on one read cannot both pass.
  function gifAllowed() {
    return loadSettings(true).then(function (s) { return truthy(s[GIF_KEY]); });
  }
  function gifOff() {
    return writeOwnSettings((function () { var o = {}; o[GIF_KEY] = false; return o; }())).then(function (r) { _gifWrittenOff = true; return r; });
  }
  // Settings -> Plugins keeps the copy of Core's settings it opened with, and saves all of it when any one
  // changes: once this page turned the switch off, that copy would turn it on again. Kept off, unless the
  // user pressed the switch's own row since. ponytail: this page only - another tab's copy is not known.
  function gifCarry(init) {
    if (!_gifWrittenOff || !init || typeof init.body !== 'string') return init;
    try {
      var body = JSON.parse(init.body), v = body.variables || {};
      if ((v.plugin_id || v.id) !== PLUGIN_ID || !v.input || typeof v.input !== 'object' || !truthy(v.input[GIF_KEY])) return init;
      v.input[GIF_KEY] = false;
      var out = {};
      for (var k in init) if (hasOwn(init, k)) out[k] = init[k];
      out.body = JSON.stringify(body);
      return out;
    } catch (e) { return init; }
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('click', function (e) {
      var row = settingRow(PLUGIN_ID, GIF_KEY);
      for (var n = /** @type {Node} */ (row && e.target); n; n = n.parentNode) if (n === row) { _gifWrittenOff = false; return; }
    }, true);
  }
  // Settings -> Plugins saves the copy of a plugin's settings it opened with whenever one changes there
  // (`.docs/stash-reference.md`), which put back what a settings dialog on this page had saved since (review 2026-11-02).
  // So the map this page last wrote for each plugin is carried into such a save - Stash's own, `ConfigurePlugin` - but
  // for a key whose row the user pressed there since: that one is theirs. A key the copy holds and the map does not is
  // left as it is. shortcut: this page only - another tab's write is not known, as with `gifCarry`.
  var _pageWrote = {};
  function pageWrote(init) {
    try {
      var body = JSON.parse(init.body), v = body.variables || {}, pid = v.plugin_id || v.id, copy = {};
      if (!pid || !v.input || typeof v.input !== 'object' || body.operationName === 'ConfigurePlugin') return;
      for (var k in v.input) if (hasOwn(v.input, k)) copy[k] = v.input[k];
      _pageWrote[pid] = copy;
    } catch (e) { /* a body that is no JSON carries nothing */ }
  }
  function pageCarry(init) {
    if (!init || typeof init.body !== 'string') return init;
    try {
      var body = JSON.parse(init.body), v = body.variables || {}, wrote = _pageWrote[v.plugin_id || v.id];
      if (body.operationName !== 'ConfigurePlugin' || !wrote || !v.input || typeof v.input !== 'object') return init;
      for (var k in wrote) if (hasOwn(wrote, k)) v.input[k] = wrote[k];
      var out = {};
      for (var j in init) if (hasOwn(init, j)) out[j] = init[j];
      out.body = JSON.stringify(body);
      return out;
    } catch (e) { return init; }
  }
  // The key of a settings row pressed: its `plugin-<id>-<key>` element is the switch itself, or the row of a text setting.
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('click', function (e) {
      var id = '';
      for (var n = /** @type {any} */ (e.target); n && !id; n = n.parentNode) {
        if (n.id && /^plugin-/.test(n.id)) id = n.id;
        else if (hasClass(n, 'setting')) { var inner = n.querySelector && n.querySelector('[id^="plugin-"]'); id = inner ? inner.id : 'none'; }
      }
      Object.keys(_pageWrote).forEach(function (pid) { if (id.indexOf('plugin-' + pid + '-') === 0) delete _pageWrote[pid][id.slice(8 + pid.length)]; });
    }, true);
  }
  function gifSpend() {
    if (_gifHolds) return;
    _gifSpent = true;
    gifOff().then(function () { _gifSpent = false; }, function () { /* stays spent in this page */ });
  }
  // A dialog that offers such changes holds the setting while open; the last release turns it off.
  function gifHold() {
    var held = true;
    _gifHolds++;
    return function release() {
      if (!held) return Promise.resolve();
      held = false;
      _gifHolds--;
      if (_gifHolds) return Promise.resolve();
      return loadSettings(true).then(function (s) { return truthy(s[GIF_KEY]) ? gifOff() : null; }).then(null, function () { return null; });
    };
  }
  // The refusal Stash shows, or null to send the save: the first of the pictures `list` names to refuse it.
  // The setting on lets any refusal through.
  function gifRefusal(list) {
    return list.reduce(function (p, sv) { return p.then(function (why) { return why || gifRefusalOf(sv); }); }, Promise.resolve(null))
      .then(function (why) {
        if (!why) return null;
        return gifAllowed().then(function (ok) {
          if (!ok || (_gifSpent && !_gifHolds)) return why;
          gifSpend();
          return null;
        }, function () { return why; });
      });
  }
  function gifRefusalOf(sv) {
    var label = sv.type === 'performers' ? 'Performer' : 'Studio', one = sv.type === 'performers' ? 'findPerformer' : 'findStudio';
    return gqlRequest('query GTTxGifRead($id: ID!) { o: ' + one + '(id: $id) { id name image_path } }', { id: sv.id }).then(function (d) {
      var o = d && d.o;
      if (!o || !o.image_path || /[?&]default=true/.test(o.image_path)) return null;
      return animatedGifAt(o.image_path).then(function (anim) {
        return anim ? 'Not saved: ' + label + ' "' + o.name + '" [' + o.id + ']\'s image is an animated GIF, and ᝯㄝₓ Core blocks ' +
          'every change of one. Turn on Allow Changing an Animated GIF Image, Once in ᝯㄝₓ Core\'s settings to let the next ' +
          'change through. Nothing was written.' : null;
      });
    }).then(null, function (e) {
      return 'Not saved: the image of ' + label.toLowerCase() + ' [' + sv.id + '] could not be read to check whether it is an animated GIF (' +
        (e && e.message ? e.message : String(e)) + '), which ᝯㄝₓ Core blocks every change of. Turn on Allow Changing an ' +
        'Animated GIF Image, Once in its settings to let the next change through. Nothing was written.';
    });
  }

  function journalCapture(send, input, init) {
    // `any`: Stash's own named saves too - Apollo keeps this page right after one, and nothing tells the other tabs.
    var gif = gifSaveOf(init), wrote = writtenOf(init), any = wrote || writtenOf(init, true);
    var p = !gif ? journalCaptureSave(send, input, init) : gifRefusal(gif).then(function (refusal) {
      return refusal ? fakeOk({ errors: [{ message: refusal }], data: null }) : journalCaptureSave(send, input, init);
    });
    return any ? p.then(function (res) { if (wrote) { forgetWritten(wrote); tellWritten(wrote); } else tellWritten(any, true); tabsPost({ written: any }); return res; }) : p;
  }

  // ── Stash's page cache after a plugin's write ─────────────────────────────
  //
  // Stash keeps every entity it has shown in its Apollo cache and asks for none of them again while the page lives (its
  // `createClient.ts` sets no fetch policy; `useFindScene` reads the cache first): after a plugin's write, a page visited
  // earlier showed the old values and seeded its Edit form from them, so a Save put them back (seen live 2026-11-11 on 9998,
  // `t-core-cache-1111.js`). A write Apollo did not send - no operation name: Stash names its own, the plugins' `gqlRequest`
  // none - has the entities it names emptied in the cache once Stash has answered, every field but the id: a page showing one
  // asks for it again, and a later visit reads it fresh. Emptied, not evicted: an evicted entity drops out of a list on screen.
  // The entity of the page in view is left while its Edit form holds unsaved edits - what is typed there wins, as before - (the
  // user, 2026-11-11: "Go ahead on all 3").
  var CACHE_TYPES = {};
  [['scene', 'scenes', 'Scene'], ['image', 'images', 'Image'], ['gallery', 'galleries', 'Gallery'], ['performer', 'performers', 'Performer'],
    ['studio', 'studios', 'Studio'], ['group', 'groups', 'Group'], ['tag', 'tags', 'Tag'], ['sceneMarker', 'sceneMarkers', 'SceneMarker']].forEach(function (t) {
    var T = t[0].charAt(0).toUpperCase() + t[0].slice(1);
    [t[0] + 'Update', 'bulk' + T + 'Update', t[1] + 'Update', t[0] + 'Destroy', t[1] + 'Destroy', t[0] + 'Merge', t[1] + 'Merge']
      .forEach(function (f) { CACHE_TYPES[f] = t[2]; });
  });
  var PAGE_TYPES = { scenes: 'Scene', images: 'Image', galleries: 'Gallery', performers: 'Performer', studios: 'Studio', groups: 'Group', tags: 'Tag' };
  // `{ types, ids }` a plugin's mutation writes, or null: the types by its fields' names, the ids every `id`, `ids`, `source` or
  // `destination` in its variables or its text holds. More than it wrote is harmless - an entity asked for again. `named`: a
  // mutation Apollo sent - Stash's own save - as well.
  function writtenOf(init, named) {
    if (!init || typeof init.body !== 'string' || init.body.indexOf('mutation') === -1) return null;
    var o;
    try { o = JSON.parse(init.body); } catch (e) { return null; }
    if (!o || typeof o !== 'object' || (o.operationName && !named) || typeof o.query !== 'string' || !/^\s*mutation\b/.test(o.query)) return null;
    var types = [], ids = [], m, re = /\b(\w+)\s*\(/g;
    while ((m = re.exec(o.query))) if (hasOwn(CACHE_TYPES, m[1]) && types.indexOf(CACHE_TYPES[m[1]]) === -1) types.push(CACHE_TYPES[m[1]]);
    var add = function (v) { var x = String(v); if (/^\d+$/.test(x) && ids.indexOf(x) === -1) ids.push(x); };
    var walk = function (v, key) {
      if (v == null) return;
      if (typeof v === 'object') { Object.keys(v).forEach(function (k) { walk(v[k], Object.prototype.toString.call(v) === '[object Array]' ? key : k); }); return; }
      if (/^(id|ids|source|destination)$/.test(key)) add(v);
    };
    walk(o.variables, '');
    var lit = /\b(?:id|ids|source|destination)\s*:\s*(\[[^\]]*\]|"?\d+"?)/g;
    while ((m = lit.exec(o.query))) (m[1].match(/\d+/g) || []).forEach(add);
    return types.length && ids.length ? { types: types, ids: ids } : null;
  }
  // Told after a plugin's write once Stash has answered (`C.onWritten(fn)`, `fn({ types, ids })`, its return taking it off): a
  // plugin holding an entity's values of its own reads them again - Alternate Titles & Studios' list in an Edit tab after a
  // Synchronize wrote the scene (the user, 2026-11-13: "After a sync variant, the scene is not refreshed and a new alt-title did
  // not show up when going to the edit tab").
  // 'own': told of Stash's own save in this tab as well - a link added in an Edit form changes what Stash-Box Sync's button
  // stands on, and nothing else said so (the user, 2026-12-10: "does not show up until a refresh").
  var _writtenFns = [], _savedFns = [];
  function onWritten(fn, own) {
    _writtenFns.push(fn);
    if (own) _savedFns.push(fn);
    return function () { [_writtenFns, _savedFns].forEach(function (l) { var i = l.indexOf(fn); if (i !== -1) l.splice(i, 1); }); };
  }
  function tellWritten(w, own) {
    (own ? _savedFns : _writtenFns).slice().forEach(function (fn) {
      try { fn({ types: w.types.slice(), ids: w.ids.slice() }); } catch (e) { console.error('[gttxcore] a plugin told of a write:', e); }
    });
  }
  // True where it left the page's own entity for its form's unsaved edits.
  function forgetWritten(w) {
    var client = /** @type {any} */ (window).__APOLLO_CLIENT__, cache = client && client.cache;
    var page = /^\/(scenes|images|galleries|performers|studios|groups|tags)\/(\d+)(?:\/|$)/.exec((window.location && window.location.pathname) || '');
    // The form is looked at only for a write naming the page's own entity: a library-wide run tells of every write, and the look
    // reads the page each time.
    var mine = !!page && w.types.indexOf(PAGE_TYPES[page[1]]) !== -1 && w.ids.indexOf(page[2]) !== -1;
    var keep = mine && formUnsaved() ? PAGE_TYPES[page[1]] + ':' + page[2] : '';
    var held = !!keep;
    if (!cache || typeof cache.modify !== 'function') return held;
    try {
      w.types.forEach(function (t) {
        w.ids.forEach(function (id) {
          var key = cache.identify({ __typename: t, id: id });
          if (key && key !== keep) cache.modify({ id: key, fields: function (v, d) { return d.fieldName === 'id' || d.fieldName === '__typename' ? v : d.DELETE; } });
        });
      });
    } catch (e) {
      console.error('[gttxcore] emptying a written entity in Stash\'s page cache:', e);
    }
    return held;
  }
  // **Another tab's write, read again here** (the user, 2026-11-20: "So that would auto-refresh a page with no edits and warn if
  // pending edit? Sounds like a good idea"): the entities it names emptied in this page's cache and its plugins told, as after a
  // write of this page's own. The entity of the page in view is left while its Edit form holds unsaved edits - what is typed there
  // stays, and still wins on Save - with a notice and a marked Save saying so; it is read again once the form holds none (`heldTick`).
  // The message is another page's of this origin: only known types and whole numbers are taken from it.
  var FORM_STALE_TIP = '# Another tab of this Stash changed this page\'s entity after this form read it\n' +
    'The form holds unsaved edits, so it was not read again: **Save** writes its values - every field, the custom fields whole - over that change.\n' +
    'To read the change first, leave the form without saving, or reload the page.';
  var _heldStale = null;
  function otherTabWrote(w) {
    if (!w || !Array.isArray(w.types) || !Array.isArray(w.ids)) return;
    var known = Object.keys(PAGE_TYPES).map(function (k) { return PAGE_TYPES[k]; }).concat(['SceneMarker']);
    var clean = { types: w.types.filter(function (t) { return known.indexOf(t) !== -1; }),
      ids: w.ids.map(String).filter(function (x) { return /^\d+$/.test(x); }) };
    if (!clean.types.length || !clean.ids.length) return;
    var held = forgetWritten(clean);
    tellWritten(clean);
    if (!held) return;
    _heldStale = { path: window.location.pathname, w: clean };
    var save = editSaveButton(findEditContainer());
    if (save) markStale(save, FORM_STALE_TIP);
    notice(PLUGIN_NAME, 'Another tab of this Stash changed what this page shows. Its Edit form holds unsaved edits, so it was not read again: ' +
      'Save writes the form\'s values over that change. To read the change first, leave the form without saving, or reload the page.', 'warn');
  }
  // The entity left for a form's edits, read again once that form holds none - saved, or left for another page: its old values
  // would otherwise seed the form the next time it opens.
  function heldTick() {
    if (!_heldStale || (window.location.pathname === _heldStale.path && formUnsaved())) return;
    var w = _heldStale.w, form = findEditContainer(), save = form && editSaveButton(form);
    _heldStale = null;
    // The warning is over with the edits it was about, and Save's mark with it (seen live 2026-11-20: the edit taken back, Save stayed bold).
    if (save) clearStale(save);
    forgetWritten(w);
    tellWritten(w);
  }
  // Around one save: read what it will change, let it through, read again, record the
  // difference. A read that fails never holds the save back: it goes through and the
  // history shows a gap there instead.
  function journalCaptureSave(send, input, init) {
    // A settings write is no save of the library, but it is what makes the shared read of
    // every plugin's settings stale (`pluginConfig`).
    // The operation, not the body: a save whose text mentions it is still a save.
    var op = null;
    try { op = init && typeof init.body === 'string' ? JSON.parse(init.body).query : null; } catch (e) { op = null; }
    if (typeof op === 'string' && /\bconfigurePlugin\b/.test(op)) {
      configChanged();
      init = gifCarry(suiteCarry(pageCarry(init)));
      pageWrote(init);
      var sent = journalSettingsSave(send, input, init, op), vars = null;
      // A save of settings that name a custom field: once it has landed, the names as the map sent gives them - no read -
      // so a name changed on this page is told across it as one changed in another tab is (`namesRead`).
      try { vars = JSON.parse(init.body).variables || {}; } catch (e) { vars = null; }
      if (vars && _fieldNames && vars.input && FIELD_NAMES.some(function (f) { return f.id === vars.plugin_id; })) {
        Promise.resolve(sent).then(function () {
          var next = {}, k;
          for (k in _pluginsRaw) if (hasOwn(_pluginsRaw, k)) next[k] = _pluginsRaw[k];
          next[vars.plugin_id] = vars.input;
          namesRead(fieldNames(next));
        }, function () {});
      }
      return sent;
    }
    var saves = journalSaves(init);
    if (!saves.length) return send(input, init);
    var removal = saves.some(function (sv) { return sv.spec.mode === 'destroy' || sv.spec.mode === 'merge'; });
    var pictures = false;
    return loadSettings(false).then(function (s) {
      pictures = truthy(s.c7bJournalPictures);
      return removal && saves.some(function (sv) { return sv.by; }) ||
        truthy(removal ? s.c7JournalDeletes : s.c4JournalHandEdits);
    }, function () { return true; }).then(function (on) {
      if (!on) return send(input, init);
      saves.forEach(function (sv) { journalPicturesOn(sv, pictures); });
      if (removal) return journalCaptureRemoval(send, input, init, saves);
      // A save left with nothing to read - a cover generated with Record Pictures off - goes unread.
      saves = saves.filter(function (sv) { return sv.spec.mode === 'create' || sv.fields.length || sv.customFields; });
      if (!saves.length) return send(input, init);
      // Stash's upload link aborts its request once it has read the answer, which also
      // cuts off the copy a create's new id - or a job's - is read from, so those go without it.
      var sendInit = init;
      if (init.signal && saves.some(function (sv) { return sv.spec.mode === 'create' || sv.spec.job; })) {
        sendInit = {};
        for (var k in init) if (k !== 'signal') sendInit[k] = init[k];
      }
      return Promise.all(saves.map(function (sv) {
        return sv.ids.length ? journalRead(send, sv.type, sv.ids, sv.fields, sv.customFields) : {};
      })).then(function (befores) {
        var p = send(input, sendInit);
        p.then(function (resp) { journalAfterSave(send, saves, befores, resp); }, function () { journalAfterSave(send, saves, befores, null); });
        return p;
      }, function (e) {
        var p = send(input, init);
        p.then(function () { journalGap(saves, e); }, function () {});
        return p;
      });
    });
  }

  // Resolves once Stash's job `id` has ended - or is gone from its queue - so what it wrote can be read.
  // One still running after two minutes is a gap. Stash 0.31 answers a cover's job as "todo", not its id
  // (seen live; develop gives the id): then the save's fields are read until they change, for at most
  // `JOB_PICTURE_POLLS`. Unchanged by then is a gap: the job may still be queued, and its cover would
  // land unrecorded (a frame that makes the same picture is said so too).
  var JOB_POLL_MS = 500, JOB_POLLS = 240, JOB_PICTURE_POLLS = 60;
  function journalJobEnd(id, send, sv, before) {
    if (id == null || !/^\d+$/.test(String(id))) {
      var look = function (n) {
        return journalRead(send, sv.type, sv.ids, sv.fields, false).then(function (now) {
          var moved = sv.ids.some(function (x) {
            return sv.fields.some(function (f) { return !journalSame(journalField(f).read(before[x] || {}), journalField(f).read(now[x] || {})); });
          });
          if (moved) return null;
          if (n >= JOB_PICTURE_POLLS) throw new Error('the picture had not changed after 30 seconds - a job still queued would change it unrecorded');
          return new Promise(function (res) { window.setTimeout(res, JOB_POLL_MS); }).then(function () { return look(n + 1); });
        });
      };
      return look(0);
    }
    var poll = function (n) {
      return gqlRequest('query GTTxJobEnd($id: ID!) { findJob(input: { id: $id }) { status } }', { id: String(id) }).then(function (d) {
        var st = d && d.findJob && d.findJob.status;
        if (!st || /^(FINISHED|FAILED|CANCELLED)$/.test(st)) return null;
        if (n >= JOB_POLLS) throw new Error('the job had not ended after two minutes');
        return new Promise(function (res) { window.setTimeout(res, JOB_POLL_MS); }).then(function () { return poll(n + 1); });
      });
    };
    return poll(0);
  }

  function journalAfterSave(send, saves, befores, resp) {
    // A save whose answer was lost or refused may have landed all the same - a proxy's 504 after Stash wrote it, a
    // dropped link - so what moved is read whatever the answer (review 2026-11-02); a create's id, which only the
    // answer names, is then a gap.
    var answered = !!(resp && resp.ok);
    // A create names its new entity only in the answer, so that answer is read - a clone
    // of it, which leaves Stash's own read of the body untouched. The one body this
    // capture reads; every update is judged by reading the entity again instead.
    var created = answered && saves.some(function (sv) { return sv.spec.mode === 'create' || sv.spec.job; })
      ? resp.clone().json().then(function (j) { return j && !j.errors ? j.data || {} : null; })
      : Promise.resolve(null);
    created.then(function (data) {
      return Promise.all(saves.map(function (sv, i) {
        return sv.spec.job ? journalJobEnd(data && data[sv.spec.job], send, sv, befores[i]) : null;
      })).then(function () { return data; });
    }).then(function (data) {
      return Promise.all(saves.map(function (sv, i) {
        if (sv.spec.mode === 'create') {
          var made = data && data[sv.spec.field];
          if (!made || made.id == null) {
            if (!answered) journalGap([sv], new Error('its answer was lost, so what it may have made is not known'));
            return [];
          }
          return journalRead(send, sv.type, [String(made.id)], [], false).then(function (m) {
            var o = m[String(made.id)] || {};
            var row = { type: sv.type, id: String(made.id), name: o[JOURNAL_TYPES[sv.type].name] || '',
              action: 'create', updatedAt: o.updated_at || null };
            if (!hasOwn(JOURNAL_CREATE, sv.type)) return [row];
            return journalCreateSnap(sv.type, String(made.id), sv.pictures).then(function (snap) {
              if (snap) row.snapshot = snap;
              return [row];
            }, function () { return [row]; });
          });
        }
        return journalRead(send, sv.type, sv.ids, sv.fields, sv.customFields).then(function (afters) {
          var entries = [];
          sv.ids.forEach(function (id) {
            entries = entries.concat(journalDiff(sv.type, id, befores[i][id], afters[id], sv.fields, sv.customFields));
          });
          return entries;
        });
      })).then(function (lists) {
        saves.forEach(function (sv, i) {
          if (!lists[i].length) return;
          journalRecord({ source: 'hand', label: journalLabel(sv), keepsShelf: !!sv.spec.keepsShelf,
            note: sv.skipped.length ? 'not recorded: ' + sv.skipped.join(', ') : '' }, lists[i]).then(function (res) {
            if (res && res.tooLarge) journalGap([sv], JOURNAL_TOO_LARGE);
          }, function (e) { journalGap([sv], e); });
        });
      });
    }).then(null, function (e) { journalGap(saves, e); });
  }

  // A save that went through unrecorded still leaves a line, so the gap is visible.
  // Too many entities to name in the line: one '?' says so. A store that refuses even that -
  // full, or closed - leaves the console as the only trace.
  var JOURNAL_TOO_LARGE = new Error('too large to keep under the Size Limit');
  function errText(e) { return e && e.message ? e.message : String(e); }
  function journalGap(saves, e) {
    saves.forEach(function (sv) {
      var head = { source: 'hand', label: journalLabel(sv), note: 'not recorded: ' + errText(e) };
      var gap = function (ids) {
        return journalRecord(head, ids.map(function (id) { return { type: sv.type, id: id, action: 'gap' }; }));
      };
      gap(sv.ids.length ? sv.ids : ['?']).then(function (res) {
        if (res && res.tooLarge) return gap(['?']);
      }).then(null, function (err) {
        if (window.console && console.warn) console.warn('[gttxcore] Undo History could not record ' + journalLabel(sv) + ' (' + head.note + '): ' + errText(err));
      });
    });
  }

  // ── Undo History: deletes and merges ──────────────────────────────────────
  //
  // A delete takes the entity away, so what brings it back is read just before: every
  // field its create input takes - asked of the schema, so a field this Stash lacks is
  // not asked for - and the ids of everything carrying it. The undo creates it again,
  // under a new id, reattaches what still exists of those carriers, and maps the old id
  // to the new one for every older entry that names it (`remap` on the undo's run).
  //
  // A merge is a delete of each source plus what the destination gained: the undo puts
  // each source back and takes the destination off what carried only a source. Images
  // and galleries come back by rescanning their files, a scene deleted with its files
  // cannot come back, and a scene merge moves files between scenes - all three are
  // recorded, and the review says why they are not undone.
  var JOURNAL_CREATE = {
    tags: { type: 'Tag', input: 'TagCreateInput', create: 'tagCreate' },
    performers: { type: 'Performer', input: 'PerformerCreateInput', create: 'performerCreate' },
    studios: { type: 'Studio', input: 'StudioCreateInput', create: 'studioCreate' },
    groups: { type: 'Group', input: 'GroupCreateInput', create: 'groupCreate' },
    scenes: { type: 'Scene', input: 'SceneCreateInput', create: 'sceneCreate' },
    markers: { type: 'SceneMarker', input: 'SceneMarkerCreateInput', create: 'sceneMarkerCreate' },
  };
  // Where a create input's relation is read from, and how it is written back.
  var SNAP_RELS = {
    tag_ids: 'tags { id }', performer_ids: 'performers { id }', gallery_ids: 'galleries { id }',
    parent_ids: 'parents { id }', child_ids: 'children { id }', file_ids: 'files { id }',
    studio_id: 'studio { id }', parent_id: 'parent_studio { id }',
    groups: 'groups { group { id } scene_index }', stash_ids: 'stash_ids { endpoint stash_id updated_at }',
    containing_groups: 'containing_groups { group { id } description }',
    sub_groups: 'sub_groups { group { id } description }', custom_fields: 'custom_fields',
    scene_id: 'scene { id }', primary_tag_id: 'primary_tag { id }',
  };
  var SNAP_READ = {
    tag_ids: 'tags', performer_ids: 'performers', gallery_ids: 'galleries', parent_ids: 'parents',
    child_ids: 'children', file_ids: 'files',
  };
  // What carries an entity of each type: the list, its filter, and the field that names it.
  var JOURNAL_CARRIERS = {
    tags: [['scenes', 'findScenes', 'scene_filter', 'tags', 'tag_ids'], ['images', 'findImages', 'image_filter', 'tags', 'tag_ids'],
      ['galleries', 'findGalleries', 'gallery_filter', 'tags', 'tag_ids'], ['performers', 'findPerformers', 'performer_filter', 'tags', 'tag_ids'],
      ['groups', 'findGroups', 'group_filter', 'tags', 'tag_ids'], ['studios', 'findStudios', 'studio_filter', 'tags', 'tag_ids'],
      // Its children: Stash drops a deleted tag from their parents, and a merge moves them.
      ['tags', 'findTags', 'tag_filter', 'parents', 'parent_ids'],
      // Scene markers: a tag in a marker's tags, or its primary tag - which Stash refuses to delete,
      // so only a merge moves that one. Split by `journalCarriersOf` into the two fields.
      ['markers', 'findSceneMarkers', 'scene_marker_filter', 'tags', 'tag_ids']],
    performers: [['scenes', 'findScenes', 'scene_filter', 'performers', 'performer_ids'],
      ['images', 'findImages', 'image_filter', 'performers', 'performer_ids'],
      ['galleries', 'findGalleries', 'gallery_filter', 'performers', 'performer_ids']],
    studios: [['scenes', 'findScenes', 'scene_filter', 'studios', 'studio_id'], ['images', 'findImages', 'image_filter', 'studios', 'studio_id'],
      ['galleries', 'findGalleries', 'gallery_filter', 'studios', 'studio_id'], ['groups', 'findGroups', 'group_filter', 'studios', 'studio_id'],
      ['studios', 'findStudios', 'studio_filter', 'parents', 'parent_id']],
    groups: [['scenes', 'findScenes', 'scene_filter', 'groups', 'groups']],
  };
  var _snapFields = {};

  // **Whether this Stash's `type` has `field`** - a scene's `production_date`, which only a newer Stash has - asked of its schema
  // once a page per type, so a plugin names a newer field only where it exists: a field a Stash does not know has it refuse the
  // whole request. Resolves false where the schema cannot be read: the field is then not asked for.
  var _typeFields = {};
  function hasField(type, field) {
    if (!_typeFields[type]) {
      _typeFields[type] = gqlRequest('query GTTxTypeFields { __type(name: "' + type + '") { fields { name } } }', null).then(function (d) {
        var out = {};
        (((d || {}).__type || {}).fields || []).forEach(function (f) { out[f.name] = true; });
        return out;
      }, function () { delete _typeFields[type]; return {}; });
    }
    return _typeFields[type].then(function (names) { return !!names[field]; });
  }

  function unwrapKind(t) {
    while (t && (t.kind === 'NON_NULL' || t.kind === 'LIST') && t.ofType) t = t.ofType;
    return t ? t.kind : null;
  }

  // The selection that reads back everything the type's create input takes, from the
  // schema, once a page: { sel, fields }.
  function journalSnapFields(type) {
    var c = JOURNAL_CREATE[type];
    if (_snapFields[type]) return _snapFields[type];
    var shape = '{ name kind ofType { name kind ofType { name kind ofType { name kind } } } }';
    _snapFields[type] = gqlRequest('query GTTxSnapSchema { i: __type(name: "' + c.input + '") { inputFields { name type ' +
      shape + ' } } o: __type(name: "' + c.type + '") { fields { name type ' + shape + ' } } }', null).then(function (d) {
      var has = {};
      ((d.o || {}).fields || []).forEach(function (f) { has[f.name] = unwrapKind(f.type); });
      var sel = ['id'], fields = [];
      ((d.i || {}).inputFields || []).forEach(function (f) {
        if (hasOwn(SNAP_RELS, f.name)) {
          var root = SNAP_RELS[f.name].split(' ')[0];
          if (!hasOwn(has, root)) return;
          sel.push(SNAP_RELS[f.name]);
          fields.push(f.name);
        } else if (has[f.name] === 'SCALAR' || has[f.name] === 'ENUM') {
          sel.push(f.name);
          fields.push(f.name);
        }
      });
      return { sel: sel.join(' '), fields: fields };
    }, function (e) { delete _snapFields[type]; throw e; });
    return _snapFields[type];
  }

  function snapIds(list) { return (list || []).map(function (x) { return String(x.id); }); }

  // The create input a snapshot gives back.
  function journalSnapInput(fields, o) {
    var input = {};
    fields.forEach(function (f) {
      if (hasOwn(SNAP_READ, f)) { input[f] = snapIds(o[SNAP_READ[f]]); return; }
      if (f === 'studio_id') { if (o.studio) input.studio_id = String(o.studio.id); return; }
      if (f === 'parent_id') { if (o.parent_studio) input.parent_id = String(o.parent_studio.id); return; }
      if (f === 'scene_id') { if (o.scene) input.scene_id = String(o.scene.id); return; }
      if (f === 'primary_tag_id') { if (o.primary_tag) input.primary_tag_id = String(o.primary_tag.id); return; }
      if (f === 'groups') {
        input.groups = (o.groups || []).map(function (g) { return { group_id: String(g.group.id), scene_index: g.scene_index }; });
        return;
      }
      if (f === 'containing_groups' || f === 'sub_groups') {
        input[f] = (o[f] || []).map(function (g) { return { group_id: String(g.group.id), description: g.description }; });
        return;
      }
      if (o[f] !== undefined && o[f] !== null) input[f] = o[f];
    });
    Object.keys(JOURNAL_PICTURES).forEach(function (k) { if (typeof o[k] === 'string') input[k] = o[k]; });
    return input;
  }

  function journalCarriersOf(type, id) {
    var out = {};
    return (JOURNAL_CARRIERS[type] || []).reduce(function (p, c) {
      return p.then(function () {
        var list = c[0] === 'markers' ? JOURNAL_TYPES.markers.list
          : c[1].replace(/^find/, '').replace(/^./, function (x) { return x.toLowerCase(); });
        var crit = c[3] === 'performers' || c[3] === 'parents' ? '{ value: [' + JSON.stringify(id) + '], modifier: INCLUDES }'
          : '{ value: [' + JSON.stringify(id) + '], modifier: INCLUDES, depth: 0 }';
        var sel = c[4] === 'groups' ? 'id groups { group { id } scene_index }' : c[0] === 'markers' ? 'id primary_tag { id } tags { id }' : 'id';
        return gqlRequest('query GTTxCarriers { r: ' + c[1] + '(' + c[2] + ': { ' + c[3] + ': ' + crit + ' }, ' +
          'filter: { per_page: -1 }) { ' + list + ' { ' + sel + ' } } }', null).then(function (d) {
          var rows = ((d.r || {})[list]) || [];
          if (c[0] === 'markers') {
            var tagged = rows.filter(function (r) { return (r.tags || []).some(function (x) { return String(x.id) === String(id); }); });
            var primary = rows.filter(function (r) { return r.primary_tag && String(r.primary_tag.id) === String(id); });
            if (tagged.length) out['markers.tag_ids'] = tagged.map(function (r) { return String(r.id); });
            if (primary.length) out['markers.primary_tag_id'] = primary.map(function (r) { return String(r.id); });
            return;
          }
          if (!rows.length) return;
          out[c[0] + '.' + c[4]] = rows.map(function (r) {
            if (c[4] !== 'groups') return String(r.id);
            var g = (r.groups || []).filter(function (x) { return String(x.group.id) === String(id); })[0];
            return [String(r.id), g ? g.scene_index : null];
          });
        });
      });
    }, Promise.resolve()).then(function () { return out; });
  }

  // What a create set, read back whole as a delete's snapshot is - without the carriers, which a new
  // entity has none of - so Replay Selected can make it again (`journalReplayPlan`).
  function journalCreateSnap(type, id, pictures) {
    var t = JOURNAL_TYPES[type];
    return journalSnapFields(type).then(function (sf) {
      var pics = pictures ? JOURNAL_PICTURE_OF[type] || [] : [];
      var sel = sf.sel + ' ' + t.name + pics.map(function (k) { return ' ' + JOURNAL_PICTURES[k]; }).join('');
      return gqlRequest(t.many ? 'query GTTxSnapshot { r: ' + t.many + '(ids: [' + JSON.stringify(id) + ']) { ' + t.list + ' { ' + sel + ' } } }'
        : 'query GTTxSnapshot { o: ' + t.one + '(id: ' + JSON.stringify(id) + ') { ' + sel + ' } }', null).then(function (d) {
        var o = t.many ? (((d || {}).r || {})[t.list] || [])[0] : (d || {}).o;
        if (!o) return null;
        return Promise.all(pics.map(function (k) { return journalPicture(function (i, x) { return window.fetch(i, x); }, picturePath(k, o)); }))
          .then(function (data) {
            delete o.paths;
            pics.forEach(function (k, n) { delete o[JOURNAL_PICTURES[k]]; if (data[n]) o[k] = data[n]; });
            return { fields: sf.fields, o: o };
          });
      });
    });
  }

  // One entry a removed entity, with what brings it back.
  function journalSnapshot(save, id) {
    var t = JOURNAL_TYPES[save.type];
    var base = { type: save.type, id: id, action: save.spec.mode === 'merge' ? 'merge' : 'delete' };
    if (!hasOwn(JOURNAL_CREATE, save.type)) {
      return journalRead(function (i, o) { return window.fetch(i, o); }, save.type, [id], [], false).then(function (m) {
        base.name = ((m[id] || {})[t.name]) || '';
        base.lost = save.type === 'files' ? 'file' : save.type === 'scenes' ? 'scene' : save.filesGone ? 'files' : 'rescan';
        return base;
      });
    }
    return journalSnapFields(save.type).then(function (sf) {
      var pics = save.pictures ? JOURNAL_PICTURE_OF[save.type] || [] : [];
      // A scene's markers go with it, so they are read with it and made again on the new scene.
      var sel = sf.sel + ' ' + t.name + pics.map(function (k) { return ' ' + JOURNAL_PICTURES[k]; }).join('') +
        (save.type === 'scenes' ? ' scene_markers { title seconds end_seconds primary_tag { id } tags { id } }' : '');
      return gqlRequest(t.many ? 'query GTTxSnapshot { r: ' + t.many + '(ids: [' + JSON.stringify(id) + ']) { ' + t.list + ' { ' + sel + ' } } }'
        : 'query GTTxSnapshot { o: ' + t.one + '(id: ' + JSON.stringify(id) + ') { ' + sel + ' } }', null)
        .then(function (d) {
          var o = t.many ? (((d || {}).r || {})[t.list] || [])[0] : d.o;
          if (!o) return null;
          base.name = o[t.name] || '';
          base.snapshot = { fields: sf.fields, o: o };
          if (save.type === 'scenes' && (save.filesGone || save.spec.mode === 'merge')) {
            base.lost = save.spec.mode === 'merge' ? 'scene-merge' : 'files';
            return base;
          }
          if (o.scene_markers) {
            if (o.scene_markers.length) base.markers = o.scene_markers;
            delete o.scene_markers;
          }
          // The picture is kept under its input key, which `journalSnapInput` hands the create.
          return Promise.all(pics.map(function (k) {
            return journalPicture(function (i, x) { return window.fetch(i, x); }, picturePath(k, o));
          })).then(function (data) {
            delete o.paths;
            pics.forEach(function (k, n) { delete o[JOURNAL_PICTURES[k]]; if (data[n]) o[k] = data[n]; });
            return journalCarriersOf(save.type, id);
          }).then(function (cr) { base.carriers = cr; return base; });
        });
    });
  }

  function journalCaptureRemoval(send, input, init, saves) {
    return Promise.all(saves.map(function (sv) {
      // A few at once, and one that cannot be read is a gap of its own, the others still kept.
      var reads = [inLanes(sv.ids, JOURNAL_LANES, function (id) {
        return journalSnapshot(sv, id).then(null, function (e) {
          sv.readFailed = sv.readFailed || e;
          return { type: sv.type, id: id, action: 'gap' };
        });
      })];
      // A merge also notes what carried the destination, and its aliases, before.
      if (sv.into) {
        reads.push(journalCarriersOf(sv.type, sv.into).then(function (cr) {
          return gqlRequest('query GTTxMergeInto { o: ' + JOURNAL_TYPES[sv.type].one + '(id: ' + JSON.stringify(sv.into) + ') { ' +
            (sv.type === 'tags' ? 'aliases ' : '') + JOURNAL_TYPES[sv.type].name + ' } }', null).then(function (d) {
            return { into: sv.into, carriers: cr, aliases: d.o && d.o.aliases, name: d.o ? d.o[JOURNAL_TYPES[sv.type].name] : '',
              flags: sv.flags || undefined };
          });
        }));
        if (sv.values) reads.push(journalRead(send, sv.type, [sv.into], sv.values.fields, sv.values.customFields));
      }
      return Promise.all(reads);
    })).then(function (all) {
      var p = send(input, init);
      // Read again whatever the answer: a delete whose answer was lost may have landed, and only what is gone
      // is recorded (review 2026-11-02).
      var after = function () {
        saves.forEach(function (sv, i) {
          var list = all[i][0].filter(Boolean);
          var into = sv.into ? all[i][1] : null;
          // Recorded only once the entity is really gone: a refused delete leaves no line.
          var vals = sv.values, was = vals ? all[i][2] : null;
          journalRead(function (a, b) { return send(a, b); }, sv.type, sv.ids, [], false).then(function (now) {
            var gone = list.filter(function (e) { return !now[e.id]; });
            if (!gone.length) { byDone(sv, null); return; }
            if (into) gone.forEach(function (e) { if (e.action !== 'gap') e.merge = into; });
            if (!vals) return gone;
            // What the merge set on the destination, in the same run, so its Undo puts that back too.
            return journalRead(function (a, b) { return send(a, b); }, sv.type, [sv.into], vals.fields, vals.customFields).then(function (m) {
              return gone.concat(journalDiff(sv.type, sv.into, was[sv.into], m[sv.into], vals.fields, vals.customFields));
            });
          }).then(function (gone) {
            if (!gone) return;
            var gaps = gone.filter(function (e) { return e.action === 'gap'; }).length;
            var unread = vals && vals.skipped.length ? 'not recorded: ' + vals.skipped.join(', ') : '';
            var note = gaps ? 'not recorded for ' + plural(gaps, 'entity', 'entities') + ': ' + errText(sv.readFailed) : unread;
            return journalRecord(sv.by ? { plugin: String(sv.by.plugin || ''), label: String(sv.by.label || ''), note: note }
              : { source: 'hand', label: journalLabel(sv), note: note }, gone).then(function (res) {
              if (res && res.tooLarge) journalGap([sv], JOURNAL_TOO_LARGE);
              byDone(sv, res && res.run);
            });
          }).then(null, function (e) { journalGap([sv], e); byDone(sv, null); });
        });
      };
      p.then(after, after);
      return p;
    }, function (e) {
      var p = send(input, init);
      p.then(function () { journalGap(saves, e); }, function () {}).then(function () {
        saves.forEach(function (sv) { byDone(sv, null); });
      });
      return p;
    });
  }

  // ── Undo History: a plugin's own deletes ──────────────────────────────────
  //
  // A plugin deleting tags, performers, studios or groups sends Stash's own bulk delete through
  // `deleteRecorded`, which the fetch hook records exactly as a delete from Stash's page - every
  // entity read whole first, so its Undo makes it again - but under the plugin's name, named in
  // the request's `extensions` (`gttxBy`), which Stash ignores. Answers `{ sent, recorded }`:
  // the delete's answer, and the run's id once it is in the history (null where nothing was
  // recorded). `undoRun` is Undo History's Apply N Changes for that one run, for the plugin's own Undo.
  var DESTROY_MANY = { tags: 'Tags', performers: 'Performers', studios: 'Studios', groups: 'Groups' };
  var _byDone = {}, _bySeq = 0;
  function byDone(sv, run) {
    var k = sv && sv.by && sv.by.token;
    if (k && _byDone[k]) { _byDone[k](run || null); delete _byDone[k]; }
  }
  function deleteRecorded(type, ids, run) {
    var T = DESTROY_MANY[type], op = T + 'Destroy';
    return removeRecorded(op, 'mutation ' + op + '($ids: [ID!]!) { ' + T.charAt(0).toLowerCase() + T.slice(1) + 'Destroy(ids: $ids) }',
      { ids: ids.map(String) }, run);
  }
  // Any delete or merge Stash's pages send (`JOURNAL_OPS`), sent under `run`'s name and recorded as
  // theirs: Replay Selected's deletes and merges go this way, so each is undone as any other.
  function removeRecorded(op, query, variables, run) {
    var token = 'by' + (++_bySeq) + '-' + Date.now().toString(36);
    var recorded = new Promise(function (resolve) { _byDone[token] = resolve; });
    var sent = fetch('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operationName: op, query: query, variables: variables,
        extensions: { gttxBy: { plugin: run.plugin, label: run.label, token: token } } }),
    }).then(function (resp) { return resp.json(); }).then(function (json) {
      if (json.errors) throw new Error(json.errors.map(function (e) { return e.message; }).join('; '));
      return json.data;
    });
    // A delete that never reached the hook - no Undo History on this page - records nothing.
    sent.then(function () { if (!window.indexedDB) byDone({ by: { token: token } }, null); },
      function () { byDone({ by: { token: token } }, null); });
    return { sent: sent, recorded: recorded };
  }
  // **A plugin's own merge**, sent as Stash's page sends one and recorded the same way: the sources read whole first, so
  // Undo History puts them back and splits them off again. `input`: `{ source, destination, values }`. `{ sent, recorded }`.
  function mergeRecorded(type, input, run) {
    var mo = MERGE_OPS[type];
    return removeRecorded(mo.op, 'mutation ' + mo.op + '($input: ' + mo.input + '!) { ' + mo.field + '(input: $input) { id } }', { input: input }, run);
  }
  // **An entity read whole**, as the input that would make it again - every field this Stash's create takes, asked of its
  // schema - or null where it is gone: what a merge's plan compares. `pictures`: its picture as data too.
  function wholeInput(type, id, pictures) {
    return journalCreateSnap(type, String(id), pictures).then(function (s) { return s ? journalSnapInput(s.fields, s.o) : null; });
  }
  function undoRun(runId, line) {
    return journalEntries(runId).then(journalPlan).then(function (plan) {
      return journalUndo(plan, line || function () {}, {});
    });
  }

  // Old id to new, per type, off every undo that recreated something; followed through
  // a chain, so an entity deleted, put back, deleted and put back again resolves to now.
  // `pick(run)`: only the runs it answers true for - a replay follows its own runs' remaps alone.
  function journalRemaps(pick) {
    return journalRuns().then(function (runs) {
      var m = {};
      runs.slice().sort(function (a, b) { return a.at - b.at; }).forEach(function (r) {
        if (pick && !pick(r)) return;
        Object.keys(r.remap || {}).forEach(function (t) {
          m[t] = m[t] || {};
          Object.keys(r.remap[t]).forEach(function (old) { m[t][old] = { to: String(r.remap[t][old]), at: r.at }; });
        });
      });
      // `asOf`, an entry's time: a move made before it says nothing of it. After a database is put back an old id can be given out
      // again, and a change to that new entity is not about the one the old undo recreated.
      return function (type, id, asOf) {
        var seen = 0, cur = String(id), t = m[type] || {};
        while (hasOwn(t, cur) && !(asOf > t[cur].at) && seen++ < 50) cur = t[cur].to;
        return cur;
      };
    }, function () { return function (type, id) { return String(id); }; });
  }

  var LOST_REASON = {
    rescan: 'an image or gallery comes back by rescanning its files',
    files: 'its files were deleted with it',
    scene: 'this Stash cannot create a scene from here',
    'scene-merge': 'a scene merge moved its files, and is not undone here',
    file: 'a deleted file is gone from the disk',
  };

  // Puts a removed entity back: create, reattach, and for a merge take the destination
  // off what only a source carried. Resolves to the new id.
  function journalRecreate(w) {
    var e = w.entries[0], c = JOURNAL_CREATE[e.type], snap = e.snapshot;
    var into = e.merge;
    // The destination gives back only the names the merge gave it - the source's name and
    // aliases - and keeps any alias added to it since. Stash compares names without case.
    var lc = function (x) { return String(x).toLowerCase(); };
    // What the destination held, for a put-back Stash then refuses: its aliases go back as the merge left them
    // (review 2026-11-02: they were lost with no trace).
    var nowAliases = null;
    var first = into && into.aliases && e.type === 'tags'
      ? gqlRequest('query GTTxMergeInto { o: findTag(id: ' + JSON.stringify(String(w.intoId)) + ') { aliases name } }', null)
        .then(function (d) {
          var now = ((d || {}).o || {}).aliases || into.aliases;
          var had = into.aliases.map(lc), o = (snap && snap.o) || {};
          var gave = [o.name].concat(o.aliases || []).filter(Boolean).map(lc);
          var keep = now.filter(function (x) { return had.indexOf(lc(x)) !== -1 || gave.indexOf(lc(x)) === -1; });
          nowAliases = now;
          return gqlRequest('mutation GTTxUndoAliases($input: TagUpdateInput!) { tagUpdate(input: $input) { id } }',
            { input: { id: w.intoId, aliases: keep } });
        }).then(null, function () { if (w.miss) w.miss('aliases'); })
      : Promise.resolve();
    return first.then(function () {
      var input = journalSnapInput(snap.fields, snap.o);
      if (w.remap) Object.keys(input).forEach(function (k) {
        if (k === 'tag_ids' || k === 'parent_ids' || k === 'child_ids') input[k] = input[k].map(function (x) { return w.remap('tags', x); });
        if (k === 'performer_ids') input[k] = input[k].map(function (x) { return w.remap('performers', x); });
        if (k === 'studio_id' || k === 'parent_id') input[k] = w.remap('studios', input[k]);
        if (k === 'primary_tag_id') input[k] = w.remap('tags', input[k]);
        if (k === 'scene_id') input[k] = w.remap('scenes', input[k]);
      });
      return gqlRequest('mutation GTTxUndoCreate($input: ' + c.input + '!) { ' + c.create + '(input: $input) { id } }', { input: input })
        .then(null, function (err) { return (nowAliases ? journalAliasesBack(w, nowAliases) : Promise.resolve()).then(function () { throw err; }); });
    }).then(function (d) {
      var made = String(((d || {})[c.create] || {}).id);
      return journalMarkersBack(w, made).then(function () { return journalCarry(w, made); }).then(function () { return made; });
    });
  }

  // The merge's destination given back the aliases it had before a put-back Stash refused.
  function journalAliasesBack(w, aliases) {
    return gqlRequest('mutation GTTxUndoAliases($input: TagUpdateInput!) { tagUpdate(input: $input) { id } }',
      { input: { id: w.intoId, aliases: aliases } }).then(null, function () { if (w.miss) w.miss('aliases'); });
  }

  // A gallery's cover put back to `want` (an image id, or null for none chosen). Stash does not say
  // whether a cover was chosen or is its fallback, so the cover is reset first: if the fallback is
  // the one wanted - or none was - that is the gallery as it was, nothing chosen; otherwise the image
  // is chosen. What the gallery shows is always what it showed.
  function journalCover(gallery, want) {
    var gid = JSON.stringify(String(gallery));
    return gqlRequest('mutation GTTxUndoCoverReset { resetGalleryCover(input: { gallery_id: ' + gid + ' }) }', null).then(function () {
      if (want == null) return null;
      return gqlRequest('query GTTxUndoCoverRead { o: findGallery(id: ' + gid + ') { cover { id } } }', null).then(function (d) {
        var now = d && d.o && d.o.cover ? String(d.o.cover.id) : null;
        if (now === String(want)) return null;
        return gqlRequest('mutation GTTxUndoCoverSet { setGalleryCover(input: { gallery_id: ' + gid + ', cover_image_id: ' +
          JSON.stringify(String(want)) + ' }) }', null);
      });
    });
  }

  // `a` less `b`, each item taken once per match: a timestamp or chapter may appear twice.
  function multisetLess(a, b) {
    var left = b.map(function (x) { return JSON.stringify(x); });
    return a.filter(function (x) {
      var i = left.indexOf(JSON.stringify(x));
      if (i === -1) return true;
      left.splice(i, 1);
      return false;
    });
  }

  // A field with no update input of its own, put back to `w.want` from what it holds now: a scene's O
  // or play timestamps added or deleted - an empty list is never sent, which Stash reads as "the
  // latest" - its files assigned back, or a gallery's chapters made and deleted to match.
  var JOURNAL_HISTORY_OPS = { o_history: ['sceneAddO', 'sceneDeleteO'], play_history: ['sceneAddPlay', 'sceneDeletePlay'] };
  function journalSpecial(w) {
    var id = JSON.stringify(String(w.id)), f = w.special;
    if (f === 'resume_time') {
      return gqlRequest('mutation GTTxUndoResume($id: ID!, $t: Float) { sceneSaveActivity(id: $id, resume_time: $t) }',
        { id: String(w.id), t: w.want == null ? 0 : w.want });
    }
    if (f === 'chapters') {
      return gqlRequest('query GTTxUndoChapters { o: findGallery(id: ' + id + ') { chapters { id title image_index } } }', null).then(function (d) {
        var now = ((d && d.o) || {}).chapters || [];
        var bare = function (c) { return { title: c.title, image_index: c.image_index }; };
        var extra = multisetLess(now.map(bare), w.want), missing = multisetLess(w.want, now.map(bare));
        // Each extra one its own chapter: two alike take two ids, never the first one twice.
        var taken = {};
        var gone = extra.map(function (c) {
          var hit = now.filter(function (x) { return x.title === c.title && x.image_index === c.image_index && !taken[x.id]; })[0];
          taken[hit.id] = true;
          return hit.id;
        });
        return gone.reduce(function (p, cid) {
          return p.then(function () { return gqlRequest('mutation GTTxUndoChapterDelete($id: ID!) { galleryChapterDestroy(id: $id) }', { id: cid }); });
        }, Promise.resolve()).then(function () {
          return missing.reduce(function (p, c) {
            return p.then(function () {
              return gqlRequest('mutation GTTxUndoChapterCreate($input: GalleryChapterCreateInput!) { galleryChapterCreate(input: $input) { id } }',
                { input: { gallery_id: String(w.id), title: c.title, image_index: c.image_index } });
            });
          }, Promise.resolve());
        });
      });
    }
    return journalRead(function (i, o) { return window.fetch(i, o); }, w.type, [w.id], [f], false).then(function (m) {
      if (!m[w.id]) throw new Error('it no longer exists');
      var now = journalField(f).read(m[w.id]);
      var add = multisetLess(w.want, now), del = multisetLess(now, w.want);
      if (f === 'file_ids') {
        // Never counted as written when it could not be (the plan refuses it first).
        if (del.length) throw new Error('a file comes off a scene only by moving it to another, in Stash');
        return add.reduce(function (p, fid) {
          return p.then(function () {
            return gqlRequest('mutation GTTxUndoAssign($input: AssignSceneFileInput!) { sceneAssignFile(input: $input) }',
              { input: { scene_id: String(w.id), file_id: fid } });
          });
        }, Promise.resolve());
      }
      var ops = JOURNAL_HISTORY_OPS[f];
      var q = function (op, times) {
        return gqlRequest('mutation GTTxUndoHistory($id: ID!, $times: [Timestamp!]) { ' + op + '(id: $id, times: $times) { count } }',
          { id: String(w.id), times: times });
      };
      return (del.length ? q(ops[1], del) : Promise.resolve()).then(function () { return add.length ? q(ops[0], add) : null; });
    });
  }

  // A deleted scene's markers made again on the scene put back, one at a time, their tags through
  // the remap; one Stash refuses - its primary tag deleted since - is counted, not a failure.
  function journalMarkersBack(w, scene) {
    var tag = function (x) { return w.remap ? w.remap('tags', String(x)) : String(x); };
    return (w.entries[0].markers || []).reduce(function (p, m) {
      return p.then(function () {
        return gqlRequest('mutation GTTxUndoMarker($input: SceneMarkerCreateInput!) { sceneMarkerCreate(input: $input) { id } }',
          { input: { title: m.title, seconds: m.seconds, end_seconds: m.end_seconds, scene_id: scene,
            primary_tag_id: tag(m.primary_tag.id), tag_ids: (m.tags || []).map(function (x) { return tag(x.id); }) } })
          .then(null, function () { if (w.miss) w.miss('sceneMarkers'); });
      });
    }, Promise.resolve());
  }

  // The recreated entity put back on what carried it, and for a merge the destination taken
  // off what only the source carried.
  function journalCarry(w, made) {
    var e = w.entries[0], into = e.merge;
    var before = into ? into.carriers || {} : {};
    return Object.keys(e.carriers || {}).reduce(function (p, key) {
      return p.then(function () {
        var parts = key.split('.'), ct = parts[0], field = parts[1];
        var ids = e.carriers[key].map(function (x) { return x; });
        return journalReattach(ct, field, ids, made, e.type, w.remap, w.renew, w.miss).then(function () {
          if (!into || field === 'groups') return;
          // Both sides through the same remap: a carrier recreated earlier in this undo is
          // compared under its new id, or the destination was taken off what had it all along.
          var had = (before[key] || []).map(function (x) { return w.remap(ct, String(x)); });
          var only = ids.map(function (x) { return w.remap(ct, String(x)); }).filter(function (x) { return had.indexOf(x) === -1; });
          return journalDetach(ct, field, only, w.intoId, w.renew, w.miss);
        });
      });
    }, Promise.resolve());
  }

  var BULK = { scenes: ['bulkSceneUpdate', 'BulkSceneUpdateInput'], images: ['bulkImageUpdate', 'BulkImageUpdateInput'],
    galleries: ['bulkGalleryUpdate', 'BulkGalleryUpdateInput'], performers: ['bulkPerformerUpdate', 'BulkPerformerUpdateInput'],
    groups: ['bulkGroupUpdate', 'BulkGroupUpdateInput'], tags: ['bulkTagUpdate', 'BulkTagUpdateInput'],
    markers: ['bulkSceneMarkerUpdate', 'BulkSceneMarkerUpdateInput'] };

  // `renew` is the undo's lease, renewed before each chunk.
  function journalChunks(ids, fn, renew) {
    var chunks = [];
    for (var i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
    return chunks.reduce(function (p, ch) {
      return p.then(function () { if (renew) renew(); return fn(ch); });
    }, Promise.resolve());
  }

  // `miss(ct)`, counting into `into` by carrier type.
  function journalCounter(into) {
    return function (ct) { into[ct] = (into[ct] || 0) + 1; };
  }

  // A write to one carrier that failed: `miss(ct)` hears it only while the carrier still exists -
  // one deleted since has nothing to put back on, which is not a failure. A read that fails too
  // counts, since nothing then says it is gone.
  function journalMissed(ct, id, miss) {
    if (!miss) return Promise.resolve();
    return journalRead(function (i, o) { return window.fetch(i, o); }, ct, [id], [], false)
      .then(function (m) { if (m[id]) miss(ct); }, function () { miss(ct); });
  }

  // A bulk write over a chunk of carriers; when it fails - one carrier deleted since fails the
  // whole request - the chunk goes again one by one, each failure checked by `journalMissed`.
  function journalBulk(ct, field, value, ids, renew, miss) {
    var b = BULK[ct];
    var q = 'mutation GTTxUndoBulk($input: ' + b[1] + '!) { ' + b[0] + '(input: $input) { id } }';
    return journalChunks(ids, function (ch) {
      var input = { ids: ch };
      input[field] = value;
      return gqlRequest(q, { input: input }).then(null, function () {
        return ch.reduce(function (p, id) {
          return p.then(function () {
            var solo = { ids: [id] };
            solo[field] = value;
            return gqlRequest(q, { input: solo }).then(null, function () { return journalMissed(ct, id, miss); });
          });
        }, Promise.resolve());
      });
    }, renew);
  }

  // Each carrier still there gets the recreated entity back. A relation list goes back in
  // bulk; a studio's tags, a studio's parent and a scene's place in a group are one update
  // each, since those carry more than an id.
  function journalReattach(ct, field, list, made, type, remap, renew, miss) {
    var ids = list.map(function (x) { return remap(ct, String(Array.isArray(x) ? x[0] : x)); });
    var one = function (id, input) {
      if (renew) renew();
      input.id = id;
      return gqlRequest('mutation GTTxUndoAttach($input: ' + JOURNAL_TYPES[ct].input + '!) { ' + JOURNAL_TYPES[ct].update +
        '(input: $input) { id } }', { input: input }).then(null, function () { return journalMissed(ct, id, miss); });
    };
    if (field === 'groups') {
      return list.reduce(function (p, x, k) {
        return p.then(function () {
          return journalRead(function (i, o) { return window.fetch(i, o); }, 'scenes', [ids[k]], ['groups'], false).then(function (m) {
            if (!m[ids[k]]) return;
            var g = journalField('groups').read(m[ids[k]]).concat([{ group_id: made, scene_index: x[1] }]);
            return one(ids[k], { groups: g });
          });
        });
      }, Promise.resolve());
    }
    if (ct === 'studios') {
      return ids.reduce(function (p, id) {
        return p.then(function () {
          if (field === 'parent_id') return one(id, { parent_id: made });
          return journalRead(function (i, o) { return window.fetch(i, o); }, 'studios', [id], ['tag_ids'], false).then(function (m) {
            if (m[id]) return one(id, { tag_ids: journalField('tag_ids').read(m[id]).concat([made]) });
          });
        });
      }, Promise.resolve());
    }
    return journalBulk(ct, field, field === 'studio_id' || field === 'primary_tag_id' ? made : { ids: [made], mode: 'ADD' }, ids, renew, miss);
  }

  function journalDetach(ct, field, ids, dest, renew, miss) {
    // A single id - a studio, a marker's primary tag - is replaced by the re-attach, not detached.
    if (!ids.length || !dest || field === 'studio_id' || field === 'primary_tag_id') return Promise.resolve();
    // Studios have no bulk update: each is read and written without the tag, as `journalReattach` adds it.
    if (ct === 'studios' && field === 'tag_ids') {
      return ids.reduce(function (p, id) {
        return p.then(function () {
          if (renew) renew();
          return journalRead(function (i, o) { return window.fetch(i, o); }, 'studios', [id], ['tag_ids'], false).then(function (m) {
            if (!m[id]) return;
            var left = journalField('tag_ids').read(m[id]).filter(function (t) { return String(t) !== String(dest); });
            return gqlRequest('mutation GTTxUndoDetach($input: ' + JOURNAL_TYPES.studios.input + '!) { ' +
              JOURNAL_TYPES.studios.update + '(input: $input) { id } }', { input: { id: id, tag_ids: left } });
          }).then(null, function () { return journalMissed(ct, id, miss); });
        });
      }, Promise.resolve());
    }
    if (!BULK[ct]) return Promise.resolve();
    return journalBulk(ct, field, { ids: [dest], mode: 'REMOVE' }, ids, renew, miss);
  }

  // One wrapper per page, installed once; a newer evaluation replaces only the handler
  // it calls, so the wrapper never stacks and never latches onto old closures.
  function installJournalCapture() {
    var ns = window.__GTTx__;
    ns.journalHandle = journalCapture;
    if (ns.journalFetch && window.fetch === ns.journalFetch) return;
    if (typeof window.fetch !== 'function') return;
    var orig = window.fetch;
    ns.journalFetch = window.fetch = function (input, init) {
      var fn = ns.journalHandle;
      return fn ? fn(function (i, o) { return orig(i, o); }, input, init) : orig(input, init);
    };
  }

  // ── Undo History: undoing ─────────────────────────────────────────────────
  //
  // **Checked against what the entity holds now, field by field.** An entry is undone
  // only when the field still holds exactly what that write left; anything else - a later
  // edit by hand, by another browser, by a server task - makes it "changed since", and it
  // is skipped rather than overwritten. Per entity the entries go newest first, each
  // check made against what the newer ones will have put back, so undoing a whole run -
  // or a run and the one after it - never trips over its own changes. This is stricter
  // than comparing `updated_at`, which moves when any field does: a later edit to another
  // field does not stop an undo here, and a later edit to this one always does.
  //
  // Locked custom fields (ᝯㄝₓ Custom Fields Bulk Editor) are undone like any other: a lock
  // stops edits by hand, and an undo puts back only what its write changed, while the field
  // still holds it (the user, 2026-11-09). One that changes or removes a locked field says so.
  var JOURNAL_ABSENT = { __absent: true };

  function entryBefore(e) { return e.beforeAbsent ? JOURNAL_ABSENT : e.before; }
  function entryAfter(e) { return e.afterAbsent ? JOURNAL_ABSENT : e.after; }

  function journalCurrent(o, field) {
    if (field.indexOf('files.') === 0) {
      var fid = field.slice(6), files = (o && o.files) || [];
      for (var i = 0; i < files.length; i++) if (String(files[i].id) === fid) return files[i].basename;
      return JOURNAL_ABSENT;
    }
    if (field.indexOf('custom_fields.') === 0) {
      var cf = (o && o.custom_fields) || {}, k = field.slice(14);
      return hasOwn(cf, k) ? cf[k] : JOURNAL_ABSENT;
    }
    if (field.indexOf('settings.') === 0) {
      var map = (o && o.settings) || {}, key = field.slice(9);
      return hasOwn(map, key) ? map[key] : JOURNAL_ABSENT;
    }
    return journalField(field).read(o);
  }

  // What a relation entry did: the ids its `after` has that its `before` lacks, and the
  // reverse. A plugin that only knows what it added may record `before: []`.
  function journalDelta(e) {
    var b = (e.before || []).map(String), a = (e.after || []).map(String);
    return { added: a.filter(function (x) { return b.indexOf(x) === -1; }),
      removed: b.filter(function (x) { return a.indexOf(x) === -1; }) };
  }

  function entryNewestFirst(a, b) {
    return (b.at - a.at) || (Number(b.id.split(':')[1]) - Number(a.id.split(':')[1])) ||
      (a.run < b.run ? 1 : a.run > b.run ? -1 : 0);
  }

  // An entry as it reads now: an entity put back since under a new id, and the related
  // ids in a relation, followed to that id. A copy, so the stored entry is left as it was.
  var REMAP_REL = { tag_ids: 'tags', parent_ids: 'tags', child_ids: 'tags', performer_ids: 'performers',
    gallery_ids: 'galleries', scene_ids: 'scenes', studio_id: 'studios', parent_id: 'studios',
    primary_tag_id: 'tags', scene_id: 'scenes' };
  function journalRemapped(e, remap) {
    var r = {}, k;
    for (k in e) if (hasOwn(e, k)) r[k] = e[k];
    r._orig = e;
    r.eid = remap(e.type, e.eid, e.at);
    r.entity = e.type + ':' + r.eid;
    if (hasOwn(REMAP_REL, e.field)) {
      var rt = REMAP_REL[e.field], m = function (v) {
        return Array.isArray(v) ? v.map(function (x) { return remap(rt, x, e.at); }) : v == null ? v : remap(rt, v, e.at);
      };
      r.before = m(e.before);
      r.after = m(e.after);
    }
    return r;
  }

  // An undo ticked with the change it undid cancels out: the two leave the library as it
  // was before either, so neither is written - which is what undoing the history back to
  // a point needs, where a change and its undo are both newer than the point.
  function journalPlan(entries) {
    return journalRemaps().then(function (remap) {
      var picked = {}, gone = {}, cancelled = [];
      entries.forEach(function (e) { picked[e.id] = e; });
      entries.forEach(function (e) {
        var o = e.undoes && picked[e.undoes];
        if (!o || o.undone !== e.run) return;
        gone[e.id] = gone[o.id] = true;
      });
      var rest = entries.filter(function (e) {
        if (!gone[e.id]) return true;
        cancelled.push(e);
        return false;
      });
      return journalPlanNow(rest.map(function (e) { return journalRemapped(e, remap); }), remap).then(function (plan) {
        plan.items = cancelled.map(function (e) {
          return { entry: e, status: 'cancelled', reason: 'undone and undone again in what is ticked, so nothing changes' };
        }).concat(plan.items);
        plan.cancelled = cancelled;
        // What `journalUndo` checks again once the deletes in it are put back.
        plan.entries = rest;
        plan.remap = remap;
        return plan;
      });
    });
  }

  // ── Replay: changes written again, oldest first ────────────────────────────
  //
  // For a database put back from a backup, the history imported: the good changes made after it,
  // written again. A replay is an undo run the other way - each change mirrored, before and after
  // swapped and the order reversed - planned and written by the undo's own code, so it checks,
  // threads and refuses exactly as an undo does; what it adds is "already applied", where the
  // library holds the change already. No remap: a database put back has the old ids.
  function journalMirror(e) {
    var m = {}, k;
    for (k in e) if (hasOwn(e, k)) m[k] = e[k];
    m.before = e.after; m.after = e.before;
    m.beforeAbsent = e.afterAbsent; m.afterAbsent = e.beforeAbsent;
    // Made again is the undo of a delete; deleted again the undo of a create; a merge reads as one.
    if (e.action === 'create') m.action = 'delete';
    else if (e.action === 'delete') m.action = 'create';
    else if (e.action === 'merge') m.action = 'split';
    delete m.undone; delete m.undoes; delete m.replayed;
    // Oldest first, as `entryNewestFirst` puts an undo's newest first.
    m.at = -e.at;
    m.id = e.run + ':' + -(Number(String(e.id).split(':')[1] || 0) + 1);   // never the original's own, -0 included
    m.replays = e.id;
    m._replayOf = e;
    return m;
  }
  // A merge made again: `{ op, field, input }` of Stash's own merge mutation, per type.
  var MERGE_OPS = { tags: { op: 'TagsMerge', field: 'tagsMerge', input: 'TagsMergeInput' },
    performers: { op: 'PerformerMerge', field: 'performerMerge', input: 'PerformerMergeInput' },
    scenes: { op: 'SceneMerge', field: 'sceneMerge', input: 'SceneMergeInput' } };
  // Carriers as one comparable string: which entities hold it, in which field.
  function carrierKey(cr) {
    return Object.keys(cr || {}).filter(function (k) { return (cr[k] || []).length; }).sort().map(function (k) {
      return k + '=' + cr[k].map(function (x) { return JSON.stringify(x); }).sort().join(',');
    }).join(';');
  }
  // What carries an entity once `earlier` - changes this same replay writes before it - are written: a
  // delete replayed after the edits that put the tag on is compared with what will carry it then.
  // ponytail: edits where the edited entity is the carrier, and deletes; a child_ids edit or a merge
  // before it still reads as changed.
  function carriersAfter(cr, type, id, earlier) {
    var out = {};
    Object.keys(cr || {}).forEach(function (k) { out[k] = cr[k].slice(); });
    earlier.forEach(function (e) {
      // A delete replayed before it (its mirror a create): what it deletes carries nothing after.
      if (e.action === 'create') {
        Object.keys(out).forEach(function (k) { if (k.split('.')[0] === e.type) out[k] = out[k].filter(function (x) { return x !== String(e.eid); }); });
        return;
      }
      if (!e.field || REMAP_REL[e.field] !== type || e.field === 'child_ids' || e.eid == null) return;
      var k = e.type + '.' + e.field, eid = String(e.eid), list = out[k] || [];
      // A mirror is planned as an undo, so what it writes is its `before`.
      var d = isDelta(e.field) ? journalDelta({ before: e.after, after: e.before })
        : { added: e.before != null ? [String(e.before)] : [], removed: e.after != null ? [String(e.after)] : [] };
      if (d.removed.indexOf(String(id)) !== -1) list = list.filter(function (x) { return x !== eid; });
      if (d.added.indexOf(String(id)) !== -1 && list.indexOf(eid) === -1) list.push(eid);
      out[k] = list;
    });
    return out;
  }
  // The entity under an id is the one recorded only where its name is the recorded name: a database put
  // back from a backup hands out again the ids used after it (Stash's ids are `autoincrement`), to
  // whatever is made next - so a matching id alone could be another entity entirely.
  function sameEntity(type, o, name) {
    return !o || name == null || name === '' || String(o[JOURNAL_TYPES[type].name] || '') === String(name);
  }
  var ID_REUSED = 'its id is another entity\'s now - given out again after the backup';
  function journalReplayPlan(entries) {
    // Earlier replays' remaps only: an undo's point away from the ids a database put back has.
    return journalRemaps(function (r) { return r.source === 'replay'; }).then(function (remap) {
      return journalReplayPlanNow(entries, remap);
    });
  }
  function journalReplayPlanNow(entries, remap) {
    var picked = {}, pair = {}, cancelled = [], items = [], mirrors = [], unmade = {}, merges = {}, order = [], madeHere = {};
    entries.forEach(function (e) { picked[e.id] = e; });
    entries.forEach(function (e) {
      var o = e.undoes && picked[e.undoes];
      if (o && o.undone === e.run) pair[e.id] = pair[o.id] = true;
    });
    // A create that cannot be made again: nothing was kept of what it set.
    entries.forEach(function (e) {
      if (!pair[e.id] && e.action === 'create' && !(e.snapshot && hasOwn(JOURNAL_CREATE, e.type))) unmade[e.type + ':' + e.eid] = true;
    });
    var refuse = function (e, status, reason) { items.push({ entry: journalMirror(e), status: status, reason: reason }); };
    var send = function (i, o) { return window.fetch(i, o); };
    // A create whose id another entity holds now (`sameEntity`) is not made again, so neither is what
    // a replayed change would put on under that id - it would put on the other entity.
    var made = {}, reused = {};
    entries.forEach(function (e) {
      if (!pair[e.id] && e.action === 'create' && !e.replayed && !e.undone && hasOwn(JOURNAL_TYPES, e.type)) (made[e.type] = made[e.type] || []).push(e);
    });
    return Promise.all(Object.keys(made).map(function (t) {
      return journalRead(send, t, made[t].map(function (e) { return remap(t, e.eid); }), [], false).then(function (now) {
        made[t].forEach(function (e) {
          var o = now[remap(t, e.eid)], named = e.snapshot && e.snapshot.o ? e.snapshot.o[JOURNAL_TYPES[t].name] : e.name;
          if (o && !sameEntity(t, o, named)) reused[t + ':' + e.eid] = true;
        });
      });
    })).then(function () {
      entries.forEach(function (e) {
        if (pair[e.id]) { cancelled.push(e); return; }
        if (e.undone) return refuse(e, 'unrecorded', 'undone later - tick the undo too to leave it undone, or undo the undo');
        if (e.replayed) return refuse(e, 'applied', 'replayed already - undo that replay to replay it again');
        if (e.type === 'files') return refuse(e, 'unrecorded', 'a file is deleted again in Stash');
        if (e.action === 'merge') {
          if (!hasOwn(MERGE_OPS, e.type) || !e.merge || !e.merge.into) return refuse(e, 'unrecorded', 'this merge is made again in Stash');
          var k = e.run + '|' + e.type + '|' + e.merge.into;
          if (!hasOwn(merges, k)) { merges[k] = { type: e.type, into: String(e.merge.into), name: e.merge.name || '', list: [] }; order.push(k); }
          merges[k].list.push(e);
          return;
        }
        // Something a replayed change would put on, made by a create not replayed, is not there to put.
        var rt = hasOwn(REMAP_REL, e.field) ? REMAP_REL[e.field] : null;
        if (rt && isDelta(e.field) && journalDelta(e).added.some(function (x) { return unmade[rt + ':' + x]; })) {
          return refuse(e, 'gone', 'its create is not replayed');
        }
        if (rt && !isDelta(e.field) && e.after != null && unmade[rt + ':' + String(e.after)]) return refuse(e, 'gone', 'its create is not replayed');
        var puts = rt ? (isDelta(e.field) ? journalDelta(e).added : e.after != null ? [String(e.after)] : []) : [];
        if (puts.some(function (x) { return reused[rt + ':' + x]; })) return refuse(e, 'changed', 'what it puts on was made after the backup, and ' + ID_REUSED);
        if (e.action === 'create' && !reused[e.type + ':' + e.eid]) madeHere[e.type + ':' + remap(e.type, e.eid)] = true;
        mirrors.push(journalMirror(e));
      });
      // A merge is made again where its destination and a source still exist; a source gone is merged already.
      var mergeChecks = Promise.all(order.map(function (k) {
        var m = merges[k], ids = [remap(m.type, m.into)].concat(m.list.map(function (e) { return remap(m.type, e.eid); }));
        return journalRead(send, m.type, ids, [], false).then(function (now) { m.now = now; });
      }));
      return Promise.all([journalPlanNow(mirrors.map(function (m) { return journalRemapped(m, remap); }), remap), mergeChecks]).then(function (both) {
        var plan = both[0];
        // As a replay reads them: one there already is applied, a delete's entity gone is deleted already -
        // unless this replay makes it first, when the delete goes once it is made.
        plan.items.forEach(function (i) {
          if (!i.entry.replays) return;
          if (i.status === 'undone') { i.status = 'applied'; i.reason = 'it exists already'; }
          else if (i.status === 'gone' && i.entry.action === 'create') {
            if (madeHere[i.entry.type + ':' + i.entry.eid]) { i.status = 'ok'; i.reason = 'deleted again, once this replay has made it'; }
            else { i.status = 'applied'; i.reason = 'deleted already'; }
          }
        });
        order.forEach(function (k) {
          var m = merges[k], live = [], into = remap(m.type, m.into);
          m.list.forEach(function (e) {
            var mm = journalMirror(e), src = remap(m.type, e.eid), there = m.now[src];
            // A destination this replay makes first is merged into once it is made (`live` at the write).
            if (!m.now[into] && !madeHere[m.type + ':' + into]) return items.push({ entry: mm, status: 'gone', reason: 'what it was merged into no longer exists' });
            if ((m.now[into] && !sameEntity(m.type, m.now[into], m.name)) || (there && !sameEntity(m.type, there, e.name))) {
              return items.push({ entry: mm, status: 'changed', reason: ID_REUSED });
            }
            if (!there && !madeHere[m.type + ':' + src]) return items.push({ entry: mm, status: 'applied', reason: 'merged already' });
            items.push({ entry: mm, status: 'ok', reason: there ? 'merged again' : 'merged again, once this replay has made it' });
            live.push(mm);
          });
          if (live.length) {
            plan.writes.push({ type: m.type, id: m.into, name: m.name, entries: live,
              mergeAgain: { source: live.map(function (e) { return String(e.eid); }), destination: m.into } });
          }
        });
        plan.items = cancelled.map(function (e) {
          return { entry: journalMirror(e), status: 'cancelled', reason: 'undone in what is ticked too, so nothing changes' };
        }).concat(items, plan.items);
        plan.cancelled = cancelled;
        plan.entries = mirrors;
        plan.remap = remap;
        plan.replay = true;
        return plan;
      });
    });
  }

  // Resolves to { items: [{ entry, status, reason, locked }], writes: [{ type, id, input } |
  // { type, id, destroy: true }] }. Status is 'ok', 'changed', 'gone', 'undone' or
  // 'unrecorded'; `locked` marks an 'ok' one changing or removing a locked custom field.
  function journalPlanNow(entries, remap) {
    var items = [], groups = {}, order = [], removals = [];
    entries.forEach(function (e) {
      if (e.undone) { items.push({ entry: e, status: 'undone', reason: 'already undone' }); return; }
      if (e.action === 'gap') { items.push({ entry: e, status: 'unrecorded', reason: 'this save was not recorded' }); return; }
      if (!hasOwn(JOURNAL_TYPES, e.type)) {
        items.push({ entry: e, status: 'unrecorded', reason: 'this kind of entity cannot be undone here yet' });
        return;
      }
      if (e.action === 'delete' || e.action === 'merge') {
        if (e.lost || !e.snapshot) {
          items.push({ entry: e, status: 'unrecorded', reason: e.replays ? 'kept without what it set (a plugin\'s or an undo\'s create, or one from before the history kept it) - make it again in Stash'
            : LOST_REASON[e.lost] || 'nothing was kept to put it back' });
        } else {
          removals.push(e);
        }
        return;
      }
      if (e.action !== 'update' && e.action !== 'create') {
        items.push({ entry: e, status: 'unrecorded', reason: 'a ' + e.action + ' cannot be undone yet' });
        return;
      }
      // A field outside the tables - an import, or a sibling recording one Core does not know -
      // is said for itself, rather than throwing and taking every other selected change with it.
      if (e.action === 'update' && e.field && !/^(files|custom_fields|settings)\./.test(e.field) && !journalField(e.field)) {
        items.push({ entry: e, status: 'unrecorded', reason: 'this field cannot be undone here' });
        return;
      }
      // A file goes back by being assigned to a scene, and the entry keeps the scene it left, not
      // the one it went to: one an undo would take off is not to be undone here.
      if (e.action === 'update' && e.field === 'file_ids' && multisetLess(e.after || [], e.before || []).length) {
        items.push({ entry: e, status: 'unrecorded', reason: 'a file comes off a scene only by moving it to another, in Stash' });
        return;
      }
      if (!hasOwn(groups, e.entity)) { groups[e.entity] = []; order.push(e.entity); }
      groups[e.entity].push(e);
    });
    // Entity by entity, the one changed last is put back first, as within an entity its newest entry is: a run that took an alias
    // off one tag and then renamed another to it is undone by the rename first, or the alias goes back onto a name still held and
    // Stash refuses it (the user, 2026-12-11: "72. Go ahead"; found by the live suite).
    order.forEach(function (key) { groups[key].sort(entryNewestFirst); });
    order.sort(function (x, y) { return entryNewestFirst(groups[x][0], groups[y][0]); });
    var byType = {};
    order.forEach(function (key) {
      var g = groups[key], t = g[0].type;
      byType[t] = byType[t] || { ids: [], fields: [], custom: false, files: false };
      byType[t].ids.push(g[0].eid);
      g.forEach(function (e) {
        if (!e.field) return;
        if (e.field.indexOf('custom_fields.') === 0) byType[t].custom = true;
        else if (e.field.indexOf('files.') === 0) byType[t].files = true;
        else if (journalField(e.field) && byType[t].fields.indexOf(e.field) === -1) byType[t].fields.push(e.field);
      });
    });
    var send = function (i, o) { return window.fetch(i, o); };
    var gone = {};
    removals.forEach(function (e) { (gone[e.type] = gone[e.type] || []).push(e.eid); });
    // What carries each created entity now: an undo of a create deletes it, and what it was put on
    // since would lose it with nothing kept to bring it back - so one still in use after this undo
    // is refused (below, once the rest of the plan is known).
    var made = order.filter(function (key) {
      return groups[key].some(function (e) { return e.action === 'create' && !e.split; });
    });
    return Promise.all([fieldLocks(), Promise.all(Object.keys(byType).map(function (t) {
      return journalRead(send, t, byType[t].ids, byType[t].fields, byType[t].custom, byType[t].files)
        .then(function (m) { return [t, m]; });
    })), Promise.all(Object.keys(gone).map(function (t) {
      return journalRead(send, t, gone[t], [], false).then(function (m) { return [t, m]; });
    })), inLanes(made, JOURNAL_LANES, function (key) {
      // A few at a time: each is up to seven library-wide reads, and a run may have made thousands.
      var g = groups[key][0];
      return journalCarriersOf(g.type, g.eid).then(function (cr) { return [key, cr]; });
    })]).then(function (both) {
      var locks = both[0], now = {}, exists = {}, carried = {}, creates = [];
      both[3].forEach(function (pair) { carried[pair[0]] = pair[1]; });
      var since = removals.length ? 'changed since - checked again once what was deleted is back' : 'changed since';
      both[1].forEach(function (pair) { now[pair[0]] = pair[1]; });
      both[2].forEach(function (pair) { exists[pair[0]] = pair[1]; });
      var writes = [];
      // Put back first, so whatever follows in the same undo finds them there - and what
      // follows is checked again then (`journalUndo`), against the new ids.
      removals.forEach(function (e) {
        if (exists[e.type][e.eid]) {
          // A replayed create: the entity under its id is it only by its name (`sameEntity`).
          var named = e.snapshot && e.snapshot.o ? e.snapshot.o[JOURNAL_TYPES[e.type].name] : e.name;
          items.push(e.replays && !sameEntity(e.type, exists[e.type][e.eid], named)
            ? { entry: e, status: 'changed', reason: ID_REUSED } : { entry: e, status: 'undone', reason: 'it exists again' });
          return;
        }
        items.push({ entry: e, status: 'ok', reason: e.action === 'merge' ? 'put back, and split off the ' + JOURNAL_TYPES[e.type].label.toLowerCase() + ' it was merged into'
          : 'created again under a new id, and put back on what still carries it' });
        writes.push({ type: e.type, id: e.eid, name: e.name || '', recreate: true, entries: [e], remap: remap,
          intoId: e.merge ? remap(e.type, e.merge.into) : null });
      });
      order.forEach(function (key) {
        var g = groups[key].sort(entryNewestFirst), t = g[0].type, id = g[0].eid;
        var cur = now[t][id];
        if (!cur) {
          g.forEach(function (e) {
            items.push({ entry: e, status: 'gone', reason: 'it no longer exists' });
          });
          return;
        }
        if (g.some(function (e) { return e.action === 'create' && e.split; })) {
          g.forEach(function (e) {
            items.push({ entry: e, status: 'unrecorded', reason: 'a merge put back is merged again in Stash - deleting it ' +
              'here would leave what only it carried with neither ' + JOURNAL_TYPES[t].label.toLowerCase() });
          });
          return;
        }
        if (g.some(function (e) { return e.action === 'create'; })) {
          creates.push({ key: key, g: g, t: t, id: id, name: cur[JOURNAL_TYPES[t].name] || '' });
          return;
        }
        var state = {}, was = {}, touched = [], done = [];
        // A replay: what the newest change of each field in it left there. An older one is already
        // applied where the field holds that - a later change in the same replay is in, so it was.
        var last = {};
        g.forEach(function (e) { if (e.replays && !isDelta(e.field)) last[e.field] = entryBefore(e); });
        g.forEach(function (e) {
          if (!hasOwn(state, e.field)) state[e.field] = was[e.field] = journalCurrent(cur, e.field);
          // A relation - tags, performers, galleries - is undone as the ids it added and
          // took away: still there and still gone is enough, whatever else joined since.
          if (isDelta(e.field)) {
            var d = journalDelta(e), now = state[e.field] || [];
            var intact = d.added.every(function (x) { return now.indexOf(x) !== -1; }) &&
              d.removed.every(function (x) { return now.indexOf(x) === -1; });
            if (!intact) {
              // A replay (`journalMirror`) whose change the library already holds: nothing to write.
              var held = e.replays && d.added.every(function (x) { return now.indexOf(x) === -1; }) &&
                d.removed.every(function (x) { return now.indexOf(x) !== -1; });
              items.push(held ? { entry: e, status: 'applied', reason: 'already applied' } : { entry: e, status: 'changed', reason: since });
              return;
            }
            state[e.field] = now.filter(function (x) { return d.added.indexOf(x) === -1; })
              .concat(d.removed).sort();
            if (touched.indexOf(e.field) === -1) touched.push(e.field);
            done.push(e);
            items.push({ entry: e, status: 'ok', reason: '' });
            return;
          }
          if (!journalSameAt(e.field, state[e.field], entryAfter(e))) {
            items.push(e.replays && (journalSameAt(e.field, state[e.field], entryBefore(e)) || journalSameAt(e.field, state[e.field], last[e.field]))
              ? { entry: e, status: 'applied', reason: 'already applied' } : { entry: e, status: 'changed', reason: since });
            return;
          }
          var name = e.field.indexOf('custom_fields.') === 0 ? e.field.slice(14) : '';
          var addingBack = state[e.field] === JOURNAL_ABSENT && entryBefore(e) !== JOURNAL_ABSENT;
          var locked = !!(name && !addingBack && locks && locks.isLocked(name));
          state[e.field] = entryBefore(e);
          if (touched.indexOf(e.field) === -1) touched.push(e.field);
          done.push(e);
          items.push(locked ? { entry: e, status: 'ok', locked: true, cf: name, reason: '"' + name + '" is locked: undone all the same, ' +
            'as it still holds what this change wrote - a lock stops edits by hand' } : { entry: e, status: 'ok', reason: '' });
        });
        if (!touched.length) return;
        if (JOURNAL_TYPES[t].settings) {
          var patch = {};
          touched.forEach(function (f) { patch[f.slice(9)] = state[f]; });
          writes.push({ type: t, id: id, name: id, entries: done, settings: patch });
          return;
        }
        var input = { id: id }, partial = null, remove = [];
        // A file goes back by moving it, in its own folder, under the name it had.
        touched.filter(function (f) { return f.indexOf('files.') === 0; }).forEach(function (f) {
          var mine = done.filter(function (e) { return e.field === f; });
          writes.push({ type: t, id: id, name: cur[JOURNAL_TYPES[t].name] || '', entries: mine,
            move: { ids: [f.slice(6)], destination_folder_id: mine[0].folder, destination_basename: state[f] }, current: was[f] });
        });
        done = done.filter(function (e) { return e.field.indexOf('files.') !== 0; });
        touched = touched.filter(function (f) { return f.indexOf('files.') !== 0; });
        // A gallery's cover has no update field: it goes back through its own mutations (`journalCover`).
        if (touched.indexOf('cover') !== -1) {
          writes.push({ type: t, id: id, name: cur[JOURNAL_TYPES[t].name] || '', cover: state.cover,
            entries: done.filter(function (e) { return e.field === 'cover'; }) });
          done = done.filter(function (e) { return e.field !== 'cover'; });
          touched = touched.filter(function (f) { return f !== 'cover'; });
        }
        // Timestamps, a scene's files and resume point, and a gallery's chapters go back through their
        // own mutations too.
        touched.filter(ownWrite).forEach(function (f) {
          writes.push({ type: t, id: id, name: cur[JOURNAL_TYPES[t].name] || '', special: f, want: state[f],
            entries: done.filter(function (e) { return e.field === f; }) });
        });
        done = done.filter(function (e) { return !ownWrite(e.field); });
        touched = touched.filter(function (f) { return !ownWrite(f); });
        if (!touched.length) return;
        touched.forEach(function (f) {
          if (f.indexOf('custom_fields.') === 0) {
            if (state[f] === JOURNAL_ABSENT) remove.push(f.slice(14));
            else { partial = partial || {}; partial[f.slice(14)] = state[f]; }
          } else {
            input[f] = state[f];
          }
        });
        if (partial || remove.length) {
          input.custom_fields = {};
          if (partial) input.custom_fields.partial = partial;
          if (remove.length) input.custom_fields.remove = remove;
        }
        writes.push({ type: t, id: id, name: cur[JOURNAL_TYPES[t].name] || '', input: input, entries: done });
      });
      // A carrier does not count when this undo takes the created entity off it, or deletes it as
      // another create - and that one only while it is not refused itself, hence the loop.
      var offs = {};
      items.forEach(function (it) {
        if (it.status !== 'ok' || !it.entry.field) return;
        var k = it.entry.type + '.' + it.entry.field + ':' + it.entry.eid;
        (offs[k] = offs[k] || []).push(it.entry);
      });
      // A scene's groups are a list of { group_id, scene_index }: put in by the entry is in after, not before.
      var inGroups = function (v, mid) {
        return Array.isArray(v) && v.some(function (g) { return g && String(g.group_id) === mid; });
      };
      var takesOff = function (k, mid) {
        return (offs[k] || []).some(function (e) {
          if (hasOwn(JOURNAL_RELATIONS, e.field)) return journalDelta(e).added.indexOf(mid) !== -1;
          if (e.field === 'groups') return inGroups(entryAfter(e), mid) && !inGroups(entryBefore(e), mid);
          return String(entryAfter(e)) === mid;
        });
      };
      var dying = {};
      creates.forEach(function (c) { dying[c.key] = true; });
      for (var again = true; again;) {
        again = false;
        creates.forEach(function (c) {
          if (!dying[c.key]) return;
          var cr = carried[c.key] || {};
          c.used = Object.keys(cr).reduce(function (n, k) {
            var ct = k.split('.')[0];
            return n + cr[k].filter(function (x) {
              var cid = String(Array.isArray(x) ? x[0] : x);
              return !takesOff(k + ':' + cid, String(c.id)) && !dying[ct + ':' + cid];
            }).length;
          }, 0);
          if (c.used) { dying[c.key] = false; again = true; }
        });
      }
      creates.forEach(function (c) {
        // A delete replayed: what carries the entity now must be what carried it when it was deleted,
        // or the delete would take it off something the original never touched.
        var del = c.g.filter(function (e) { return e.replays && e.action === 'create'; })[0];
        if (del && !sameEntity(c.t, now[c.t][c.id], del.name)) {
          c.g.forEach(function (e) { items.push({ entry: e, status: 'changed', reason: ID_REUSED }); });
          return;
        }
        if (del) {
          if (del.carriers && carrierKey(carriersAfter(carried[c.key], c.t, c.id, entries.filter(function (e) { return e.replays && e.at > del.at; })))
            !== carrierKey(del.carriers)) {
            c.g.forEach(function (e) {
              items.push({ entry: e, status: 'changed', reason: 'what carries it is not what carried it when it was deleted' });
            });
            return;
          }
          c.g.forEach(function (e) { items.push({ entry: e, status: 'ok', reason: e === del ? 'deleted again' : 'goes with the delete' }); });
          writes.push({ type: c.t, id: c.id, name: c.name, destroy: true, entries: c.g });
          return;
        }
        if (c.used) {
          c.g.forEach(function (e) {
            items.push({ entry: e, status: 'changed', reason: 'it is used by ' + plural(c.used, 'entity', 'entities') +
              ' - deleting it would take it off them, with nothing kept to put it back' });
          });
          return;
        }
        c.g.forEach(function (e) {
          items.push({ entry: e, status: 'ok', reason: e.action === 'create' ? 'deleted again' : 'goes with the delete' });
        });
        writes.push({ type: c.t, id: c.id, name: c.name, destroy: true, entries: c.g });
      });
      return { items: items, writes: writes };
    });
  }

  // Writes a plan, one mutation an entity, under a lease; `line(kind, text, write)` hears
  // each. The undo is recorded as a run of its own - so it can itself be undone, which is
  // redo - and the entries it undid are marked. Resolves to { written, failed, run }.
  function journalUndo(plan, line, opts) {
    line = line || function () {};
    // A replay (`journalReplayPlan`) is written by the same code; only its words and record differ.
    var replay = !!(opts && opts.replay), back = replay ? 'written again' : 'put back';
    // `opts.stop()`, asked before each write: true ends it there, and the answer says `stopped`; what was written stays recorded.
    var stopped = false;
    // Leaving the page midway would leave what was written so far in no run, the history no longer matching the library:
    // the browser asks first while an undo writes (review 2026-11-02).
    var leaving = function (ev) { ev.preventDefault(); ev.returnValue = ''; return ''; };
    if (window.addEventListener) window.addEventListener('beforeunload', leaving);
    var unguard = function () { if (window.removeEventListener) window.removeEventListener('beforeunload', leaving); };
    var c = coop();
    var lease = { owner: PLUGIN_ID, label: 'Undo History', until: 0 };
    // Renewed per write and per re-attach chunk, and put back when a respecter has
    // dropped it as expired: undoing the delete of a tag on 30,000 scenes outlives 60 s.
    var renew = function () {
      lease.until = Date.now() + 60000;
      if (c.leases.indexOf(lease) === -1) c.leases.push(lease);
    };
    var release = function () {
      var i = c.leases.indexOf(lease);
      if (i !== -1) c.leases.splice(i, 1);
    };
    renew();
    var written = [], failed = 0, made = {};
    // Old id to now: the past undos' remaps, then this undo's own recreations as they land -
    // a tag put back a step ago is the one the next step re-attaches to, and a merge's
    // destination recreated first is the tag the split works on.
    var live = function (type, id, asOf) {
      var r = plan.remap ? plan.remap(type, id, asOf) : String(id);
      return made[type] && hasOwn(made[type], r) ? made[type][r] : r;
    };
    // A replayed delete or merge, sent as Stash's page sends it and recorded by the capture as its own run.
    var captured = function (w, op, q, vars, did) {
      var r = removeRecorded(op, q, vars, { plugin: PLUGIN_SHORT_NAME + ' Undo History', label: 'Replay - ' + did });
      return r.sent.then(function () { return r.recorded; }).then(function (run) {
        w.capturedRun = run || null;
        written.push(w);
        line('UNDO', did, w);
      }, function (e) {
        failed++;
        line('ERROR', 'the replay failed: ' + (e && e.message ? e.message : e), w);
      });
    };
    var write = function (p, w) {
      return p.then(function () {
        if (stopped || (opts && opts.stop && opts.stop())) { stopped = true; return null; }
        renew();
        var t = JOURNAL_TYPES[w.type], q, vars;
        if (w.mergeAgain) {
          var mo = MERGE_OPS[w.type], min = { source: w.mergeAgain.source.map(function (x) { return live(w.type, x); }),
            destination: live(w.type, w.mergeAgain.destination) };
          // A scene merge as it was made: the sources' play and O history moved too where they were.
          var flags = (w.entries[0].merge || {}).flags || {};
          Object.keys(flags).forEach(function (k) { if (flags[k]) min[k] = true; });
          w.replaysOf = {};
          w.entries.forEach(function (e) { w.replaysOf[live(w.type, e.eid)] = e.replays; });
          return captured(w, mo.op, 'mutation ' + mo.op + '($input: ' + mo.input + '!) { ' + mo.field + '(input: $input) { id } }',
            { input: min }, 'merged again into ' + t.label.toLowerCase() + ' [' + min.destination + ']');
        }
        if (replay && w.destroy) {
          var dop = t.destroy.charAt(0).toUpperCase() + t.destroy.slice(1), dvars;
          w.replaysOf = {};
          w.replaysOf[String(w.id)] = (w.entries.filter(function (e) { return e.action === 'create'; })[0] || w.entries[0]).replays;
          if (t.destroyBare) { q = 'mutation ' + dop + '($id: ID!) { ' + t.destroy + '(id: $id) }'; dvars = { id: w.id }; }
          else {
            var din = {};
            if (t.destroyIds) din.ids = [w.id]; else din.id = w.id;
            Object.keys(t.destroyArgs || {}).forEach(function (k) { din[k] = t.destroyArgs[k]; });
            q = 'mutation ' + dop + '($input: ' + t.destroyInput + '!) { ' + t.destroy + '(input: $input) }';
            dvars = { input: din };
          }
          return captured(w, dop, q, dvars, 'deleted again');
        }
        if (w.recreate) {
          w.renew = renew;
          w.remap = live;
          // What the put-back could not reach: the entity is back, so the run did not fail, but the
          // line says where it is missing (`journalMissed`).
          var missed = {};
          w.miss = journalCounter(missed);
          if (w.entries[0].merge) w.intoId = live(w.type, w.entries[0].merge.into);
          return journalRecreate(w).then(function (id) {
            w.made = id;
            (made[w.type] = made[w.type] || {})[w.id] = id;
            written.push(w);
            line('UNDO', 'put back as ' + t.label.toLowerCase() + ' [' + id + ']', w);
            if (missed.sceneMarkers) line('WARN', plural(missed.sceneMarkers, 'marker') + ' of the scene not made again: Stash refused the write', w);
            var where = Object.keys(missed).filter(function (ct) { return ct !== 'sceneMarkers'; }).map(function (ct) {
              return ct === 'aliases' ? 'the aliases of the tag it was merged into, left as the merge made them'
                : plural(missed[ct], JOURNAL_TYPES[ct].label.toLowerCase(), ct) + (missed[ct] === 1 ? ' that still exists' : ' that still exist');
            });
            if (where.length) line('WARN', 'not put back on ' + where.join(', or ') + ': the write failed there', w);
          }, function (e) {
            failed++;
            line('ERROR', 'it could not be put back: ' + (e && e.message ? e.message : e), w);
          });
        }
        if (w.special) {
          return journalSpecial(w).then(function () {
            written.push(w);
            line('UNDO', plural(w.entries.length, 'change') + ' ' + back, w);
          }, function (e) {
            failed++;
            line('ERROR', 'the undo failed: ' + (e && e.message ? e.message : e), w);
          });
        }
        if (hasOwn(w, 'cover')) {
          return journalCover(w.id, w.cover).then(function () {
            written.push(w);
            line('UNDO', 'cover ' + back, w);
          }, function (e) {
            failed++;
            line('ERROR', 'the undo failed: ' + (e && e.message ? e.message : e), w);
          });
        }
        if (w.settings) {
          // The map as it is now, the keys put back, and the whole of it sent: a plugin's
          // settings are one value to `configurePlugin`, which replaces what it is given.
          return gqlRequest('query GTTxUndoSettingsRead($ids: [ID!]) { configuration { plugins(include: $ids) } }', { ids: [w.id] }).then(function (d) {
            var map = {}, cur = (((d || {}).configuration || {}).plugins || {})[w.id] || {};
            Object.keys(cur).forEach(function (k) { map[k] = cur[k]; });
            Object.keys(w.settings).forEach(function (k) {
              if (w.settings[k] === JOURNAL_ABSENT) delete map[k]; else map[k] = w.settings[k];
            });
            return gqlRequest('mutation GTTxUndoSettings($plugin_id: ID!, $input: Map!) { ' +
              'configurePlugin(plugin_id: $plugin_id, input: $input) }', { plugin_id: w.id, input: map });
          }).then(function () {
            written.push(w);
            line('UNDO', plural(w.entries.length, 'setting') + ' ' + back, w);
          }, function (e) {
            failed++;
            line('ERROR', 'the undo failed: ' + (e && e.message ? e.message : e), w);
          });
        }
        if (w.destroy && t.destroyBare) {
          q = 'mutation GTTxUndoDelete($id: ID!) { ' + t.destroy + '(id: $id) }';
          vars = { id: w.id };
        } else if (w.destroy) {
          var input = {};
          if (t.destroyIds) input.ids = [w.id]; else input.id = w.id;
          Object.keys(t.destroyArgs || {}).forEach(function (k) { input[k] = t.destroyArgs[k]; });
          q = 'mutation GTTxUndoDelete($input: ' + t.destroyInput + '!) { ' + t.destroy + '(input: $input) }';
          vars = { input: input };
        } else if (!w.move) {
          q = 'mutation GTTxUndo($input: ' + t.input + '!) { ' + t.update + '(input: $input) { id updated_at } }';
          vars = { input: w.input };
        }
        // A file back under its name, in two steps where only its letter case changes (`moveFile`).
        var sent = w.move ? moveFile('GTTxUndoMove', w.move.ids[0], w.move.destination_folder_id, w.move.destination_basename, w.current) : gqlRequest(q, vars);
        return sent.then(function (data) {
          w.updatedAt = w.destroy || w.move ? null : ((data || {})[t.update] || {}).updated_at || null;
          written.push(w);
          line('UNDO', w.destroy ? 'deleted again' : w.move ? (replay ? 'renamed to "' : 'renamed back to "') + w.move.destination_basename + '"'
            : plural(w.entries.length, 'change') + ' ' + back, w);
        }, function (e) {
          failed++;
          line('ERROR', 'the undo failed: ' + (e && e.message ? e.message : e), w);
        });
      });
    };
    // A merge made again goes in its place in time, as a put-back does.
    var puts = plan.writes.filter(function (w) { return w.recreate || w.mergeAgain; });
    var rest = plan.writes.filter(function (w) { return !w.recreate && !w.mergeAgain; });
    // In the order the history happened, newest first: each delete or merge put back only
    // once every edit newer than it is undone, and each run of edits checked against the
    // library as it is then, with the ids recreated so far followed. A relation is undone as
    // a delta, so an edit newer than a merge, undone after the split, would put back what the
    // split took off; and an edit older than a delete, checked before the tag is back, reads
    // as "changed since" - as a studio changed then deleted would be written back as the dead
    // id. A check that fails keeps that run of edits out, as reviewed.
    var edits = (plan.entries || []).filter(function (e) { return e.action !== 'delete' && e.action !== 'merge'; });
    var backs = plan.entries ? puts.slice().sort(function (a, b) { return journalOrder(b.entries[0], a.entries[0]); }) : [];
    var who = function (e) { return { type: e.type, id: e.eid, name: e.name, entries: [e] }; };
    // A locked custom field undone all the same is said once, at the end, per field - INFO, no entity: a WARN an entity read
    // as a refusal (the user, 2026-11-10).
    var lockedN = {}, lockedHit = function (it) { lockedN[it.cf] = (lockedN[it.cf] || 0) + 1; };
    var edited = function (list) {
      if (!list.length) return Promise.resolve();
      return journalPlanNow(list.map(function (e) { return journalRemapped(e, live); }), live)
        .then(function (p) {
          // What the check keeps out is said, with its reason, as the review said it.
          p.items.forEach(function (it) {
            if (it.status !== 'ok' && it.status !== 'undone') line('SKIP', it.reason || it.status, who(it.entry));
            else if (it.locked) lockedHit(it);
          });
          return p.writes;
        }, function (e) {
          failed++;
          line('ERROR', plural(list.length, 'change') + ' could not be checked again, so ' +
            (list.length === 1 ? 'it was' : 'they were') + ' not undone: ' + (e && e.message ? e.message : e), who(list[0]));
          return [];
        })
        .then(function (writes) { return writes.reduce(write, Promise.resolve()); });
    };
    var left = edits;
    // A plan with no entries to check again is written as reviewed: put-backs, then the rest.
    // With entries and nothing to put back, the edits are still checked again as they are
    // written: a tag added between the review and Apply N Changes is not taken off by a list read then.
    if (!plan.entries) plan.items.forEach(function (it) { if (it.status === 'ok' && it.locked) lockedHit(it); });
    var steps = !plan.entries ? puts.concat(rest).reduce(write, Promise.resolve())
      : !backs.length ? edited(edits) : backs.reduce(function (p, w) {
      var at = w.entries[0];
      return p.then(function () {
        var now = left.filter(function (e) { return journalOrder(e, at) > 0; });
        left = left.filter(function (e) { return journalOrder(e, at) <= 0; });
        return edited(now);
      }).then(function () { return write(Promise.resolve(), w); });
    }, Promise.resolve()).then(function () { return edited(left); });
    return steps.then(release, function (e) { release(); throw e; }).then(function () {
      Object.keys(lockedN).forEach(function (f) {
        // shortcut: a caller older than this line reads an entity off `w` and throws; kept from the undo, the line said nowhere.
        try { line('INFO', '"' + f + '" is locked: ' + plural(lockedN[f], 'change') + ' to it undone all the same, as it still held what ' +
          (lockedN[f] === 1 ? 'that change' : 'each') + ' wrote - a lock stops edits by hand', null); } catch (e) { /* an older caller */ }
      });
      var entries = [], undid = [], remap = null, elsewhere = [];
      written.forEach(function (w) {
        // Recorded by the capture as a run of its own: marked replayed by that run, not this one.
        if (hasOwn(w, 'capturedRun')) { if (w.capturedRun) elsewhere.push(w); return; }
        if (w.recreate) {
          var e = w.entries[0];
          undid.push(e);
          remap = remap || {};
          (remap[w.type] = remap[w.type] || {})[e.eid] = w.made;
          // `split`: a merge put back. Deleting it again would not put the surviving tag back on what
          // only the merged one carried, so a redo of it is refused, to be merged again in Stash.
          entries.push({ type: w.type, id: w.made, name: w.name, action: 'create', undoes: replay ? undefined : e.id, replays: replay ? e.replays : undefined,
            split: e.action === 'merge' || undefined, snapshot: replay ? e.snapshot : undefined });
          return;
        }
        w.entries.forEach(function (e) {
          undid.push(e);
          entries.push({ type: e.type, id: e.eid, name: w.name || e.name, file: (!w.name && e.file) || undefined, field: e.field,
            action: e.action === 'create' ? 'delete' : 'update',
            before: e.afterAbsent ? undefined : e.after, after: e.beforeAbsent ? undefined : e.before,
            updatedAt: w.updatedAt, undoes: replay ? undefined : e.id, replays: replay ? e.replays : undefined, folder: e.folder });
        });
      });
      if (opts && opts.pop) {
        var out = undid.concat(plan.cancelled || []);
        if (!out.length) return { written: 0, failed: failed, run: null, popped: 0 };
        // A redo: the shelf's undo was written; what it had taken out comes back, and the shelf goes.
        if (opts.redo) {
          var ids = undid.map(function (e) { return (e._orig || e).undoes; });
          _shelfRedoing = true;
          return journalPop(out, remap).then(function () { return journalRestore(opts.redo, ids); })
            .then(function (n) {
              _shelfRedoing = false;
              shelfWrite(null);
              return { written: written.length, failed: failed, run: null, popped: 0, redone: n };
            }, function (e) { _shelfRedoing = false; throw e; });
        }
        var originals = undid.map(function (e) { return e._orig || e; });
        var runIds = originals.map(function (e) { return e.run; }).filter(function (r, i, a) { return a.indexOf(r) === i; });
        return journalRunHeads(runIds).then(function (heads) {
          var kept = entries.length ? shelfWrite({ at: Date.now(), entries: entries, originals: originals, heads: heads }) : shelfWrite(null);
          return journalPop(out, remap).then(function () {
            return { written: written.length, failed: failed, run: null, popped: out.length, shelved: entries.length ? kept : null };
          });
        });
      }
      // Each captured run's rows name the change they replayed too, so undoing that run clears the mark.
      var marksElsewhere = function () {
        return elsewhere.reduce(function (p, w) {
          return p.then(function () { return journalMarkReplayed(w.entries, w.capturedRun); }).then(function () {
            return journalEntries(w.capturedRun);
          }).then(function (rows) {
            return journalDb().then(function (db) {
              var tx = db.transaction('entries', 'readwrite'), store = tx.objectStore('entries');
              rows.forEach(function (x) { if (w.replaysOf && w.replaysOf[x.eid]) { x.replays = w.replaysOf[x.eid]; store.put(x); } });
              return idbDone(tx);
            });
          });
        }, Promise.resolve());
      };
      if (replay && !entries.length) {
        return marksElsewhere().then(function () { return { written: written.length, failed: failed, run: null, elsewhere: elsewhere.length }; });
      }
      if (!entries.length) return { written: 0, failed: failed, run: null };
      if (replay) {
        return journalRecord({ source: 'replay', label: 'Replay of ' + plural(undid.length, 'change'), remap: remap }, entries).then(function (res) {
          if (!res.run) return marksElsewhere().then(function () { return { written: written.length, failed: failed, run: null, tooLarge: !!res.tooLarge }; });
          return journalMarkReplayed(undid, res.run).then(marksElsewhere)
            .then(function () { return { written: written.length, failed: failed, run: res.run, elsewhere: elsewhere.length }; });
        });
      }
      return journalRecord({ source: 'undo', label: 'Undo of ' + plural(undid.length, 'change'), remap: remap }, entries)
        .then(function (res) {
          // An undo record too large to keep is not kept, and then nothing is marked undone by it:
          // the changes still review as done, which is what the library holds.
          if (!res.run) return { written: written.length, failed: failed, run: null, tooLarge: !!res.tooLarge };
          return journalMark(undid, res.run).then(function () {
            return { written: written.length, failed: failed, run: res.run };
          });
        });
    }).then(function (res) { unguard(); res.stopped = stopped; return res; }, function (e) { unguard(); throw e; });
  }

  // ── The redo shelf ───────────────────────────────────────────────────────
  //
  // A pop records no undo, so nothing in the history redoes it. What it would have recorded is kept
  // here instead - the undo's entries, and the changes it took out with their runs' heads - and
  // **Redo** undoes that undo, as any redo is the undo of an undo, then puts those changes back in the
  // history. One shelf, in this browser's localStorage, emptied by the next change recorded here, as
  // an editor drops its redo once you type again; one past `SHELF_MAX` (pictures, a large run) is not
  // kept, and the pop says so.
  var JOURNAL_SHELF_KEY = 'gttx-journal-shelf';
  // A quarter of the 5 MB most browsers give an origin, which Stash and every plugin share.
  var SHELF_MAX = 1048576;
  var _shelfRedoing = false;
  function shelfRead() {
    try { var t = window.localStorage.getItem(JOURNAL_SHELF_KEY); return t ? JSON.parse(t) : null; } catch (e) { return null; }
  }
  function shelfWrite(sh) {
    try {
      if (!sh) { window.localStorage.removeItem(JOURNAL_SHELF_KEY); return true; }
      var t = JSON.stringify(sh);
      if (t.length > SHELF_MAX) { window.localStorage.removeItem(JOURNAL_SHELF_KEY); return false; }
      window.localStorage.setItem(JOURNAL_SHELF_KEY, t);
      return true;
    } catch (e) {
      try { window.localStorage.removeItem(JOURNAL_SHELF_KEY); } catch (x) { /* storage refused */ }
      return false;
    }
  }
  function journalRunHeads(ids) {
    return journalDb().then(function (db) {
      return Promise.all(ids.map(function (id) { return idbRequest(db.transaction('runs').objectStore('runs').get(id)); }));
    }).then(function (heads) { return heads.filter(Boolean); });
  }
  // The shelf's undo, as rows a plan reads, under a run of its own that is never stored.
  function journalRedoPlan() {
    var sh = shelfRead();
    if (!sh) return Promise.resolve(null);
    return journalPlan(sh.entries.map(function (x, i) { return journalRow('shelf', sh.at, i, x); }))
      .then(function (plan) { return { plan: plan, shelf: sh }; });
  }
  // The changes a redo wrote back return to the history as they were, their runs remade where the pop
  // emptied them, each run's count and size counted again.
  function journalRestore(sh, ids) {
    var back = sh.originals.filter(function (e) { return ids.indexOf(e.id) !== -1; });
    if (!back.length) return Promise.resolve(0);
    return journalDb().then(function (db) {
      var tx = db.transaction(['runs', 'entries'], 'readwrite');
      var runs = tx.objectStore('runs'), store = tx.objectStore('entries'), touched = {};
      back.forEach(function (e) {
        delete e.undone;
        store.put(e);
        touched[e.run] = true;
        // An undo put back undoes again what it had undone: its pop cleared that mark (`journalPop`).
        if (!e.undoes) return;
        var g = store.get(e.undoes);
        g.onsuccess = function () { if (g.result && !g.result.undone) { g.result.undone = e.run; store.put(g.result); } };
      });
      Object.keys(touched).forEach(function (rid) {
        var g = runs.get(rid), all = store.index('run').getAll(rid);
        all.onsuccess = function () {
          var head = g.result || sh.heads.filter(function (h) { return h.id === rid; })[0];
          if (!head) return;
          head.count = all.result.length;
          head.bytes = all.result.reduce(function (n, x) { return n + (x.bytes || 0); }, 0);
          runs.put(head);
        };
      });
      return idbDone(tx);
    }).then(function () { journalChanged(); return back.length; });
  }

  // A pop: what was undone leaves the history instead of an undo joining it. An undo
  // popped puts the changes it had undone back in play, as a redo does; and a delete put
  // back under a new id hands its remap to the newest run still here, which is where older
  // entries naming the old id find it.
  // That run is the remap's only holder: Delete Selected... says so before taking it (`historyDeleteGate`). Not handed on there as
  // here: a remap reaches the changes up to its run's time, so another run's time would reach too few or too many.
  function journalPop(undid, remap) {
    var redone = undid.filter(function (e) { return (e._orig || e).undoes; });
    if (!redone.length && !remap) return journalRemove([], undid);
    return journalRemove([], undid).then(journalDb).then(function (db) {
      var tx = db.transaction(['runs', 'entries'], 'readwrite');
      var runs = tx.objectStore('runs'), store = tx.objectStore('entries');
      redone.forEach(function (e) {
        e = e._orig || e;
        var g = store.get(e.undoes);
        g.onsuccess = function () { if (g.result) { delete g.result.undone; store.put(g.result); } };
      });
      if (remap) {
        var all = runs.getAll();
        all.onsuccess = function () {
          var newest = all.result.sort(journalOrder).pop();
          if (!newest) return;
          newest.remap = newest.remap || {};
          Object.keys(remap).forEach(function (t) {
            newest.remap[t] = newest.remap[t] || {};
            Object.keys(remap[t]).forEach(function (old) { newest.remap[t][old] = remap[t][old]; });
          });
          runs.put(newest);
        };
      }
      return idbDone(tx);
    }).then(journalChanged);
  }

  // Marks a run made and then lost - dropped by a later step - taken off again, and the marks its
  // redo cleared (`cleared`, what `journalMark` resolved to) put back where nothing marked them
  // since, so the history reviews as it was before.
  function journalUnmark(list, cleared) {
    return journalDb().then(function (db) {
      var tx = db.transaction('entries', 'readwrite'), store = tx.objectStore('entries');
      list.forEach(function (e) { e = e._orig || e; delete e.undone; store.put(e); });
      (cleared || []).forEach(function (c) {
        var g = store.get(c.id);
        g.onsuccess = function () { if (g.result && !g.result.undone) { g.result.undone = c.undone; store.put(g.result); } };
      });
      return idbDone(tx);
    }).then(journalChanged);
  }

  // The originals a replay wrote again, marked with its run: "(replayed)" in the list.
  function journalMarkReplayed(list, runId) {
    return journalDb().then(function (db) {
      var tx = db.transaction('entries', 'readwrite'), store = tx.objectStore('entries');
      list.forEach(function (e) {
        var g = store.get(e.replays);
        g.onsuccess = function () { if (g.result) { g.result.replayed = runId; store.put(g.result); } };
      });
      return idbDone(tx);
    }).then(journalChanged);
  }

  // An undone entry is marked with the run that undid it; undoing that undo - a redo -
  // clears the mark on the entry it had undone, so it can be undone again.
  // Resolves to the marks a redo cleared, `{ id, undone }` each.
  function journalMark(undid, runId) {
    var cleared = [];
    return journalDb().then(function (db) {
      var tx = db.transaction('entries', 'readwrite'), store = tx.objectStore('entries');
      undid.forEach(function (e) {
        e = e._orig || e;
        e.undone = runId || true;
        store.put(e);
        // A replay undone: what it wrote again is no longer replayed.
        if (e.replays) {
          var r = store.get(e.replays);
          r.onsuccess = function () { if (r.result && r.result.replayed) { delete r.result.replayed; store.put(r.result); } };
        }
        if (e.undoes) {
          var g = store.get(e.undoes);
          g.onsuccess = function () {
            if (!g.result) return;
            if (g.result.undone) cleared.push({ id: g.result.id, undone: g.result.undone });
            delete g.result.undone;
            store.put(g.result);
          };
        }
      });
      return idbDone(tx);
    }).then(journalChanged).then(function () { return cleared; });
  }

  // ── Settings ──────────────────────────────────────────────────────────────

  var LINES_DRAWN_DEFAULT = 1000;   // Lines Drawn at Once, where nothing is stored (`linesDrawn`)
  var TIP_SIZE_DEFAULT = 100, TIP_SIZE_MIN = 80, TIP_SIZE_MAX = 200;   // Hover Card and Tooltip Text Size, a percentage (`tipSize`)
  // **Busy Cursor**, in UI / UX Customizations: what turns while a ᝯㄝₓ dialog works - every run log's
  // and Undo History's. `[value, name, frames, ms a frame]`, no frames for the CSS ring. Every
  // one turns clockwise and so has a backward, which Undo History runs (`busyCursor`).
  var BUSY_CURSORS = [
    ['ring', 'Ring', null, 0],
    ['blocks', 'Blocks', '▙▛▜▟', 125],
    ['quarters', 'Quarter Clock', '◴◷◶◵', 125],
    ['moon', 'Half Moon', '◐◓◑◒', 125],
    ['braille', 'Braille', '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏', 80],
    ['dense', 'Dense Braille', '⣾⣷⣯⣟⡿⢿⣻⣽', 80],
  ];
  var BUSY_DEFAULT = 'blocks';
  // The update flash (`updated`): how long it plays, how long it is held after one, and its dimming.
  var FLASH_MS = 2500, FLASH_HOLD_MS = 2000, FLASH_STEP = 0.2, FLASH_FLOOR = 0.2;
  var DEFAULTS = {
    a1TaggerDuration: false,
    a2SelectPaste: false,
    a4HeadingCounts: false,
    a4bFoldGroups: false,
    a4cPendingNotes: true,
    a4dPlayerTime: true,
    a4eAskTicks: true,
    a4fAskDestructive: true,
    a4gAskAll: true,
    a4hAskLeaving: true,
    a4iAskWrites: false,
    a4jAskNative: true,
    a4kVerboseDescriptions: true,
    a4lShowIds: true,
    a4mTagNameSource: '',
    a5LogLinesKept: '',
    a6CaseSensitive: false,
    a6bAllowGifChange: false,
    e3AlsoKnownAs: '',
    a7CardFieldCount: true,
    a8CardFileCount: true,
    a8bCardNoteCount: true,
    a8cCardAltTitleCount: true,
    a8dCardAltStudioCount: true,
    a8eCardSampleCount: true,
    a8fCardBoxCount: true,
    a9HighlightColour: '',
    a9bLinesDrawn: '',
    a9cBusyCursor: '',
    a9dFlashUpdates: true,
    a9eTipTextSize: '',
    a9fTooltipTextSize: '',
    d1GoodColor: '',
    d2AverageColor: '',
    d3BadColor: '',
    d4ErrorBgColor: '',
    d5MatchBgColor: '',
    d6AccentColor: '',
    d7FollowTheme: false,
    b1DevMods: '',
    a0SuiteGroup: false,
    // Undo History. An absent key reads as the default here, and the Plugins tab writes
    // the defaults in once (`seedSettings`) so its boxes show them - which is how two
    // switches can default to on when Stash shows an unset one as off.
    c1JournalKeepDays: '',
    c2JournalSizeMB: '',
    c3JournalSinceBackup: false,
    c4JournalHandEdits: true,
    c5JournalImageRuns: false,
    c6JournalProtect: true,
    c7JournalDeletes: true,
    c7bJournalPictures: false,
    c9JournalSettings: true,
    // What the review's "Take it out of the history" box starts as; the box still decides.
    c8JournalUndoTakesOut: false,
    // Custom Field Names: empty reads as the default (`FIELD_NAMES`); `f0FieldsWas` is the names a field went by before.
    f0FieldsWas: '',
    f1AnnotationsField: '',
    f2AltTitlesField: '',
    f3AltStudiosField: '',
    f4AltTitlesOffField: '',
    f5OfficialNamesField: '',
    f6OfficialEntryField: '',
    f7OfficialTagsField: '',
    f8OfficialPerformersField: '',
    f9ReviewedField: '',
  };
  var _settings = null;
  var _settingsAt = 0;
  var _settingsInFlight = null;

  function settings() { return _settings || DEFAULTS; }

  // **Where every link these plugins draw opens, answered in one place: a new tab.** Every plugin that sets `target` on an
  // anchor asks this rather than naming `_blank`. The user, 2026-12-06: "we should remove that option and always open in a
  // different tab. Always safer" - a link followed in the tab it stands in takes the dialog it stands in with it - and
  // "opening in same tab will be an exception that will need to be justified": an exception is written here, with its reason.
  function linkTarget() { return '_blank'; }

  // ── Notes: a line of your own on an entity's field or value (ᝯㄝₓ Annotator; Stash-Box Sync's reasons) ──
  // The user, 2026-11-13 (ᝯㄝₓ Annotator's design, Q1-Q2): one custom field per entity, entries `key "note" YYYY-MM-DD`, comma-separated,
  // a `"` doubled, read tolerantly - text that is no entry kept after the entries, as `ᱜ╦╦🞮_StashBox_Reviewed` is, so a hand edit in
  // Stash's own row survives. Keys: a field by its name (`title`, `date`); a value that is an entity by its id (`tag:12`), so a rename
  // keeps its note; one that is text by itself (`url:"https://..."`); a value kept off, the stash-box having it, by its name after a
  // minus (`-tag:"Box Name"`). The date is the day the note was last written.
  var NOTE_MAX = 500, NOTE_TEXT_KINDS = { url: 1, alias: 1, alttitle: 1 };
  // An entry `key "note" date "name"`: the date and the name may be missing. The name is what an entity's key - `tag:12` - was named when
  // the note was written, so a note outlives the entity (the user, 2026-11-17: "Should the name be saved with each note so it survives
  // deletion? Yes!").
  var NOTE_RE = /(?:^|,)\s*(-?[a-z][a-z_]*(?::(?:\d+|"(?:[^"]|"")*"))?)\s+"((?:[^"]|"")*)"(?:\s+(\d{4}-\d\d-\d\d))?(?:\s+"((?:[^"]|"")*)")?/g;
  function noteQ(v) { return '"' + String(v == null ? '' : v).replace(/\s+/g, ' ').trim().replace(/"/g, '""') + '"'; }
  // `{ list: [{ key, note, date }], rest }` - `rest` what the field held that is no entry, tidied.
  function notesOf(v) {
    var s = v == null ? '' : String(v), list = [], re = new RegExp(NOTE_RE.source, 'g'), m, rest = '', pos = 0;
    while ((m = re.exec(s))) {
      rest += s.slice(pos, m.index) + ', ';
      list.push({ key: m[1], note: m[2].replace(/""/g, '"'), date: m[3] || '', name: m[4] ? m[4].replace(/""/g, '"') : '' });
      pos = re.lastIndex;
    }
    rest = (rest + s.slice(pos)).replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '').replace(/\s*,[\s,]*/g, ', ');
    return { list: list, rest: rest };
  }
  // The field's text for `list`, `rest` after the entries: a note on one line, an empty one left out.
  function notesText(list, rest) {
    return (list || []).filter(function (n) { return n && n.key && String(n.note == null ? '' : n.note).trim(); })
      .map(function (n) { return n.key + ' ' + noteQ(n.note) + (n.date ? ' ' + n.date : '') + (n.name ? ' ' + noteQ(n.name) : ''); }).concat(rest ? [rest] : []).join(', ');
  }
  // A key: `noteKey('title')`, `noteKey('tag', 12)`, `noteKey('url', 'https://...')`, `noteKey('-tag', 'Box Name')`.
  function noteKey(kind, v) {
    if (v == null || v === '') return String(kind);
    return kind + ':' + (/^\d+$/.test(String(v)) && !NOTE_TEXT_KINDS[kind] && String(kind).charAt(0) !== '-' ? String(v) : noteQ(v));
  }
  // `list` with the note on `key` set: replaced where it is, added at the end where it is not, taken off when `note` is empty. `name`:
  // what the key's entity is named now, else the one kept.
  function noteSet(list, key, note, date, name) {
    var t = String(note == null ? '' : note).replace(/\s+/g, ' ').trim(), out = [], found = false;
    (list || []).forEach(function (n) {
      if (n.key !== key) { out.push(n); return; }
      found = true;
      if (t) out.push({ key: key, note: t, date: date || n.date || '', name: name || n.name || '' });
    });
    if (!found && t) out.push({ key: key, note: t, date: date || '', name: name || '' });
    return out;
  }
  // A time in a note: `@12:34`, `@1:02:03`, `@12:34.5`; `scene 4711 @12:34` names its scene (Stash-Box Sync's reasons, the user,
  // 2026-11-11: "2. Yes as suggested"). One copy for every plugin, moved from Stash-Box Sync (the user, 2026-11-13: "4. Go ahead.").
  // `scene <id> @<time>` (1), `fullscene @<time>` in any case (2) - the full-duration scene of the note's own (the user, 2026-11-18: "a
  // shortcut keyword to designate the full-duration scene (1st one when more than 1) in an annotation? Something like 'fullscene' any
  // capitalisation" - "Go ahead") - and the time (3).
  var TIME_IN = /(?:\b(?:scene\s+(\d+)\s+|(fullscene)\s*))?@(\d{1,3}(?::[0-5]\d){1,2}(?:\.\d+)?)(?!\d|:\d)/gi, URL_IN = /https?:\/\/[^\s"<>]+/gi;
  function timeSecs(s) { return String(s).split(':').reduce(function (a, p) { return a * 60 + parseFloat(p); }, 0); }
  // A note holding a time of its own scene: true there alone, so never carried to another entity nor offered elsewhere. A `fullscene`
  // time is the set's, the same from any of its variants.
  function noteOwnTime(r) {
    var re = new RegExp(TIME_IN.source, 'gi'), m;
    while ((m = re.exec(String(r || '')))) if (!m[1] && !m[2]) return true;
    return false;
  }
  // A note's times of its own scene named by its id - `@1:02` as `scene 4711 @1:02` - for a copy on another scene (the user, 2026-11-19:
  // "when copying an annotation with only @... (no scene id or fullscene) to a variant, automatically add the scene id of the source
  // variant"); a `scene` or `fullscene` time as it is.
  function noteSceneTimes(r, sid) {
    return String(r == null ? '' : r).replace(new RegExp(TIME_IN.source, 'gi'), function (all, id, full, t, at, s) {
      return id || full ? all : (at > 0 && !/\s/.test(s.charAt(at - 1)) ? ' ' : '') + 'scene ' + sid + ' @' + t;
    });
  }
  // A URL as a link opening where Core's links open - http or https only: a "javascript:" value stays text, never something to click.
  // Shown without its `https://` (the user, 2026-11-18: "Trim the leading https:// prefix in all our static displays of URL to save space
  // (keep it in the editboxes of cource, and don't trim the stashbox ones)") - `full` keeps it, as a tooltip, the whole text's place,
  // and Stash-Box Sync's lines, which compare addresses, do - its title and a copy of all it shows whole (`copyWhole`).
  // Its host alone, then an ellipsis where a path follows (the user, 2026-11-19: "no need to wrap to the end. Just stop after full
  // domain shown and then add ..."): a copy taking the ellipsis takes it whole.
  function urlLink(u, cls, full) {
    if (!/^https?:\/\//i.test(String(u))) return el('span', cls || 'gttx-url', u);
    var w = String(u), front = full ? w : w.replace(/^https:\/\//i, ''), path = full ? '' : w.replace(/^https?:\/\/[^\/?#]*/i, '');
    var shown = path && path !== '/' ? front.slice(0, front.length - path.length) + '/\u2026' : front;
    var a = el('a', cls || 'gttx-url', shown);
    if (shown !== w) a.setAttribute('data-gttx-whole', w);
    if (front !== w && shown === front) a.setAttribute('data-gttx-cut', w.slice(0, w.length - front.length));
    a.href = u;
    a.target = linkTarget();
    a.rel = 'noopener noreferrer';
    a.title = 'Open ' + u + '.';
    // Not dragged: a drag across it selects its text, to copy (the user, 2026-11-17: "I can click but not copy the full URL").
    a.draggable = false;
    return a;
  }
  // A time as a link to its scene playing from there: Stash's scene page reads `t` with `Number(t)` (Scene.tsx).
  function timeLink(text, sid, secs, own, opts) {
    var a = el('a', opts.cls || 'gttx-url', text);
    a.href = '/scenes/' + sid + '?t=' + secs;
    a.target = linkTarget();
    a.rel = 'noopener noreferrer';
    a.title = '# Open ' + (own ? 'this scene' : 'scene [' + sid + ']') + ' at ' + tipEsc(text.replace(/^[^@]*@/, '')) + ', in its file as it plays now\n' +
      (opts.never || 'Your own words, never checked.');
    return a;
  }
  // `fullscene @1:02` on scene `sid`: a link to `sid` at once, moved to its full-duration variant as ᝯㄝₓ Scene Variants ranks it - the
  // one its full-scene button opens - when it answers (`fullSceneOf`: `sid` itself where it is no partial); text where it has none, or
  // with no Scene Variants (null).
  var _fullAsks = [], _fullBusy = 0;
  function fullAsked() { var next = _fullAsks.shift(); if (next) next(); else _fullBusy--; }
  function fullLink(text, sid, secs, opts) {
    var api = (coop().api || {}).SceneVariants;
    if (!api || typeof api.fullSceneOf !== 'function') return null;
    var a = timeLink(text, sid, secs, true, opts), at = tipEsc(text.replace(/^[^@]*@/, ''));
    a.title = '# Open the full-duration scene at ' + at + '\nAsking Scene Variants which it is...';
    // Four asked at a time: a list of a thousand such notes asked for every one at once, some 2800 requests (measured 2026-12-08).
    new Promise(function (resolve, reject) {
      _fullAsks.push(function () { Promise.resolve(api.fullSceneOf(sid)).then(resolve, reject).then(fullAsked); });
      if (_fullBusy < 4) { _fullBusy++; _fullAsks.shift()(); }
    }).then(function (full) {
      if (!full) { var up = a.parentNode; if (up) { up.insertBefore(document.createTextNode(text), a); up.removeChild(a); } return; }
      a.href = '/scenes/' + full + '?t=' + secs;
      a.title = '# Open the full-duration scene at ' + at + '\n' + (String(full) === String(sid) ? 'This scene, no partial.' : 'Scene [' + full + ']' +
        ', the one Scene Variants opens for this one.') + '\n' + (opts.never || 'Your own words, never checked.');
    }, function () { /* the link to this scene stays */ });
    return a;
  }
  // `text` into `node`, every http or https URL in it a link, and from `opts.timesFrom` on (0 unless given; -1, none) every time: one of
  // its own scene (`opts.scene`: `{ id, len }`, its longest file in seconds) within that file - past it, text - and `scene <id> @<time>`
  // anywhere. `opts.cls` the links' class, `opts.never` a time link's second line.
  function linkText(node, text, opts) {
    opts = opts || {};
    var spans = [], m, re = new RegExp(URL_IN.source, 'gi'), from = opts.timesFrom == null ? 0 : opts.timesFrom, scene = opts.scene;
    while ((m = re.exec(text))) {
      var u = m[0].replace(/[.,;:!?)\]]+$/, '');
      spans.push({ at: m.index, end: m.index + u.length, node: urlLink(u, opts.cls, opts.full) });
      re.lastIndex = m.index + u.length;
    }
    var tr = new RegExp(TIME_IN.source, 'gi');
    tr.lastIndex = from === -1 ? text.length : from;
    while (from !== -1 && (m = tr.exec(text))) {
      var at = m.index, end = at + m[0].length, sid = m[1] || (scene ? scene.id : ''), secs = timeSecs(m[3]);
      if (!sid || (!m[1] && !m[2] && !(secs < scene.len)) || spans.some(function (x) { return at < x.end && x.at < end; })) continue;
      var link = m[2] ? fullLink(m[0], sid, secs, opts) : timeLink(m[0], sid, secs, !m[1], opts);
      if (link) spans.push({ at: at, end: end, node: link });
    }
    spans.sort(function (a, b) { return a.at - b.at; });
    var pos = 0;
    spans.forEach(function (x) {
      if (x.at > pos) node.appendChild(document.createTextNode(text.slice(pos, x.at)));
      node.appendChild(x.node);
      pos = x.end;
    });
    if (pos < text.length) node.appendChild(document.createTextNode(text.slice(pos)));
  }

  // **Whether an id follows a name on screen** (Show [id] After an Entity's Name; the user, 2026-12-08: "b for lines, the exact
  // helper everywhere else"). `idTag(id, name)` is the ` [id]` of text only the screen reads - a link, a heading, a tooltip -
  // and nothing while the switch is off; given a `name` that is empty it stays, the id being all that says which entity it is.
  // Text that is also a log's, a record's or a field's is written whole, and `idMarks(node)` puts away, in what is drawn of it,
  // each id that follows a closing quote: `"Beach Day" [412]`. A title holding `" [12]` loses that piece on screen, never in a file.
  function showIds() { return truthy(settings().a4lShowIds); }
  function idTag(id, name) { return showIds() || (arguments.length > 1 && !trim(name == null ? '' : String(name)).replace(UNNAMED, '')) ? ' [' + id + ']' : ''; }
  // `text` less the ` [id]` it ends with, while the switch is off: a link drawn from text a log keeps whole. `keep`: what stands
  // before it is no name - "Scene" - so the id stays, as it does after `entityText`'s words for no name and no file.
  var UNNAMED = /^Untitled [A-Z][a-z]+(?: [A-Z][a-z]+)?$|"(?:unknown|unnamed)"$|^(?:unknown|unnamed)$/;
  function idCut(text, id, keep) {
    var t = String(text == null ? '' : text), tail = ' [' + id + ']';
    if (showIds() || keep || t.length <= tail.length || t.slice(-tail.length) !== tail) return t;
    return UNNAMED.test(t.slice(0, -tail.length)) ? t : t.slice(0, -tail.length);
  }
  var ID_AFTER_QUOTE = /" \[\d+\]/;
  function idMarks(node) {
    if (!node || showIds()) return node;
    for (var i = 0; i < node.childNodes.length; i++) {
      var c = node.childNodes[i];
      if (c.nodeType === 1) { if (!hasClass(c, 'gttx-idtag')) idMarks(c); continue; }
      var v = c.nodeType === 3 ? String(c.nodeValue) : '', m = ID_AFTER_QUOTE.exec(v);
      if (!m) continue;
      injectStyle();
      var end = m.index + m[0].length, hid = el('span', 'gttx-idtag', v.slice(m.index + 1, end));
      c.nodeValue = v.slice(0, m.index + 1);
      node.insertBefore(hid, c.nextSibling);
      if (end < v.length) node.insertBefore(document.createTextNode(v.slice(end)), hid.nextSibling);   // read by the next turn
    }
    return node;
  }

  // **Where every text search's Case-sensitive box starts**, one setting for every plugin
  // that has such a box. Read fresh, because it is changed on Stash's settings page, which
  // nothing here hears, often just before the dialog it steers is opened. An unreadable
  // setting is the default: off.
  function caseSensitive() {
    return loadSettings(true).then(function (s) { return truthy(s.a6CaseSensitive); });
  }

  // `toLowerCase()` made length-preserving, for text searches that record positions in
  // the folded string and slice the original at them. 'İ' (U+0130) lower-cases to 'i' plus
  // a combining dot - two units for one - so it is taken to a plain 'i' first; checked
  // against every code point, it is the only one. A caller still compares lengths, for an
  // engine whose case tables say otherwise.
  function fold(text) {
    return String(text).replace(/\u0130/g, 'i').toLowerCase();
  }

  // ── Tag-name settings: one resolver for every plugin's tag boxes ─────────
  //
  // A box naming a tag is matched by its exact name first (any case); then by the id it matched
  // last time - only while the box still holds the name it matched under, so an edit is never
  // undone - which follows a rename; then by an alias. The name goes first so that a database
  // restored under reused ids never moves a box that still names a tag onto a different one.
  // The box is then written with the name Source For Tag Names Set By Default In Settings asks for:
  // GTTx Tag Names, the tag's name; a stash-box, its official name there - recorded by Stash-Box
  // Sync in the tag's official-names field - while that is the tag's name or an alias and no other
  // tag's, else the tag's name, and `why` says why.
  var OFFICIAL_SOURCE = 'StashDB';
  // A stash-box is named as Stash-Box Sync names it in an official-names entry: the box itself, by its host where it is none
  // of the five. `BOX_ORDER`: the order they are offered in, and the first of them Stash lists is a fresh install's source
  // (the user, 2026-12-08: "'StashDB' (new default if present), 'FansDB', (new default if present and previous is not)").
  var BOX_PROVIDERS = { 'stashdb.org': 'StashDB', 'fansdb.cc': 'FansDB', 'pmvstash.org': 'PMVStash', 'javstash.org': 'JAVStash', 'theporndb.net': 'ThePornDB' };
  var BOX_ORDER = ['StashDB', 'FansDB', 'PMVStash', 'JAVStash', 'ThePornDB'];
  function sourceName(v) {
    var n = trim(v == null ? '' : String(v));
    return BOX_ORDER.filter(function (b) { return b.toLowerCase() === n.toLowerCase(); })[0] || n;
  }
  // `names`: Stash's stash-boxes, `{ endpoint: name }` (`stashBoxNames`), null where they could not be read.
  function sourceBoxes(names) {
    var seen = {}, out = [];
    Object.keys(names || {}).forEach(function (ep) {
      var host = String(ep).replace(/^[a-z]+:\/\//i, '').replace(/[/:].*$/, '').toLowerCase().replace(/^www\./, ''), p = BOX_PROVIDERS[host] || host;
      if (p && !seen[p]) { seen[p] = true; out.push(p); }
    });
    var rank = function (b) { var at = BOX_ORDER.indexOf(b); return at === -1 ? BOX_ORDER.length : at; };
    return out.sort(function (a, b) { return (rank(a) - rank(b)) || a.localeCompare(b); });
  }
  // COMPAT: a switch and a source, two settings, e1OfficialTagNames and e2OfficialNameSource (since GTTxCore 6.79.0); remove when no stored map holds the switch without a4mTagNameSource.
  function carriedSource(raw) {
    return truthy((raw || {}).e1OfficialTagNames) ? sourceName(raw.e2OfficialNameSource) || OFFICIAL_SOURCE : '';
  }
  // The official-names field: `Box:"value", Other:"value"`, a `"` in a value doubled. Read
  // tolerantly - an entry it cannot read is passed over - in the order written.
  function officialNames(v) {
    var out = {}, re = /([^:,"]+?)\s*:\s*"((?:[^"]|"")*)"/g, m, str = v == null ? '' : String(v);
    while ((m = re.exec(str))) out[trim(m[1])] = m[2].replace(/""/g, '"');
    return out;
  }
  // The source, as a switch and a stash-box; `fresh` reads it again, as an audit or a dialog opening should.
  // Unreadable, the switch is off.
  function officialTagNames(fresh) {
    return loadSettings(!!fresh).then(function (s) {
      var src = sourceName(s.a4mTagNameSource);
      return { on: !!src, source: src || OFFICIAL_SOURCE };
    }, function () { return { on: false, source: OFFICIAL_SOURCE }; });
  }
  // `tags`: `{ id, name, aliases, custom_fields }` each - the field only where the switch is to work.
  function tagIndex(tags) {
    var byId = {}, byName = {}, byLower = {}, byAlias = {}, byAny = {};
    (tags || []).forEach(function (t) {
      var id = String(t.id);
      byId[id] = t;
      byName[t.name] = byName[t.name] || t;
      var low = String(t.name).toLowerCase();
      byLower[low] = byLower[low] || t;
      (byAny[low] = byAny[low] || []).push(id);
      (t.aliases || []).forEach(function (a) {
        var l = String(a).toLowerCase();
        byAlias[l] = byAlias[l] || t;
        if ((byAny[l] = byAny[l] || []).indexOf(id) === -1) byAny[l].push(id);
      });
    });
    return { byId: byId, byName: byName, byLower: byLower, byAlias: byAlias, byAny: byAny };
  }
  // `{ name }` - the tag's own spelling of its official name - or `{ why }` where one is recorded but
  // cannot be used, or `{}` where none is recorded for `source`.
  function officialNameOf(t, ix, source) {
    var map = officialNames(((t && t.custom_fields) || {})[(_fieldNames || {}).officialNames]);
    var key = Object.keys(map).filter(function (k) { return k.toLowerCase() === String(source).toLowerCase(); })[0];
    var o = key ? trim(map[key]) : '';
    if (!o) return {};
    var low = o.toLowerCase();
    var own = [t.name].concat(t.aliases || []).filter(function (a) { return String(a).toLowerCase() === low; })[0];
    if (!own) return { why: 'its ' + key + ' name "' + o + '" is not among its aliases' };
    var others = (ix.byAny[low] || []).filter(function (id) { return id !== String(t.id); });
    if (others.length) {
      return { why: 'its ' + key + ' name "' + o + '" is also ' + others.map(function (id) { return '"' + ix.byId[id].name + '"'; }).join(', ') + '\'s' };
    }
    return { name: own };
  }
  // `{ id, name, how, why }`: `id` null where no tag has the name, `name` what the box should hold,
  // `how` what moved it - 'name' (nothing), 'case', 'renamed', 'alias', 'official' - and `why` where
  // an official name was recorded but not used. `kept`: `{ id, name }` the box matched last time.
  // `mode`: `officialTagNames()`'s answer, off where left out.
  function resolveTagSetting(name, kept, ix, mode) {
    var n = trim(name);
    if (!n) return null;
    var t = ix.byName[n] || ix.byLower[n.toLowerCase()], how = 'name';
    if (t) how = n === t.name ? 'name' : 'case';
    else {
      t = kept && typeof kept === 'object' && kept.name === n ? ix.byId[String(kept.id)] : null;
      if (t) how = 'renamed';
      else {
        t = ix.byAlias[n.toLowerCase()];
        if (!t) return { id: null, name: n, how: 'none' };
        how = 'alias';
      }
    }
    var want = t.name, why = '';
    if (mode && mode.on) {
      var o = officialNameOf(t, ix, mode.source);
      if (o.name) want = o.name;
      else why = o.why || '';
    }
    if (want === n) return { id: String(t.id), name: n, how: 'name', why: why };
    return { id: String(t.id), name: want, how: mode && mode.on && want !== t.name ? 'official' : how, why: why };
  }

  // ── The names of the custom fields ᝯㄝₓ plugins keep ─────────────────────
  //
  // Every custom field a plugin keeps goes by a name a setting gives (the user, 2026-11-23: "It should be a configurable
  // setting, like other GTTx_* CFs. Make sure all are configurable"). The nine several plugins share are Core's own settings
  // (**Custom Field Names...**); the others stay in the plugin that had them, and this table knows where. A plugin takes a name
  // from `fieldNames(plugins)` - the map its own settings read answered (`pluginConfig`) - and never from a constant, so
  // nothing is read or written under a default before the settings are known. `shares`: fields meant to go by one name.
  // `was`: former defaults, offered for a rename while anything still carries one.
  var FIELD_NAMES = [
    { key: 'notes', id: PLUGIN_ID, setting: 'f1AnnotationsField', dflt: 'ᱜ╦╦🞮_Annotations', was: ['ᱜ╦╦🞮_Notes'], label: 'Annotations Field',
      tip: 'Where ᝯㄝₓ Annotator keeps an entity\'s annotations, and Stash-Box Sync, Performer Auto-Tag and Alternate Titles & Studios the reason of a review.' },
    { key: 'altTitles', id: PLUGIN_ID, setting: 'f2AltTitlesField', dflt: 'ᱜ╦╦🞮_Alternate_Titles', was: [], label: 'Alternate Titles Field',
      tip: 'Where ᝯㄝₓ Alternate Titles & Studios keeps the other titles a scene is known by, one per line.' },
    { key: 'altStudios', id: PLUGIN_ID, setting: 'f3AltStudiosField', dflt: 'ᱜ╦╦🞮_Alternate_Studios', was: [], label: 'Alternate Studios Field',
      tip: 'Where ᝯㄝₓ Alternate Titles & Studios keeps the other studios a scene was released by, one per line.' },
    { key: 'altTitlesOff', id: PLUGIN_ID, setting: 'f4AltTitlesOffField', dflt: 'ᱜ╦╦🞮_Alternate_Titles_Off', was: [], label: 'Alternate Titles Kept Off Field',
      tip: 'Where ᝯㄝₓ Alternate Titles & Studios keeps the titles kept off a scene, one per line.' },
    { key: 'officialNames', id: PLUGIN_ID, setting: 'f5OfficialNamesField', dflt: 'ᱜ╦╦🞮_StashBox_Official_Names', was: [], label: 'Stash-Box Official Names Field',
      tip: 'Where ᝯㄝₓ Stash-Box Sync records the name each stash-box gives an entity.' },
    { key: 'officialEntry', id: PLUGIN_ID, setting: 'f6OfficialEntryField', dflt: 'ᱜ╦╦🞮_StashBox_Official_Entry', was: [], label: 'Stash-Box Official Entry Field',
      tip: 'Where ᝯㄝₓ Stash-Box Sync records each stash-box\'s entry of an entity as it last compared it.' },
    { key: 'officialTags', id: PLUGIN_ID, setting: 'f7OfficialTagsField', dflt: 'ᱜ╦╦🞮_StashBox_Official_Tags', was: [], label: 'Stash-Box Official Tags Field',
      tip: 'Where ᝯㄝₓ Stash-Box Sync records the tags a stash-box\'s entry of a scene holds.' },
    { key: 'officialPerformers', id: PLUGIN_ID, setting: 'f8OfficialPerformersField', dflt: 'ᱜ╦╦🞮_StashBox_Official_Performers', was: [], label: 'Stash-Box Official Performers Field',
      tip: 'Where ᝯㄝₓ Stash-Box Sync records the performers a stash-box\'s entry of a scene holds.' },
    { key: 'reviewed', id: PLUGIN_ID, setting: 'f9ReviewedField', dflt: 'ᱜ╦╦🞮_StashBox_Reviewed', was: [], label: 'Stash-Box Reviewed Field',
      tip: 'Where ᝯㄝₓ Stash-Box Sync keeps an entity\'s reviews: what you kept or dismissed against a stash-box, and when.' },
    { key: 'ocExclude', id: 'OrphanCleanup', setting: 'a4ExcludeWithCustomFieldName', dflt: 'ᱜ╦╦🞮_Do_Not_Clean_Up_Orphan', label: 'Orphan Cleanup\'s exclusion field' },
    { key: 'patIgnore', id: 'PerformerAutoTag', setting: 'e1IgnoreField', dflt: 'ᱜ╦╦🞮_Perf_Auto_Tag_Perf_Ignore', label: 'Performer Auto-Tag\'s Ignore field' },
    { key: 'patKeep', id: 'PerformerAutoTag', setting: 'e2KeepField', dflt: 'ᱜ╦╦🞮_Perf_Auto_Tag_Tags_Kept', label: 'Performer Auto-Tag\'s Keep field' },
    { key: 'patKeepOff', id: 'PerformerAutoTag', setting: 'e4KeepOffField', dflt: 'ᱜ╦╦🞮_Perf_Auto_Tag_Tags_Keep_Off', label: 'Performer Auto-Tag\'s Keep Off field' },
    { key: 'nptNamespace', id: 'NormalizeParentTags', setting: 'c5ExcludeAddTagWithCustomFieldName', dflt: 'ᱜ╦╦🞮_Tag_Namespace', shares: 'namespace', label: 'Normalize Parent Tags\' namespace field' },
    { key: 'ptpExclude', id: 'PropagateTagsAndPerformers', setting: 'f4ExcludeTagWithCustomFieldName', dflt: 'ᱜ╦╦🞮_Do_Not_Propagate_Tag', label: 'Propagate\'s exclusion field' },
    { key: 'cfbeHide', id: 'CustomFieldsBulkEditor', setting: 'c1ExcludeFromAddListField', dflt: 'ᱜ╦╦🞮_exclude_from_add_list', label: 'Custom Fields Bulk Editor\'s hide field' },
    { key: 'sfmFilename', id: 'SceneFilenameManager', setting: 'a1FilenameField', dflt: 'ᱜ╦╦🞮_Original_Filename', emptyDefault: true, label: 'Scene Filename Manager\'s original filename field' },
    { key: 'svrStashId', id: 'SceneVariants', setting: 'a3VariantStashIdField', dflt: 'ᱜ╦╦🞮_Variant_Stash_ID', label: 'Scene Variants\' variant stash-id field' },
    { key: 'svrBaseName', id: 'SceneVariants', setting: 'e3BaseNameField', dflt: 'ᱜ╦╦🞮_Variant_Base_Name', label: 'Scene Variants\' base name field' },
    { key: 'svrNoRename', id: 'SceneVariants', setting: 'e4NoRenameField', dflt: 'ᱜ╦╦🞮_Do_Not_Auto_Rename', label: 'Scene Variants\' no-rename field' },
  ];
  // A plugin Core does not name adds its own: `[{ key, id, setting, dflt, shares, was, label }]`, a key added once.
  function fieldNameRegister(list) {
    (list || []).forEach(function (f) {
      if (f && f.key && f.id && f.setting && !FIELD_NAMES.some(function (o) { return o.key === f.key; })) FIELD_NAMES.push(f);
    });
    if (_fieldNames) _fieldNames = fieldNames(_pluginsRaw);
    if (_startNames) _startNames = fieldNames(_pluginsRaw);
  }
  function fieldReg(id, setting) {
    for (var i = 0; i < FIELD_NAMES.length; i++) if (FIELD_NAMES[i].id === id && FIELD_NAMES[i].setting === setting) return FIELD_NAMES[i];
    return null;
  }
  // The names in force, from `pluginConfig`'s map: `{ notes: '...', altTitles: '...', ... }`. Null for no map - the names are
  // then unknown, and a caller does nothing under one. A Core name left empty is its default; another plugin's left empty is
  // empty, which there turns its feature off, and one never stored is its default.
  // What an empty box stands for: the default, for Core's own and a field marked `emptyDefault`; no field at all for the rest.
  function fieldEmptyName(f) { return f.id === PLUGIN_ID || f.emptyDefault ? f.dflt : ''; }
  function fieldNames(plugins) {
    if (!plugins) return null;
    var out = {};
    FIELD_NAMES.forEach(function (f) {
      var m = plugins[f.id] || {}, v = hasOwn(m, f.setting) && m[f.setting] != null ? String(m[f.setting]).trim() : null;
      out[f.key] = v === null || (v === '' && fieldEmptyName(f)) ? f.dflt : v;
    });
    return out;
  }
  // As Core's own last settings read had them: null until one has landed.
  var _fieldNames = null;
  function fieldNamesNow() { return _fieldNames; }
  // A plugin binding the shared names starts once they are read and keeps them for the page (`whenFieldNames`): its texts,
  // its queries and its writes then agree, and none runs under a default before the settings are known. `fn` is called once,
  // after the first read that lands; a read that fails is asked again, every few seconds, while anything waits.
  var _namesWaiting = [], _namesRetry = null, NAMES_RETRY_MS = 5000;
  function whenFieldNames(fn) {
    if (_fieldNames) { fn(_fieldNames); return; }
    _namesWaiting.push(fn);
    namesAsk();
  }
  function namesAsk() {
    loadSettings(false).then(function () {
      if (_fieldNames || !_namesWaiting.length || _namesRetry) return;
      _namesRetry = setTimeout(function () { _namesRetry = null; namesAsk(); }, NAMES_RETRY_MS);
    });
  }
  // The names a read answered: the first is what the page's plugins started with; a later one that gives a shared field
  // another name - saved here, or in another tab - puts a bar across the page until it is reloaded (`namesChangedBar`).
  var _startNames = null, NAMES_HELD = ['nptNamespace', 'cfbeHide', 'ptpExclude'];
  function namesRead(names) {
    _fieldNames = names;
    if (!names) return;
    if (!_startNames) _startNames = names;
    var waiting = _namesWaiting;
    _namesWaiting = [];
    waiting.forEach(function (fn) { try { fn(names); } catch (e) { if (window.console && console.error) console.error('[gttxcore] a plugin failed to start', e); } });
    // Those a plugin keeps for the page: Core's nine, and the three another plugin reads of a sibling's (`NAMES_HELD`).
    var moved = FIELD_NAMES.filter(function (f) { return (f.id === PLUGIN_ID || NAMES_HELD.indexOf(f.key) !== -1) && _startNames[f.key] !== names[f.key]; });
    namesChangedBar(moved);
  }
  function namesChangedBar(moved) {
    var bar = document.getElementById ? document.getElementById('gttxcore-namesbar') : null;
    if (!moved.length) { if (bar && bar.parentNode) bar.parentNode.removeChild(bar); return; }
    var text = 'ᝯㄝₓ: ' + moved.map(function (f) { return (f.id === PLUGIN_ID ? 'the ' : '') + f.label; }).join(', ') + (moved.length === 1 ? ' has' : ' have') +
      ' a new name in the settings. The plugins on this page still read and write under the old one until it is reloaded.';
    if (bar) { if (bar.firstChild.textContent !== text) bar.firstChild.textContent = text; return; }
    if (!document.body) return;
    injectStyle();
    bar = el('div', 'gttxcore-namesbar');
    bar.id = 'gttxcore-namesbar';
    bar.appendChild(el('span', null, text));
    var b = bar.appendChild(reloadButton('btn btn-danger btn-sm', 'margin-left:.6rem;'));
    b.title = '# Reload this page\nSo every ᝯㄝₓ plugin on it takes the custom field names the settings now give. Anything typed and not saved on this page is lost.';
    document.body.appendChild(bar);
  }
  // Why Stash, or these plugins, would not take `value` as `reg`'s name - '' where they would. `pending`: names typed and not
  // saved, by key. Stash takes 64 bytes at most (`pkg/sqlite/custom_fields.go`, `maxCustomFieldNameLength`) and no outer
  // space; two fields under one name would hold two formats, and whether Stash tells names apart by letter case is not known,
  // so a name another field has in any case is refused.
  function fieldNameProblem(reg, value, pending) {
    var v = String(value == null ? '' : value);
    if (!v.trim()) return '';
    if (v !== v.trim()) return 'A name cannot start or end with a space.';
    var bytes = v.length;
    try { bytes = unescape(encodeURIComponent(v)).length; } catch (e) { return 'A name cannot hold half a character.'; }
    if (bytes > 64) return 'Stash takes a name of 64 bytes at most; this one is ' + bytes + '.';
    var now = fieldNames(_pluginsRaw) || {}, clash = '';
    FIELD_NAMES.forEach(function (o) {
      if (clash || o === reg || (reg.shares && reg.shares === o.shares)) return;
      var other = pending && hasOwn(pending, o.key) ? pending[o.key] : now[o.key];
      if (other && String(other).trim().toLowerCase() === v.toLowerCase()) clash = 'The ' + (o.id === PLUGIN_ID ? o.label : o.label) + ' already goes by this name.';
    });
    return clash;
  }
  // The names a field went by before, still to look for: those recorded as its setting changed (`f0FieldsWas`, a JSON map of
  // key to names) and its former defaults - less the name it goes by now.
  function fieldsWas() {
    try { var m = JSON.parse(settings().f0FieldsWas || '{}'); return m && typeof m === 'object' ? m : {}; } catch (e) { return {}; }
  }
  function fieldFormer(reg, now) {
    var out = [];
    (fieldsWas()[reg.key] || []).concat(reg.was || []).forEach(function (n) {
      n = String(n || '').trim();
      if (n && n !== now && out.indexOf(n) === -1) out.push(n);
    });
    return out;
  }
  // A setting's name changed: the old one recorded, the new one - and any recorded name nothing carries any more - taken off.
  // `changes`: [{ reg, from, to }]. Read fresh, written whole.
  function fieldsWasRecord(changes) {
    return loadSettings(true).then(function () {
      var was = fieldsWas();
      changes.forEach(function (c) {
        var list = (was[c.reg.key] || []).filter(function (n) { return n !== c.to && n !== c.from && _fieldCounts[n] !== 0; });
        if (c.from && c.from !== c.to) list.push(c.from);
        if (list.length) was[c.reg.key] = list.slice(-5); else delete was[c.reg.key];
      });
      return writeOwnSettings({ f0FieldsWas: JSON.stringify(was) });
    });
  }
  // How many entities carry a field, asked once a name for the page - a fresh count where `again`.
  var _fieldCounts = {};
  function fieldCarrierCount(name, again) {
    if (!again && typeof _fieldCounts[name] === 'number') return Promise.resolve(_fieldCounts[name]);
    delete _cfCarriers[name];
    return cfTipCarriers(name).then(function (r) { if (r) _fieldCounts[name] = r.total; return r ? r.total : null; });
  }
  // For Custom Fields Bulk Editor's dialog (the user, 2026-11-23: "I thought that a rename in the settings would trigger a
  // rename offer in CFBE"; a setting follows a rename made by hand: "yes"). The settings naming `name` now, of Core and of
  // each plugin with stored settings; every former name with the name its field goes by now, for an offer where one is
  // still carried; and a rename made by hand followed into those settings, the old name recorded as former.
  function fieldNamedBy(name) {
    var now = fieldNames(_pluginsRaw) || {};
    return FIELD_NAMES.filter(function (f) { return now[f.key] === name && (f.id === PLUGIN_ID || hasOwn(_pluginsRaw || {}, f.id)); });
  }
  function fieldRenamesWaiting() {
    var now = fieldNames(_pluginsRaw), out = [];
    if (!now) return out;
    FIELD_NAMES.forEach(function (f) {
      if (now[f.key]) fieldFormer(f, now[f.key]).forEach(function (n) { out.push({ label: f.label, from: n, to: now[f.key] }); });
    });
    return out;
  }
  function fieldRenameProblem(from, to) {
    var bad = '';
    fieldNamedBy(from).forEach(function (r) { bad = bad || fieldNameProblem(r, to); });
    return bad;
  }
  function fieldNameFollow(from, to) {
    var regs = fieldNamedBy(from), bad = fieldRenameProblem(from, to), byId = {}, chain = Promise.resolve();
    if (!regs.length) return Promise.resolve([]);
    if (bad) return Promise.reject(new Error(bad));
    regs.forEach(function (r) { (byId[r.id] = byId[r.id] || {})[r.setting] = to; });
    Object.keys(byId).forEach(function (id) {
      chain = chain.then(function () { return id === PLUGIN_ID ? writeOwnSettings(byId[id]) : writePluginSettings(id, byId[id], 'GTTxCoreFieldFollow'); });
    });
    return chain.then(function () { return fieldsWasRecord(regs.map(function (r) { return { reg: r, from: from, to: to }; })); })
      .then(function () { return regs.map(function (r) { return r.label; }); });
  }
  // The rename of what still carries `old` to `now`: Custom Fields Bulk Editor's, in its own dialog, written by its Apply.
  function fieldRenameApi() {
    var api = coop().api && coop().api.CustomFieldsBulkEditor;
    return api && typeof api.openRename === 'function' ? api : null;
  }

  // ── The custom fields ᝯㄝₓ plugins keep for themselves ───────────────────
  //
  // Every field whose name opens with the collection's mark, and the names the plugins' settings
  // give theirs. Rewriting one by text breaks its owner - Scene Filename Manager's archive is how it
  // restores a file's name, Scene Variants' how it keeps a variant's stash-ids, Custom Fields Bulk
  // Editor's hide field what keeps an entity out of the add lists - so De-Spicer, Find &
  // Replace and Entity Name Maintainer leave them alone. `plugins` is `pluginConfig`'s
  // map, or null where it could not be read: the mark alone then. Answers a test, `owned(key)`.
  var OWNED_PREFIX = 'ᱜ╦╦🞮_';
  function ownedFields(plugins) {
    var named = {}, names = fieldNames(plugins) || {};
    FIELD_NAMES.forEach(function (f) { if (names[f.key]) named[names[f.key]] = f.id; });
    return function (key) { return String(key).indexOf(OWNED_PREFIX) === 0 || hasOwn(named, String(key)); };
  }

  // Each one named in the Highlighted Text Color, on an entity's page and in its Edit tab's Custom Fields (the user, 2026-11-17: "Can
  // we make the GTTx CFs appear highlighted orange?" - "go ahead with name only, Highlighted Text Color, on the page and in the Edit
  // tab"). Stash's markup (`Shared/CustomFields.tsx`): a `DetailItem` per field, its name in `.detail-item-title`, a colon after it
  // where full width; in the editor a `.custom-fields-row` per field, its name the `label` in `.custom-fields-field`. The names the
  // settings give read once a page load, the mark alone until then.
  var _ownedTest = null;
  function ownedFieldTick() {
    var names = document.querySelectorAll ? document.querySelectorAll('.custom-fields .detail-item-title, .custom-fields-row .custom-fields-field label') : [];
    if (!names.length) return;
    if (!_ownedTest) {
      _ownedTest = ownedFields(null);
      pluginConfig(false).then(function (d) { _ownedTest = ownedFields(((d || {}).configuration || {}).plugins); }, function () {});
    }
    Array.prototype.forEach.call(names, function (n) {
      var on = _ownedTest(String(n.textContent).replace(/:\s*$/, '').trim());
      if (on !== n.classList.contains('gttx-cf-owned')) { if (on) n.classList.add('gttx-cf-owned'); else n.classList.remove('gttx-cf-owned'); }
    });
  }

  // Stash's own hover over a value cut short (`Shared/TruncatedText.tsx`: a `.TruncatedText-tooltip`) shows a JSON record as one
  // run-on line; here it is shown indented (the user, 2026-12-02, of the Stash-Box Official Entry field: "Format the JSON indented
  // if possible"). The text node React wrote is kept and its words changed, so React still owns it; a record too long for any
  // tooltip - the face samples' - is left as it is.
  var JSON_TIP_MAX = 8000;
  function jsonTipTick() {
    var tips = document.querySelectorAll ? document.querySelectorAll('.TruncatedText-tooltip .tooltip-inner') : [], i, t, node, text, o, changed = false;
    for (i = 0; i < tips.length; i++) {
      t = tips[i];
      node = t.firstChild;
      if (!node || node.nodeType !== 3 || node !== t.lastChild) continue;
      // Read once per text: Stash writing another value into the same tooltip is read again.
      if (t._gttxJson === node.nodeValue) continue;
      text = String(node.nodeValue || '').trim();
      o = null;
      if (text.length <= JSON_TIP_MAX && /^[\[{]/.test(text)) { try { o = JSON.parse(text); } catch (e) { o = null; } }
      o = o && typeof o === 'object' ? o : null;
      if (o) { node.nodeValue = JSON.stringify(o, null, 2); changed = true; }
      toggleClass(t, 'gttx-json-tip', !!o);
      t._gttxJson = node.nodeValue;
    }
    // The tooltip was placed for the one line: Stash's overlay places it again on a resize.
    if (changed && window.dispatchEvent && typeof window.Event === 'function') window.dispatchEvent(new window.Event('resize'));
  }

  // ── Edited, not saved ─────────────────────────────────────────────────────
  // A field of an Edit form changed since it was saved carries a note in the margin until Save writes it (the user, 2026-11-17: "When
  // something changes in an edit box and it requires a save: Keep a warning note on the side/margin (preferrably on the right, unless
  // no space) to indicate that the field was edited, but save is still pending"). Stash's forms (read: `utils/form.tsx` `renderField`,
  // a `.form-group[data-field]` row, label then its box's column; `Shared/CustomFields.tsx`, a `.custom-fields-row` per field;
  // `SceneEditPanel.tsx` and its gallery and image twins, Save the `.edit-button.btn-primary`; the studio, tag and group panels'
  // `DetailsEditNavbar`, `button.save` beside the form; the performer panel's own green one, `pendSave`): Save is off while the form is as saved, Formik's `dirty` - so each row
  // as it stands then is its baseline, and while Save is on a row that differs from it carries the note. A plugin's own row joins by
  // `data-gttx-row`. To the right of the row's box where the row leaves room, else under it.
  // shortcut: Save is off too while a field fails Stash's check, so an edit made before that is taken as saved; a check message is seen.
  var PEND_FORMS = ['scene-edit-details', 'gallery-edit-details', 'image-edit-details', 'performer-edit', 'studio-edit', 'tag-edit', 'group-edit'];
  var PEND_ROWS = '.form-group[data-field], .custom-fields-row, [data-gttx-row]';
  var PEND_ROOM = 96;   // px the note needs right of its box
  var PEND_TIP = '# Edited, not saved yet\nStash\'s **Save** writes it; leaving the page first asks whether to.';
  var PEND_GONE_TIP = '# Taken out of this list, not saved yet\nStash\'s **Save** removes it for good; leaving the page first asks whether to.';
  var _pend = {};       // form id -> { at: the address, base: { row key: what it held } }
  function pendRows(form) {
    var out = [], seen = {};
    Array.prototype.forEach.call(form.querySelectorAll(PEND_ROWS), function (r) {
      if (r.querySelector(PEND_ROWS) || hasClass(r, 'custom-fields-new')) return;   // the innermost rows alone; not the empty one for a new field
      var lab = hasClass(r, 'custom-fields-row') ? r.querySelector('.custom-fields-field') : null;
      var k = r.getAttribute('data-gttx-row') || r.getAttribute('data-field') || 'cf:' + (lab ? String(lab.textContent).trim() : '');
      if (seen[k]) k += '#' + (seen[k]++); else seen[k] = 1;
      out.push({ key: k, row: r });
    });
    return out;
  }
  // What a row holds: its boxes' values, its switches, the names a picker shows - never a picker's search text, nor the note itself.
  function pendSig(row) {
    var parts = [];
    Array.prototype.forEach.call(row.querySelectorAll('input, textarea, select, .react-select__single-value, .react-select__multi-value__label'), function (n) {
      if (n.closest && (n.closest('.gttx-pending-note') || n.closest('.react-select__input-container'))) return;
      if (n.tagName === 'INPUT' && (n.type === 'checkbox' || n.type === 'radio')) parts.push(n.checked ? '1' : '0');
      else if (n.tagName === 'INPUT' && n.type === 'file') return;
      else parts.push(/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName) ? String(n.value) : String(n.textContent));
    });
    return parts.join('\u0001');
  }
  // A scene's, gallery's or image's Save in its form; a studio's, tag's or group's the navbar's `button.save`; a performer's its own
  // `.details-edit` row's green one (read: `PerformerEditPanel.tsx` `renderButtons`).
  function pendSave(form) {
    var mine = form.querySelector('.edit-button.btn-primary'), up = form.parentNode;
    return mine || (up ? up.querySelector('button.save') || up.querySelector('.details-edit .btn-success') : null);
  }
  function pendTick() {
    if (!document.getElementById) return;
    var show = truthy(settings().a4cPendingNotes);
    PEND_FORMS.forEach(function (id) {
      var form = document.getElementById(id), st = _pend[id], at = window.location.pathname;
      if (!form) { if (st) delete _pend[id]; return; }
      if (!st || st.at !== at) st = _pend[id] = { at: at, base: null, lines: null };
      var save = pendSave(form), rows = pendRows(form), on = {};
      if (save && save.disabled) {
        st.base = {};
        st.lines = {};
        rows.forEach(function (r) { st.base[r.key] = pendSig(r.row); st.lines[r.key] = pendLines(r.row).map(lineValue).filter(Boolean); });
      } else if (save && st.base) {
        rows.forEach(function (r) { if (!hasOwn(st.base, r.key) || st.base[r.key] !== pendSig(r.row)) on[r.key] = true; });
      }
      // A list of lines - aliases, URLs (Stash's `Shared/StringListInput.tsx`, an `.input-group` a line): the note beside each line
      // added or typed since the save, the row's own where a removal or a new order alone tells it (the user, 2026-11-17: "When
      // editing Aliases, the 'Not Save' is not displayed on the newly added line but at the top. Would prefer after each edited line").
      // A line taken out is said on the list's empty line, the one a new value is typed in, and not on the first line, which did
      // not change (the user, 2026-12-08: "A better option would be to put 'Deleted URL not saved' on the empty URL box"). A line
      // typed over is an edit, not a removal: it has its own note.
      rows.forEach(function (r) {
        var changed = show && !!on[r.key], left = ((st.lines || {})[r.key] || []).slice(), marked = 0, lines = pendLines(r.row), empty = null;
        lines.forEach(function (line) {
          var v = lineValue(line), was = v ? left.indexOf(v) : -1;
          if (was !== -1) left.splice(was, 1);
          if (!v) { empty = line; return; }
          var mark = changed && was === -1;
          if (mark) marked++;
          pendNote(r.row, mark, line);
        });
        var gone = changed && empty ? Math.max(0, left.length - marked) : 0;
        lines.forEach(function (line) { if (!lineValue(line)) pendNote(r.row, !!gone && line === empty, line, gone ? pendGone(r.key, gone) : ''); });
        pendNote(r.row, changed && !marked && !gone);
      });
    });
  }
  function pendLines(row) {
    var out = [];
    Array.prototype.forEach.call(row.querySelectorAll ? row.querySelectorAll('.string-list-input') : [], function (l) {
      Array.prototype.forEach.call(l.querySelectorAll('.input-group'), function (g) { out.push(g); });
    });
    return out;
  }
  function lineValue(line) { var i = line.querySelector('input'); return i ? String(i.value).trim() : ''; }
  function pendGone(key, n) {
    var word = /url/i.test(key) ? 'URL' : /alias/i.test(key) ? 'alias' : 'line';
    return n === 1 ? 'Deleted ' + word + ' not saved' : 'Deleted ' + plural(n, word, word === 'alias' ? 'aliases' : '') + ' not saved';
  }
  // `col` where the note goes: the row's last column, or a line of it.
  function pendNote(row, show, at, text) {
    var col = at || row.lastElementChild, note = null;
    if (!col) return;
    for (var i = 0; i < col.childNodes.length; i++) if (col.childNodes[i].tagName && hasClass(col.childNodes[i], 'gttx-pending-note')) note = col.childNodes[i];
    if (!show) { if (note) col.removeChild(note); return; }
    if (!note) {
      injectStyle();
      note = col.appendChild(el('div', 'gttx-pending-note', 'Not saved'));
    }
    var want = text || 'Not saved', tip = text ? PEND_GONE_TIP : PEND_TIP;
    if (note.textContent !== want) note.textContent = want;
    if (note.title !== tip) note.title = tip;
    var room = row.getBoundingClientRect && row.getBoundingClientRect().right - col.getBoundingClientRect().right >= PEND_ROOM;
    var cls = 'gttx-pending-note' + (room ? '' : ' gttx-pending-under');
    if (note.className !== cls) note.className = cls;
  }

  // What keeps a tag, studio or group by a custom field (the user, 2026-10-29): the entity itself where it carries
  // the field, else the nearest ancestor of its own type that does - a sub-tag, sub-studio or sub-group inherits it,
  // an entity merely carrying a tag never does. Breadth-first, so of two carriers above, the closer one is named.
  // `parentsOf(id)` the parents' ids, `carries(id)` whether one holds the field; the id that keeps it, or null.
  // Orphan Cleanup's scan and Normalize Parent Tags' hierarchy both answer through this, so they cannot disagree.
  function fieldKeeper(id, parentsOf, carries) {
    var seen = {}, level = [String(id)];
    while (level.length) {
      var next = [];
      for (var i = 0; i < level.length; i++) {
        var x = level[i];
        if (hasOwn(seen, x)) continue;   // a cycle, which Stash refuses, or a diamond
        seen[x] = true;
        if (carries(x)) return x;
        (parentsOf(x) || []).forEach(function (p) { next.push(String(p)); });
      }
      level = next;
    }
    return null;
  }

  // ── The tags ᝯㄝₓ plugins work by ────────────────────────────────────────
  //
  // The tags the plugins' settings name: an exclusion tag, Scene Variants' duration and flag tags,
  // De-Spicer's removal tag. Each plugin finds its own by name or alias, any case, so renaming one
  // leaves its setting naming nothing - an exclusion protecting nothing, a removal removing nothing.
  // De-Spicer leaves them alone. `plugins` as for `ownedFields`; the answer, `owner(tag)`, is the id
  // of a plugin working by that tag, or null. `use` narrows the settings: 'mark' those whose tag an entity carries for the
  // plugin to read (the third column) - not Propagate's subtree, the tags it never copies, nor Custom Fields Bulk Editor's
  // store; 'below' those read with the tags below it too, Scene Variants' length and no-rename tags (the user, 2026-11-13:
  // "Why am I getting this auto-reason? ... since specifics don't propagate").
  // ponytail: the stored settings only - a plugin whose dialog never saved has no tag named yet.
  var OWNED_TAG_SETTINGS = [['DeSpicer', 'e1RemoveTag', 'mark'], ['DeSpicer', 'h1ExcludeEntityWithTagName', 'mark'],
    ['DeSpicer', 'h3ExcludeImageWithTagName', 'mark'], ['MergePerformerTagsToScenes', 'b1ExcludeSceneWithTagName', 'mark'],
    ['NormalizeParentTags', 'b1ExcludeEntityWithTagName', 'mark'], ['PropagateTagsAndPerformers', 'f1ExcludeTargetWithTagName', 'mark'],
    ['PropagateTagsAndPerformers', 'f8ExcludeTagSubtreeName'], ['SceneVariants', 'a1FullLengthTag', 'below'],
    ['SceneVariants', 'a2PartialLengthTag', 'below'], ['SceneVariants', 'a4VariantFlagTag', 'mark'], ['SceneVariants', 'e5NoRenameTag', 'below'],
    ['CustomFieldsBulkEditor', 'b1DescriptionTagName'], ['OrphanCleanup', 'a3ExcludeWithTagName', 'mark']];
  function ownedTags(plugins, use) {
    var named = {};
    OWNED_TAG_SETTINGS.forEach(function (p) {
      if (use && p[2] !== 'below' && !(use === 'mark' && p[2] === 'mark')) return;
      var v = ((plugins || {})[p[0]] || {})[p[1]];
      v = v == null ? '' : String(v).trim().toLowerCase();
      if (v && !hasOwn(named, v)) named[v] = p[0];
    });
    return function (tag) {
      var names = tag ? [tag.name].concat(tag.aliases || []) : [];
      for (var i = 0; i < names.length; i++) {
        var k = typeof names[i] === 'string' ? names[i].toLowerCase() : '';
        if (k && hasOwn(named, k)) return named[k];
      }
      return null;
    };
  }

  // ── Settings that name tags ───────────────────────────────────────────────
  //
  // Each plugin says which of its settings hold tag names (`tagSettings(id, spec)`): `spec.names(key, stored)` true for
  // such a key - `stored` that plugin's stored settings - and, for a value holding names in a shape of its own, `spec.follow
  // (key, value, renamed)` giving it back with the renamed ones replaced (`renamed`: old name lower-cased → new). A plugin
  // renaming tags follows the rename into these alone; a setting of words, terms or text that happens to equal a tag's name
  // is left alone, and a plugin that says nothing is never rewritten (the user, 2026-11-03; review 2026-11-02 #57).
  var _tagSettings = {};
  // Which ᝯㄝₓ plugins' scripts run on this page: each one's settings page (`settingsPage`) is set up as it loads.
  var _running = {};
  // The address names the open dialog (below, by `linkOpen`): every plugin's settings page as it starts, the last press, the key in the address.
  var _linkPages = [], _press = '', _linkKey = '';
  // Listening from here, before any listener that opens a dialog - Core's own for Undo History included: the press is known first.
  if (document.addEventListener) document.addEventListener('click', linkPress, true);
  function pluginRunning(id) { return hasOwn(_running, id); }
  function tagSettings(pluginId, spec) { _tagSettings[pluginId] = spec; }
  // A plugin whose script is not loaded here (switched off in Stash) declares nothing: its settings in the table above
  // answer for it, so a rename still follows into them (review 2026-11-03). `known: false` marks that answer.
  function tagSettingsOf(pluginId) {
    if (hasOwn(_tagSettings, pluginId)) return _tagSettings[pluginId];
    var keys = OWNED_TAG_SETTINGS.filter(function (p) { return p[0] === pluginId; }).map(function (p) { return p[1]; });
    return keys.length ? { known: false, names: function (key) { return keys.indexOf(key) !== -1; } } : null;
  }

  // ── Notices ───────────────────────────────────────────────────────────────
  //
  // A message a plugin has no dialog to say it in - a write made without one, or one that failed before its dialog could
  // open - in place of the browser's alert box (the user, 2026-11-03). A tray at the bottom left (the user, 2026-11-22: "Could we move to
  // the left side instead of the right side?" - "Go ahead"), above every dialog: each
  // notice the plugin's name and its text, staying until closed; the same text again counts up on the one shown. The tray
  // is `gttx-live`, so a notice flashes as it lands. `level`: 'error' (the default), 'warn' or 'info'.
  var NOTICE_CSS =
    '.gttx-notices{position:fixed;left:1rem;bottom:1rem;z-index:1700;display:flex;flex-direction:column;gap:.5rem;' +
    // Scrolls rather than growing past the window's top, where a Close could not be reached (review 2026-11-03).
    'max-width:min(30rem,calc(100vw - 2rem));max-height:calc(100vh - 2rem);overflow-y:auto;}' +
    '.gttx-notice{background:var(--gttx-card,#30404d);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);' +
    'border-left:4px solid var(--gttx-bad,#ff7b72);border-radius:4px;padding:.45rem .6rem;box-shadow:0 2px 8px rgba(0,0,0,.45);' +
    'font-size:var(--gttx-fs-strong,.85rem);font-family:var(--gttx-brand-font,inherit);}' +
    '.gttx-notice-warn{border-left-color:var(--gttx-highlight,#ffc107);}' +
    '.gttx-notice-info{border-left-color:var(--gttx-accent,#7cc4ff);}' +
    '.gttx-notice-head{display:flex;align-items:center;gap:.35rem;font-weight:600;margin-bottom:.2rem;}' +
    '.gttx-notice-count{color:var(--gttx-muted,#a7b6c2);font-weight:400;}' +
    '.gttx-notice-close{margin-left:auto;background:none;border:0;color:var(--gttx-muted,#a7b6c2);font-size:var(--gttx-fs-title,1.1rem);line-height:1;' +
    'cursor:pointer;padding:0 .15rem;}' +
    '.gttx-notice-close:hover{color:var(--gttx-fg,#f5f8fa);}' +
    '.gttx-notice-text{white-space:pre-wrap;word-break:break-word;}';
  function notice(plugin, text, level) {
    styleOnce('gttx-notice-style', NOTICE_CSS);
    var tray = document.getElementById('gttx-notices');
    if (!tray) {
      tray = el('div', 'gttx-notices gttx-live');
      tray.id = 'gttx-notices';
      document.body.appendChild(tray);
    }
    var key = String(plugin) + '\n' + String(text);
    var kids = tray.children || tray.childNodes || [];
    for (var i = 0; i < kids.length; i++) {
      if (kids[i]._gttxNotice !== key) continue;
      kids[i]._gttxCount++;
      kids[i]._gttxCountEl.textContent = '\u00d7' + kids[i]._gttxCount;
      return kids[i];
    }
    var lv = level === 'warn' || level === 'info' ? level : 'error';
    var n = el('div', 'gttx-notice gttx-notice-' + lv);
    n.setAttribute('role', lv === 'info' ? 'status' : 'alert');
    n._gttxNotice = key;
    n._gttxCount = 1;
    var head = n.appendChild(el('div', 'gttx-notice-head'));
    head.appendChild(el('span', 'gttx-notice-from', String(plugin)));
    n._gttxCountEl = head.appendChild(el('span', 'gttx-notice-count', ''));
    var close = head.appendChild(el('button', 'gttx-notice-close', '\u00d7'));
    close.type = 'button';
    close.title = 'Close this message. Nothing else changes.';
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', function () { if (n.parentNode) n.parentNode.removeChild(n); });
    n.appendChild(el('div', 'gttx-notice-text', String(text)));
    tray.appendChild(n);
    return n;
  }

  // ── Every plugin's settings, read once for all of them ────────────────────
  //
  // Each plugin re-reads its own settings every ten seconds: an idle page with all of them
  // installed asked the same question eighteen times a minute. They ask here instead, and one
  // answer serves every caller for `SETTINGS_TTL_MS`. The read names the ᝯㄝₓ plugins
  // (`plugins(include:)`), so no other plugin's settings come with it - and leaves out
  // De-Spicer's, whose record of the pseudonyms its runs wrote (`z2Written`) is most of every
  // byte read: on a 17k-scene library 225 kB of 230. Only a caller naming it in `also` - De-Spicer
  // itself, and the owned-tag readers - is answered with it too, from a slot of its own kept the
  // same way. A `configurePlugin` passing through `fetch` - Stash's settings page, a plugin's own
  // write, a seeded default - drops every answer as it goes out and again as it lands
  // (`configChanged`), so a read after a save is the saved map, and a read already in flight
  // when the save went out is handed to whoever asked before it but not kept. Each caller gets
  // a copy of its own, since some adjust what they read. `fresh` - a task or a dialog opening -
  // goes past the shared answer (and renews it): a change another tab saved a moment ago is one
  // no save here dropped. A write's read of the map it is about to send back stays a query of
  // its own, never this: a value another tab changed is one it would otherwise write back over.
  var GTTX_IDS = ['GTTxCore', 'CustomFieldsBulkEditor', 'DeSpicer', 'EntityNameMaintainer',
    'FindEntitiesByTextContent', 'MergePerformerTagsToScenes', 'NormalizeParentTags', 'OrphanCleanup',
    'PerformerAutoTag', 'PropagateTagsAndPerformers', 'SceneFilenameManager', 'SceneVariants', 'StashBoxSync', 'TagBundleClipboard', 'TagHarmonizer', 'GroupOrganizer',
    'AlternateTitlesAndStudios', 'Annotator', 'FaceIdentifier', 'FindDuplicateUrls'];
  var READ_APART = ['DeSpicer'];
  var SHARED_IDS = GTTX_IDS.filter(function (id) { return READ_APART.indexOf(id) === -1; });
  var _configSlots = {}, _configGen = 0;
  function configCopy(d) { return JSON.parse(JSON.stringify(d)); }
  function configRead(key, ids, fresh) {
    var slot = _configSlots[key] = _configSlots[key] || { data: null, at: 0, wait: null };
    if (!fresh && slot.data && Date.now() - slot.at < SETTINGS_TTL_MS) return Promise.resolve(slot.data);
    if (!slot.wait) {
      var gen = _configGen;
      var wait = slot.wait = gqlRequest('query GTTxPluginConfig($ids: [ID!]) { configuration { plugins(include: $ids) } }',
        { ids: ids }).then(function (d) {
        if (slot.wait === wait) slot.wait = null;
        if (gen === _configGen) { slot.data = d; slot.at = Date.now(); }
        if (key === '') applyLogMods((d && d.configuration || {}).plugins);
        return d;
      }, function (e) {
        if (slot.wait === wait) slot.wait = null;
        throw e;
      });
    }
    return slot.wait;
  }
  function pluginConfig(fresh, also) {
    var reads = [configRead('', SHARED_IDS, fresh)];
    (also || []).forEach(function (id) { if (READ_APART.indexOf(id) !== -1) reads.push(configRead(id, [id], fresh)); });
    return Promise.all(reads).then(function (all) {
      var out = configCopy(all[0]), map = ((out || {}).configuration || {}).plugins;
      for (var i = 1; i < all.length && map; i++) {
        var more = ((all[i] || {}).configuration || {}).plugins || {};
        for (var id in more) if (hasOwn(more, id)) map[id] = configCopy(more[id]);
      }
      return out;
    });
  }
  // Core's own settings too, and a read of them already in flight is not kept.
  function configChanged() {
    _configGen++; _configSlots = {};
    _settingsAt = 0; _settingsInFlight = null;
  }

  // `strict`: a read that fails rejects, for a caller that would otherwise offer the defaults as what is stored.
  function loadSettings(force, strict) {
    var now = Date.now();
    if (!force && _settings && now - _settingsAt < SETTINGS_TTL_MS) {
      return Promise.resolve(_settings);
    }
    if (_settingsInFlight && !strict) return _settingsInFlight;
    var gen = _configGen, failed = {};
    var wait = _settingsInFlight = pluginConfig(force)
      .then(function (data) {
        _pluginsRaw = (data.configuration || {}).plugins || {};
        coreRawTake(_pluginsRaw);
        namesRead(fieldNames(_pluginsRaw));
        var raw = _pluginsRaw[PLUGIN_ID] || {};
        var out = {}, k;
        for (k in DEFAULTS) if (hasOwn(DEFAULTS, k)) out[k] = hasOwn(raw, k) ? raw[k] : DEFAULTS[k];
        // The one heading-counts switch replaced two, `a4TagCount` and `a5PerformerCount`,
        // the day after they shipped. A map that has either on and has never had the new
        // key written reads as on; the old keys are left where they are.
        if (!hasOwn(raw, 'a4HeadingCounts') && (raw.a4TagCount || raw.a5PerformerCount)) {
          out.a4HeadingCounts = true;
        }
        out.a4mTagNameSource = hasOwn(raw, 'a4mTagNameSource') ? sourceName(raw.a4mTagNameSource) : carriedSource(raw);
        // Kept only where no settings save went out meanwhile (`configChanged`).
        if (gen === _configGen) { _settings = out; _settingsAt = Date.now(); }
        if (_settingsInFlight === wait) _settingsInFlight = null;
        applyDevMods(parseDevMods(out.b1DevMods));
        seedSettings(raw, out);
        return out;
      }, function (e) {
        if (_settingsInFlight === wait) _settingsInFlight = null;
        failed.e = e;
        return settings();
      });
    // The shared read never rejects: another caller sharing a strict one gets the defaults it was promised. A strict caller
    // is told of the failure (review 2026-11-03).
    return strict ? wait.then(function (v) { if (failed.e) throw failed.e; return v; }) : wait;
  }

  // Every setting of a plugin at its default - what a fresh install reads - for Reset to Default Settings:
  // `fn(raw, all)`, its stored map and every plugin's passed for a default that depends on them. Its own state
  // stays out, and what is not in the map is never listed. Apart from `showDefaults`, which fills only the
  // keys the settings page would draw wrong.
  function settingDefaults(pluginId, fn) {
    ns.settingDefaults = ns.settingDefaults || {};
    ns.settingDefaults[pluginId] = fn;
  }
  // **A setting still holding a default no longer shipped takes the new one** (plan D, the user 2026-10-29):
  // `olds` is `{ key: { from: [old defaults], to: new default } }`. Read as the new one at once, and written once,
  // recorded in Undo History - which puts the old one back - with the key kept in `zDefaultsMoved`, so an Undo
  // is not done over. A value edited by hand is the user's: only one equal to an old default moves.
  var MOVED_DEFAULTS = 'zDefaultsMoved', _movingDefaults = {};
  function movesOf(raw, olds) {
    var done = String(raw[MOVED_DEFAULTS] || '').split(',');
    return Object.keys(olds).filter(function (k) {
      return done.indexOf(k) === -1 && typeof raw[k] === 'string' && olds[k].from.indexOf(raw[k].trim()) !== -1;
    }).map(function (k) { return { key: k, from: raw[k], to: olds[k].to }; });
  }
  function movedDefaults(pluginId, shortName, raw, olds) {
    raw = raw || {};
    var moves = movesOf(raw, olds), out = {}, k;
    if (!moves.length) return raw;
    for (k in raw) if (hasOwn(raw, k)) out[k] = raw[k];
    moves.forEach(function (m) { out[m.key] = m.to; });
    if (_movingDefaults[pluginId]) return out;
    // The plugin named too: one read apart from the others' (READ_APART) is not in the shared read.
    _movingDefaults[pluginId] = pluginConfig(true, [pluginId]).then(function (d) {
      var now = ((((d || {}).configuration || {}).plugins || {})[pluginId]) || {}, left = movesOf(now, olds), patch = {};
      if (!left.length) return null;
      left.forEach(function (m) { patch[m.key] = m.to; });
      patch[MOVED_DEFAULTS] = String(now[MOVED_DEFAULTS] || '').split(',').filter(Boolean)
        .concat(left.map(function (m) { return m.key; })).join(',');
      return writePluginSettings(pluginId, patch, pluginId + 'DefaultsJournaled').then(function () {
        var pass = coop().journal.pass({ plugin: shortName, label: 'Defaults updated' });
        pass.entries(left.map(function (m) {
          return { type: 'settings', id: pluginId, name: pluginId, field: 'settings.' + m.key, before: m.from, after: m.to };
        }));
        return pass.finish();
      });
    }).then(null, function (e) {
      console.warn('[' + pluginId + '] A setting still holding an old default was not moved to the new one: ' + (e && e.message || e));
    });
    return out;
  }
  // The write `movedDefaults` started for a plugin, settled - at once where it started none: a plugin writing its own
  // settings at load waits for it, so neither write puts back a map older than the other's.
  function movingDefaults(pluginId) { return Promise.resolve(_movingDefaults[pluginId]); }
  // A setting's name and level as its dialog draws them, for the lines of a reset.
  function noteFields(pluginId, fields) {
    ns.settingNames = ns.settingNames || {};
    var m = ns.settingNames[pluginId] = ns.settingNames[pluginId] || {};
    (fields || []).forEach(function (f) { if (f && f.key && f.label) m[f.key] = { label: f.label, warn: f.warn }; });
  }

  // **Stash's settings page copies the stored settings once, when it opens, and never
  // again** (`initialRef` in its Settings context). So a default seeded while it is open
  // shows only on the next visit, and the next switch flipped there saves the page's copy
  // - without it. So every read of Apollo's cached `configuration` also carries, for each
  // plugin registered here, the defaults its stored map lacks: `fill(raw, all)` returns
  // them by that plugin's own seed rules, and only absent keys are taken. Plugins load
  // before Stash draws a page (`PluginsLoader`), so the page draws what is in force from
  // its first paint, and its first save writes it. Nothing is sent for this.
  function showDefaults(pluginId, fill) {
    var ns = window.__GTTx__;
    ns.shownDefaults = ns.shownDefaults || {};
    ns.shownDefaults[pluginId] = fill;
    ns.shownRev = (ns.shownRev || 0) + 1;
    var cache = window.__APOLLO_CLIENT__ && window.__APOLLO_CLIENT__.cache;
    if (!cache || !cache.policies || !cache.policies.addTypePolicies) return;
    try {
      if (!ns.shownPolicy) {
        ns.shownPolicy = true;
        var memo = {};
        cache.policies.addTypePolicies({ Query: { fields: { configuration: { read: function (c) {
          if (!c || !c.plugins) return c;
          if (memo.c === c && memo.rev === ns.shownRev) return memo.out;
          var plugins = {}, id, k, changed = false;
          for (id in c.plugins) if (hasOwn(c.plugins, id)) plugins[id] = c.plugins[id];
          for (id in ns.shownDefaults) {
            if (!hasOwn(ns.shownDefaults, id)) continue;
            var raw = plugins[id] || {}, add = null, merged = null;
            try { add = ns.shownDefaults[id](raw, c.plugins); } catch (e) { add = null; }
            for (k in add || {}) {
              if (!hasOwn(add, k) || hasOwn(raw, k)) continue;
              if (!merged) { merged = {}; for (var r in raw) if (hasOwn(raw, r)) merged[r] = raw[r]; }
              merged[k] = add[k];
            }
            if (merged) { plugins[id] = merged; changed = true; }
          }
          var out = c;
          if (changed) { out = {}; for (k in c) if (hasOwn(c, k)) out[k] = c[k]; out.plugins = plugins; }
          memo = { c: c, rev: ns.shownRev, out: out };
          return out;
        } } } } });
      }
      // A read Apollo already answered is kept as it was; this makes the next one ask.
      if (cache.gc) cache.gc({ resetResultCache: true });
    } catch (e) { /* the page shows the stored map, as Stash alone would */ }
  }

  function onPluginsTab() {
    var l = window.location;
    return !!l && /^\/settings\b/.test(String(l.pathname || '')) &&
      /\btab=plugins\b/.test(String(l.pathname || '') + String(l.search || ''));
  }
  // `DEFAULTS`, less Dev Mods, with a number where an empty box means one - so the seeded
  // boxes show what is in force.
  var SEEDS = {};
  (function () {
    for (var k in DEFAULTS) if (hasOwn(DEFAULTS, k) && k !== 'b1DevMods') SEEDS[k] = DEFAULTS[k];
    SEEDS.a5LogLinesKept = LOG_KEEP;
    SEEDS.c1JournalKeepDays = String(JOURNAL_KEEP_DAYS);
    SEEDS.c2JournalSizeMB = JOURNAL_SIZE_MB;
    SEEDS.a9bLinesDrawn = String(LINES_DRAWN_DEFAULT);
    SEEDS.a9cBusyCursor = BUSY_DEFAULT;
    FIELD_NAMES.forEach(function (f) { if (f.id === PLUGIN_ID) SEEDS[f.setting] = f.dflt; });
    SEEDS.a9eTipTextSize = String(TIP_SIZE_DEFAULT);
    SEEDS.a9fTooltipTextSize = String(TIP_SIZE_DEFAULT);
    SEEDS.e3AlsoKnownAs = AKA_DEFAULT;
    COLORS.forEach(function (c) { SEEDS[c.key] = c.dflt; });
  }());
  // What each absent key is seeded with: its default, but the heading-counts switch on
  // where either old key was, as `loadSettings` reads it. `showDefaults` shows the same.
  function seedValues(raw) {
    var out = {}, k;
    for (k in SEEDS) if (hasOwn(SEEDS, k)) out[k] = SEEDS[k];
    if (raw.a4TagCount || raw.a5PerformerCount) out.a4HeadingCounts = true;
    out.a4mTagNameSource = carriedSource(raw);
    return out;
  }

  // Every box is written once with its default - the switches, the log cap and Undo
  // History's limits - so the settings page shows what is in force rather than an empty
  // box or a switch that was never set. Only keys
  // that are absent, and only from the Plugins tab, where the boxes are, since §8 holds:
  // a page drawing none of ours writes nothing. Sent with the whole map, since
  // `configurePlugin` replaces it; the settings page reads through Stash's Apollo cache,
  // so the cached root field is evicted for it to show the seeded values.
  var _seeded = false;
  function seedSettings(raw, out) {
    if (_seeded || !onPluginsTab()) return;
    var missing = Object.keys(SEEDS).filter(function (k) { return !hasOwn(raw, k); });
    if (!missing.length) return;
    _seeded = true;
    var input = {}, k;
    for (k in raw) if (hasOwn(raw, k)) input[k] = raw[k];
    // A switch takes what `out` already reads, which is the migrated heading-counts value.
    var seeds = seedValues(raw);
    // A fresh install - neither the tag-name source nor the switch it replaced was ever stored - takes the first of the five Stash lists.
    var fresh = missing.indexOf('a4mTagNameSource') !== -1 && !hasOwn(raw, 'e1OfficialTagNames');
    (fresh ? stashBoxNames() : Promise.resolve(null)).then(function (names) {
      if (fresh) seeds.a4mTagNameSource = sourceBoxes(names).filter(function (b) { return BOX_ORDER.indexOf(b) !== -1; })[0] || '';
      missing.forEach(function (key) { input[key] = out[key] = seeds[key]; });
      return gqlRequest('mutation GTTxCoreSeedSettings($plugin_id: ID!, $input: Map!) { ' +
      'configurePlugin(plugin_id: $plugin_id, input: $input) }',
      { plugin_id: PLUGIN_ID, input: input });
    }).then(function () {
        var client = window.__APOLLO_CLIENT__;
        if (!client || !client.cache || !client.cache.evict) return;
        try {
          client.cache.evict({ id: 'ROOT_QUERY', fieldName: 'configuration' });
          if (client.cache.gc) client.cache.gc();
        } catch (e) { /* the box fills on the next visit instead */ }
      // A refused seed is not asked again on this page: every tick asked, 26 times in ten seconds on a server that
      // refused it (the UI audit's section G, 2026-11-20). The next page load asks once more.
      }, function () {});
  }

  // **`configurePlugin` replaces a plugin's settings; it never merges.** So the stored map
  // is read per write and sent back whole - see the repo-root AGENTS.md. Read from the
  // server rather than from the cache above, because a value another tab changed is a
  // value this write would otherwise put back.
  // Any plugin's: `op` names the two operations (`<op>Config`, `<op>Configure`), which each
  // plugin's suites and logs know it by. A key patched to `undefined` is taken out.
  function writePluginSettings(pluginId, patch, op) {
    return gqlRequest('query ' + op + 'Config($ids: [ID!]) { configuration { plugins(include: $ids) } }', { ids: [pluginId] })
      .then(function (data) {
        var raw = ((data.configuration || {}).plugins || {})[pluginId] || {};
        var input = {}, k;
        for (k in raw) if (hasOwn(raw, k)) input[k] = raw[k];
        for (k in patch) {
          if (!hasOwn(patch, k)) continue;
          if (patch[k] === undefined) delete input[k]; else input[k] = patch[k];
        }
        return gqlRequest(
          'mutation ' + op + 'Configure($plugin_id: ID!, $input: Map!) { ' +
          'configurePlugin(plugin_id: $plugin_id, input: $input) }',
          { plugin_id: pluginId, input: input });
      });
  }

  function writeOwnSettings(patch) {
    return writePluginSettings(PLUGIN_ID, patch, 'GTTxCore').then(function () { return loadSettings(true); });
  }

  // ── The Undo History settings, in a dialog of their own ───────────────────
  //
  // Nine settings (ten since Record Pictures) about one thing made the group read as a wall, so they are one row of it -
  // what they say now, and a button opening them - the way Scene Variants keeps its title
  // rules. Nothing in the `.yml` names them any more (`.tests/version.test.js` lists them as
  // dialog-only); they are stored under their keys as before, the seed still writes their
  // defaults, and the dialog writes the whole map back like every settings write here.
  var JOURNAL_FIELDS = [
    { key: 'c1JournalKeepDays', label: 'Keep For (1 to 999 Days, or Forever)', text: true, dflt: JOURNAL_KEEP_DAYS,
      tip: '# Keep For (1 to 999 Days, or Forever) ((default 90))\n' +
        'How long Undo History keeps what was changed, in days: `1` to `999`, or `Forever`.\n\n' +
        'Older runs are dropped, oldest first, the next time anything is recorded. Whichever limit is reached first - this one ' +
        'or the size - drops the oldest.\n' +
        '---\n' +
        'A run you imported back from a file is kept past this, since you brought it back to undo it.' },
    { key: 'c2JournalSizeMB', label: 'Size Limit (16 to 4096 MB)', number: true, dflt: JOURNAL_SIZE_MB,
      tip: '# Size Limit (16 to 4096 MB) ((default 256))\n' +
        'The most space Undo History may use in this browser, in MB: `16` to `4096`.\n\n' +
        '256 MB holds roughly half a million to a million changes - a couple of library-wide runs and years of edits by hand. ' +
        'Past it the oldest runs are dropped.\n' +
        '!! A single run that would fill more than half of it is not recorded at all, and the dialog that wrote it says so; ' +
        'its own **Undo** still works while it is open.' },
    { key: 'c3JournalSinceBackup', label: 'Only Since the Last Backup',
      tip: '# Only Since the Last Backup ((off by default))\n' +
        'Keep only what changed after the last database backup this browser saw.\n\n' +
        'A backup is the way back to anything older, so with this on the history holds just what the backup does not. A run ' +
        'you imported back from a file is kept, since you brought it back to undo it.\n' +
        '---\n' +
        'This browser sees a backup when you take one with **Back Up and Export** in the **Undo History** dialog.' },
    { key: 'c4JournalHandEdits', label: 'Record Edits Made in Stash\'s Pages',
      tip: '# Record Edits Made in Stash\'s Pages ((on by default))\n' +
        'Record the edits you make in Stash\'s own pages in this browser, so they can be undone later too.\n\n' +
        'To record one, the entity is read just before Stash saves it and again just after, so a save waits for one small read ' +
        '- a large bulk edit in a list view pauses a moment. If that read fails, the save still goes through, unrecorded, and ' +
        'the history shows a gap there.\n\n' +
        'Edits made in another browser, on another device, by Stash\'s own tasks (**Scan**, **Identify**, **Auto Tag**, ' +
        '**Clean**) or by scripts are never recorded.\n' +
        '---\n' +
        'Deletes and merges have a switch of their own, **Record Deletes and Merges**, which works with this one off.' },
    { key: 'c7JournalDeletes', label: 'Record Deletes and Merges',
      tip: '# Record Deletes and Merges ((on by default))\n' +
        'Keep what a delete, or a merge of tags or performers, takes away, so it can be put back.\n\n' +
        'Just before Stash deletes a tag, performer, studio, group, scene or scene marker, its fields and the ids of everything carrying it ' +
        'are read and kept; the undo creates it again - under a new id, since Stash never reuses one - and puts it back on ' +
        'what still exists of those. A merge is undone the same way, and what it went into is taken off what only ' +
        'the merged one carried.\n' +
        '## Not brought back\n' +
        '- a scene\'s play history, O-count and resume point\n' +
        '- pictures unless **Record Pictures** is on\n' +
        '- images, galleries, scenes whose files were deleted with them, and merged scenes - those are recorded and the review says so\n' +
        '---\n' +
        'A delete of something large reads a lot first, and waits for it.' },
    { key: 'c7bJournalPictures', label: 'Record Pictures',
      tip: '# Record Pictures ((off by default))\n' +
        'Keep the picture itself - a scene\'s cover, a tag\'s, studio\'s or performer\'s image, a group\'s front and back ' +
        'images - when you change one in Stash\'s pages or delete what shows it, so the undo puts it back.\n\n' +
        'Each picture is kept whole, before and after: usually 20 KB to 1 MB each, counted against the **Size Limit**, and a ' +
        'save that changes one waits while it is read.\n\n' +
        'Off: a picture change is named in its run as not recorded, and a delete puts the entity back without its picture.\n' +
        '---\n' +
        'Of the pictures a ᝯㄝₓ plugin writes, only the covers Scene Variants pushes are recorded, and only with this on.' },
    { key: 'c9JournalSettings', label: 'Record Settings Changes',
      tip: '# Record Settings Changes ((on by default))\n' +
        'Record the ᝯㄝₓ plugins\' settings you save in this browser - on Stash\'s settings page or in a ᝯㄝₓ plugin\'s own ' +
        'dialog - so a change can be undone later.\n\n' +
        'Another plugin\'s settings are never recorded: they may hold a key or a password.\n\n' +
        'Each setting that changed is a change of its own, the value before and after; undoing it puts that value back, the ' +
        'plugin\'s other settings left as they are then.\n' +
        '---\n' +
        'The defaults a plugin writes in when it first loads are not recorded.' },
    { key: 'c5JournalImageRuns', label: 'Record Library-Wide Image Writes',
      tip: '# Record Library-Wide Image Writes ((off by default))\n' +
        'Record the changes a ᝯㄝₓ plugin writes to Stash\'s Image entities - their titles, tags, performers and the like - ' +
        'across the whole library.\n\n' +
        '!! One such pass over a million images is up to a million changes and could push everything else out of the size ' +
        'limit.\n' +
        'Off: those changes are left out of the history - the dialog\'s own **Undo** still covers them while it is open - and ' +
        'images you edit yourself are always recorded.\n' +
        '---\n' +
        'The pictures entities show - a scene\'s cover, a performer\'s image - are **Record Pictures**\' to keep, not this.' },
    { key: 'c6JournalProtect', label: 'Protect Its Storage',
      tip: '# Protect Its Storage ((on by default))\n' +
        'Ask the browser not to clear Undo History when the disk is nearly full.\n\n' +
        'Chrome and Edge :: grant it quietly to a site you use often\n' +
        'Firefox :: asks you once\n' +
        'Safari :: may ignore it\n' +
        'The **Undo History** dialog says which.\n' +
        '!! Nothing protects it from clearing this site\'s data yourself, or from a private window closing.' },
    { key: 'c8JournalUndoTakesOut', label: 'Undo Takes It Out of the History', warn: true,
      tip: '# Undo Takes It Out of the History ((off by default))\n' +
        'Start the undo review with **Take it out of the history** ticked.\n' +
        '!! Risk of history loss: ticked, what an undo puts back leaves Undo History instead of an undo being recorded beside ' +
        'it. Only **Redo...** can bring the changes back, and only until the next change is recorded in this browser; after ' +
        'that they cannot be redone, found or exported again. Leave it off unless you mean the history to work as a stack.\n' +
        'Unticked, the undo is recorded and can itself be undone.\n' +
        '---\n' +
        'This only sets where the box starts: the review screen still shows it beside **Apply N Changes**, and changing it there ' +
        'decides for that undo alone.' },
  ];
  function journalSummary(s) {
    var days = String(s.c1JournalKeepDays == null || s.c1JournalKeepDays === '' ? JOURNAL_KEEP_DAYS : s.c1JournalKeepDays);
    var mb = String(s.c2JournalSizeMB == null || s.c2JournalSizeMB === '' ? JOURNAL_SIZE_MB : s.c2JournalSizeMB);
    var on = function (k) { return truthy(s[k]); };
    var records = ['edits made in Stash\'s pages', 'deletes and merges', 'pictures', 'settings changes', 'library-wide image writes']
      .filter(function (x, i) { return on(['c4JournalHandEdits', 'c7JournalDeletes', 'c7bJournalPictures', 'c9JournalSettings', 'c5JournalImageRuns'][i]); });
    var text = 'Kept ' + (/^forever$/i.test(days) ? 'forever' : days + ' days') + ', up to ' + mb + ' MB' +
      (on('c3JournalSinceBackup') ? ', only since the last backup' : '') + '. Records ' +
      (records.length ? records.join(', ') : 'nothing from Stash\'s pages') + '.';
    // The one setting here that loses history, in its level while it is on.
    return on('c8JournalUndoTakesOut') ? [text + ' ', { text: 'An undo takes what it undid out of the history.', hl: true }] : text;
  }

  // One settings dialog for a list of fields in `JOURNAL_FIELDS`' shape - a box a field,
  // its label, the tip's first paragraphs under it - and `spec` saying what it is called and
  // what it says once read. `spec.open` is the one open now. Where the fields are not keys of
  // their own, `spec.read(settings)` gives their values and `spec.write(values)` the patch.
  // Core's own settings unless `spec.load()` and `spec.save(patch)` say whose: that is how a
  // plugin's `settingsDialog` uses it. A field is a switch, or a box with `text` or `number`;
  // `wide` gives a box room for a name or a list, and `mark(value)` - a node, a promise of one,
  // or null - is drawn after the box as it opens and again as it is typed into: what the name
  // resolves to, the way a row of Stash's page would have said it.
  // A color at work: lines as the plugins draw them, in the color the box holds, so a pick
  // shows before Save does - the default while the settings are still being read. A sample
  // is its parts: plain words, `{ dim }` in the gray the plugins give asides, and `{ hl }`
  // in the color, as text or, for a `bg` field, as the background behind it.
  function drawDemo(f, box, demos) {
    var col = el('div', 'gttxcore-demo');
    col.title = '# How the ᝯㄝₓ plugins draw with this color, in the one in the box\nMade-up samples.';
    var spans = [];
    f.demo.forEach(function (sample) {
      var line = col.appendChild(el('div', 'gttxcore-demoline'));
      sample.forEach(function (p) {
        if (typeof p === 'string') markGlyphs(line.appendChild(el('span')), p, true);
        else if (p.dim != null) line.appendChild(el('span', 'gttxcore-demodim', p.dim));
        else spans.push(line.appendChild(el('span', p.cls || (f.bg ? 'gttxcore-demomark' : null), p.hl)));
      });
    });
    demos.push(function () {
      var c = box.disabled ? f.dflt : box.value;
      spans.forEach(function (n) { n.style[f.bg ? 'backgroundColor' : 'color'] = c; });
    });
    return col;
  }

  // Busy Cursor's sample: the style in its box, in the color in the Highlighted Text Color box,
  // 3 s forward, 0.2 s still, 3 s back and 0.2 s still again, so both ways show - and words
  // saying what each way means: a run planning, Undo History undoing.
  var BUSY_WORDS = { up: 'Planning 1204 changes…', down: 'Undoing 1204 changes…' };
  function drawBusyDemo(box, boxes, demos) {
    var col = el('div', 'gttxcore-demo'), line = col.appendChild(el('div', 'gttxcore-demoline'));
    col.title = '# The busy cursor in the box, both ways round\nForward in a ᝯㄝₓ run, backward in Undo History.';
    var shown = null, node = null;
    demos.push(function () {
      var c = busyStyle(box.disabled ? BUSY_DEFAULT : box.value), hb = boxes.a9HighlightColour;
      if (c !== shown) {
        shown = c;
        line.textContent = '';   // the old cursor's timer finds it gone and stops
        node = line.appendChild(el('span', 'gttxcore-demobusy' + (c[2] ? '' : ' gttxcore-spinner gttxcore-spinner-both')));
        swing(node, line.appendChild(el('span')), c);
      }
      node.style.color = hb && !hb.disabled ? hb.value : HIGHLIGHT_DEFAULT;
    });
    // One timer for the frames and the words, started with the ring's own animation.
    function swing(n, words, c) {
      var f = c[2] ? c[2].split('') : null, t0 = Date.now();
      function tick() {
        var ms = Date.now() - t0, say = BUSY_WORDS[busyPhase(ms)];
        if (f) n.textContent = f[busySwing(ms, c[3]) % f.length];
        if (words.textContent !== say) words.textContent = say;
      }
      tick();
      var t = setInterval(function () {
        if (n.isConnected === false || !n.parentNode) { clearInterval(t); return; }
        tick();
      }, c[3] || 100);
    }
    return col;
  }
  // Which way the sample's 6.4 s loop is going, `ms` into it: `up` for the 3 s forward and the
  // pause after, `down` for the 3 s back and the pause after - a pause keeps the words before it.
  function busyPhase(ms) {
    return ms % 6400 < 3200 ? 'up' : 'down';
  }
  // How many frames on from the first the sample is, `ms` into its loop at `frame` ms a frame:
  // counting up for 3 s, held for 0.2 s, counting back down for 3 s, held at the first for 0.2 s.
  function busySwing(ms, frame) {
    var p = ms % 6400, top = Math.floor(3000 / frame);
    return p < 3000 ? Math.floor(p / frame) : p < 3200 ? top : p < 6200 ? top - Math.floor((p - 3200) / frame) : 0;
  }
  // Flash Updates' sample: a count that changes every 4 s, flashed as the switch in the box says.
  function drawFlashDemo(box) {
    var col = el('div', 'gttxcore-demo gttx-noflash'), line = col.appendChild(el('div', 'gttxcore-demoline'));
    col.title = 'A count that changes every 4 s, flashed as the switch says.';
    line.appendChild(el('span', null, 'Undo History: '));
    var n = 12, count = line.appendChild(el('span', null, plural(n, 'run')));
    var t = setInterval(function () {
      if (col.isConnected === false || !col.parentNode) { clearInterval(t); return; }
      count.textContent = plural(++n, 'run');
      updated(count, !!box.checked);
    }, 4000);
    return col;
  }
  // A style as its dropdown shows it, right of its name: its frames side by side, or the ring still.
  function busyMark(c) {
    return el('span', 'gttxcore-busy gttxcore-busymark' + (c[2] ? '' : ' gttxcore-spinner gttxcore-spinner-still'), c[2]);
  }

  function openFieldsDialog(spec) {
    if (spec.open) { if (spec.open.modal.scrollIntoView) spec.open.modal.scrollIntoView(); return; }
    injectStyle();
    var backdrop = el('div', 'gttxcore-backdrop');
    var modal = el('div', 'gttxcore-modal gttxcore-narrow' + (spec.columns ? ' gttxcore-colsmodal' : ''));
    backdrop.appendChild(modal);
    var head = el('div', 'gttxcore-head');
    // `corner`: a picture button at the head's top right, its name before the picture, opening a view of the plugin's from the
    // boxes as they stand - held until they hold the stored settings.
    var cornerBtn = null;
    if (spec.corner) {
      head.className += ' gttxcore-hascorner';
      cornerBtn = head.appendChild(el('button', 'btn btn-primary gttxcore-corner'));
      cornerBtn.type = 'button';
      cornerBtn.disabled = true;
      cornerBtn.title = 'Not until the current settings are read.';
      cornerBtn.appendChild(el('span', null, spec.corner.label));
      if (spec.corner.img) cornerBtn.appendChild(el('img')).src = spec.corner.img;
      cornerBtn.addEventListener('click', function () { if (!cornerBtn.disabled) spec.corner.open(boxes); });
    }
    head.appendChild(el('div', 'gttxcore-title', (spec.shortName || PLUGIN_SHORT_NAME) + ' - ' + spec.title));
    var note = el('div', 'gttxcore-note', 'Reading the current settings…');
    head.appendChild(note);
    modal.appendChild(head);
    var body = el('div', 'gttxcore-body');
    var boxes = {}, demos = [];
    // The fields naming a custom field Core's registry knows (`FIELD_NAMES`): each name checked before Save, and what still
    // carries a name it went by before offered for a rename beside its box.
    var named = [];
    // A heading (`fieldHeading`) parts the fields after it from those before, its switches with an
    // All On and All Off of their own where it has `allToggles`; every other loop reads `fields`.
    var fields = spec.fields.filter(function (f) { return !f.heading && !f.list; }), sections = [], section = null;
    // `list`s: rows drawn from what is stored, as many as there are, each deletable, one more on New (`drawList`).
    var lists = [];
    // The last line of a section has no rule under it: the next heading, or the footer, draws one.
    // Two rows where it is a line of two halves.
    var lineRows = [];
    // `columns`: each section's rows two to a line in a grid of its own, descriptions kept, in a
    // wider, taller dialog; one to a line where the window is too narrow for two. A grid is opened by
    // its first row, so a heading leading the dialog is still its first child and draws no rule.
    var grid = null;
    function gridFor() {
      if (!spec.columns) return body;
      return grid || (grid = body.appendChild(el('div', 'gttxcore-fieldcols')));
    }
    function endSection() {
      var n = 0;
      for (var i = lineRows.length - 1; i >= 0 && (spec.columns || hasClass(lineRows[i], 'gttxcore-half')); i--) n++;
      lineRows.slice(n && n % 2 === 0 ? -2 : -1).forEach(function (r) { r.className += ' gttxcore-devrow-end'; });
      lineRows = [];
    }
    spec.fields.forEach(function (f) {
      if (f.heading) {
        endSection();
        var from = body.childNodes.length;
        var hrow = body.appendChild(el('div', 'gttxcore-fieldhead'));
        var hname = hrow.appendChild(el('span', 'gttxcore-fieldheadname', f.heading));
        hname.title = f.tip || '';
        section = { f: f, ticks: [], from: from };
        sections.push(section);
        if (f.allToggles) {
          hrow.appendChild(el('div', 'gttxcore-footgap'));
          var sec = section;
          [['on', 'All On', true], ['off', 'All Off', false]].forEach(function (p) {
            var b = sec[p[0]] = hrow.appendChild(button(p[1], 'gttxcore-section' + p[0]));
            b.disabled = true;
            b.addEventListener('click', function () {
              if (b.disabled) return;
              sec.ticks.forEach(function (k) { boxes[k].checked = p[2]; });
              refreshSave();
            });
          });
        }
        if (f.tip) body.appendChild(valueProse(el('div', 'gttxcore-devhelp gttxcore-fieldheadhelp'), tipHelp(f.tip, 1)));
        grid = null;
        return;
      }
      if (f.list) { lists.push({ f: f.list, holder: gridFor().appendChild(el('div', 'gttxcore-list')), slots: [] }); return; }
      drawField(f, gridFor());
    });
    // What each section drew, for `onlyIf`: from its heading to the next one.
    sections.forEach(function (sec, i) {
      sec.nodes = [].slice.call(body.childNodes, sec.from, i + 1 < sections.length ? sections[i + 1].from : body.childNodes.length);
    });
    // A field's row, into `into`; `inList`, a list's: no line of a section, no switch of its All On.
    function drawField(f, into, inList) {
      // `half`: a switch of a set that reads alike, two to a line, its description on hover alone.
      var row = el('div', 'gttxcore-devrow' + (f.demo ? ' gttxcore-demorow' : '') + (f.half ? ' gttxcore-half' : ''));
      // A field with samples: its line and help on the left, the samples beside them.
      var main = f.demo ? row.appendChild(el('div', 'gttxcore-devmain')) : row;
      var label = markLevel(el('label', 'gttxcore-devlabel' + (f.warn ? ' gttxcore-warnlabel' : '')), f.warn);
      label.title = f.tip;
      // `choices` - [[value, label, mark?], ...] - is a dropdown; the rest are one input each. A
      // `mark()` is a node drawn at the right of its label, in the box and in the list, where the
      // browser draws a dropdown's options as HTML (`appearance:base-select`); elsewhere it reads
      // as text after the label.
      /** @type {any} */ var box;
      // `choices()`: options read as the dialog draws - another dialog's rows, named as they are now.
      var choices = typeof f.choices === 'function' ? f.choices() : f.choices;
      if (f.hidden) {
        // `hidden`: kept and moved with its list row, never drawn - a row's id; `fresh(boxes)` gives a new row's.
        box = into.appendChild(el('input'));
        box.type = 'hidden';
        boxes[f.key] = box;
        return box;
      }
      if (choices) {
        box = document.createElement('select');
        box.className = 'gttxcore-jbox gttxcore-choicebox';
        if (!choices.some(function (c) { return c[2]; })) box.className += ' gttx-select';
        else {
          box.className += ' gttxcore-richchoice';
          box.appendChild(el('button')).appendChild(document.createElement('selectedcontent'));
        }
        choices.forEach(function (c) {
          var o = document.createElement('option');
          o.value = c[0];
          if (!c[2]) o.textContent = c[1];
          else {
            o.appendChild(el('span', null, c[1]));
            o.appendChild(document.createTextNode(' '));
            o.appendChild(c[2]());
          }
          box.appendChild(o);
        });
      } else if (f.text && f.wide && !f.tag && !f.tags && !f.cf) {
        // A long value - a region's country codes, a description template - wraps onto as many lines as it needs
        // rather than scrolling out of the box. Still one line of text: Enter and pasted line breaks stay out.
        box = document.createElement('textarea');
        box.className = 'gttxcore-jbox gttxcore-wide gttxcore-wrap';
        box.rows = 1;
        box.addEventListener('keydown', function (e) { if (e.key === 'Enter') e.preventDefault(); });
        box.addEventListener('input', function () { if (/[\r\n]/.test(box.value)) box.value = box.value.replace(/[\r\n]+/g, ' '); });
        var fit = function () { box.style.height = ''; if (box.scrollHeight) box.style.height = box.scrollHeight + 2 + 'px'; };
        box.addEventListener('focus', fit);
        demos.push(fit);
      } else {
        box = document.createElement('input');
        // `range` - [min, max] - is a slider of whole steps, its number shown after it.
        box.type = f.range ? 'range' : f.color ? 'color' : f.text || f.number ? 'text' : 'checkbox';
        box.className = f.range ? 'gttxcore-rangebox' : f.color ? 'gttxcore-colorbox'
          : f.text || f.number ? 'gttxcore-jbox' + (f.wide ? ' gttxcore-wide' : '') : 'gttxcore-devbox';
        if (f.range) { box.min = String(f.range[0]); box.max = String(f.range[1]); box.step = '1'; }
      }
      box.disabled = true;
      // `change(boxes, key)`: a field that moves others as it moves - a mark's position renumbering its side's.
      box.addEventListener(box.type === 'checkbox' || f.choices ? 'change' : 'input', function () { if (f.change) f.change(boxes, f.key); refreshSave(); });
      boxes[f.key] = box;
      // A box naming a tag or a custom field lists what the library has as you type (`suggestBox`).
      // `tags`: a list of tags, split by that separator (`A | B`): the name being typed is the one listed for.
      if ((f.tag || f.tags) && box.type === 'text') tagSuggest(box, f.tags); else if (f.cf && box.type === 'text') fieldSuggest(box);
      if (section && !inList && box.type === 'checkbox') section.ticks.push(f.key);
      // `btn`: the caption of the button the setting is about, framed as `btnWords` frames it.
      var name = btnWords(markGlyphs(el('span', 'gttxcore-devname'), f.label), f.btn);
      if (box.type === 'checkbox') { label.appendChild(box); label.appendChild(name); }
      else if (!f.color) { label.appendChild(name); label.appendChild(box); }
      if (f.range) {
        var shown = label.appendChild(el('span', 'gttxcore-rangeval'));
        demos.push(function () { shown.textContent = box.value + (f.unit || ''); });
      }
      // `aside(value, boxes)` - a gray note after the box, redrawn as any box changes: what a
      // value standing for another means right now. Empty, it shows nothing.
      if (f.aside) {
        var aside = label.appendChild(el('span', 'gttxcore-aside'));
        demos.push(function () { aside.textContent = f.aside(box.value, boxes) || ''; });
      }
      // `inactive(boxes)` - true while another box makes this one do nothing: its name and value
      // in gray rather than its level, "(inactive)" after them; the box itself as it is, and usable.
      if (f.inactive) {
        var idle = label.appendChild(el('span', 'gttxcore-aside'));
        demos.push(function () {
          var off = !!f.inactive(boxes);
          toggleClass(label, 'gttxcore-inactive', off);
          idle.textContent = off ? '(inactive)' : '';
        });
      }
      // The label and its mark on one line: beside the label rather than in it, so a click on
      // the mark is not a click on the box, and in a line of their own so the mark follows the
      // box rather than wrapping under it.
      var line = main.appendChild(el('div', 'gttxcore-devline'));
      // A color has no empty box to fall back from, so its default is a button away. Box and
      // button lead, left-aligned like the switches whatever the name's length; the button stays
      // out of the label, so the label names the box by id.
      if (f.color) {
        box.id = 'gttxcore-field-' + f.key;
        label.htmlFor = box.id;
        label.appendChild(name);
        line.appendChild(box);
        var reset = line.appendChild(button('Default', 'gttxcore-colorreset'));
        reset.title = '# Put the default, ((' + f.dflt + ')), back in the box\n---\nNothing is written until you press **Save**.';
        reset.addEventListener('click', function () { if (!box.disabled) { box.value = f.dflt; refreshSave(); } });
      }
      line.appendChild(label);
      if (f.tag || f.tags) line.appendChild(tagGlyph());   // a box naming a tag, as ⓕ follows a field's
      if (f.mark) {
        var slot = line.appendChild(el('span', 'gttxcore-fieldmark'));
        var asked = 0, wait = null;
        box._mark = function () {
          var ask = ++asked;
          Promise.resolve(f.mark(String(box.value).trim())).then(function (node) {
            if (ask !== asked) return;                            // typed on while it was asked
            while (slot.firstChild) slot.removeChild(slot.firstChild);
            if (node) slot.appendChild(node);
          }, function () {});
        };
        box.addEventListener('input', function () { clearTimeout(wait); wait = setTimeout(box._mark, 400); });
      }
      // `buttons(box, boxes, redraw)` - [{ label, title, danger, disabled, click }], after the box and redrawn as any box
      // changes: a one-time action on what the box holds. `danger` draws it red. Empty, none - and none before
      // the stored settings are read, the box not yet holding them.
      if (f.buttons) {
        var acts = line.appendChild(el('span', 'gttxcore-fieldbtns'));
        demos.push(function () {
          while (acts.firstChild) acts.removeChild(acts.firstChild);
          (run.stored ? f.buttons(box, boxes, refreshSave) || [] : []).forEach(function (a) {
            var b = acts.appendChild(button(a.label, 'gttxcore-fieldbtn'));
            if (a.danger) b.className = b.className.replace('btn-secondary', 'btn-danger');
            b.title = a.title;
            b.disabled = !!a.disabled;
            b.addEventListener('click', function () { if (!b.disabled) a.click(refreshSave); });
          });
        });
      }
      var reg = inList ? null : fieldReg(spec.id || PLUGIN_ID, f.key);
      if (reg) named.push({ reg: reg, f: f, box: box, bad: label.appendChild(el('span', 'gttxcore-aside gttxcore-namebad')), offers: line.appendChild(el('span', 'gttxcore-fieldbtns')) });
      // The description stays plain: the level is on the name, its box and its tick.
      if (!f.half) main.appendChild(valueProse(el('div', 'gttxcore-devhelp'), tipHelp(f.tip, 2)));
      if (f.demo) row.appendChild(typeof f.demo === 'function' ? f.demo(box, boxes, demos) : drawDemo(f, box, demos));
      into.appendChild(row);
      if (!inList) lineRows.push(row);
      return row;
    }
    endSection();
    modal.appendChild(body);
    var foot = el('div', 'gttxcore-foot');
    var saveBtn = button('Save' + pressDots('write'), 'gttxcore-save'), asked = {};   // `asked`: this dialog's one armed button (`pressTwice`)
    // Stash's blue: it writes a setting, never the library.
    saveBtn.className = saveBtn.className.replace('btn-secondary', 'btn-primary');
    var closeBtn = button('Close', 'gttxcore-close');
    closeBtn.title = 'Close without saving.';
    foot.appendChild(saveBtn);
    foot.appendChild(closeBtn);
    // Every field back to its default in its box, written only by Save like any other change:
    // Close, and the dialog opened again, gives back what is stored.
    var resetBtn = null;
    if (spec.resetAll) {
      resetBtn = foot.appendChild(button('Set All to Default', 'gttxcore-resetall'));
      resetBtn.disabled = true;
      resetBtn.title = 'Still reading the current settings.';
    }
    // Every switch of the dialog on or off at once, at the right end - written only by Save. The
    // dialog says in each button's tooltip what the two ends mean (`allToggles: { onTip, offTip }`).
    var allOn = null, allOff = null;
    if (spec.allToggles) {
      foot.appendChild(el('div', 'gttxcore-footgap'));
      allOn = foot.appendChild(button('All On', 'gttxcore-allon'));
      allOff = foot.appendChild(button('All Off', 'gttxcore-alloff'));
      [[allOn, true], [allOff, false]].forEach(function (p) {
        p[0].disabled = true;
        p[0].addEventListener('click', function () {
          if (p[0].disabled) return;
          fields.forEach(function (f) { var b = boxes[f.key]; if (b.type === 'checkbox') b.checked = p[1]; });
          refreshSave();
        });
      });
    }
    modal.appendChild(foot);
    var run = { modal: modal, backdrop: backdrop, closeBtn: closeBtn, stored: null };
    var values = function () {
      var out = {};
      fields.forEach(function (f) {
        var b = boxes[f.key];
        out[f.key] = b.type === 'checkbox' ? !!b.checked
          : f.number && /^\s*\d+\s*$/.test(b.value) ? Number(b.value) : f.keepSpaces ? String(b.value) : String(b.value).trim();
      });
      // Emptied, never taken out: a key out of the map is the plugin's default again, and a seed writes it back.
      listGone().forEach(function (k) { out[k] = typeof run.raw[k] === 'boolean' ? false : ''; });
      return out;
    };
    // The keys holding something for a list that its rows no longer have: a deleted row's, the last moved up.
    function listGone() {
      var raw = run.raw || {}, out = [];
      lists.forEach(function (L) {
        for (var k in raw) if (hasOwn(raw, k) && L.f.keys.test(k) && !boxes[k] && raw[k] !== '' && raw[k] !== false && raw[k] != null) out.push(k);
      });
      return out;
    }
    function refreshSave() {
      demos.forEach(function (d) { d(); });
      lists.forEach(function (L) { L.slots.forEach(function (sl, j) { sl.up.disabled = !j; sl.down.disabled = j === L.slots.length - 1; }); });
      var v = values(), s = run.stored, moved = false;
      if (s) fields.forEach(function (f) { if (String(v[f.key]) !== String(s[f.key])) moved = true; });
      if (s && listGone().some(function (k) { return (run.goneAtOpen || []).indexOf(k) === -1; })) moved = true;
      var nameless = null;
      lists.forEach(function (L) {
        L.slots.forEach(function (sl, j) {
          if (nameless || String(boxes[sl.fields[0].key].value).trim()) return;
          var holds = sl.fields.slice(1).some(function (f) {
            var b = boxes[f.key];
            return !f.hidden && !f.fresh && (b.type === 'checkbox' ? b.checked : !!String(b.value).trim());
          });
          if (holds) nameless = L.f.item(j + 1);
        });
      });
      var pending = {}, badName = '';
      named.forEach(function (x) { pending[x.reg.key] = String(x.box.value).trim() || fieldEmptyName(x.reg); });
      named.forEach(function (x) {
        var why = fieldNameProblem(x.reg, x.box.value, pending);
        if (x.bad.textContent !== why) x.bad.textContent = why;
        if (why && !badName) badName = '# ' + x.f.label + '\n' + why;
        drawOffers(x);
      });
      saveBtn.textContent = 'Save' + pressDots('write');   // its dots while it asks, as the settings stand now
      saveBtn.disabled = !s || !moved || !!nameless || !!badName;
      saveBtn.title = !s ? 'Still reading the current settings.' : !moved ? 'Nothing has changed since this opened.'
        : badName ? badName : nameless ? '# ' + nameless + ' has values but its first box is empty\nFill that box, or delete the row.' : spec.saveTip;
      // The way out says what it declines (the UI audit's A3): Cancel while something typed here differs from what is stored.
      run.dirty = !!s && moved;
      if (!guard.armed()) {
        var exitCaption = run.dirty ? 'Cancel' : 'Close';
        if (closeBtn.textContent !== exitCaption) closeBtn.textContent = exitCaption;
        closeBtn.title = run.dirty ? '# Close without saving\nWhat was changed here is not kept, so the first press asks.' : 'Close. Nothing here differs from what is stored.';
      }
      sections.forEach(function (sec) {
        var onlyBox = sec.f.onlyIf && boxes[sec.f.onlyIf], show = !onlyBox || onlyBox.checked ? '' : 'none';
        if (onlyBox) sec.nodes.forEach(function (n) { if (n.style.display !== show) n.style.display = show; });
      });
      // Each held back where pressing it would change nothing.
      sections.forEach(function (sec) {
        if (!sec.on) return;
        sec.on.disabled = !s || sec.ticks.every(function (k) { return boxes[k].checked; });
        sec.off.disabled = !s || sec.ticks.every(function (k) { return !boxes[k].checked; });
        sec.on.title = already(sec.on.disabled && s, 'under ' + sec.f.heading + ' is on', sec.f.allToggles.onTip);
        sec.off.title = already(sec.off.disabled && s, 'under ' + sec.f.heading + ' is off', sec.f.allToggles.offTip);
      });
      if (allOn) {
        var ticks = fields.filter(function (f) { return boxes[f.key].type === 'checkbox'; });
        allOn.disabled = !s || ticks.every(function (f) { return boxes[f.key].checked; });
        allOff.disabled = !s || ticks.every(function (f) { return !boxes[f.key].checked; });
        allOn.title = already(allOn.disabled && s, 'here is on', spec.allToggles.onTip);
        allOff.title = already(allOff.disabled && s, 'here is off', spec.allToggles.offTip);
      }
    }
    var guard = leaveGuard(closeBtn, { dirty: function () { return !!run.dirty; }, close: function () { shut(); }, rest: function () { refreshSave(); } });
    // A section behind a switch is drawn, until the fresh read answers, as the settings the page last read have that switch
    // (`spec.seen`): drawn from the boxes alone it was put away for that moment, then drawn again (the user, 2026-11-29: "the
    // display of Body Tags on loading shows the main switches alone for a brief moment (0.5s) ... Distracting").
    var seen = spec.seen ? spec.seen() : null;
    if (seen) sections.forEach(function (sec) { var b = sec.f.onlyIf && boxes[sec.f.onlyIf]; if (b) b.checked = truthy(seen[sec.f.onlyIf]); });
    refreshSave();
    // Held back, the fact leads and the button's own tip follows, a laid-out one's lead a heading.
    function already(held, where, tip) { return held ? '# Every switch ' + where + ' already\n' + (tipIsRich(tip) ? '#' : '') + tip : tip; }
    function shut() {
      guard.off();
      unwireEscape(run);
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      spec.open = null;
    }
    // A dialog closed with edits typed in it asked nothing and kept nothing (the UI audit's F17; the user, 2026-11-23: "ask
    // before discarding"). With something changed, the first press of the way out - or Escape - asks, counting down; the second
    // leaves. Nothing changed, or Save pressed, it closes at once.
    closeBtn.addEventListener('click', guard.press);
    // What still carries a name the field went by before, a button each: `Rename 12 from "old"...`. The count is asked
    // once the settings are read, never by the settings page at rest; the rename is Custom Fields Bulk Editor's, so without
    // it the button says so. Held while the box holds a name not saved yet: the rename is to the stored name.
    function drawOffers(x) {
      while (x.offers.firstChild) x.offers.removeChild(x.offers.firstChild);
      if (!run.stored) return;
      var now = String(run.stored[x.f.key] || '').trim(), api = fieldRenameApi();
      fieldFormer(x.reg, now).forEach(function (old) {
        var n = _fieldCounts[old];
        if (n === undefined) { _fieldCounts[old] = null; fieldCarrierCount(old, true).then(function () { if (spec.open === run) refreshSave(); }, function () {}); }
        if (!n) return;
        var b = x.offers.appendChild(button('Rename ' + n + ' from "' + old + '"...', 'gttxcore-fieldbtn gttxcore-renameoffer'));
        b.className = b.className.replace('btn-secondary', 'btn-warning');
        var unsaved = String(x.box.value).trim() !== now;
        b.disabled = !api || unsaved || !now;
        b.title = '# ' + plural(n, 'entity', 'entities') + ' still ' + (n === 1 ? 'carries' : 'carry') + ' "' + tipEsc(old) + '"\n' +
          (!now ? 'This field has no name now, so there is nothing to rename it to.'
            : !api ? 'The plugins now read "' + tipEsc(now) + '", so what is under the old name is not seen. Renaming it across the library is ' +
              'ᝯㄝₓ Custom Fields Bulk Editor\'s to do: install and enable it, and this button opens its rename.'
              : unsaved ? 'Save the name in the box first: the rename is to the stored name.'
                : 'The plugins now read "' + tipEsc(now) + '", so what is under the old name is not seen. This opens ᝯㄝₓ Custom Fields Bulk ' +
                  'Editor on the rename of "' + tipEsc(old) + '" to "' + tipEsc(now) + '", staged: nothing is written until its **Apply**.');
        b.addEventListener('click', function () {
          if (b.disabled) return;
          delete _fieldCounts[old];   // asked again the next time this is drawn
          // Counted again as that dialog closes, so an offer its Apply settled is gone from this one (the user, 2026-11-23:
          // "After applying and closing the CFBE dialog, the Core CF Names setting dialogs still show the rename button").
          api.openRename(old, now, function () {
            fieldCarrierCount(old, true).then(function () { if (spec.open === run) refreshSave(); }, function () {});
          });
        });
      });
    }
    // After a save that changed a name: the old one recorded, then the dialog shut unless something still carries it -
    // it then stays, its boxes the stored names, the offer beside the box.
    function afterSave(sent) {
      var changes = [];
      named.forEach(function (x) {
        var from = String(run.stored[x.f.key] || '').trim(), to = String(sent[x.f.key] == null ? '' : sent[x.f.key]).trim() || fieldEmptyName(x.reg);
        if (from !== to) changes.push({ reg: x.reg, from: from, to: to });
      });
      if (!changes.length) return shut();
      var olds = changes.map(function (c) { return c.from; }).filter(Boolean);
      // A locked field keeps its lock under its new name, whether or not anything is renamed (Custom Fields Bulk Editor's `lockFollow`).
      var locks = coop().api && coop().api.CustomFieldsBulkEditor;
      if (locks && typeof locks.lockFollow === 'function') changes.forEach(function (c) { if (c.from && c.to) locks.lockFollow(c.from, c.to); });
      return fieldsWasRecord(changes).then(function () {
        return Promise.all(olds.map(function (o) { return fieldCarrierCount(o, true); }));
      }).then(function (counts) {
        if (!counts.some(function (n) { return n > 0; })) return shut();
        fields.forEach(function (f) { var b = boxes[f.key]; run.stored[f.key] = b.type === 'checkbox' ? b.checked : (f.number && /^\d+$/.test(b.value) ? Number(b.value) : String(b.value).trim()); });
        closeBtn.disabled = false;
        if (resetBtn) resetBtn.disabled = false;
        note.textContent = 'Saved. Something in the library still carries an old name: Rename, beside its box, carries it over.';
        refreshSave();
      }, function () { shut(); });   // saved all the same: the offer is there the next time this opens
    }
    function store() {
      saveBtn.disabled = true;
      closeBtn.disabled = true;
      if (resetBtn) resetBtn.disabled = true;
      note.textContent = 'Saving…';
      var sent = values();
      (spec.save || writeOwnSettings)(spec.write ? spec.write(sent) : sent).then(function () { return afterSave(sent); }, function (e) {
        closeBtn.disabled = false;
        if (resetBtn) resetBtn.disabled = false;
        note.textContent = 'The settings could not be saved: ' + (e && e.message ? e.message : e);
        refreshSave();
      });
    }
    saveBtn.addEventListener('click', function () { if (!saveBtn.disabled && pressTwice(asked, saveBtn, 'write', 'save')) store(); });
    if (resetBtn) resetBtn.addEventListener('click', function () {
      if (resetBtn.disabled) return;
      fields.forEach(function (f) {
        var b = boxes[f.key];
        if (b.type === 'checkbox') b.checked = !!SEEDS[f.key];
        else b.value = f.dflt == null ? '' : String(f.dflt);
      });
      refreshSave();
    });
    spec.open = run;
    wireEscape(run, 'gttxcore', closeOnly);
    document.body.appendChild(backdrop);
    // Strict: a dialog opened while the settings cannot be read keeps Save off rather than offering the defaults (review 2026-11-02).
    (spec.load ? spec.load() : loadSettings(true, true)).then(function (s) {
      if (spec.open !== run) return;
      if (spec.read) s = spec.read(s);
      run.stored = {};
      run.raw = s;
      lists.forEach(function (L) { drawList(L, s); });
      // A row's keys left behind with no row drawn - its first box emptied - are emptied by Save, but are no change
      // made here: Save is not offered for them alone.
      run.goneAtOpen = listGone();
      fields.forEach(function (f) {
        var b = boxes[f.key], v = s[f.key];
        if (f.color) v = colorOf(v, f.dflt);
        if (b.type === 'checkbox') b.checked = truthy(v);
        else setChoice(b, v == null || (v === '' && !f.emptyStays) ? (f.dflt == null ? '' : String(f.dflt)) : String(v));
        run.stored[f.key] = b.type === 'checkbox' ? b.checked : (f.number && /^\d+$/.test(b.value) ? Number(b.value) : b.value);
        b.disabled = false;
        if (b._mark) b._mark();
      });
      note.textContent = spec.ready;
      if (cornerBtn) {
        cornerBtn.disabled = false;
        cornerBtn.title = spec.corner.title;
      }
      if (resetBtn) {
        resetBtn.disabled = false;
        resetBtn.title = '# Put every setting here back to its default\n---\nNothing is written until you press **Save**; ' +
          '**Close** leaves the settings as they were.';
      }
      refreshSave();
    }, function (e) {
      if (spec.open !== run) return;
      note.textContent = 'The current settings could not be read (' + (e && e.message ? e.message : e) +
        '), so Save stays off: saving would replace them with whatever the boxes hold.';
    });

    // **A list of rows** (the user, 2026-10-19: no fixed number of sets): `list: { keys, fields(n), item(n), add, addTip }`.
    // `keys` matches every key of a row, its number first; row n is shown up to the last whose first field holds
    // something. Delete moves the rows after it up a number, their values with them, and Save empties the last row's
    // keys; ▲ and ▼ trade a row's values with its neighbor's; New adds an empty row at the end. Each is written only by
    // Save. A `hidden` field of a row moves with it unseen, an empty one filled by its `fresh(boxes)` - a row's id.
    function drawList(L, s) {
      listShown(s, L.f.keys, function (n) { return L.f.fields(n)[0].key; }).forEach(function () { addSlot(L, s); });
      L.add = L.holder.appendChild(button(L.f.add, 'gttxcore-listadd'));
      L.add.title = L.f.addTip;
      // `fill: { label, tip, values() }`: a row added for each value the promise gives that no row holds yet.
      if (L.f.fill) {
        var fill = L.holder.appendChild(button(L.f.fill.label, 'gttxcore-listfill'));
        fill.title = L.f.fill.tip;
        fill.addEventListener('click', function () {
          fill.disabled = true;
          Promise.resolve(L.f.fill.values()).then(function (vals) {
            var held = L.slots.map(function (sl) { return String(boxes[sl.fields[0].key].value).trim(); });
            (vals || []).forEach(function (v) {
              if (held.indexOf(v) !== -1) return;
              held.push(v);
              addSlot(L, {});
              var b = boxes[L.slots[L.slots.length - 1].fields[0].key];
              b.value = v;
              if (b._mark) b._mark();
            });
            fill.disabled = false;
            refreshSave();
          }, function () { fill.disabled = false; });
        });
      }
      L.add.addEventListener('click', function () { addSlot(L, {}); refreshSave(); L.slots[L.slots.length - 1].fields[0] && boxes[L.slots[L.slots.length - 1].fields[0].key].focus(); });
    }
    function addSlot(L, s) {
      var n = L.slots.length + 1, slot = { fields: L.f.fields(n), el: el('div', 'gttxcore-listslot') };
      if (L.add) L.holder.insertBefore(slot.el, L.add); else L.holder.appendChild(slot.el);   // rows before the buttons
      slot.fields.forEach(function (f, i) {
        var row = drawField(f, slot.el, true), b = boxes[f.key], v = s[f.key];
        if (i === 0) {
          var line = row.querySelector('.gttxcore-devline');
          // ▲/▼ (the user, 2026-10-30): the row trades places with its neighbor, every field of it, its hidden id too.
          [['up', '▲', 'above', -1], ['down', '▼', 'below', 1]].forEach(function (d) {
            var mv = slot[d[0]] = line.appendChild(button(d[1], 'gttxcore-list' + d[0]));
            mv.title = '# Move ' + L.f.item(n) + ' ' + d[0] + '\nIt trades places with the row ' + d[2] + '.\n---\nNothing is written until you press **Save**.';
            mv.setAttribute('aria-label', 'Move ' + L.f.item(n) + ' ' + d[0]);
            mv.addEventListener('click', function () { if (!mv.disabled) swapSlots(L, L.slots.indexOf(slot), d[3]); });
          });
          var del = line.appendChild(button('', 'gttxcore-listdel'));
          del.appendChild(trashIcon());
          del.title = '# Delete ' + L.f.item(n) + '\nThe rows after it move up a number.\n---\nNothing is written until you press **Save**.';
          del.setAttribute('aria-label', 'Delete ' + L.f.item(n));
          del.addEventListener('click', function () { deleteSlot(L, L.slots.indexOf(slot)); });
        }
        if (b.type === 'checkbox') b.checked = truthy(v); else setChoice(b, v == null ? '' : String(v));
        if (f.fresh && !String(b.value).trim()) b.value = String(f.fresh(boxes));
        if (!hasOwn(run.stored, f.key)) run.stored[f.key] = b.type === 'checkbox' ? truthy((run.raw || {})[f.key]) : String((run.raw || {})[f.key] == null ? '' : run.raw[f.key]);
        b.disabled = false;
        if (b._mark) b._mark();
        fields.push(f);
      });
      L.slots.push(slot);
    }
    function swapSlots(L, at, by) {
      var other = L.slots[at + by];
      if (!other) return;
      L.slots[at].fields.forEach(function (f, i) {
        var a = boxes[f.key], b = boxes[other.fields[i].key];
        if (a.type === 'checkbox') { var c = a.checked; a.checked = b.checked; b.checked = c; } else { var v = a.value; a.value = b.value; b.value = v; }
        if (a._mark) a._mark();
        if (b._mark) b._mark();
      });
      refreshSave();
    }
    function deleteSlot(L, at) {
      for (var j = at; j < L.slots.length - 1; j++) {
        L.slots[j].fields.forEach(function (f, i) {
          var to = boxes[f.key], from = boxes[L.slots[j + 1].fields[i].key];
          if (to.type === 'checkbox') to.checked = from.checked; else to.value = from.value;
          if (to._mark) to._mark();
        });
      }
      var gone = L.slots.pop();
      gone.fields.forEach(function (f) { delete boxes[f.key]; fields.splice(fields.indexOf(f), 1); });
      gone.el.parentNode.removeChild(gone.el);
      refreshSave();
    }
  }
  // A box's value. A dropdown given one no option holds - a row deleted since - gets an option of its own: it would read
  // empty otherwise, Save would be offered with nothing changed, and that Save would write the empty value over the stored one.
  function setChoice(b, v) {
    if (b.tagName === 'SELECT' && v !== '' && !Array.prototype.some.call(b.childNodes, function (o) { return o.value === v; })) {
      var o = b.appendChild(el('option', null, '(a row since deleted)'));
      o.value = v;
    }
    b.value = v;
  }
  // A list's rows as its dialog draws them (`openFieldsDialog`'s `list`): the numbers 1 to the last row whose first field,
  // `first(n)` its key, holds something. `re` matches every key of a row, its number first.
  function listShown(st, re, first) {
    var nums = {}, last = 0, k, m;
    for (k in st || {}) if (hasOwn(st, k) && (m = re.exec(k))) nums[m[1]] = true;
    Object.keys(nums).forEach(function (x) { var n = Number(x); if (n > last && trim(st[first(n)])) last = n; });
    var out = [];
    for (var n = 1; n <= last; n++) out.push(n);
    return out;
  }
  // A fold heading (the user, 2026-10-30): one look in every plugin - `.gttx-fold` on the whole line, the click target, and
  // its arrow in a `.gttx-twisty` slot, larger - the same 1.2rem in every dialog - and in full-strength text. This makes it a button for the keyboard too:
  // focusable, saying whether it is open, Enter or Space pressing it, the tooltip saying what a press does. Called again
  // as it opens or folds; the key is listened for once, on the heading, so no listener outlives its dialog.
  function foldable(head, open, tip) {
    if (!head._gttxFold) {
      head._gttxFold = true;
      head.tabIndex = 0;
      head.setAttribute('role', 'button');
      head.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        head.click();
      });
    }
    head.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (tip) head.title = tip;
    // An arrow alone names nothing to a screen reader: its tooltip's first line is its label. A head with words keeps them.
    var words = String(head.textContent || '').replace(/\s+/g, '');
    if (tip && words.length <= 2 && !/[A-Za-z0-9]/.test(words)) head.setAttribute('aria-label', String(tip).replace(/^# /, '').split('\n')[0]);
    return head;
  }
  // A task dialog's description folded away under its title (the user, 2026-11-11: "the top description ... could be made
  // collapsible, with a tooltip when collapsed (state of collapsed remembered when Remember Choices set)"; "Can you do that on all
  // busy task dialogs?"): the title a fold heading (`foldable`), its arrow drawn before it (`gttx-deschead`) so a title rewritten
  // later keeps it; the parts hidden while it is shut, its tooltip then holding them. A warning or a status line is never a part.
  // Shut or open is kept in this browser by `key`, read back unless `kept` says not to - a dialog's own Remember Choices.
  var DESC_FOLD_KEY = '__GTTx__.descFold';
  function descFolds() {
    try { var v = JSON.parse(window.localStorage.getItem(DESC_FOLD_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; }
  }
  function foldDesc(title, parts, key, kept) {
    parts = (parts || []).filter(Boolean);
    if (!title || !parts.length) return;
    injectStyle();
    // Verbose Descriptions off: shut at every open, whatever was kept; a press shows it for this visit, and keeps nothing.
    var terse = !truthy(settings().a4kVerboseDescriptions);
    var open = !terse && !(descFolds()[key] === false && (typeof kept !== 'function' || kept()));
    var draw = function () {
      parts.forEach(function (p) { p.style.display = open ? '' : 'none'; });
      toggleClass(title, 'gttx-descshut', !open);
      foldable(title, open, open ? '# Fold the description below away\nThis tooltip holds it while it is folded.'
        : '# Press to show it again\n' + parts.map(function (p) { return tipEsc(trim(p.textContent)); }).filter(Boolean).join('\n\n'));
    };
    toggleClass(title, 'gttx-fold', true);
    toggleClass(title, 'gttx-deschead', true);
    title.addEventListener('click', function () {
      open = !open;
      draw();
      if (terse) return;
      var all = descFolds();
      if (open) delete all[key]; else all[key] = false;
      try { window.localStorage.setItem(DESC_FOLD_KEY, JSON.stringify(all)); } catch (e) { /* storage refused: this dialog alone */ }
    });
    draw();
  }
  // Font Awesome's trash can (free, CC BY 4.0), as Stash draws its own.
  function trashIcon() {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    svg.setAttribute('viewBox', '0 0 448 512');
    svg.setAttribute('class', 'gttxcore-trash');
    svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('fill', 'currentColor');
    path.setAttribute('d', 'M135.2 17.7L128 32H32C14.3 32 0 46.3 0 64S14.3 96 32 96H416c17.7 0 32-14.3 32-32s-14.3-32-32-32H320l-7.2-14.3C307.4 6.8 ' +
      '296.3 0 284.2 0H163.8c-12.1 0-23.2 6.8-28.6 17.7zM416 128H32L53.2 467c1.6 25.3 22.6 45 47.9 45H346.9c25.3 0 46.3-19.7 47.9-45L416 128z');
    svg.appendChild(path);
    return svg;
  }

  var JOURNAL_DIALOG = { title: 'Undo History Settings', fields: JOURNAL_FIELDS, open: null,
    ready: 'What Undo History keeps and records, in this browser. Hover a line for all it does.',
    saveTip: '# Store these settings\nThey apply from the next thing recorded.' };
  function openJournalSettings() { openFieldsDialog(JOURNAL_DIALOG); }

  // Dev Mods: its switches stored as one string. Save applies them before the write lands
  // as well as after it: the flags are what it was pressed for, and a round trip is not a
  // reason to wait for them.
  var DEV_DIALOG = { title: 'Dev Mods', fields: DEV_MODS, open: null,
    ready: 'Switches for working on these plugins, not for using them. Each one sets a flag ' +
      'on the object the ᝯㄝₓ plugins share, so it reaches them at once and none of them ' +
      'writes anything because of it. All are off by default; the logs may be left on, the last ' +
      'two are not meant to be.',
    saveTip: 'Store these switches and apply them now.',
    read: function (s) { return parseDevMods(s.b1DevMods); },
    write: function (v) { applyDevMods(v); return { b1DevMods: formatDevMods(v) }; } };
  function openDevMods() { openFieldsDialog(DEV_DIALOG); }

  // **How much a setting can do on its own, in three levels of one color.** A field's `warn`,
  // a summary piece's `hl`: `'semi'` for what only decides what the writes below touch (a
  // filter, a path, a title rule) - the Highlighted Text Color blended toward the text; `true`
  // for what writes on its own, skips the review, renames files or has another large side
  // effect - the color itself; `'strong'` for what writes on its own with no dialog at all -
  // red, the Bad Result Text Color for now. A setting's name wears its level always, its
  // summary piece only while it is on, a switch its tick, an edit box its border, never its
  // description; a row wears its settings' highest level
  // on its heading, `'strong'` counting as `true`, and any level makes its button orange.
  var LEVEL_COLOR = {
    semi: 'color-mix(in srgb,var(--gttx-highlight,#ffc107) 55%,var(--gttx-fg,#f5f8fa))',
    hl: 'var(--gttx-highlight,#ffc107)',
    strong: 'var(--gttx-bad,#ff7b72)',
  };
  function levelOf(w) { return w === 'semi' || w === 'strong' ? w : w ? 'hl' : ''; }
  function parentLevel(list) {
    var ls = (list || []).map(levelOf);
    return ls.indexOf('hl') !== -1 || ls.indexOf('strong') !== -1 ? 'hl' : ls.indexOf('semi') !== -1 ? 'semi' : '';
  }
  // `node` in `w`'s level, and in no other: its class alone moves, so a tick repeating it
  // changes nothing on the page. Returns `node`.
  function markLevel(node, w) {
    if (!node) return node;
    var lv = levelOf(w), had = String(node.className || '');
    var cls = had.replace(/(^|\s)gttx-lv-\w+/g, '').trim();
    if (lv) cls = (cls ? cls + ' ' : '') + 'gttx-lv-' + lv;
    if (cls !== had) node.className = cls;
    return node;
  }
  // Summary pieces - words, `{ text }`, `{ cf }` - every one in `w`'s level: what a setting
  // says while it is on.
  function atLevel(pieces, w) {
    return (pieces || []).map(function (p) {
      if (typeof p === 'string') return { text: p, hl: w };
      var q = {};
      for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k)) q[k] = p[k];
      q.hl = w;
      return q;
    });
  }
  // A row's heading in its level and its button - ours, never Stash's hidden Edit - orange
  // for any level: a row of Stash's own a plugin took over, or one Core draws. Idempotent.
  function levelRow(row, w, btn) {
    if (!row || !row.querySelector) return;
    var lv = parentLevel([w]);
    markLevel(row.querySelector('h3'), lv);
    if (!btn) return;
    var had = String(btn.className || '');
    var want = had.replace(/(^|\s)btn-(primary|warning)(?=\s|$)/, '$1' + (lv ? 'btn-warning' : 'btn-primary'));
    if (want !== had) btn.className = want;
  }

  // ⓕ, 🖬 and Scene Variants' ⸎ in the Highlighted Text Color wherever a summary or a dialog
  // names them, as on the cards (`CARD_HIGHLIGHT`); `plain` leaves the color off, as a row's
  // description does. The three are in monospace at one size wherever they are drawn
  // (`.gttx-glyph`, as the custom-field mark `.gttx-cftip` and the card counters are), so they
  // look the same whatever font is around them. Appended to `node`, which is returned.
  var CARD_MARKS = /(ⓕ|ⓣ|ⓢ|🖬|🗈|⸎|\(SB\/ID\))/;
  // A description's prose, a switch's value drawn in the value font, as a summary draws a quoted
  // one: "On:" or "Off:" opening a sentence (or "On by default"), and a capital On or Off inside one
  // ("set to Off", "Off, Prune or Roll-Up"). A sentence opening "On the Edit tab" is prose. Appended
  // to `node`, which is returned.
  var SWITCH_VALUE = /(^|[.!?]\s+|\n\s*)(On|Off)(?=:| by default\b)|([a-z,;:(] )(On|Off)\b(?![-'])/g;
  function valueProse(node, text, plain) {
    var t = String(text == null ? '' : text), last = 0, m;
    SWITCH_VALUE.lastIndex = 0;
    while ((m = SWITCH_VALUE.exec(t)) !== null) {
      var lead = m[1] != null ? m[1] : m[3], word = m[2] || m[4];
      var at = m.index + lead.length;
      if (at > last) markGlyphs(node, t.slice(last, at), plain);
      node.appendChild(el('span', 'gttx-switchval', word));
      last = at + word.length;
    }
    if (last < t.length) markGlyphs(node, t.slice(last), plain);
    return node;
  }

  // Each of `words` in `node`'s text framed as the button it names: its caption in an orange outline alone, so it never passes for a
  // button (the user, 2026-11-17: "change the label 'Show the Compare With Stash-Box... Button in Edit Forms' to have a button like
  // frame/text for 'Compare With Stash-Box...'? Same thing should be done in all similar settings across all our plugins"; then "to avoid
  // mixing those with actual buttons, display the button text with an orange outline only"). Each word
  // once, in the first text node under `node` holding it - a dialog's name is drawn in spans (`markGlyphs`); the text before it stays in
  // that node, so React's own node keeps the row's first words. Idempotent: a word drawn already is left.
  function btnWords(node, words) {
    if (!node || !node.childNodes) return node;
    var texts = function (n, out) {
      for (var i = 0; i < n.childNodes.length; i++) {
        var c = n.childNodes[i];
        if (c.nodeType === 3) out.push(c);
        else if (c.childNodes && !hasClass(c, 'gttx-btnword')) texts(c, out);
      }
      return out;
    };
    (Array.isArray(words) ? words : [words]).forEach(function (w) {
      if (!w || Array.prototype.some.call(node.querySelectorAll ? node.querySelectorAll('.gttx-btnword') : [], function (b) { return b.textContent === w; })) return;
      texts(node, []).some(function (t) {
        var v = String(t.nodeValue), at = v.indexOf(w), par = t.parentNode;
        if (at === -1 || !par) return false;
        injectStyle();
        var b = el('span', 'gttx-btnword', w);
        t.nodeValue = v.slice(0, at);
        par.insertBefore(b, t.nextSibling);
        if (at + w.length < v.length) par.insertBefore(document.createTextNode(v.slice(at + w.length)), b.nextSibling);
        return true;
      });
    });
    return node;
  }
  function markGlyphs(node, text, plain) {
    String(text).split(CARD_MARKS).forEach(function (part, i) {
      if (!part) return;
      // "(SB/ID)" in a setting's name or a summary is the mark itself, as a card draws it (the user, 2026-12-08: "should use the glyph
      // instead of characters. Fix the summary too"); a value's own characters stay as typed.
      if (i % 2 && part === '(SB/ID)' && !plain) {
        var sb = node.appendChild(el('span', 'gttx-sbid gttx-sbid-inline'));
        sb.appendChild(el('span', '', 'SB')); sb.appendChild(el('span', '', 'ID'));
        return;
      }
      var cls = i % 2 ? (plain ? '' : 'gttxcore-hl-mark ') + 'gttx-glyph' + (part === '\ud83d\uddc8' ? ' gttx-glyph-note' : '') : '';
      node.appendChild(cls && CIRCLED[part] ? circled(part, cls) : el('span', cls || null, part));
    });
    return node;
  }

  // A summary's words: a setting's own value - what stands between a pair of double quotes -
  // in the value font the row inherits (`.gttx-lit`), and the words around it, the quotes with
  // them, in the page's sans-serif at the same size (`.gttx-prose`), so a value reads apart
  // from what is said about it.
  function summaryText(node, text) {
    String(text).split(/("[^"]*")/).forEach(function (part, i) {
      if (!part) return;
      if (i % 2) {
        node.appendChild(el('span', 'gttx-prose', '"'));
        // A value's own characters, plain: a ⸎ in a tag's name is part of the name, not a mark.
        markGlyphs(node.appendChild(el('span', 'gttx-lit')), part.slice(1, -1), true);
        node.appendChild(el('span', 'gttx-prose', '"'));
      } else valueProse(node.appendChild(el('span', 'gttx-prose')), part);   // "On: …", "Every switch: Off"
    });
    return node;
  }

  // A row's summary: a string, or a list of pieces - a string; `{ text, hl, mark }`, where
  // `hl` colors it as the dialog colors a switch that writes on its own, and `mark()` gives
  // the node to put after it (a node, a promise of one, or null): a tag's 🔗 with the tooltip
  // it carries in the dialog; or `{ cf }`, a custom field's name, quoted with its ⓕ inside the
  // quotes, the mark being part of the name; or `{ swatch }`, a `#rrggbb` color, quoted, after a
  // square of it. `summaryKey` is what says it changed.
  function summaryKey(sum) {
    if (typeof sum === 'string') return sum;
    return (sum || []).map(function (p) {
      return typeof p === 'string' ? p : p.cf != null ? '#' + levelOf(p.hl) + '#' + p.cf : p.swatch != null ? '%' + p.swatch : p.btn != null ? '[' + p.btn + ']'
        : (p.hl ? '!' + levelOf(p.hl) : '') + (p.mark ? '@' : '') + p.text;
    }).join('\u0000');
  }
  // Where the pieces are the same pieces - the same count, each colored or not, a field or
  // not and marked or not as before - only a piece whose words moved is drawn again, inside its
  // own span, and only it asks for its mark again: a piece taken out and put back is a flicker
  // under the pointer.
  function drawSummary(node, sum) {
    injectStyle();                        // a plugin's own row can be the first thing drawn
    if (typeof sum === 'string') sum = [sum];
    var want = (sum || []).map(function (p) {
      if (typeof p === 'string') return { text: p };
      if (p.cf != null) return { text: String(p.cf), cf: true, hl: levelOf(p.hl), mark: function () { return cfTipMark(p.cf); } };
      if (p.swatch != null) return { text: String(p.swatch), swatch: true };
      // `{ btn }`: a button's caption framed (`btnWords`), as in the setting's name.
      if (p.btn != null) return { text: String(p.btn), btn: true };
      return { text: p.text, hl: levelOf(p.hl), mark: p.mark || null, tag: !!p.tag };
    });
    var had = node._pieces;
    var same = !!had && had.length === want.length && had.every(function (h, i) {
      return h.hl === (want[i].hl || '') && h.cf === !!want[i].cf && h.swatch === !!want[i].swatch && h.mark === !!want[i].mark && h.btn === !!want[i].btn;
    });
    var fillMark = function (piece, p) {
      var slot = piece.slot, asked = piece.asked = (piece.asked || 0) + 1;
      Promise.resolve(p.mark()).then(function (m) {
        if (m && piece.asked === asked && slot.parentNode) slot.appendChild(m);
      }, function () {});
    };
    var fill = function (piece, p) {
      var span = piece.span;
      while (span.firstChild) span.removeChild(span.firstChild);
      piece.text = p.text;
      piece.tag = !!p.tag;
      if (p.cf) {
        span.appendChild(el('span', 'gttx-prose', '"'));
        markGlyphs(span.appendChild(el('span', 'gttx-lit')), p.text, true);
        piece.slot = span.appendChild(el('span', 'gttxcore-cfslot'));
        span.appendChild(el('span', 'gttx-prose', '"'));
      } else if (p.btn) {
        span.appendChild(el('span', 'gttx-btnword', p.text));
      } else if (p.tag) {
        // A tag's name, its icon inside the quotes as a field's ⓕ is, and its link close after them.
        span.appendChild(el('span', 'gttx-prose', '"'));
        // Its synthetic marks after the name, as in a dialog (`tagDecor`, by the name).
        tagDecor(markGlyphs(span.appendChild(el('span', 'gttx-lit')), String(p.text).replace(/^"|"$/g, ''), true));
        span.appendChild(tagGlyph());
        span.appendChild(el('span', 'gttx-prose', '"'));
        if (p.mark) piece.slot = span.appendChild(el('span', 'gttxcore-summark gttxcore-tagslot'));
      } else {
        // A color's code is its value, quoted like any other; the square before the quotes.
        if (p.swatch) span.appendChild(el('span', 'gttxcore-swatch')).style.backgroundColor = p.text;
        summaryText(span, p.swatch ? '"' + p.text + '"' : p.text);
        if (p.mark) piece.slot = span.appendChild(el('span', 'gttxcore-summark'));
      }
      if (p.mark) fillMark(piece, p);
    };
    if (same) {
      // A tag named or cleared is that piece's own words changing, not the summary's shape.
      want.forEach(function (p, i) { if (had[i].text !== p.text || had[i].tag !== !!p.tag) fill(had[i], p); });
      return;
    }
    while (node.firstChild) node.removeChild(node.firstChild);
    node._pieces = want.map(function (p) {
      var piece = { hl: p.hl || '', cf: !!p.cf, swatch: !!p.swatch, mark: !!p.mark, tag: !!p.tag, btn: !!p.btn,
        span: node.appendChild(el('span', p.hl === 'hl' ? 'gttxcore-hl-mark' : p.hl ? 'gttx-lv-' + p.hl : null)) };
      fill(piece, p);
      return piece;
    });
  }

  var ROW_SETTLE_MS = 3000, _rowDrawnAt = 0;
  function dialogRowTick(group, r) {
    var P = r.prefix || 'gttxcore';
    var id = P + '-' + r.key + '-row', had = document.getElementById(id);
    var sum = r.summary(r.settings ? r.settings() : settings()), text = summaryKey(sum);
    if (had) {
      if (had._text !== text) {
        had._text = text;
        // Its text is on Stash's page, out of the flash's sight (`flashTargets`), and a dialog's Save changes it from there.
        // Not in a page's first seconds, while the settings and the tags arrive.
        var said = had._sum;
        drawSummary(said, sum);
        if (Date.now() - _rowDrawnAt > ROW_SETTLE_MS) updated(said);
      }
      return;
    }
    // The group's own heading is a `.setting` too, beside the `.collapsible-section` of the rest.
    var rows = group.querySelectorAll ? group.querySelectorAll('.setting') : [], first = null;
    for (var i = 0; i < rows.length && !first; i++) if (rows[i].parentNode !== group) first = rows[i];
    // Gather the ᝯㄝₓ Suite Under One Heading stays first of Core's rows: ours go after it.
    var lead = P === 'gttxcore' ? document.getElementById('plugin-' + PLUGIN_ID + '-a0SuiteGroup') : null;
    while (lead && !hasClass(lead, 'setting')) lead = lead.parentElement;
    if (lead !== first) lead = null;
    var row = el('div', 'setting gttxcore-dialog-row ' + P + '-' + r.key + '-row');
    row.id = id;
    var left = el('div');
    left.appendChild(el('h3', null, r.heading));
    // The row's description plain, its summary below it colored: the marks are what the summary
    // says is on, not what the description is about.
    left.appendChild(markGlyphs(el('div', 'sub-heading'), r.line));   // its marks in the highlight, as in the summary and the dialog's names
    row._text = text;
    _rowDrawnAt = Date.now();
    row._sum = left.appendChild(el('div', 'value ' + P + '-' + r.key + '-sum'));
    drawSummary(row._sum, sum);
    row.appendChild(left);
    var right = el('div');
    var btn = settingButton(r.button, P + '-' + r.key + '-btn');
    btn._coopOwner = r.owner || PLUGIN_ID;
    btn.title = r.title;
    btn.addEventListener('click', function (ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      if (ev && ev.stopPropagation) ev.stopPropagation();
      r.open();
    });
    right.appendChild(btn);
    // `more`: [{ key, button, title, open }] - buttons under the first, for a row that opens more than one dialog.
    if (r.more) right.className = 'gttxcore-rowbtns';
    (r.more || []).forEach(function (m) {
      var b = right.appendChild(settingButton(m.button, P + '-' + m.key + '-btn'));
      b._coopOwner = r.owner || PLUGIN_ID;
      b.title = m.title;
      b.addEventListener('click', function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        if (ev && ev.stopPropagation) ev.stopPropagation();
        m.open();
      });
    });
    row.appendChild(right);
    levelRow(row, r.level, btn);
    var last = rows.length ? rows[rows.length - 1] : null;
    if (r.at === 'end' && last && last.parentNode !== group) last.parentNode.insertBefore(row, last.nextSibling);
    else if (lead && lead.parentNode) lead.parentNode.insertBefore(row, lead.nextSibling);
    else if (first && first.parentNode) first.parentNode.insertBefore(row, first);
    else (childByClass(group, 'collapsible-section') || group).appendChild(row);
  }
  // A plugin with no setting of its own still has Stash's `.collapsible-section`, empty: its rows go
  // in it, so they fold with the group (`fold`) rather than stand below it.
  function childByClass(node, c) {
    var kids = (node && node.childNodes) || [];
    for (var i = 0; i < kids.length; i++) if (hasClass(kids[i], c)) return kids[i];
    return null;
  }

  // ── A plugin's settings as one row of its group, and a dialog ─────────────
  //
  // What Core does for its own UI / UX Customizations and Undo History, for any plugin: settings
  // that made the group read as a wall become one row - a heading, a line saying what is
  // inside, what they say now, and a button - and a dialog holding them, each with its full
  // description on hover. They leave the plugin's `.yml` and keep their keys, so what is
  // stored does not move and config.yml still edits them; the plugin still seeds their
  // defaults. `o`:
  //   id, shortName, prefix   the plugin's id, short name, and CSS prefix (the row's id)
  //   key, title, line        the row: a key for its id, the heading, the line under it
  //   fields                  `{ key, label, tip, text | number, wide, dflt }` - a switch without
  //                           `text` or `number`; `tip` is the setting's whole description - and
  //                           any `fieldHeading(...)`, parting one row's dialog into sections;
  //                           `half` draws a switch two to a line, its description on hover;
  //                           `emptyStays`: a box emptied and saved is shown empty again, where empty means none
  //                           (no key, no field) - without it an empty stored value shows `dflt`
  //   summary(s)              what the settings say now, from the plugin's settings `s`
  //   settings()              the plugin's settings as last read (the row's summary)
  //   load()                  a promise of them read fresh (the dialog, as it opens)
  //   saved(patch)            called once a save lands, to re-read them
  //   corner                  `{ label, title, img, open(boxes) }`, optional: a picture button at the top right of the
  //                           dialog, opening a read-only view of what its boxes decide, unsaved values included
  //   at                      'start', optional: the row goes first in the group, before the plugin's own settings
  // Returns `{ tick(group), open(), corner }`; a plugin calls `tick` from its own settings tick, and
  // rows land in the group in the order they are ticked, after its own settings.
  // A section of a settings dialog: its heading, a line under it from `tip`'s first paragraph (the
  // whole of it on hover), and an All On and All Off for its switches where `allToggles` -
  // `{ onTip, offTip }` - says what the two ends mean. `onlyIf`: the key of a switch of the same dialog - the section is
  // drawn only while that switch is on, as it stands in the dialog (a feature switched off is put away, its boxes kept as stored).
  function fieldHeading(title, tip, allToggles, onlyIf) { return { heading: title, tip: tip || '', allToggles: allToggles || null, onlyIf: onlyIf || '' }; }
  function settingsDialog(o) {
    noteFields(o.id, o.fields);
    // A setting's name draws its marks - ⓕ, 🖬, ⸎, the SB over ID square - in the highlight color, as UI / UX Customizations'
    // do (the user, 2026-12-08: "all the glyphs should be highlight/orange color, not white").
    var spec = { id: o.id, title: o.title, fields: o.fields, open: null, shortName: o.shortName, load: o.load, seen: o.settings,
      allToggles: o.allToggles, columns: o.columns, corner: o.corner,
      ready: o.ready || 'Hover a line for all it does. Nothing is written until you press Save.',
      saveTip: '# Store these settings\nThey apply from the next thing they decide.',
      save: function (patch) {
        return writePluginSettings(o.id, patch, o.prefix + 'Dialog').then(function () { return o.saved ? o.saved(patch) : null; });
      } };
    var row = { key: o.key, prefix: o.prefix, owner: o.id, at: o.at || 'end', heading: o.title, line: o.line,
      level: parentLevel(o.fields.map(function (f) { return f.warn; })),
      summary: o.summary, settings: o.settings, button: o.title + '...',
      title: '# Open the ' + o.title + ' settings\n---\nNothing is written until you press **Save** there.',
      // A dialog of the plugin's own in place of the fields one (`open`), for what no field holds.
      open: function () { if (o.open) o.open(); else openFieldsDialog(spec); } };
    return {
      open: row.open,
      // True where `corner` was given: a plugin tells by it that this Core draws that button (an older one returns none).
      corner: !!o.corner,
      tick: function (group) { if (group) dialogRowTick(group, row); },
    };
  }

  var JOURNAL_ROW = { key: 'journal', heading: 'Undo History', summary: journalSummary,
    level: parentLevel(JOURNAL_FIELDS.map(function (f) { return f.warn; })),
    line: 'How long Undo History keeps what was changed and what it records: edits in Stash\'s pages, ' +
      'deletes and merges, pictures, settings changes, library-wide image writes. Ten settings, in a dialog.',
    button: 'Undo History Settings...', open: openJournalSettings,
    title: '# Open the Undo History settings\n---\nNothing is written until you press **Save** there.' };
  function journalRowTick(group) { dialogRowTick(group, JOURNAL_ROW); }

  // ── UI / UX Customizations: the rest of Core's settings, in a dialog of their own ─
  //
  // Settings about many different things made the group read as a wall with Undo History and
  // Dev Mods lost in it, so they are one row as Undo History's are, and the group shows UI
  // Customizations, Undo History, Maximum Log Lines Kept, Case-Sensitive Matching and Dev Mods
  // (the log cap is a `.yml` NUMBER: not a look). Stored under their keys
  // as before (`version.test.js`' `DIALOG_ONLY`), seeded and read as before.
  // `half`: two to a line, each description in its line's tooltip - every switch above Busy Cursor, Lines Drawn at Once, and the two
  // text sizes side by side (the user, 2026-11-18: "Can we make the Core UI / UX Customizations on 2 columns for the settings above 'Busy
  // Cursor'? And same for the 2 text size sliders (side by side). Should save a bit of height" - "go ahead").
  var GLOBAL_FIELDS = [
    { key: 'a1TaggerDuration', half: true, label: 'Emphasize a Tagger Duration Mismatch',
      tip: '# Emphasize a Tagger Duration Mismatch ((off by default))\n' +
        'Emphasize the **Scene Tagger**\'s duration mismatch.\n\n' +
        'Stash\'s tagger prints `Duration off by at least Ns` among the other fields on a search result, in the same weight ' +
        'and color as everything beside it - and it is the one line there that decides whether a match is the right file.\n\n' +
        'With this on, that sentence is drawn in capitals:\n' +
        '- larger and in the **Bad Result Text Color** when the gap is more than five seconds,\n' +
        '- in the **Highlighted Text Color** when it is more than one;\n' +
        '- anything closer is left alone.\n' +
        '---\n' +
        'It restyles a page this plugin does not own, and only how the sentence looks: nothing is hidden, reordered, acted on ' +
        'or written.' },
    { key: 'a2SelectPaste', half: true, label: 'Right-Click Paste in Tags and Performers Boxes',
      tip: '# Right-Click Paste in Tags and Performers Boxes ((off by default))\n' +
        'Add a right-click **Paste** to the **Tags**, **Performers** and **Groups** boxes.\n\n' +
        'Those boxes offer no Paste in the browser\'s context menu, while **Title** and **Details** do. There is a real text ' +
        'input in them, but it is sized to what has been typed, so the right-click lands beside it. This widens it to fill the ' +
        'rest of the row, so the browser offers its own Paste, which goes down the same path `Ctrl+V` already uses.\n' +
        '---\n' +
        'It stands in for stashapp/stash issue 7139 and nothing more: when a Stash release fixes that, it changes nothing you ' +
        'can see.' },
    { key: 'a4HeadingCounts', half: true, label: 'Show Counts on Headings',
      tip: '# Show Counts on Headings ((off by default))\n' +
        'Put the number of things after the word above every **Tags**, **Performers** and **Custom Fields** list.\n\n' +
        'On the details view and the edit form of a scene, image, gallery, performer, studio, group or tag, the heading reads ' +
        '`Tags (12)`, `Performers (3)` or `Custom Fields (5)` instead of the bare word, counted off what the page shows.\n' +
        '---\n' +
        'It changes only the heading\'s text, and nothing is read from your library for it.' },
    { key: 'a4bFoldGroups', half: true, label: 'Fold Every ᝯㄝₓ Plugin\'s Settings',
      tip: '# Fold Every ᝯㄝₓ Plugin\'s Settings ((off by default))\n' +
        'Give every ᝯㄝₓ plugin\'s group on **Settings → Plugins** a chevron that folds its settings away, folded to start.\n\n' +
        'On :: every group with settings to hide folds, on any Stash - its heading clicks it open and shut, as Stash\'s own ' +
        'folding groups do; a plugin with no settings gets none.\n' +
        'Off :: a group folds only where Stash folds the plugin groups around it - a Stash that folds only plugins with a ' +
        'setting of their own in the `.yml` - so it does not stand open among them.\n' +
        '---\n' +
        'From the next time the page is drawn.' },
    // The user, 2026-11-17: "An off switch for "Not saved"? In Core? Sure."
    { key: 'a4cPendingNotes', half: true, label: 'Show Not Saved Beside Edited Fields',
      tip: '# Show Not Saved Beside Edited Fields ((on by default))\n' +
        'On an entity\'s **Edit** page, put **Not saved** beside each field you have changed since the last save, until ' +
        'Stash\'s **Save** writes it or you put the field back.\n\n' +
        'Stash\'s own fields, its Custom Fields rows and ᝯㄝₓ Annotator\'s annotation boxes; right of the box where the row leaves ' +
        'room, under it where not.\n' +
        '---\n' +
        'Nothing is read from your library for it.' },
    // The user, 2026-11-25: "Add a setting for copy current time in core, On by default."
    { key: 'a4dPlayerTime', half: true, label: 'Copy the Player\'s Time on a Click',
      tip: '# Copy the Player\'s Time on a Click ((on by default))\n' +
        'On a scene\'s page, a click on the player\'s current time copies **@** and the time shown; a double click copies it with ' +
        'its scene before it: **Scene**, the scene\'s id, **@** and the time shown.\n\n' +
        'The forms an annotation or a review\'s reason shows as a link to that moment. The time lights once copied.\n' +
        '---\n' +
        'Off, the player\'s time takes no press, as Stash draws it. From the next settings read of the page: reload it to be sure.' },
    // The five Ask Twice switches (`pressTwice`; the user, 2026-11-25: "make it an otional setting in Core, for each category found").
    { key: 'a4eAskTicks', half: true, label: 'Ask Twice: Buttons Beside Ticks',
      tip: '# Ask Twice: Buttons Beside Ticks ((on by default))\n' +
        'A line\'s own button - the one beside its tick box, which writes that line at once - asks **Press again** before it writes.\n\n' +
        'It is the button easiest to press for the tick box beside it.\n' +
        '---\n' +
        'In every ᝯㄝₓ dialog that lists lines with a button of their own. From the next dialog opened.' },
    { key: 'a4fAskDestructive', half: true, label: 'Ask Twice: Destructive Buttons',
      tip: '# Ask Twice: Destructive Buttons ((on by default))\n' +
        'A button that deletes something Undo History can bring back - Orphan Cleanup\'s **Delete** - asks **Press again** first.\n\n' +
        'Off, its caption loses its **...** and one press deletes.\n' +
        '---\n' +
        'What Undo History cannot bring back always asks, whatever is set here: clearing the history, De-Spicer\'s deletes - and its ' +
        'Apply, where part of a run has no Undo - and a file renamed by Scene Filename Manager.' },
    { key: 'a4gAskAll', half: true, label: 'Ask Twice: "All" Buttons',   // the user, 2026-11-25: "ambiguous" without the quotes
      tip: '# Ask Twice: "All" Buttons ((on by default))\n' +
        'A button named **All** - **Take Name All (12)...** - writes every line of a kind at once, and asks **Press again** first.\n\n' +
        'One press of it writes lines nobody ticked one by one.\n' +
        '---\n' +
        'Off, its caption loses its **...** and one press writes them all.' },
    { key: 'a4hAskLeaving', half: true, label: 'Ask Twice: Leaving With Unsaved Changes',
      tip: '# Ask Twice: Leaving With Unsaved Changes ((on by default))\n' +
        'In a settings dialog with something changed and not saved, the first press of **Cancel** - or Escape - asks ' +
        '**Discard Changes?** and counts down; only a second press leaves.\n\n' +
        'Off, the first press leaves, and what was typed is gone.\n' +
        '---\n' +
        'Nothing is written either way.' },
    { key: 'a4iAskWrites', half: true, label: 'Ask Twice: Other Writes',
      tip: '# Ask Twice: Other Writes\n' +
        'Every other button that writes - **Apply**, **Undo**, **Save**, **Protect** - asks **Press again** before it does, and its ' +
        'caption ends in **²** to say so.\n\n' +
        'Off, as it starts: one press writes. What such a button writes is in Undo History.\n' +
        '---\n' +
        'From the next dialog opened.' },
    // The user, 2026-12-04: "a double press guard option, On by default, for all native Stash Red buttons".
    { key: 'a4jAskNative', half: true, label: 'Ask Twice: Stash\'s Red Buttons',
      tip: '# Ask Twice: Stash\'s Red Buttons ((on by default))\n' +
        'A red button of Stash\'s own - **Delete**, **Remove**, the red **-** beside a line - shows **Press again** over itself at the ' +
        'first press, and does what it does only at a second press on it within four seconds.\n\n' +
        'Every red button Stash draws. Where a red button\'s second press opens a dialog of Stash\'s own, that dialog is the second ' +
        'ask and its red button acts at one press; in a dialog opened any other way - a menu\'s **Delete...** - the red button asks ' +
        'twice as well. A press anywhere else takes the first press back.\n' +
        '---\n' +
        'Off, Stash\'s buttons are as Stash made them. A ᝯㄝₓ plugin\'s own buttons follow the switches above. Nothing of Stash\'s is ' +
        'changed for it, and nothing is read from your library. From the next settings read of the page: reload it to be sure.' },
    // The user, 2026-12-05: "Core could have a global control to collapse/expand all of them ([] Verbose descriptions). That
    // should also affect the descriptions in setting (but not the results / result summaries)".
    { key: 'a4kVerboseDescriptions', half: true, label: 'Verbose Descriptions',
      tip: '# Verbose Descriptions ((on by default))\n' +
        'On :: a ᝯㄝₓ dialog shows the description under its title, folded away only where you folded it, and each setting on ' +
        '**Settings → Plugins** and each task on **Settings → Tasks** shows its description under its name.\n' +
        'Off :: every ᝯㄝₓ dialog opens with its description folded under its title - a press on the title shows it for that visit - ' +
        'and each ᝯㄝₓ plugin\'s and setting\'s description on **Settings → Plugins**, and each ᝯㄝₓ task\'s on **Settings → Tasks**, is the tooltip of its name instead.\n' +
        '---\n' +
        'A warning, a status line, a result and the line saying what a row\'s settings hold now are never hidden. From the next ' +
        'dialog opened, and the next time the settings page is drawn.' },
    // The user, 2026-12-07: "Add a Core setting to show the ' [<entity-id>]' or not, On by default."
    { key: 'a4lShowIds', half: true, label: 'Show [id] After an Entity\'s Name',
      tip: '# Show [id] After an Entity\'s Name ((on by default))\n' +
        'On :: a ᝯㄝₓ dialog, list, tooltip or hover card names an entity with its id in this Stash after it: `"Beach Day" [412]`.\n' +
        'Off :: the name alone, on screen.\n' +
        '---\n' +
        'An entity with no name keeps its id, the id being all that says which it is. A dialog\'s log lines lose the id where it ' +
        'follows a quoted name, and keep it elsewhere.\n\n' +
        'A saved or copied log, Undo History\'s record and what a plugin keeps in a custom field hold the id either way. From the ' +
        'next dialog opened.' },
    { key: 'a7CardFieldCount', half: true, label: 'Show ⓕ Custom Field Count on Cards',
      tip: '# Show ⓕ Custom Field Count on Cards ((on by default))\n' +
        'Put ⓕ and the number of custom fields an entity holds last in the row of counters under its card.\n\n' +
        'On scene, image, gallery, performer, studio, group and tag cards, where it holds at least one; its tooltip lists ' +
        'them, name and value.\n' +
        '---\n' +
        'The fields are read once for a page of cards at a time.' },
    { key: 'a8CardFileCount', half: true, label: 'Show 🖬 File Count on Scene Cards',
      tip: '# Show 🖬 File Count on Scene Cards ((on by default))\n' +
        'Put 🖬 and the number of files last in the row of counters under a scene\'s card, where the scene has more than one ' +
        'file.\n\n' +
        'Its tooltip names them, the first being the one Stash plays and names the scene by.\n' +
        '---\n' +
        'Nothing is read from your library for it.' },
    { key: 'a8bCardNoteCount', half: true, label: 'Show 🗈 Annotation Count on Cards',
      tip: '# Show 🗈 Annotation Count on Cards ((on by default))\n' +
        'Put 🗈 and the number of ᝯㄝₓ Annotator annotations an entity holds last in the row of counters under its card.\n\n' +
        'On scene, image, gallery, performer, studio, group and tag cards, where it holds at least one; its tooltip gives ' +
        'them.\n' +
        '---\n' +
        'Read with the custom fields, once for a page of cards at a time.' },
    { key: 'a8cCardAltTitleCount', half: true, label: 'Show ⓣ Alternate Title Count on Scene Cards',
      tip: '# Show ⓣ Alternate Title Count on Scene Cards ((on by default))\n' +
        'Put ⓣ and the number of alternate titles a scene holds last in the row of counters under its card, where it holds at least ' +
        'one; its tooltip lists them.\n\n' +
        'The titles ᝯㄝₓ Alternate Titles & Studios keeps in the **Alternate Titles Field** (**Custom Field Names...**).\n' +
        '---\n' +
        'Read with the custom fields, once for a page of cards at a time.' },
    { key: 'a8dCardAltStudioCount', half: true, label: 'Show ⓢ Alternate Studio Count on Scene Cards',
      tip: '# Show ⓢ Alternate Studio Count on Scene Cards ((on by default))\n' +
        'Put ⓢ and the number of alternate studios a scene holds last in the row of counters under its card, where it holds at least ' +
        'one; its tooltip lists them.\n\n' +
        'The studios ᝯㄝₓ Alternate Titles & Studios keeps in the **Alternate Studios Field** (**Custom Field Names...**).\n' +
        '---\n' +
        'Read with the custom fields, once for a page of cards at a time.' },
    // The user, 2026-12-05: "List of Performer show all the glyph-counts except the FID-samples-count".
    { key: 'a8eCardSampleCount', half: true, label: 'Show Face ID Sample Count on Performer Cards',
      tip: '# Show Face ID Sample Count on Performer Cards ((on by default))\n' +
        'Put the face mark and a number last in the row of counters under a performer\'s card: their profile picture, where they have one of ' +
        'their own, and the Face ID samples they hold.\n\n' +
        'What ᝯㄝₓ Face Identifier matches a performer by. The samples are in the "' + FACE_SAMPLES_FIELD + '" custom field; the picture counts as one ' +
        'whether or not a face is read in it.\n' +
        '---\n' +
        'Read with the custom fields, once for a page of cards at a time.' },
    { key: 'a8fCardBoxCount', half: true, label: 'Show (SB/ID) Stash-ID Count on Cards',
      tip: '# Show (SB/ID) Stash-ID Count on Cards ((on by default))\n' +
        'A scene, performer, studio or tag card shows the SB over ID mark with how many stash-ids it is known by: its links to ' +
        'stash-boxes in Stash and, on a scene, the stash-ids kept in ᝯㄝₓ Scene Variants\' variant custom field. One both name counts once.\n\n' +
        'Green where Stash holds a link, the highlight where the custom field alone does. A variant set ID, which no stash-box ' +
        'knows, is not counted beside a stash-id; a scene holding nothing else shows it, VS over ID in the bad color. Hover the mark for the list.\n' +
        '---\n' +
        'The links come with the card; the custom field is read once for a page of cards at a time.' },
    { key: 'a9bLinesDrawn', half: true, label: 'Lines Drawn at Once (100 to 10000)', number: true, dflt: LINES_DRAWN_DEFAULT,
      tip: '# Lines Drawn at Once (100 to 10000) ((1000 by default))\n' +
        'How many lines a ᝯㄝₓ dialog draws at once - a log, a listing of results or changes, a list to pick from: `100` to ' +
        '`10000`.\n\n' +
        'Every line is kept whatever this says - **Copy Log** copies them all, and a listing pages through the rest - so a ' +
        'larger number shows more at once for more of the browser\'s time and memory, and a library with tens of thousands of ' +
        'lines draws fastest at the default.' },
    { key: 'd7FollowTheme', half: true, label: 'Follow the Stash Theme',
      tip: '# Follow the Stash Theme ((off by default))\n' +
        'Draw the ᝯㄝₓ dialogs, tooltips and panes in the grays of the Stash theme you run.\n\n' +
        'Off :: keeps their own dark grays\n' +
        'On :: the grays are read off a hidden sample of Stash\'s own dialog under the active theme - its background, its text ' +
        'and its muted text - and the borders and shades are worked out from those, so a theme that restyles Stash\'s dialogs ' +
        'restyles these too, within a second of switching.\n' +
        '---\n' +
        'The colors below keep their own values either way, and links always take the theme\'s link color.' },
    // One dropdown for what was a switch and a box of free text (the user, 2026-12-08: "Collapse both settings into one pulldown",
    // "Suggest new description and tooltip that are understandable", and of its first choice: "GTTx Tag Names").
    { key: 'a4mTagNameSource', label: 'Source For Tag Names Set By Default In Settings', dflt: '',
      choices: function () {
        var now = sourceName(settings().a4mTagNameSource), list = (_sourceBoxes || []).slice();
        if (now && list.indexOf(now) === -1) list.push(now);   // a stored source Stash no longer lists stays a choice
        return [['', 'ᝯㄝₓ Tag Names']].concat(list.map(function (b) { return [b, b]; }));
      },
      tip: '# Source For Tag Names Set By Default In Settings ((ᝯㄝₓ Tag Names by default))\n' +
        'Which name a ᝯㄝₓ plugin\'s settings show for a tag: the tags a plugin acts on are named in boxes in its settings.\n\n' +
        'ᝯㄝₓ Tag Names :: each box shows the name the plugin ships with and, once that names a tag of yours - by its name or ' +
        'by an alias - that tag\'s own name in this library\n' +
        'A stash-box :: each box shows the name that stash-box gives the tag, where ᝯㄝₓ Stash-Box Sync recorded one with ' +
        '**Record Official Name** and that name is the tag\'s name or one of its aliases, and no other tag\'s. Anywhere else the ' +
        'box shows the tag\'s own name, and the plugin\'s log says why\n' +
        '---\n' +
        'The list holds the stash-boxes Stash\'s settings name: StashDB, FansDB, PMVStash, JAVStash and ThePornDB first, then any ' +
        'other by its host. On a fresh install the first of those five that Stash lists is chosen.\n\n' +
        'Only the text in those boxes changes: no tag is renamed and no alias written. A box is rewritten the next time its plugin ' +
        'reads its settings, and choosing the other way rewrites it back. ᝯㄝₓ Performer Auto-Tag follows it; the other plugins\' ' +
        'boxes keep the names they hold.' },
    { key: 'a9cBusyCursor', label: 'Busy Cursor', dflt: BUSY_DEFAULT, demo: drawBusyDemo,
      choices: BUSY_CURSORS.map(function (c) { return [c[0], c[1], function () { return busyMark(c); }]; }),
      tip: '# Busy Cursor ((Blocks ▙▛▜▟ by default))\n' +
        'What turns while a ᝯㄝₓ dialog works - under a run\'s log, and beside **Undo History**\'s progress - drawn in the ' +
        '**Highlighted Text Color**.\n\n' +
        'Every style turns clockwise, and backwards in Undo History, that being the dialog that undoes; one that stands still ' +
        'means the page has stopped.\n' +
        '---\n' +
        'A change shows from the next run.' },
    { key: 'a9dFlashUpdates', label: 'Flash Updates', demo: drawFlashDemo,
      tip: '# Flash Updates ((on by default))\n' +
        'Flash what a ᝯㄝₓ plugin changes on its own - a button\'s caption, a count, a progress line, a line a write settled, a ' +
        'run new in Undo History, the ↶ in the top bar when a change is recorded - as a ring in the **Highlighted Text ' +
        'Color**: on for a tenth of a second, off for a tenth, on again and fading out over 2.3 s.\n\n' +
        '- Each element flashes at most once in 2 s, a change in between flashing when they are up.\n' +
        '- One that keeps changing dims a fifth a flash down to a fifth, and brightens back over 8 s once it stops.\n' +
        '- What you type and the busy cursor never flash.\n' +
        '---\n' +
        'From the next change.' },
    // Two sizes (the user, 2026-11-11: "At the 132%, the hoverboxes look good while the tooltip look oversized"; "Let's try 2
    // sliders"): the key that was Tooltip Text Size keeps what was set, as the hover cards', and plain tooltips have their own.
    { key: 'a9eTipTextSize', half: true, label: 'Hover Card Text Size', number: true, range: [TIP_SIZE_MIN, TIP_SIZE_MAX], unit: '%', dflt: TIP_SIZE_DEFAULT,
      tip: '# Hover Card Text Size ((100% by default))\n' +
        'How large the text of every ᝯㄝₓ hover card is - the box with a picture, cards or a list: a tag\'s, a performer\'s, a ' +
        'scene\'s, a country\'s performers, a title\'s alternates - and how wide the box is: `80%` to `200%`.\n\n' +
        'Plain tooltips have **Tooltip Text Size**, below.\n' +
        '---\n' +
        'From the next box opened.' },
    { key: 'a9fTooltipTextSize', half: true, label: 'Tooltip Text Size', number: true, range: [TIP_SIZE_MIN, TIP_SIZE_MAX], unit: '%', dflt: TIP_SIZE_DEFAULT,
      tip: '# Tooltip Text Size ((100% by default))\n' +
        'How large the text of every plain ᝯㄝₓ tooltip is - the words over a dialog\'s button, line, filter, mark or ring - ' +
        'and of a custom field\'s and a setting\'s description: `80%` to `200%`.\n\n' +
        'Every tooltip a ᝯㄝₓ plugin puts on its dialogs, buttons, marks and rings opens in ᝯㄝₓ\'s own box, after a short pause ' +
        'as the browser\'s does, so this reaches it - the browser draws its own in a size no page can change.\n' +
        '---\n' +
        'Stash\'s own tooltips keep their size. From the next tooltip opened.' },
    { key: 'a9HighlightColour', label: 'Highlighted Text Color', color: true, dflt: HIGHLIGHT_DEFAULT,
      tip: '# Highlighted Text Color\n' +
        'The color of the ⓕ, 🖬 and ⸎ marks, of the text a ᝯㄝₓ plugin highlights - a switch that writes without a review or ' +
        'risks losing history, a match in another case, a **Rescan** that another tab made stale, the ↶ in the top bar - of ' +
        'the busy cursor and of warnings.\n\n' +
        '((default)) ((#ffc107)) a yellow.\n' +
        '---\n' +
        'Pick it in the box, or press **Default** to go back. Every color here applies on every page as soon as it is saved, ' +
        'and on a page opened later once the ᝯㄝₓ settings are read.',
      demo: [
        [{ hl: 'ⓕ', cls: 'gttx-glyph' }, ' 4\u2003', { hl: '🖬', cls: 'gttx-glyph' }, ' 2\u2003', { hl: '⸎', cls: 'gttx-glyph' }, ' 3'],
        [{ hl: 'Duration off by at least 3s', cls: 'gttx-durwarn gttx-durwarn-orange' }],
        ['On: ', { hl: 'Auto-Merge on Performer Save' }],
        ['"beach" also found ', { hl: 'BEACH' }, ' and ', { hl: 'Beach' }],
        [{ hl: 'Rescan', cls: 'btn btn-secondary btn-sm gttxcore-demorescan' }, { dim: '  another tab renamed 12 tags' }],
        [{ hl: 'Over 5000 tags: the scan may take a while' }],
      ] },
    { key: 'd1GoodColor', label: 'Good Result Text Color', color: true, dflt: '#84d68a',
      tip: '# Good Result Text Color\n' +
        'The color of a good result: Scene Variants\' lowest drift-score, and in every dialog what a change adds or a value ' +
        'becomes, and a log line for something written.\n\n' +
        '((default)) ((#84d68a)) a green.',
      demo: [
        ['⸎ Summer Pool Party ', { dim: '· 4 files' }, ' ', { hl: '1', cls: 'gttxcore-demobold' }],
        ['tags: ', { hl: '+', cls: 'gttxcore-hplus' }, 'Sunset, ', { hl: '+', cls: 'gttxcore-hplus' }, 'Golden Hour'],
        [{ hl: 'ADD  Scene Picnic at Dawn - Tag Meadow' }],
        [{ hl: 'ADD  Image IMG_0042 - Tag Suspiciously Fluffy' }],
      ] },
    { key: 'd2AverageColor', label: 'Average Result Text Color', color: true, dflt: '#ffb648',
      tip: '# Average Result Text Color\n' +
        'The color of an average result: Scene Variants\' medium drift-score.\n\n' +
        '((default)) ((#ffb648)) an orange.',
      demo: [
        ['⸎ Lighthouse Keeper ', { dim: '· 3 files' }, ' ', { hl: '46', cls: 'gttxcore-demobold' }],
        ['⸎ Rooftop Tango (Take 2) ', { dim: '· 2 files' }, ' ', { hl: '38', cls: 'gttxcore-demobold' }],
      ] },
    { key: 'd3BadColor', label: 'Bad Result Text Color', color: true, dflt: '#ff7b72',
      tip: '# Bad Result Text Color\n' +
        'The color of a bad result: Scene Variants\' high drift-score, in every dialog what a change removes or a value was, ' +
        'and the Scene Tagger\'s duration mismatch past five seconds when **Emphasize a Tagger Duration Mismatch** is on. ' +
        'An error keeps a red of its own.\n\n' +
        '((default)) ((#ff7b72)) a red.',
      demo: [
        [{ hl: 'Duration off by at least 42s', cls: 'gttx-durwarn gttx-durwarn-red' }],
        ['⸎ The Long Goodbye ', { dim: '· 5 files' }, ' ', { hl: '187', cls: 'gttxcore-demobold' }],
      ] },
    { key: 'd6AccentColor', label: 'Accent Color', color: true, dflt: '#7cc4ff',
      tip: '# Accent Color\n' +
        'The color of what a ᝯㄝₓ plugin sets apart without judging it: Normalize Parent Tags\' removed lines, Propagate Tags ' +
        'and Performers\' performer lines and paths, what Scene Variants marks as differing, the show-more under a ' +
        'description, and the bundle Tag Bundle Clipboard has active.\n\n' +
        '((default)) ((#7cc4ff)) a light blue.\n' +
        '---\n' +
        'Links are not among them: they take the link color of Stash or of its theme.',
      demo: [
        [{ hl: 'REMOVE  Scene Rainy Tuesday - Tag Sunshine' }],
        [{ hl: 'PERF  Gallery Harbour Lights - Captain Obvious' }],
        ['Differs: ', { hl: 'date, studio, rating' }],
        [{ dim: 'Keeps a tag bundle a click away… ' }, { hl: 'Show more', cls: 'gttxcore-demotoggle' }],
      ] },
    { key: 'd4ErrorBgColor', label: 'Error Message Background Color', color: true, dflt: '#7a3b3b',
      tip: '# Error Message Background Color\n' +
        'The background a Custom Fields Bulk Editor value flashes when copying it to the clipboard failed, and the player\'s time when a click could not copy it.\n\n' +
        '((default)) ((#7a3b3b)) a dark red.', bg: true,
      demo: [
        ['Mood: ', { hl: 'Suspiciously Calm', cls: 'gttxcore-demopill' }, { dim: '  copy failed' }],
        ['Catchphrase: ', { hl: 'We\'ll fix it in post', cls: 'gttxcore-demopill' }, { dim: '  copy failed' }],
      ] },
    { key: 'd5MatchBgColor', label: 'Match Background Color', color: true, dflt: '#3f6b46',
      tip: '# Match Background Color\n' +
        'The background behind the text a search found, in Entity Name Maintainer\'s and Find & Replace Entities by Text ' +
        'Content\'s listings, and behind a Custom Fields Bulk Editor value, or the player\'s time, copied to the clipboard.\n\n' +
        '((default)) ((#3f6b46)) a dark green.', bg: true,
      demo: [
        ['Scene: Moonlit ', { hl: 'Beach' }, ' Bonfire'],
        ['Details: …a picnic on the ', { hl: 'beach' }, ', then rain…'],
        ['Mood: ', { hl: 'Suspiciously Calm', cls: 'gttxcore-demopill' }, { dim: '  copied' }],
      ] },
  ];

  function globalsSummary(s) {
    var on = GLOBAL_FIELDS.filter(function (f) { return !f.color && !f.number && !f.range && !f.choices && truthy(s[f.key]); })
      .map(function (f) { return f.label; });
    var busy = busyStyle(s.a9cBusyCursor);
    var out = [(on.length ? 'On: ' + on.join(', ') : 'Every switch: Off') + '. Lines drawn at once "' + linesDrawn(s) +
      '". Hover card text "' + tipSize(s, 'a9eTipTextSize') + '%". Tooltip text "' + tipSize(s, 'a9fTooltipTextSize') + '%". Tag names "' + (sourceName(s.a4mTagNameSource) || 'ᝯㄝₓ Tag Names') + '". Busy cursor "' + busy[1] + '"', busy[2] ? ' ' : '', busy[2] ? { text: busy[2], hl: true } : '', '. Colors: '];
    COLORS.forEach(function (c, i) { out.push(i ? ', ' : '', { swatch: colorOf(s[c.key], c.dflt) }); });
    return out.concat('.');
  }

  // Core's own, for Reset to Default Settings: `DEFAULTS` with each seeded box's number.
  noteFields(PLUGIN_ID, JOURNAL_FIELDS);
  noteFields(PLUGIN_ID, GLOBAL_FIELDS);
  settingDefaults(PLUGIN_ID, function () {
    var out = {}, k;
    for (k in DEFAULTS) if (hasOwn(DEFAULTS, k)) out[k] = DEFAULTS[k];
    for (k in SEEDS) if (hasOwn(SEEDS, k)) out[k] = SEEDS[k];
    return out;
  });
  var GLOBALS_DIALOG = { title: 'UI / UX Customizations', fields: GLOBAL_FIELDS, open: null, resetAll: true,
    ready: 'Settings that reach every ᝯㄝₓ plugin, or a page none of them owns. Hover a line for all it does.',
    saveTip: '# Store these settings\nThey apply from the next thing drawn; the colors at once.' };
  // The stash-boxes Stash lists, for the tag-name source's choices: read once a page, before the dialog first draws.
  var _sourceBoxes = null;
  function openGlobals() {
    if (_sourceBoxes) { openFieldsDialog(GLOBALS_DIALOG); return; }
    stashBoxNames().then(function (names) { _sourceBoxes = sourceBoxes(names); openFieldsDialog(GLOBALS_DIALOG); });
  }

  // A count in words, as a settings row says how many settings its dialog holds: from the list itself, so the two cannot part
  // (the row said thirty-three over a dialog of 35, and named a setting removed five versions before).
  var COUNT_ONES = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen',
    'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'], COUNT_TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  function countWord(n) {
    return n >= 0 && n < 20 ? COUNT_ONES[n] : n >= 20 && n < 100 ? COUNT_TENS[Math.floor(n / 10)] + (n % 10 ? '-' + COUNT_ONES[n % 10].toLowerCase() : '') : String(n);
  }
  var GLOBALS_ROW = { key: 'globals', heading: 'UI / UX Customizations', summary: globalsSummary,
    line: 'The tagger emphasis, right-click Paste, counts on headings, folding the plugins\' ' +
      'settings, Not saved beside edited fields, the ⓕ, 🖬, 🗈, ⓣ, ⓢ and stash-id counters on cards, how many lines a dialog draws, the busy cursor, the update flash, the hover cards\' ' +
      'and tooltips\' text sizes, whether the dialogs follow the Stash theme, the text and background colors every ᝯㄝₓ plugin draws in, ' +
      'whether an id follows a name, and which names the plugins\' settings show for a tag. ' + countWord(GLOBAL_FIELDS.length) + ' settings, in a dialog.',
    button: 'UI / UX Customizations...', open: openGlobals,
    title: '# Open the settings every ᝯㄝₓ plugin shares\n---\nNothing is written until you press **Save** there.' };
  // Drawn after Undo History's row, so it lands above it.
  function globalsRowTick(group) { dialogRowTick(group, GLOBALS_ROW); }

  // ── Custom Field Names, in a dialog of their own ─────────────────────────
  //
  // The nine names several plugins share (`FIELD_NAMES`), a box each showing its default. Saving a name writes the setting
  // and nothing else: what still carries the old name is offered for a rename beside the box, which is Custom Fields Bulk
  // Editor's to make (the user, 2026-11-23: "CFBE. So the rename offer depends on CFBE being installed").
  var NAMES_FIELDS = FIELD_NAMES.filter(function (f) { return f.id === PLUGIN_ID; }).map(function (f) {
    return { key: f.setting, label: f.label, warn: 'semi', text: true, wide: true, cf: true, dflt: f.dflt, mark: function (v) { return v ? cfTipMark(v) : null; },
      tip: '# ' + f.label + '\n' + f.tip + '\n\n((default)) ((' + f.dflt + ')) Left empty, the default.\n---\n' +
        'Saving a new name renames nothing in the library: the plugins read and write under the new name from then on, and ' +
        'what still carries the old one is offered for a rename beside the box - made by Custom Fields Bulk Editor, in its own dialog.' };
  });
  noteFields(PLUGIN_ID, NAMES_FIELDS);
  function namesSummary(s) {
    var moved = FIELD_NAMES.filter(function (f) { return f.id === PLUGIN_ID && String(s[f.setting] || '').trim() && String(s[f.setting]).trim() !== f.dflt; });
    return moved.length ? 'Renamed: ' + moved.map(function (f) { return f.label + ' "' + String(s[f.setting]).trim() + '"'; }).join(', ') + '.'
      : 'Every field goes by its default name.';
  }
  var NAMES_DIALOG = { title: 'Custom Field Names', fields: NAMES_FIELDS, open: null, resetAll: true,
    ready: 'The custom fields several ᝯㄝₓ plugins share, by the name each goes by. Hover a line for all it does.',
    saveTip: '# Store these names\nThe plugins use them from their next read of the settings. Nothing in the library is renamed by saving.' };
  function openNames() { openFieldsDialog(NAMES_DIALOG); }
  var NAMES_ROW = { key: 'fieldnames', heading: 'Custom Field Names', summary: namesSummary,
    line: 'The names of the nine custom fields ᝯㄝₓ plugins share: annotations, alternate titles and studios, and what ᝯㄝₓ Stash-Box Sync records. In a dialog.',
    button: 'Custom Field Names...', open: openNames,
    title: '# Open the names of the custom fields ᝯㄝₓ plugins share\n---\nNothing is written until you press **Save** there.' };
  function namesRowTick(group) { dialogRowTick(group, NAMES_ROW); }

  // ── Every ᝯㄝₓ plugin's settings, to a file and back ─────────────────────
  //
  // Export writes every ᝯㄝₓ plugin's stored settings to one JSON file; Import reads one back, lists
  // every setting it would change - the value now and the file's - and writes only on Apply N Changes, each
  // plugin's map read fresh and sent whole (`writePluginSettings`), so Undo History records it like
  // any settings save. A setting the file does not name is left as it is, and a plugin it names that
  // is not a ᝯㄝₓ one is skipped. De-Spicer's secret and its records (`TRANSFER_SECRET`) are left out
  // of an export unless its box is ticked: the secret beside a de-spiced database is what undoes it.
  var TRANSFER_SECRET = { DeSpicer: ['z1Salt', 'z2Written', 'z3NameAnswers'] };
  var TRANSFER_FORMAT = 'gttx-settings';
  function isSecret(id, key) { return (TRANSFER_SECRET[id] || []).indexOf(key) !== -1; }
  function transferRead() {
    return gqlRequest('query GTTxTransferConfig($ids: [ID!]) { configuration { plugins(include: $ids) } }', { ids: GTTX_IDS })
      .then(function (d) { return ((d || {}).configuration || {}).plugins || {}; });
  }
  // The file's text, from the stored maps: `secret` keeps De-Spicer's secret and records in it.
  function transferExport(plugins, secret) {
    var out = {};
    GTTX_IDS.forEach(function (id) {
      var raw = plugins[id];
      if (!raw) return;
      out[id] = {};
      Object.keys(raw).sort().forEach(function (k) { if (secret || !isSecret(id, k)) out[id][k] = raw[k]; });
    });
    return JSON.stringify({ format: TRANSFER_FORMAT, version: 1, exported: new Date().toISOString(), plugins: out }, null, 2);
  }
  // What a file would change: `{ changes: [{ id, key, from, to }], skipped: [ids] }`, or throws why
  // it is no export of these settings.
  var SETTING_KEY = /^[a-z]\d+[a-z]?[A-Z][A-Za-z0-9]*$/;
  function transferPlan(text, plugins) {
    var f;
    try { f = JSON.parse(text); } catch (e) { throw new Error('the file is not JSON'); }
    if (!f || f.format !== TRANSFER_FORMAT || !f.plugins || typeof f.plugins !== 'object') {
      throw new Error('the file is not a ᝯㄝₓ settings export');
    }
    var changes = [], skipped = [];
    Object.keys(f.plugins).sort().forEach(function (id) {
      var map = f.plugins[id];
      if (GTTX_IDS.indexOf(id) === -1 || !map || typeof map !== 'object') { skipped.push(id); return; }
      var now = plugins[id] || {};
      Object.keys(map).sort().forEach(function (k) {
        // Every ᝯㄝₓ setting is named so (a1Name, c7bName): another key was never one of ours.
        if (!SETTING_KEY.test(k) && k !== MOVED_DEFAULTS) { skipped.push(id + '.' + k); return; }
        if (JSON.stringify(now[k]) !== JSON.stringify(map[k])) changes.push({ id: id, key: k, from: now[k], to: map[k] });
      });
    });
    return { changes: changes, skipped: skipped };
  }
  function transferValue(v, whole) {
    if (v === undefined) return '(not set)';
    var t = JSON.stringify(v);
    return !whole && t.length > 80 ? t.slice(0, 77) + '…' : t;
  }

  var TRANSFER = { open: null };
  function openTransfer() {
    if (TRANSFER.open) { if (TRANSFER.open.modal.scrollIntoView) TRANSFER.open.modal.scrollIntoView(); return; }
    injectStyle();
    var backdrop = el('div', 'gttxcore-backdrop');
    var modal = backdrop.appendChild(el('div', 'gttxcore-modal gttxcore-narrow gttxcore-xfer'));
    var head = modal.appendChild(el('div', 'gttxcore-head'));
    head.appendChild(el('div', 'gttxcore-title', PLUGIN_SHORT_NAME + ' - Export and Import Settings'));
    var note = head.appendChild(el('div', 'gttxcore-note',
      'Export saves every ᝯㄝₓ plugin\'s settings to a file. Import reads one back and lists what it would change; ' +
      'nothing is written until you press Apply N Changes.'));
    var body = modal.appendChild(el('div', 'gttxcore-body'));
    var secretRow = body.appendChild(el('label', 'gttxcore-devlabel'));
    var secret = secretRow.appendChild(document.createElement('input'));
    secret.type = 'checkbox';
    secretRow.appendChild(document.createTextNode(' Include De-Spicer\'s secret and its records'));
    secretRow.title = secret.title = '# Include De-Spicer\'s secret and its records ((off by default))\n' +
      'Put De-Spicer\'s secret - what every pseudonym it writes is made from - and its records of the pseudonyms written and ' +
      'your answers about single-word names in the export.\n' +
      '!! Anyone holding the secret and a de-spiced database can test guessed names against its pseudonyms, so keep a file ' +
      'with it apart from any database you share.\n' +
      '---\n' +
      'Without it, De-Spicer on the Stash you import into makes a secret of its own, and its pseudonyms differ from this ' +
      'one\'s.';
    var list = body.appendChild(el('div', 'gttxcore-log gttxcore-xferlist'));
    var foot = modal.appendChild(el('div', 'gttxcore-foot'));
    var exportBtn = foot.appendChild(button('Export Settings', 'gttxcore-xferexport'));
    exportBtn.title = '# Save every ᝯㄝₓ plugin\'s settings to a JSON file in your downloads\n---\nNothing is written to Stash.';
    var importBtn = foot.appendChild(button('Import Settings...', 'gttxcore-xferimport'));
    importBtn.title = '# Pick a file **Export Settings** saved, and list every setting it would change\n---\nNothing is written ' +
      'until you press **Apply N Changes**.';
    var proceedBtn = foot.appendChild(button('Apply', 'gttxcore-xferproceed'));
    // Stash's blue: it writes settings, never the library.
    proceedBtn.className = proceedBtn.className.replace('btn-secondary', 'btn-primary');
    var closeBtn = foot.appendChild(button('Close', 'gttxcore-close'));
    closeBtn.title = 'Close. Nothing listed is written.';
    var run = { modal: modal, backdrop: backdrop, closeBtn: closeBtn, plan: null, busy: false };
    function sync() {
      var n = run.plan ? run.plan.changes.length : 0;
      exportBtn.disabled = importBtn.disabled = closeBtn.disabled = run.busy;
      proceedBtn.disabled = run.busy || !n;
      // `Apply N Changes`, the count what a press writes (the UI audit's B9, 2026-11-23).
      var caption = (n ? 'Apply ' + plural(n, 'Change') : 'Apply') + pressDots('write');
      if (proceedBtn.textContent !== caption) proceedBtn.textContent = caption;
      proceedBtn.title = !run.plan ? 'Import a file first: Apply N Changes writes what it lists.' : !n ?
        '# The file changes nothing\nEvery setting it names is stored already.' :
        '# Write the ' + plural(n, 'setting') + ' listed into Stash\n---\nUndo History records them when **Record Settings Changes** is on.';
    }
    function fail(what) { return function (e) { note.textContent = what + ': ' + (e && e.message ? e.message : e); }; }
    function busy(on, text) { run.busy = on; if (text) note.textContent = text; sync(); }
    function shut() {
      if (run.busy) return;
      unwireEscape(run);
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      TRANSFER.open = null;
    }
    closeBtn.addEventListener('click', shut);
    exportBtn.addEventListener('click', function () {
      if (exportBtn.disabled) return;
      busy(true, 'Reading the settings…');
      transferRead().then(function (plugins) {
        var name = 'gttx-settings-' + historyWhen(Date.now()).slice(0, 10) + '.json';   // the local day, as the history's export and a saved log are named
        if (!download(name, [transferExport(plugins, secret.checked)], 'application/json')) throw new Error('this page cannot save a file');
        note.textContent = 'Saved ' + name + ' to your downloads' + (secret.checked ? ', with De-Spicer\'s secret: keep it apart from any database you share.' : '.');
      }).then(null, fail('The export failed')).then(function () { busy(false); });
    });
    importBtn.addEventListener('click', function () {
      if (importBtn.disabled) return;
      var input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json';
      input.addEventListener('change', function () {
        var file = (input.files || [])[0];
        if (!file) return;
        busy(true, 'Reading ' + file.name + '…');
        Promise.all([file.text(), transferRead()]).then(function (both) {
          var plan = run.plan = transferPlan(both[0], both[1]);
          list.textContent = '';
          plan.changes.forEach(function (c) {
            var line = list.appendChild(el('div', isSecret(c.id, c.key) ? 'gttxcore-hl-mark' : null,
              c.id + ' · ' + c.key + ': ' + transferValue(c.from) + ' → ' + transferValue(c.to)));
            var whole = c.id + ' · ' + c.key + ': ' + transferValue(c.from, true) + ' → ' + transferValue(c.to, true);
            if (line.textContent !== whole) line.setAttribute('data-gttx-whole', whole);
            line.title = '# ' + c.id + ' · ' + c.key + '\nNow :: ' + tipEsc(JSON.stringify(c.from)) + '\nThe file\'s :: ' + tipEsc(JSON.stringify(c.to));
          });
          var plugins = {};
          plan.changes.forEach(function (c) { plugins[c.id] = 1; });
          note.textContent = (plan.changes.length ? file.name + ' changes ' + plural(plan.changes.length, 'setting') + ' in ' +
            plural(Object.keys(plugins).length, 'plugin') + '; Apply N Changes writes them.' : file.name + ' changes nothing: every setting it names is stored already.') +
            (plan.changes.some(function (c) { return c.key === 'z1Salt'; }) ? ' It replaces De-Spicer\'s secret: names de-spiced before get other pseudonyms on the next run.' : '') +
            (plan.skipped.length ? ' Not ᝯㄝₓ plugins or settings, skipped: ' + plan.skipped.join(', ') + '.' : '');
        }).then(null, function (e) { run.plan = null; list.textContent = ''; fail('The import failed')(e); })
          .then(function () { busy(false); });
      });
      input.click();
    });
    proceedBtn.addEventListener('click', function () {
      if (proceedBtn.disabled || !pressTwice(run, proceedBtn, 'write', 'apply')) return;   // an other write
      // De-Spicer's secret and records are written as its own state (`…State`), which Undo History
      // never records - as De-Spicer writes them itself - and the rest as a settings save it does.
      var by = {}, ids = [];
      run.plan.changes.forEach(function (c) {
        var op = isSecret(c.id, c.key) ? 'GTTxImportState' : 'GTTxImport', k = c.id + ' ' + op;
        if (!by[k]) { by[k] = { id: c.id, op: op, patch: {} }; ids.push(k); }
        by[k].patch[c.key] = c.to;
      });
      busy(true, 'Writing…');
      var done = {};
      ids.reduce(function (p, k) {
        return p.then(function () { return writePluginSettings(by[k].id, by[k].patch, by[k].op); }).then(function () { done[by[k].id] = 1; });
      }, Promise.resolve()).then(function () {
        note.textContent = 'Wrote ' + plural(run.plan.changes.length, 'setting') + ' in ' + plural(Object.keys(done).length, 'plugin') + '.';
        run.plan = null;
        list.textContent = '';
      }, function (e) {
        fail('The import stopped partway, after ' + plural(Object.keys(done).length, 'plugin') + ' written')(e);
        run.plan = null;
      }).then(function () { busy(false); });
    });
    sync();
    TRANSFER.open = run;
    wireEscape(run, 'gttxcore', closeOnly);
    document.body.appendChild(backdrop);
  }

  // ── Settings back to their defaults ───────────────────────────────────────
  //
  // Every stored ᝯㄝₓ setting not at the default its plugin publishes (`settingDefaults`), one line each,
  // unticked: a reset overwrites (the user, 2026-10-20). Apply N Changes writes the ticked ones, each plugin's map
  // read fresh and sent whole (`writePluginSettings`), so Undo History records them like any settings save;
  // Undo writes back what they held. De-Spicer's secret and records are never listed, nor a key no default names.
  function sameSetting(a, b) {
    var n = function (v) { return v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); };
    return n(a) === n(b);
  }
  // `{ lines: [{ id, key, plugin, label, warn, from, to }], unknown: [names] }`: `unknown`, a plugin storing
  // settings that published no defaults - an older copy - whose settings are not listed.
  function resetPlan(plugins, meta) {
    var reg = ns.settingDefaults || {}, names = ns.settingNames || {}, lines = [], unknown = [];
    GTTX_IDS.forEach(function (id) {
      var raw = plugins[id], m = meta[id] || {}, d = null;
      if (!raw || !Object.keys(raw).length) return;
      // The seeded boxes' values over it, where a plugin seeds (`showDefaults`): what a fresh install stores.
      try {
        d = reg[id] ? reg[id](raw, plugins) : null;
        var fill = d && (ns.shownDefaults || {})[id], seeds = fill ? fill({}, plugins) || {} : {}, both = {}, x;
        for (x in d || {}) if (hasOwn(d, x)) both[x] = d[x];
        for (x in seeds) if (hasOwn(seeds, x)) both[x] = seeds[x];
        if (d) d = both;
      } catch (e) { d = null; }
      if (!d) { unknown.push(m.name || id); return; }
      // `_drop: { key: [older keys] }` - the keys a setting is still read from while it is empty: taken out with it.
      // A setting at its default, or never stored, whose older keys are what it reads is not at its default.
      // `_rows(key)`: the name of the list row a key belongs to, where it does: one line for the row, whole.
      var drop = d._drop || {}, keys = Object.keys(raw), rowLines = {};
      Object.keys(drop).forEach(function (k) { if (keys.indexOf(k) === -1) keys.push(k); });
      keys.sort().forEach(function (k) {
        var gone = {}, older = false;
        (drop[k] || []).forEach(function (o) { if (hasOwn(raw, o)) { gone[o] = raw[o]; if (truthy(raw[o])) older = true; } });
        if (k === '_drop' || k === '_rows' || !hasOwn(d, k) || isSecret(id, k) || (sameSetting(raw[k], d[k]) && !older)) return;
        var f = (names[id] || {})[k] || {}, row = d._rows ? d._rows(k) : null;
        var line = { id: id, key: k, plugin: m.name || id, label: row || f.label || (m.labels || {})[k] || k, warn: f.warn, from: raw[k], to: d[k], gone: gone };
        if (row && rowLines[row]) { rowLines[row].also.push(line); return; }
        if (row) { line.also = []; rowLines[row] = line; }
        lines.push(line);
      });
    });
    return { lines: lines, unknown: unknown };
  }
  // The plugins' names, and the names their `.yml` gives the settings drawn on the settings page.
  function resetRead() {
    return Promise.all([transferRead(), gqlRequest('query GTTxResetNames { plugins { id name settings { name display_name } } }', null)])
      .then(function (both) {
        var meta = {};
        (((both[1] || {}).plugins) || []).forEach(function (p) {
          var labels = {};
          (p.settings || []).forEach(function (x) { if (x.display_name) labels[x.name] = x.display_name; });
          meta[p.id] = { name: p.name, labels: labels };
        });
        return resetPlan(both[0], meta);
      });
  }

  var RESET = { open: null };
  function openReset() {
    if (RESET.open) { if (RESET.open.modal.scrollIntoView) RESET.open.modal.scrollIntoView(); return; }
    injectStyle();
    var backdrop = el('div', 'gttxcore-backdrop');
    var modal = backdrop.appendChild(el('div', 'gttxcore-modal gttxcore-narrow gttxcore-reset'));
    var head = modal.appendChild(el('div', 'gttxcore-head'));
    head.appendChild(el('div', 'gttxcore-title', PLUGIN_SHORT_NAME + ' - Reset to Default Settings'));
    var note = head.appendChild(el('div', 'gttxcore-note', 'Reading the settings…'));
    var body = modal.appendChild(el('div', 'gttxcore-body'));
    var list = body.appendChild(el('div', 'gttxcore-log gttxcore-resetlist'));
    var foot = modal.appendChild(el('div', 'gttxcore-foot'));
    var noneBtn = foot.appendChild(button('Unselect All', 'gttxcore-resetnone'));
    noneBtn.title = 'Untick every setting listed.';
    var allBtn = foot.appendChild(button('Select All', 'gttxcore-resetall'));
    allBtn.title = '# Tick every setting listed\n---\nNothing is written until you press **Apply N Changes**.';
    foot.appendChild(el('div', 'gttxcore-footgap'));
    var proceedBtn = foot.appendChild(button('Apply', 'gttxcore-resetproceed'));
    // Stash's blue: it writes settings, never the library.
    proceedBtn.className = proceedBtn.className.replace('btn-secondary', 'btn-primary');
    var undoBtn = foot.appendChild(button('Undo', 'gttxcore-resetundo'));
    var closeBtn = foot.appendChild(button('Close', 'gttxcore-close'));
    closeBtn.title = 'Close. Nothing ticked is written.';
    var run = { modal: modal, backdrop: backdrop, closeBtn: closeBtn, plan: null, boxes: [], undo: null, busy: false };
    function ticked() { return run.boxes.filter(function (b) { return b.checked; }).map(function (b) { return b._line; }); }
    function sync() {
      var n = run.plan ? run.plan.lines.length : 0, t = ticked().length;
      noneBtn.disabled = run.busy || !t;
      allBtn.disabled = run.busy || t === n;
      closeBtn.disabled = run.busy;
      run.boxes.forEach(function (b) { b.disabled = run.busy; });
      proceedBtn.disabled = run.busy || !t;
      // `Apply N Changes`, the count what a press writes (the UI audit's B9, 2026-11-23).
      var caption = (t ? 'Apply ' + plural(t, 'Change') : 'Apply') + pressDots('write');
      if (proceedBtn.textContent !== caption) proceedBtn.textContent = caption;
      proceedBtn.title = !n ? 'Every ᝯㄝₓ setting is at its default already.' : !t ? 'Tick the settings to put back to their defaults.' :
        '# Put the ' + plural(t, 'setting') + ' ticked back to their defaults\n---\nUndo History records them when **Record Settings Changes** is on.';
      undoBtn.disabled = run.busy || !run.undo;
      undoBtn.title = run.undo ? 'Write back what the ' + plural(run.undo.n, 'setting') + ' reset last held.' : 'Nothing reset yet.';
    }
    function failed(what) { return function (e) { note.textContent = what + ': ' + (e && e.message ? e.message : e); }; }
    function busy(on, text) { run.busy = on; if (text) note.textContent = text; sync(); }
    function draw(plan, said) {
      run.plan = plan;
      run.boxes = [];
      list.textContent = '';
      plan.lines.forEach(function (c) {
        var row = list.appendChild(el('label', 'gttxcore-resetline'));
        var box = row.appendChild(document.createElement('input'));
        box.type = 'checkbox';
        box._line = c;
        box.addEventListener('change', sync);
        run.boxes.push(box);
        row.appendChild(document.createTextNode(' ' + c.plugin + ' · '));
        row.appendChild(markLevel(el('span', null, c.label), c.warn));
        if (c.also && c.also.length) row.appendChild(document.createTextNode(': ' + plural(c.also.length + 1, 'setting') + ' of this row'));
        else {
          var vals = row.appendChild(el('span', null, ': ' + transferValue(c.from) + ' → ' + transferValue(c.to))), whole = ': ' + transferValue(c.from, true) + ' → ' + transferValue(c.to, true);
          if (vals.textContent !== whole) vals.setAttribute('data-gttx-whole', whole);
        }
        row.title = '# ' + c.plugin + ' · ' + c.label + ' (' + [c].concat(c.also || []).map(function (x) { return x.key; }).join(', ') + ')\nNow :: ' + tipEsc(JSON.stringify(c.from)) + '\nDefault :: ' + tipEsc(JSON.stringify(c.to));
      });
      note.textContent = (said ? said + ' ' : '') + (plan.lines.length ? plural(plan.lines.length, 'setting') +
        ' not at its default, none ticked. Tick the ones to reset; nothing is written until you press Apply N Changes.' :
        'Every ᝯㄝₓ setting is at its default.') +
        (plan.unknown.length ? ' Not listed, publishing no defaults (an older copy?): ' + plan.unknown.join(', ') + '.' : '');
    }
    function reread(said) { return resetRead().then(function (plan) { draw(plan, said); }); }
    // One write per plugin, in turn; `done` the ones written, for Undo and for a stop partway.
    function write(changes, key, op) {
      var by = {}, ids = [], done = [];
      var whole = [];
      changes.forEach(function (c) { whole.push(c); (c.also || []).forEach(function (x) { whole.push(x); }); });
      whole.forEach(function (c) {
        if (!by[c.id]) { by[c.id] = { id: c.id, plugin: c.plugin, patch: {}, back: {}, n: 0 }; ids.push(c.id); }
        by[c.id].patch[c.key] = c[key];
        by[c.id].back[c.key] = c[key === 'to' ? 'from' : 'to'];
        // The older keys: out with a reset (undefined takes a key out), back with its Undo.
        for (var x in c.gone || {}) {
          if (!hasOwn(c.gone, x)) continue;
          by[c.id].patch[x] = undefined;
          by[c.id].back[x] = c.gone[x];
          (by[c.id].older = by[c.id].older || {})[x] = true;
        }
        by[c.id].n++;
      });
      return ids.reduce(function (p, id) {
        return p.then(function () { return writePluginSettings(id, by[id].patch, op); }).then(function () { done.push(by[id]); });
      }, Promise.resolve()).then(function () { return done; }, function (e) {
        e.done = done;
        e.at = by[ids[done.length]].plugin;
        throw e;
      });
    }
    function asUndo(done) {
      var lines = [];
      done.forEach(function (w) { for (var k in w.back) if (hasOwn(w.back, k)) lines.push({ id: w.id, plugin: w.plugin, key: k, from: w.patch[k], to: w.back[k], older: !!(w.older || {})[k] }); });
      // The settings reset, counted without the older keys that went with them.
      return lines.length ? { lines: lines, n: lines.filter(function (l) { return !l.older; }).length } : null;
    }
    function shut() {
      if (run.busy) return;
      unwireEscape(run);
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      RESET.open = null;
    }
    closeBtn.addEventListener('click', shut);
    noneBtn.addEventListener('click', function () { if (!noneBtn.disabled) { run.boxes.forEach(function (b) { b.checked = false; }); sync(); } });
    allBtn.addEventListener('click', function () { if (!allBtn.disabled) { run.boxes.forEach(function (b) { b.checked = true; }); sync(); } });
    proceedBtn.addEventListener('click', function () {
      if (proceedBtn.disabled || !pressTwice(run, proceedBtn, 'write', 'apply')) return;
      var t = ticked();
      busy(true, 'Writing…');
      write(t, 'to', 'GTTxReset').then(function (done) {
        run.undo = asUndo(done);
        return reread('Reset ' + plural(t.length, 'setting') + ' to its default.');
      }, function (e) {
        run.undo = asUndo(e.done || []);
        var stopped = 'The reset stopped at ' + e.at + ', after ' + plural((e.done || []).length, 'plugin') + ' written; Undo takes those back';
        // Said before the read again, and kept if that fails too.
        failed(stopped)(e);
        return reread().then(function () { failed(stopped)(e); }, function (e2) {
          note.textContent = stopped + ': ' + (e && e.message ? e.message : e) + '. The settings could not be read again: ' + (e2 && e2.message ? e2.message : e2);
        });
      }).then(null, failed('The settings could not be read again')).then(function () { busy(false); });
    });
    undoBtn.addEventListener('click', function () {
      if (undoBtn.disabled || !pressTwice(run, undoBtn, 'write', 'undo')) return;
      var u = run.undo;
      busy(true, 'Undoing…');
      // `to` here is what the reset found: written back.
      write(u.lines, 'to', 'GTTxResetBack').then(function () {
        run.undo = null;
        return reread('Wrote back ' + plural(u.n, 'setting') + '.');
      }, function (e) {
        failed('The undo stopped at ' + e.at)(e);
        return reread().then(function () { failed('The undo stopped at ' + e.at)(e); }, function () { failed('The undo stopped at ' + e.at)(e); });
      }).then(null, failed('The settings could not be read again')).then(function () { busy(false); });
    });
    sync();
    RESET.open = run;
    wireEscape(run, 'gttxcore', closeOnly);
    document.body.appendChild(backdrop);
    busy(true);
    reread().then(null, failed('The settings could not be read')).then(function () { busy(false); });
  }

  var TRANSFER_ROW = { key: 'transfer', heading: 'Export / Import / Reset to Default Settings', at: 'end',
    summary: function () { return ['Every ᝯㄝₓ plugin\'s settings, to a JSON file and back, or chosen ones to their defaults; each lists what it changes first.']; },
    line: 'Save every ᝯㄝₓ plugin\'s settings to a file, read one back into this Stash, or put settings back to their defaults.',
    button: 'Export and Import Settings...', open: openTransfer,
    title: '# Open **Export and Import Settings**\n---\nNothing is written until you press **Apply N Changes** there.',
    more: [{ key: 'reset', button: 'Reset to Default Settings...', open: openReset,
      title: '# List every ᝯㄝₓ setting not at its default, to tick the ones to reset\n---\nNothing is written until you press **Apply N Changes** there.' }] };
  function transferRowTick(group) { dialogRowTick(group, TRANSFER_ROW); }

  function button(label, className) {
    var b = el('button', 'btn btn-secondary btn-sm ' + (className || ''), label);
    b.type = 'button';
    return b;
  }

  // The button of a row on Settings → Plugins, drawn as Stash draws its own Edit there: a
  // bare react-bootstrap `<Button>`, so `btn-primary` at the normal size.
  // `owner`, the plugin's id: what layout edit mode labels the button with (`_coopOwner`).
  function settingButton(label, className, owner) {
    var b = el('button', 'btn btn-primary ' + (className || ''), label);
    if (owner) b._coopOwner = owner;
    b.type = 'button';
    return b;
  }

  // A summary line of a row of Stash's own that a plugin took over, placed after the
  // description, where every row says what its settings are. Stash draws its `.value` - the
  // raw string, hidden by the caller - above the description. The row itself where there is
  // neither, never `row.childNodes[0]`: on the second tick that is the line itself.
  function afterDescription(row, line) {
    var sub = byClass(row, 'sub-heading'), slot = byClass(row, 'value');
    var after = sub || (slot !== line ? slot : null);
    var host = after ? after.parentNode : row;
    if (line.parentNode !== host || (after && line.previousSibling !== after)) {
      if (after) host.insertBefore(line, after.nextSibling);
      else host.appendChild(line);
    }
  }

  // Core's own dialogs close on Escape through Close alone - Cancel on them is not a way out.
  function closeOnly(run) {
    var b = run.closeBtn;
    return b && !b.disabled ? b : null;
  }


  // A word character is a letter or digit of any script: `\b` knows only ASCII, and "Zoë" would end at
  // the ë. From U+00C0 up counts as a letter but × and ÷, General Punctuation (’ “ ” – — …),
  // Supplemental Punctuation and CJK punctuation: "Jane Doe’s" is Jane Doe followed by an apostrophe.
  // A character class's inside, for a RegExp built around it; De-Spicer finds its terms by it and Find
  // & Replace's Term counts splits words by it, so a phrase counted is one a term can name.
  // Arrows, maths, shapes and dingbats (U+2190-U+2BFF: ★, ✨), the halves of every emoji (the surrogates), private use
  // and the emoji variation selectors are no letters, so "Jane Doe💋" is Jane Doe beside an emoji (review 2026-11-02).
  // shortcut: other symbols above U+00C0 still count as letters; a Unicode property escape is the upgrade where every
  // browser running Stash has one.
  var WORD_CHARS = 'A-Za-z0-9\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u1FFF\\u2070-\\u218F\\u2C00-\\u2DFF\\u2E80-\\u2FFF' +
    '\\u3040-\\uD7FF\\uF900-\\uFDFF\\uFE10-\\uFFFF';

  // A file saved through the browser's download, from a list of strings written in pieces, so a
  // file of hundreds of megabytes is never one string. False where the page has no Blob (the
  // suites' fake page, unless a suite gives it one), which saves nothing.
  function download(name, parts, type) {
    if (typeof window.Blob === 'undefined' || !window.URL || !window.URL.createObjectURL) return false;
    var a = document.createElement('a');
    a.href = window.URL.createObjectURL(new window.Blob(parts, { type: type }));
    a.download = name;
    a.rel = 'noopener';
    (document.body || document.documentElement).appendChild(a);
    a.click();
    setTimeout(function () {
      if (a.parentNode) a.parentNode.removeChild(a);
      try { window.URL.revokeObjectURL(a.href); } catch (e) { /* the page lets it go */ }
    }, 0);
    return true;
  }

  // "Don't show this again" for a dialog that opens by itself after a save. The box is read when the
  // dialog closes, however it closes: ticked, it turns the plugin's switch `o.key` off - in the plugin's
  // settings rather than this browser, so every browser stops and the settings page shows it - and
  // the line under it names where the switch is, since a dialog that never opens again cannot say so.
  // `o`: pluginId, op (the write's operation name), what (the dialog, for the tooltip), where (the
  // settings path after "Settings → Plugins → "), setting (the switch's label), saved(patch) to
  // refresh a plugin's own cache. `apply()` answers whether it wrote; a second call writes nothing.
  // `checked()` is the box now, for a dialog that holds more of its kind behind it.
  function dontShowAgain(o) {
    styleOnce('gttx-dsa-style',
      '.gttx-dsa{display:flex;flex-direction:column;font-size:var(--gttx-fs-strong,.85rem);margin-right:auto;}' +
      '.gttx-dsa label{margin:0;cursor:pointer;white-space:nowrap;}' +
      '.gttx-dsa input{margin-right:.35rem;vertical-align:middle;}' +
      '.gttx-dsa-hint{color:var(--gttx-muted,#a7b6c2);font-size:var(--gttx-fs-body,.8rem);}');
    var wrap = el('div', 'gttx-dsa'), label = el('label'), box = el('input'), done = false;
    box.type = 'checkbox';
    var path = 'Settings \u2192 Plugins \u2192 ' + o.where;
    label.title = '# Stop opening ' + o.what + '\nTicked, it turns off **' + o.setting + '** in the plugin\'s settings, for every browser. ' +
      'Turn it back on at ' + path + '.\n---\nRead when this dialog closes.';
    label.appendChild(box);
    label.appendChild(document.createTextNode('Don\'t show this again'));
    var hint = el('div', 'gttx-dsa-hint', 'Turn it back on: ' + path);
    hint.style.display = 'none';
    box.addEventListener('change', function () { hint.style.display = box.checked ? '' : 'none'; });
    wrap.appendChild(label);
    wrap.appendChild(hint);
    return {
      el: wrap,
      checked: function () { return !!box.checked; },
      apply: function () {
        if (done || !box.checked) return Promise.resolve(false);
        done = true;
        var patch = {};
        patch[o.key] = false;
        return writePluginSettings(o.pluginId, patch, o.op).then(function () {
          if (o.saved) o.saved(patch);
          return true;
        });
      },
    };
  }

  // A dialog's log as a text file named by the plugin and the time - Save Log, beside Copy Log
  // in every dialog, for a log too long to paste or one to keep with a backup. Answers the name.
  function saveLogFile(slug, text) {
    var d = new Date(), two = function (n) { return (n < 10 ? '0' : '') + n; };
    var name = slug + '-log-' + d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + '-' +
      two(d.getHours()) + two(d.getMinutes()) + two(d.getSeconds()) + '.txt';
    download(name, [text], 'text/plain');
    return name;
  }

  // ── Undo History: export and import ───────────────────────────────────────
  //
  // One file, a line of JSON each: a header, then every run, then every entry. Lines
  // rather than one document so a file of hundreds of megabytes is written in pieces and
  // read a line at a time, and so two files can simply be merged. Import puts every line
  // back by its id - an entry already here is the same entry - and marks the runs it
  // brings as imported, which keeps them past the age limit.
  //
  // ponytail: one file for the whole history, saved through the browser's download. One
  // file per month with an index, and loading a month back on demand, come later; so does
  // a folder of its own where the browser offers one (Chrome, Edge).
  //
  // `sel`: the ticked runs and changes only ({ runs, entries }, each keyed by id), a change going with
  // its run's line counted as what goes - the run a delete of the rest would leave. Not stamped as
  // an export: Clear History still warns of what it left out.
  //
  // The entries are read `JOURNAL_EXPORT_BATCH` at a time, in key order, and each batch's lines made a Blob at once, whose bytes the
  // browser keeps outside the page: the page holds one batch, never the whole history as objects and again as text (review
  // 2026-11-02 #24). The runs, a few thousand at most, are read first; an entry whose run is not among them - recorded while the
  // export ran - is left out rather than written without its run.
  var JOURNAL_EXPORT_BATCH = 2000;
  function journalExport(sel) {
    var at = Date.now(), db, runs, known = {}, part = {}, chunks = [], count = 0;
    function batch(after) {
      var range = after === undefined ? null : window.IDBKeyRange.lowerBound(after, true);
      return idbRequest(db.transaction('entries').objectStore('entries').getAll(range, JOURNAL_EXPORT_BATCH)).then(function (got) {
        var lines = '';
        got.forEach(function (e) {
          if (!hasOwn(known, e.run) || (sel && !hasOwn(sel.runs, e.run) && !hasOwn(sel.entries, e.id))) return;
          if (sel && !hasOwn(sel.runs, e.run)) {
            var p = part[e.run] = part[e.run] || { count: 0, bytes: 0 };
            p.count++;
            p.bytes += e.bytes || 0;
          }
          lines += JSON.stringify({ kind: 'entry', entry: e }) + '\n';
          count++;
        });
        if (lines) chunks.push(window.Blob ? new window.Blob([lines]) : lines);
        return got.length < JOURNAL_EXPORT_BATCH ? null : batch(got[got.length - 1].id);
      });
    }
    return journalDb().then(function (d) {
      db = d;
      return idbRequest(db.transaction('runs').objectStore('runs').getAll());
    }).then(function (all) {
      runs = all;
      runs.forEach(function (r) { known[r.id] = true; });
      return batch();
    }).then(function () {
      if (sel) {
        runs = runs.filter(function (r) { return hasOwn(sel.runs, r.id) || hasOwn(part, r.id); }).map(function (r) {
          if (!hasOwn(part, r.id)) return r;
          var c = JSON.parse(JSON.stringify(r));
          c.count = part[r.id].count;
          c.bytes = part[r.id].bytes;
          return c;
        });
      }
      // The last backup's time goes with it: Tick Since the Last Backup in another browser, or after
      // this one's data is cleared, still knows it.
      var head = JSON.stringify({ kind: 'gttx-undo-history', version: 1, exported: Date.now(),
        backupAt: stampAt(JOURNAL_BACKUP_KEY) || undefined, runs: runs.length, entries: count }) + '\n';
      var lines = runs.sort(journalOrder).map(function (r) { return JSON.stringify({ kind: 'run', run: r }) + '\n'; }).join('');
      var name = 'gttx-undo-history-' + (sel ? 'selected-' : '') +
        historyWhen(Date.now()).replace(' ', '-').replace(':', '') + '.ndjson';
      download(name, [head, lines].concat(chunks), 'application/x-ndjson');
      if (!sel) stampSaw(JOURNAL_EXPORT_KEY, at);
      return { runs: runs.length, entries: count, name: name };
    });
  }

  // `texts` are the files' contents. Resolves to { runs, entries, skipped } - skipped
  // being lines that were not ours, or not JSON.
  function journalImport(texts) {
    var runs = [], entries = [], skipped = 0;
    texts.forEach(function (text) {
      String(text || '').split('\n').forEach(function (line) {
        if (!/\S/.test(line)) return;
        var o;
        try { o = JSON.parse(line); } catch (e) { skipped++; return; }
        if (o && o.kind === 'run' && o.run && o.run.id) { o.run.imported = true; runs.push(o.run); }
        else if (o && o.kind === 'entry' && o.entry && o.entry.id && o.entry.run) entries.push(o.entry);
        else if (o && o.kind === 'gttx-undo-history') { if (o.backupAt > stampAt(JOURNAL_BACKUP_KEY)) stampSaw(JOURNAL_BACKUP_KEY, o.backupAt); }
        else skipped++;
      });
    });
    if (!runs.length && !entries.length) return Promise.resolve({ runs: 0, entries: 0, skipped: skipped });
    // Only what the history does not hold already: a run or entry here keeps its own state - an
    // undo since the export, the trims it is subject to - rather than the file's older copy.
    var added = { runs: 0, entries: 0 }, grown = {}, db;
    return journalDb().then(function (d) {
      db = d;
      var tx = db.transaction(['runs', 'entries'], 'readwrite');
      var rs = tx.objectStore('runs'), es = tx.objectStore('entries');
      var addNew = function (store, o, k) {
        var g = store.get(o.id);
        g.onsuccess = function () {
          if (g.result) return;
          store.put(o);
          added[k]++;
          if (k === 'entries') grown[o.run] = true;
        };
      };
      runs.forEach(function (r) { addNew(rs, r, 'runs'); });
      entries.forEach(function (e) { addNew(es, e, 'entries'); });
      return idbDone(tx);
    }).then(function () {
      // A run given changes it lacked - the rest of one exported in part, or changes deleted here
      // since - counts what it holds now.
      if (!Object.keys(grown).length) return null;
      var tx = db.transaction(['runs', 'entries'], 'readwrite');
      Object.keys(grown).forEach(function (rid) { journalRecount(tx.objectStore('runs'), tx.objectStore('entries'), rid); });
      return idbDone(tx);
    }).then(function () {
      journalChanged();
      return { runs: added.runs, entries: added.entries, skipped: skipped };
    });
  }

  function journalDropBefore(at) {
    return journalDb().then(function (db) {
      return journalRunsOf(db).then(function (runs) {
        var ids = runs.filter(function (r) { return r.at < at; }).map(function (r) { return r.id; });
        return ids.length ? journalDropRuns(db, ids) : 0;
      });
    });
  }

  // Stash's own backup, taken on the server where Settings - Tasks takes it.
  // Resolves to the folder the backup went to, or '' when it cannot be told: Stash answers
  // the mutation with nothing, and writes to the backup folder set in Settings - System, or
  // beside the database when none is.
  function journalBackup() {
    return gqlRequest('mutation GTTxBackup { backupDatabase(input: { download: false }) }', null)
      .then(function () {
        return gqlRequest('query GTTxBackupWhere { configuration { general { databasePath backupDirectoryPath } } }', null)
          .then(function (d) {
            var g = (d.configuration || {}).general || {};
            if (g.backupDirectoryPath) return g.backupDirectoryPath;
            var db = String(g.databasePath || '');
            return db.slice(0, Math.max(db.lastIndexOf('/'), db.lastIndexOf('\\')));
          }, function () { return ''; });
      });
  }

  // ── Undo History: the dialog ──────────────────────────────────────────────
  //
  // The history, newest first, a run a line: when, who - you, a plugin, or an undo - what,
  // and how many changes; a run opens to its changes. Tick runs or changes and Undo
  // Selected... works out what can still be undone and lists it before anything is
  // written, the review every writing dialog here shows; Apply N Changes writes it.
  //
  // It draws a page of runs at a time. With a filter on type or text it reads the runs'
  // entries newest first until a page matches, so a search over a large history costs
  // what it finds, not what is kept.
  var HISTORY_TASK = 'Undo History...';
  var HISTORY_PAGE = 100;
  var _history = null;

  function historyWho(r) {
    return r.source === 'hand' ? 'Your edit' : r.source === 'undo' ? 'Undo' : r.source === 'replay' ? 'Replay' : (r.plugin || 'A plugin');
  }

  function historyWhen(at) {
    var d = new Date(at), pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' +
      pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  // Cut at 80 characters on the line, `whole` not: the line's hover holds it whole (`wholeOnHover`).
  function historyValue(v, absent, whole) {
    if (absent) return '(none)';
    if (v === null || v === undefined || v === '') return '(empty)';
    if (Object.prototype.toString.call(v) === '[object Array]') {
      return v.length ? v.map(function (x) { return typeof x === 'object' ? JSON.stringify(x) : String(x); }).join(', ') : '(none)';
    }
    if (typeof v === 'string' && /^data:image\//.test(v)) return 'a picture (' + historyKB(v) + ')';
    var t = typeof v === 'object' ? JSON.stringify(v) : typeof v === 'string' ? '"' + v + '"' : String(v);
    return whole || t.length <= 80 ? t : t.slice(0, 79) + '…';
  }
  // A line cut for display carries the whole text on hover (the user, 2026-11-10: "a hooverbox showing the eluded text").
  function wholeOnHover(node, whole) {
    if (node.textContent !== whole) { node.title = whole; node.setAttribute('data-gttx-whole', whole); }
    return node;
  }
  // And copies whole (the user, 2026-11-14: text cut with an ellipsis, its whole known, "should copy as the full string"): an
  // element a plugin cut carries its whole text in `data-gttx-whole`, and a copy whose selection takes in its ellipsis takes
  // that text in its place - the whole of it, though the selection began or ended inside it. A selection that leaves the
  // ellipsis out - a word picked out of the line - is the browser's to copy, as is one reaching no cut element. Plain text.
  // An element carries it only where it is cut: a value shown whole with an ellipsis of its own copies as selected.
  var CUT_MARK = '\u2026';
  // `data-gttx-cut`: the front cut off with no ellipsis - a web address's `https://` (`urlLink`) - whole where the selection holds all it shows.
  function cutWhole(n, t) { var c = n.getAttribute('data-gttx-cut'); return !!c && c + t === n.getAttribute('data-gttx-whole'); }
  function copyWhole(e) {
    var sel = window.getSelection && window.getSelection();
    if (!e.clipboardData || !sel || sel.rangeCount !== 1 || sel.isCollapsed) return;   // several ranges (Firefox's Ctrl-select): the browser's
    var range = sel.getRangeAt(0), at = range.commonAncestorContainer;
    var host = /** @type {Element} */ (at && (at.nodeType === 1 ? at : at.parentNode)), inside = host && host.closest && host.closest('[data-gttx-whole]');
    var text;
    if (inside) {
      if (String(sel).indexOf(CUT_MARK) === -1 && !cutWhole(inside, String(sel))) return;
      text = inside.getAttribute('data-gttx-whole');
    } else {
      var frag = range.cloneContents(), cut = frag.querySelectorAll ? frag.querySelectorAll('[data-gttx-whole]') : [], n = 0;
      for (var i = 0; i < cut.length; i++) {
        if (cut[i].textContent.indexOf(CUT_MARK) === -1 && !cutWhole(cut[i], cut[i].textContent)) continue;
        cut[i].textContent = cut[i].getAttribute('data-gttx-whole');
        n++;
      }
      if (!n) return;
      // Laid out off screen, so the copy keeps the line breaks the page shows.
      var box = el('div');
      box.style.cssText = 'position:fixed;left:-99999px;top:0;white-space:pre-wrap;';
      box.appendChild(frag);
      document.body.appendChild(box);
      text = box.innerText;
      document.body.removeChild(box);
    }
    e.clipboardData.setData('text/plain', text);
    e.preventDefault();
  }
  if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('copy', copyWhole, true);

  // What a run or a change keeps in this browser: its size, and its share of the Size Limit once
  // that is 0.01% or more - 27 KB of the default 256 MB, so a picture or a large run shows one and
  // an ordinary edit, a few hundred bytes, does not.
  function historySize(bytes, limit) {
    var n = bytes || 0;
    var text = n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB'
      : (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + ' MB';
    var pct = limit ? n / limit * 100 : 0;
    if (pct >= 0.01) text += ' (' + (pct < 1 ? pct.toFixed(2) : pct < 10 ? pct.toFixed(1) : Math.round(pct)) + '%)';
    var span = el('span', 'gttxcore-hsize', text);
    span.title = '# What this keeps in this browser: ' + n + ' bytes' + (limit ? '\n' + (Math.round(pct * 1000) / 1000) +
      '% of the **Size Limit** (' + Math.round(limit / 1048576) + ' MB).\n---\nThe share is shown from 0.01%.' : '');
    return span;
  }

  // A picture's size from its data URL: three bytes for every four base64 characters.
  function historyKB(v) {
    var b64 = v.slice(v.indexOf(',') + 1);
    return Math.max(1, Math.round(b64.length * 3 / 4 / 1024)) + ' KB';
  }

  function historyChange(e, whole) {
    if (e.action === 'create') return 'created';
    if (e.action === 'delete') return 'deleted' + (e.lost ? ' (' + LOST_REASON[e.lost] + ')' : '');
    if (e.action === 'gap') return 'not recorded';
    if (isDelta(e.field)) {
      var d = journalDelta(e);
      return e.field + ': ' + [].concat(d.added.map(function (x) { return '+' + x; }),
        d.removed.map(function (x) { return '\u2212' + x; })).join(', ');
    }
    return (e.field || '').replace(/^custom_fields\./, 'custom field ').replace(/^files\.(.*)$/, 'file $1 name') + ': ' +
      historyValue(e.before, e.beforeAbsent, whole) + ' → ' + historyValue(e.after, e.afterAbsent, whole);
  }

  // The entity as a link to its page, with the hover card every listing here draws.
  function historyEntity(e) {
    var t = JOURNAL_TYPES[e.type] || { label: e.type };
    if (t.settings) {
      var set = el('a', 'gttxcore-elink');
      set.href = '/settings?tab=plugins';
      set.target = linkTarget();
      set.rel = 'noopener noreferrer';
      return quotedLink(set, t.label + ' "' + e.eid + '"');
    }
    var a = el('a', 'gttxcore-elink'), shown = quotedLink(a, t.label + ' "' + (e.name || (t.name === 'name' ? 'unnamed' : 'unknown')) + '"' + idTag(e.eid, e.name));
    // No title: "Untitled" before the type's word (`nameLead`), then the link - its file in italics, not quoted (the user,
    // 2026-11-16: "Mark file names in Undo History's recorded names? Sure"), or its id alone where no file is read either.
    var asFile = function (none) {
      if (!none && !/gttx-file/.test(a.className)) { a.className += ' gttx-file'; fileLink(a, e.type, e.eid, a.textContent); }
      if (shown === a) return;
      while (shown.firstChild) shown.removeChild(shown.firstChild);
      shown.appendChild(document.createTextNode(nameLead(t.label, '')));
      shown.appendChild(a);
      if (none) a.textContent = '[' + e.eid + ']'; else shown.appendChild(document.createTextNode(idTag(e.eid)));
    };
    if (e.name && e.file) asFile();
    // A plugin that recorded no name: the one the library holds now, or its file's.
    if (!e.name && e.eid !== '?') {
      Promise.resolve(historyNames(e.type, [e.eid])[e.eid]).then(function (n) {
        if (!n) return;
        a.textContent = n;
        if ((_histFiles[e.type] || {})[e.eid]) asFile(); else if (n === NO_TITLE) asFile(true);
      });
    }
    if (e.eid !== '?' && !t.noPage) {
      a.href = '/' + e.type + '/' + e.eid;
      a.target = linkTarget();
      a.rel = 'noopener noreferrer';
      entityTip(a, e.type, e.eid);
    }
    return shown;
  }

  // ── Related entities by name ──────────────────────────────────────────────
  //
  // A relation is stored by id - the input's own shape - so a line reads "Blonde [105]"
  // only once the name is read: fifty to a request, cached for the page, the link drawn
  // at once with its id and named when the answer lands. Each is a link with the hover
  // card every listing here draws.
  // The relations a merge remaps, and a scene's groups.
  var HISTORY_REL_TYPES = { groups: 'groups', cover: 'images' };
  (function () { for (var k in REMAP_REL) if (hasOwn(REMAP_REL, k)) HISTORY_REL_TYPES[k] = REMAP_REL[k]; }());
  var _histNames = {}, _histAsk = {}, _histFiles = {};   // `_histFiles[type][id]`: its name read is its file's
  var NO_TITLE = '(no title)';   // read, and neither a title nor a file: a relation's line says so, an entity's "Untitled"
  // An entity with no title is called by its file, as Stash's lists call it (`entityTipName`).
  var HISTORY_FILE_NAME = { scenes: ' files { basename }', galleries: ' files { basename } folder { basename }',
    images: ' visual_files { ... on ImageFile { basename } ... on VideoFile { basename } }' };

  // A request that fails names nothing - the link keeps its id - and is not cached, so the next
  // draw or Find asks again. The ids asked in one turn go together, fifty to a request: a run's
  // lines each naming their own entity are a request per fifty, not one a line. One id Stash
  // refuses - an error with its alias as the path - names nothing and is not asked again on this
  // page, and the rest of its fifty are named (review 2026-11-02): GraphQL answers them beside it.
  function historyNames(type, ids) {
    var cache = _histNames[type] = _histNames[type] || {}, t = JOURNAL_TYPES[type];
    if (!t || !t.one) return cache;
    ids.forEach(function (id) {
      if (hasOwn(cache, id)) return;
      var q = _histAsk[type] = _histAsk[type] || [];
      if (!q.length) Promise.resolve().then(function () { historyNamesAsk(type); });
      cache[id] = new Promise(function (res) { q.push({ id: id, res: res }); });
    });
    return cache;
  }
  function historyNamesAsk(type) {
    var q = _histAsk[type] || [], t = JOURNAL_TYPES[type], cache = _histNames[type], files = HISTORY_FILE_NAME[type] || '';
    delete _histAsk[type];
    for (var i = 0; i < q.length; i += 50) {
      (function (chunk) {
        var parts = chunk.map(function (w, k) {
          return 'n' + k + ': ' + t.one + '(id: ' + JSON.stringify(String(w.id)) + ') { ' + t.name + files + ' }';
        });
        fetch('/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: 'query GTTxHistoryNames { ' + parts.join(' ') + ' }', variables: null }) })
          .then(function (r) { return r.json(); }).then(function (json) {
          var d = json && json.data, refused = {};
          if (!d) throw new Error('no names');
          (json.errors || []).forEach(function (e) { if (e.path && e.path[0] != null) refused[e.path[0]] = true; else throw new Error('no names'); });
          chunk.forEach(function (w, k) {
            var o = d['n' + k];
            if (o && files && !o.title && entityFile(o)) (_histFiles[type] = _histFiles[type] || {})[w.id] = true;
            w.res(refused['n' + k] ? undefined : o ? (files ? entityTipName(o) : o[t.name]) || (t.name === 'name' ? 'unnamed' : NO_TITLE) : null);
          });
        }).then(null, function () {
          chunk.forEach(function (w) { delete cache[w.id]; w.res(undefined); });
        });
      })(q.slice(i, i + 50));
    }
  }

  function historyRelLink(type, id, names) {
    var a = el('a', 'gttxcore-elink', '[' + id + ']');
    a.href = '/' + type + '/' + id;
    a.target = linkTarget();
    a.rel = 'noopener noreferrer';
    entityTip(a, type, id);
    if (names[id]) {
      names[id].then(function (name) {
        if (name === undefined) return;   // not read: the id alone
        a.textContent = name === null ? '[' + id + ', deleted]' : name + idTag(id, name);
        // Its name only now: a tag's marks go on it here, `entityTip` having found none to mark (review 2026-10-24).
        if (type === 'tags' && name) tagDecor(a, id);
      });
    }
    return a;
  }

  // A custom field's name, blue, carrying the box every custom field named here opens:
  // its description where Custom Fields Bulk Editor keeps one, and what carries it.
  function historyCfName(field) {
    var node = el('span', 'gttx-cftipped');
    var name = el('span', 'gttxcore-hcfname', field);
    name.tabIndex = 0;
    node.appendChild(name);
    node._gttxCfMark = name;
    node._gttxCfBox = el('span', 'gttx-cftipbox', 'Custom field "' + field + '"');
    node.appendChild(node._gttxCfBox);
    node._gttxCfField = field;
    cfTipArm(node, null);
    return node;
  }

  // The change an undo makes: the recorded one turned round, so the review and its result
  // say what is about to happen - `−Blonde` for a tag the change added - while the history
  // itself says what happened.
  function historyInverse(e) {
    var r = {}, k;
    for (k in e) if (hasOwn(e, k)) r[k] = e[k];
    r.before = e.after; r.after = e.before;
    r.beforeAbsent = e.afterAbsent; r.afterAbsent = e.beforeAbsent;
    if (e.action === 'create') r.action = 'delete';
    else if (e.action === 'delete') r.action = 'create';
    else if (e.action === 'merge') r.action = 'split';
    else if (e.action === 'split') r.action = 'merge';
    return r;
  }

  // What a change says, drawn: related entities as named links, the rest as text.
  function historyChangeNode(e) {
    var span = el('span', null, '');
    if (/^settings\./.test(e.field || '')) {
      span.textContent = 'setting ' + e.field.slice(9) + ': ' + historyValue(e.before, e.beforeAbsent) + ' \u2192 ' +
        historyValue(e.after, e.afterAbsent);
      return wholeOnHover(span, 'setting ' + e.field.slice(9) + ': ' + historyValue(e.before, e.beforeAbsent, true) + ' \u2192 ' +
        historyValue(e.after, e.afterAbsent, true));
    }
    if (/^custom_fields\./.test(e.field || '') && e.action !== 'gap') {
      span.appendChild(el('span', null, 'custom field '));
      span.appendChild(historyCfName(e.field.slice(14)));
      span.appendChild(wholeOnHover(el('span', null, ': ' + historyValue(e.before, e.beforeAbsent) + ' → ' +
        historyValue(e.after, e.afterAbsent)), ': ' + historyValue(e.before, e.beforeAbsent, true) + ' → ' + historyValue(e.after, e.afterAbsent, true)));
      return span;
    }
    // The destination drawn like the entity itself: named, with its id, a link and its card.
    if (e.action === 'merge' || e.action === 'split') {
      span.appendChild(el('span', null, e.action === 'merge' ? 'merged into ' : 'split back out of '));
      span.appendChild(historyEntity({ type: e.type, name: e.merge && e.merge.name, eid: (e.merge && e.merge.into) || '?' }));
      if (e.action === 'merge' && e.lost) span.appendChild(el('span', null, ' (' + LOST_REASON[e.lost] + ')'));
      return span;
    }
    var type = historyRelType(e);
    if (!type) { span.textContent = historyChange(e); return wholeOnHover(span, historyChange(e, true)); }
    var before = historyRelIds(e.before), after = historyRelIds(e.after);
    var names = historyNames(type, before.concat(after));
    var text = function (t) { span.appendChild(el('span', null, t)); };
    text(e.field + ': ');
    if (hasOwn(JOURNAL_RELATIONS, e.field) || e.field === 'groups') {
      var added = after.filter(function (x) { return before.indexOf(x) === -1; });
      var removed = before.filter(function (x) { return after.indexOf(x) === -1; });
      var first = true;
      var item = function (id, sign, cls) {
        if (!first) text(', ');
        first = false;
        span.appendChild(el('span', cls, sign));
        span.appendChild(historyRelLink(type, id, names));
      };
      added.forEach(function (id) { item(id, '+', 'gttxcore-hplus'); });
      removed.forEach(function (id) { item(id, '\u2212', 'gttxcore-hminus'); });
      if (first) text(e.field === 'groups' ? 'scene numbers only' : '(no change)');
      return span;
    }
    if (before.length) span.appendChild(historyRelLink(type, before[0], names)); else text('(none)');
    text(' → ');
    if (after.length) span.appendChild(historyRelLink(type, after[0], names)); else text('(none)');
    return span;
  }

  // A change to a relation names other entities by id; the line draws their names.
  function historyRelType(e) {
    return hasOwn(HISTORY_REL_TYPES, e.field) && e.action !== 'create' && e.action !== 'delete' &&
      e.action !== 'gap' ? HISTORY_REL_TYPES[e.field] : null;
  }
  function historyRelIds(v) {
    var idOf = function (x) { return x && typeof x === 'object' ? String(x.group_id) : String(x); };
    return v == null ? [] : Object.prototype.toString.call(v) === '[object Array]' ? v.map(idOf) : [idOf(v)];
  }

  // The entries a Find keeps, in order: its text in the entity's own name, the field or a value
  // (`historyMatches`) - and, for a change to a relation, in the names of the entities it adds or
  // removes, read as the lines draw them, so a performer's name finds the scenes she was added to
  // and not only the lines about her. The ids are gathered across the entries first, one
  // `historyNames` call a type, so a run's new ids go fifty to a query.
  // ponytail: a Find over a long history asks the names of every relation it reaches that matched
  // nothing else; a server-side name index if that is ever slow.
  function historyFilter(H, es) {
    var keep = es.map(function (e) { return historyMatches(H, e); });
    var kept = function () { return es.filter(function (e, i) { return keep[i]; }); };
    if (!H.find) return Promise.resolve(kept());
    var rel = [], ids = {}, hit = {};
    es.forEach(function (e, i) {
      var t = !keep[i] && (!H.type || e.type === H.type) && historyRelType(e);
      if (!t) return;
      var list = historyRelIds(e.before).concat(historyRelIds(e.after)), seen = ids[t] = ids[t] || {};
      rel.push({ i: i, t: t, ids: list });
      for (var k = 0; k < list.length; k++) seen[list[k]] = true;
    });
    if (!rel.length) return Promise.resolve(kept());
    return Promise.all(Object.keys(ids).map(function (t) {
      var want = Object.keys(ids[t]), names = historyNames(t, want), of = hit[t] = {};
      return Promise.all(want.map(function (id) { return names[id]; })).then(function (ns) {
        want.forEach(function (id, k) { of[id] = ns[k] != null && String(ns[k]).toLowerCase().indexOf(H.find) !== -1; });
      });
    })).then(function () {
      rel.forEach(function (r) { if (r.ids.some(function (id) { return hit[r.t][id]; })) keep[r.i] = true; });
      return kept();
    });
  }

  // Narrowed to one entity (`H.scope`, the page the ↶ button was pressed on) and not widened: its own
  // changes, under any id it had before an undo made it again - and, with `H.related`, the changes
  // that put it on something or took it off, or merged into it.
  function historyNarrow(H) { return !!(H.find || H.type || (H.scope && !H.wide)); }
  function historyInScope(H, e) {
    var sc = H.scope;
    if (e.type === sc.type && hasOwn(sc.ids, String(e.eid))) return true;
    if (!H.related) return false;
    if (e.merge && e.type === sc.type && hasOwn(sc.ids, String(e.merge.into))) return true;
    // Only a change that put it on or took it off: a scene edit that left it in place is not about it.
    if (historyRelType(e) !== sc.type) return false;
    var b = historyRelIds(e.before), a = historyRelIds(e.after);
    return Object.keys(sc.ids).some(function (x) { return (a.indexOf(x) === -1) !== (b.indexOf(x) === -1); });
  }
  function historyMatches(H, e) {
    if (H.scope && !H.wide && !historyInScope(H, e)) return false;
    if (H.type && e.type !== H.type) return false;
    if (!H.find) return true;
    // A picture is matched as the line draws it, never on its bytes.
    return [e.name, e.field, historyFindText(e.before), historyFindText(e.after)].join('\n')
      .toLowerCase().indexOf(H.find) !== -1;
  }
  function historyFindText(v) {
    return typeof v === 'string' && /^data:image\//.test(v) ? historyValue(v) : JSON.stringify(v);
  }

  // The ids an entity had before undos made it again, each followed through the remaps to `id`.
  function journalOldIds(type, id) {
    return journalRuns().then(function (runs) {
      var m = {}, olds = [];
      // In time order, as `journalRemaps` reads them: a later remap of the same id wins.
      runs.slice().sort(journalOrder).forEach(function (r) {
        var t = (r.remap || {})[type] || {};
        Object.keys(t).forEach(function (o) { m[o] = String(t[o]); });
      });
      Object.keys(m).forEach(function (o) {
        var cur = o, n = 0;
        while (hasOwn(m, cur) && n++ < 50) cur = m[cur];
        if (cur === String(id)) olds.push(o);
      });
      return olds;
    }, function () { return []; });
  }

  // The entity page the ↶ button is pressed on, which Undo History opens narrowed to.
  var SCOPE_ROUTE = /^\/(scenes|images|galleries|performers|studios|groups|tags)\/(\d+)(?:[/?#]|$)/;
  function historyScopeHere() {
    var m = SCOPE_ROUTE.exec(String((window.location || {}).pathname || ''));
    return m ? { type: m[1], id: m[2] } : null;
  }

  // `scope` - { type, id } - opens it narrowed to that entity, with Show Everything to widen it.
  function openHistory(scope) {
    if (_history) { if (_history.modal.scrollIntoView) _history.modal.scrollIntoView(); return; }
    injectStyle();
    var H = { selRuns: {}, selEntries: {}, shownRuns: [], open: {}, entries: {}, byId: {}, shown: HISTORY_PAGE,
      mode: 'list', plan: null, find: '', type: '', source: '', from: 0, to: 0, drawing: 0,
      scope: scope && hasOwn(JOURNAL_TYPES, scope.type) ? { type: scope.type, id: String(scope.id), ids: {} } : null,
      wide: false, related: false };
    if (H.scope) H.scope.ids[H.scope.id] = true;
    var backdrop = el('div', 'gttxcore-backdrop');
    var modal = el('div', 'gttxcore-modal gttxcore-history');
    backdrop.appendChild(modal);
    H.backdrop = backdrop;
    H.modal = modal;

    var head = el('div', 'gttxcore-head');
    head.appendChild(el('div', 'gttxcore-title', PLUGIN_SHORT_NAME + ' - Undo History'));
    var warn = el('div', 'gttxcore-warn',
      'Backing up your database before proceeding is strongly recommended. An undo writes to your ' +
      'library like any other edit, and is recorded here so it can be undone in turn - all but the undo of a ' +
      'create, which deletes what was made and keeps nothing to bring it back. Not everything can be undone: ');
    var cannot = el('a', 'gttxcore-elink', 'what Undo History cannot undo');
    cannot.href = README_URL + '#what-undo-history-cannot-undo';
    cannot.target = linkTarget();
    cannot.rel = 'noopener noreferrer';
    cannot.title = '# Open the ᝯㄝₓ Core README at its list\n- what is never recorded\n- what is recorded but not undone\n' +
      '- and what an undo puts back only in part';
    warn.appendChild(cannot);
    warn.appendChild(el('span', null, '.'));
    head.appendChild(warn);
    H.noteEl = el('div', 'gttxcore-note', 'Reading the history…');
    head.appendChild(H.noteEl);
    H.alertEl = el('div', 'gttxcore-warn gttxcore-hidden', '');
    head.appendChild(H.alertEl);
    head.appendChild(el('div', 'gttxcore-legend',
      'What ᝯㄝₓ plugins wrote, and the edits you saved in Stash\'s own pages in this ' +
      'browser, newest first. Tick a run or a change and press Undo Selected... to see what ' +
      'can still be undone before anything is written: a change is undone only while the ' +
      'field still holds what was written, so a later edit is never overwritten. Not recorded: ' +
      'edits made in another browser or on another device, Stash\'s own tasks (Scan, ' +
      'Identify, Auto Tag, Clean) and scripts. A deleted tag, performer, studio, group or scene ' +
      'comes back under a new id; a deleted image or gallery comes back by rescanning. ' +
      'Tags, performers and other related entities are shown by name and id, each with its hover card.'));
    modal.appendChild(head);

    var bar = el('div', 'gttxcore-hfilter');
    var find = el('input', 'gttxcore-hfind');
    find.type = 'search';
    find.placeholder = 'Find a name, a field or a value';
    find.title = '# Show only the runs with a change whose entity name, field or value holds this text\n' +
      'Or the name of a tag, performer or other entity the change added or removed.';
    var typeSel = dropdown('gttxcore-hselect');
    [['', 'Every type']].concat(Object.keys(JOURNAL_TYPES).map(function (k) {
      return [k, JOURNAL_TYPES[k].labels];
    })).forEach(function (o) {
      var opt = el('option', null, o[1]);
      opt.value = o[0];
      typeSel.appendChild(opt);
    });
    typeSel.title = 'Show only the runs that changed this kind of entity.';
    var sourceSel = dropdown('gttxcore-hselect');
    sourceSel.title = '# Show only your own edits in Stash\'s pages, only what the plugins wrote, only undos, or only replays';
    [['', 'Everything'], ['hand', 'Your edits'], ['plugin', 'Plugin writes'], ['undo', 'Undos'], ['replay', 'Replays']].forEach(function (o) {
      var opt = el('option', null, o[1]);
      opt.value = o[0];
      sourceSel.appendChild(opt);
    });
    var from = el('input', 'gttxcore-hdate');
    from.type = 'date';
    from.title = 'Show only the runs from this day on.';
    var to = el('input', 'gttxcore-hdate');
    to.type = 'date';
    to.title = 'Show only the runs up to and including this day.';
    [find, typeSel, sourceSel, from, to].forEach(function (n) { bar.appendChild(n); });
    modal.appendChild(bar);
    if (H.scope) {
      // What it is narrowed to, a link with its hover card; Show Everything widens it, off to begin with.
      var sc = H.scope, scopeBar = modal.appendChild(el('div', 'gttxcore-hfilter gttxcore-hscope'));
      var only = scopeBar.appendChild(el('span', 'gttxcore-hscopename', 'Only '));
      var who = only.appendChild(el('span'));
      who.appendChild(historyEntity({ type: sc.type, eid: sc.id, name: '' }));
      Promise.resolve(historyNames(sc.type, [sc.id])[sc.id]).then(function (n) {
        if (n == null) return;
        while (who.firstChild) who.removeChild(who.firstChild);
        who.appendChild(historyEntity({ type: sc.type, eid: sc.id, name: n }));
      }, function () {});
      var related = null;
      if (/^(tags|performers|studios|groups)$/.test(sc.type)) {
        related = scopeBar.appendChild(el('label', 'gttxcore-hrelated'));
        var rbox = related.appendChild(el('input', 'gttxcore-hbox'));
        rbox.type = 'checkbox';
        related.appendChild(el('span', null, ' Where it was added or removed'));
        related.title = '# Also list the changes that put this ' + JOURNAL_TYPES[sc.type].label.toLowerCase() +
          ' on something or took it off\nA scene it was tagged on, say - and what was merged into it.';
        rbox.addEventListener('change', function () { H.related = !!rbox.checked; H.shown = HISTORY_PAGE; if (H.mode === 'list') historyDraw(H); });
      }
      var wideBtn = scopeBar.appendChild(button('Show Everything', 'gttxcore-hwide'));
      var paintWide = function () {
        wideBtn.textContent = H.wide ? 'Show Only This ' + JOURNAL_TYPES[sc.type].label : 'Show Everything';
        wideBtn.title = H.wide ? '# Narrow the history back to the changes of the ' + JOURNAL_TYPES[sc.type].label.toLowerCase() + ' this page shows'
          : '# Widen the history to every change recorded, not only this ' + JOURNAL_TYPES[sc.type].label.toLowerCase() + '\'s';
        toggleClass(only, 'gttxcore-hscopeoff', H.wide);
        if (related) related.style.display = H.wide ? 'none' : '';
      };
      wideBtn.addEventListener('click', function () { H.wide = !H.wide; paintWide(); H.shown = HISTORY_PAGE; if (H.mode === 'list') historyDraw(H); });
      paintWide();
      journalOldIds(sc.type, sc.id).then(function (olds) {
        if (!olds.length) return;
        olds.forEach(function (o) { sc.ids[o] = true; });
        if (H.mode === 'list') historyDraw(H);
      });
    }
    function refilter() {
      H.find = String(find.value || '').toLowerCase();
      H.type = typeSel.value || '';
      H.source = sourceSel.value || '';
      H.from = from.value ? new Date(from.value + 'T00:00:00').getTime() : 0;
      H.to = to.value ? new Date(to.value + 'T00:00:00').getTime() + DAY_MS : 0;
      H.shown = HISTORY_PAGE;
      if (H.mode === 'list') historyDraw(H);
    }
    find.addEventListener('input', refilter);
    [typeSel, sourceSel, from, to].forEach(function (n) { n.addEventListener('change', refilter); });

    H.progressEl = el('div', 'gttxcore-progress', '');
    modal.appendChild(H.progressEl);
    H.listEl = el('div', 'gttxcore-log gttxcore-hlist');
    modal.appendChild(H.listEl);

    var foot = el('div', 'gttxcore-foot');
    var orange = function (b) { b.className = b.className.replace('btn-secondary', 'btn-warning'); return b; };
    H.undoBtn = orange(button('Undo Selected...', 'gttxcore-hundo'));
    H.replayBtn = orange(button('Replay Selected...', 'gttxcore-hreplay'));
    H.replayBtn.title = '# Write the ticked changes again\n' +
      'Oldest first, where the library still holds what it held before each.\n\n' +
      'For a database put back from a backup, with this history imported: the good changes made after the backup, replayed.\n' +
      '---\n' +
      'Lists what it would write first; nothing is written until **Apply N Changes**. Recorded, so **Undo Selected...** takes it ' +
      'back.';
    H.sinceBackupBtn = button('Tick Since the Last Backup', 'gttxcore-hsincebackup');
    // Red: these destroy what the history holds (the UI audit's C2; the user, 2026-11-23: "Red for destroy").
    H.deleteBtn = button('Delete Selected...', 'gttxcore-hdelete');
    paintButton(H.deleteBtn, 'btn-danger');
    H.redoBtn = orange(button('Redo...', 'gttxcore-hredo'));
    H.redoBtn.title = '# Redo the last undo that took its changes out of the history\n' +
      'They are written again where the library still holds what that undo put back, and return to the history.\n' +
      '!! Kept until the next change is recorded in this browser.\n' +
      '---\n' +
      'Lists what it would write first; nothing is written until **Apply N Changes**.';
    H.unselAllBtn = button('Unselect All', 'gttxcore-hunselall');
    H.invertBtn = button('Invert Selection', 'gttxcore-hinvert');
    H.selAllBtn = button('Select All', 'gttxcore-hselall');
    H.popLabel = el('label', 'gttxcore-hpop gttxcore-hidden');
    H.popBox = el('input', 'gttxcore-hbox gttxcore-hpopbox');
    H.popBox.type = 'checkbox';
    H.popLabel.appendChild(H.popBox);
    H.popLabel.appendChild(el('span', null, ' Take it out of the history'));
    H.popLabel.title = '# Take it out of the history\n' +
      'Ticked :: what is undone leaves the history instead of an undo joining it - the history goes back to where it was, as ' +
      'a stack does. **Redo...** puts it back until the next change is recorded in this browser.\n' +
      'Unticked :: the undo is recorded and can be undone in turn.\n' +
      '---\n' +
      'It starts as the **Undo Takes It Out of the History** setting says, and this box decides for this undo.';
    H.popBox.addEventListener('change', function () { historyFoot(H); });
    H.proceedBtn = orange(button('Apply', 'gttxcore-hproceed gttxcore-hidden'));
    H.backBtn = button('Back', 'gttxcore-hback gttxcore-hidden');
    H.copyBtn = button('Copy Log', 'gttxcore-hcopy gttxcore-hidden');
    H.saveLogBtn = button('Save Log', 'gttxcore-hsavelog gttxcore-hidden');
    H.exportBtn = button('Export Selected', 'gttxcore-hexport');
    H.importBtn = button('Import...', 'gttxcore-himport');
    H.backupBtn = button('Back Up and Export All', 'gttxcore-hbackup');
    H.dropBtn = button('Drop What the Backup Holds...', 'gttxcore-hdrop gttxcore-hidden');
    H.clearBtn = button('Clear History...', 'gttxcore-hclear');
    paintButton(H.dropBtn, 'btn-danger');
    paintButton(H.clearBtn, 'btn-danger');
    H.closeBtn = button('Close', 'gttxcore-close');
    H.undoBtn.title = '# Work out what the ticked runs and changes can still undo, and list it\n' +
      '---\nNothing is written until **Apply N Changes**.';
    H.deleteBtn.title = '# Delete the ticked runs and changes from this browser\'s history\n' +
      'Test runs, say. Nothing in your library changes, and what is deleted can no longer be undone from here.\n' +
      '---\nAsks for a second press.';
    H.exportBtn.title = '# Save the ticked runs and changes to a file\n' +
      '**Import...** can bring it back here or into another browser. **Back Up and Export All** saves the whole history.';
    H.importBtn.title = '# Bring back histories saved with **Export**\nChanges already here are not doubled.';
    H.backupBtn.title = '# Take a backup of the Stash database, as **Settings - Tasks** does\n' +
      'And save the whole history to a file with it, whatever is ticked.';
    H.clearBtn.title = '# Delete the whole history from this browser\nNothing in your library changes.\n' +
      '---\nAsks for a second press - or, where runs were recorded since the last export, warns first ' +
      'and offers to export them.';
    H.dropBtn.title = '# Delete from this browser\'s history every run recorded before the backup just taken\n' +
      'The backup holds your library as it was, and the file just saved holds those runs.\n' +
      '---\n' +
      'Nothing in your library changes. Asks for a second press.';
    H.unselAllBtn.title = '# Untick every run and change, including any the filter hides';
    H.invertBtn.title = '# Flip the tick of every run the list shows\nA ticked run is unticked and the rest ' +
      'ticked; a run partly ticked gets its other changes ticked instead.';
    H.selAllBtn.title = 'Tick every run the list shows.';
    H.proceedBtn.title = '# Undo the changes listed above\n---\nThe undo is recorded, so it can be undone in turn - ' +
      'all but a create deleted again, which nothing brings back.';
    H.backBtn.title = 'Back to the history, with nothing written.';
    H.copyBtn.title = '# Copy what the review or the undo lists, line by line, as plain text';
    H.saveLogBtn.title = '# Download what **Copy Log** copies as a text file named by the date and time\nA long log ' +
      'may be too large to paste, and a file can be kept with the backup.';
    H.closeBtn.title = 'Close Undo History.';
    // The selection pair at the right end, where every sibling's dialog has it.
    // The footer's one order (`.docs/decisions/dialog-chrome.md`, the UI audit's A4), but for Close: it stands after the
    // extras here, away from the red Clear History..., so a press meant for one does not land on the other.
    [H.undoBtn, H.replayBtn, H.redoBtn, H.deleteBtn, H.popLabel, H.proceedBtn, H.backBtn, H.copyBtn, H.saveLogBtn, H.sinceBackupBtn, H.exportBtn, H.importBtn, H.backupBtn, H.dropBtn,
      H.clearBtn, H.closeBtn, H.unselAllBtn, H.invertBtn, H.selAllBtn].forEach(function (b) { foot.appendChild(b); });
    modal.appendChild(foot);

    H.undoBtn.addEventListener('click', function () { historyReview(H); });
    H.replayBtn.addEventListener('click', function () { historyReview(H, true); });
    // Step 5 of a replay's usual use: every run since the backup the database was put back from.
    H.sinceBackupBtn.addEventListener('click', function () {
      var at = stampAt(JOURNAL_BACKUP_KEY);
      if (H.busy || !at) return;
      journalRuns().then(function (runs) {
        runs.filter(function (r) { return r.at > at; }).forEach(function (r) { H.selRuns[r.id] = true; });
        return historyDraw(H, true);
      }).then(function () { historyFoot(H); });
    });
    H.proceedBtn.addEventListener('click', function () { if (!H.proceedBtn.disabled && pressTwice(H, H.proceedBtn, 'write', 'apply')) historyProceed(H); });
    H.backBtn.addEventListener('click', function () {
      H.mode = 'list'; H.plan = null; H.redoShelf = null; H.replay = false; H.done = false; historyDraw(H); historyFoot(H);
    });
    H.redoBtn.addEventListener('click', function () { historyRedoReview(H); });
    H.exportBtn.addEventListener('click', function () {
      historyBusy(H, true);
      historyWorking(H, 'Saving the history…');
      journalExport({ runs: H.selRuns, entries: H.selEntries }).then(function (r) {
        H.progressEl.textContent = 'Saved ' + plural(r.entries, 'ticked change') + ' in ' + plural(r.runs, 'run') +
          ' to ' + r.name + '.';
      }, function (e) { H.progressEl.textContent = 'The export failed: ' + (e && e.message ? e.message : e); })
        .then(function () { historyBusy(H, false); });
    });
    H.importBtn.addEventListener('click', function () {
      var input = document.createElement('input');
      input.type = 'file';
      input.multiple = true;
      input.accept = '.ndjson,.jsonl,.json,.txt';
      input.addEventListener('change', function () {
        var files = [];
        for (var i = 0; i < (input.files || []).length; i++) files.push(input.files[i]);
        if (!files.length) return;
        historyBusy(H, true);
        historyWorking(H, 'Reading ' + plural(files.length, 'file') + '…');
        Promise.all(files.map(function (f) { return f.text(); })).then(journalImport).then(function (r) {
          H.progressEl.textContent = 'Imported ' + plural(r.entries, 'change') + ' in ' + plural(r.runs, 'run') +
            (r.skipped ? '; ' + plural(r.skipped, 'line') + ' that were not an Undo History export were skipped' : '') + '.';
          historyStats(H);
          return historyDraw(H, true);
        }, function (e) { H.progressEl.textContent = 'The import failed: ' + (e && e.message ? e.message : e); })
          .then(function () { historyBusy(H, false); });
      });
      input.click();
    });
    H.backupBtn.addEventListener('click', function () {
      historyBusy(H, true);
      historyWorking(H, 'Backing up the database - this can take a few minutes on a large library…');
      var at = Date.now(), where = '';
      journalBackup().then(function (w) {
        where = w;
        stampSaw(JOURNAL_BACKUP_KEY, at);
        historyWorking(H, 'Saving the history…');
        return journalExport();
      }).then(function (r) {
        H.backupAt = at;
        H.progressEl.textContent = 'Backed up the database' + (where ? ' to ' + where : '') +
          ', and saved ' + plural(r.entries, 'change') + ' to ' + r.name + ' in your downloads. ' +
          'What came before this backup can now be dropped from the history.';
        historyShow(H.dropBtn, true);
      }, function (e) {
        H.progressEl.textContent = 'The backup and export failed: ' + (e && e.message ? e.message : e);
      }).then(function () { historyBusy(H, false); });
    });
    historyConfirm(H.dropBtn, 'drop it', function () {
      return journalDropBefore(H.backupAt || 0).then(function (n) {
        H.progressEl.textContent = 'Dropped ' + plural(n, 'run') + ' from before the backup.';
        historyShow(H.dropBtn, false);
      });
    }, H);
    historyConfirm(H.deleteBtn, 'delete', function () {
      var runs = Object.keys(H.selRuns), n = historySelected(H);
      var entries = Object.keys(H.selEntries).map(function (id) { return H.byId[id]; }).filter(Boolean);
      return journalRemove(runs, entries).then(function () {
        H.selRuns = {};
        H.selEntries = {};
        H.entries = {};
        H.progressEl.textContent = 'Deleted ' + plural(n, 'ticked run or change', 'ticked runs and changes') +
          ' from the history. Nothing in your library changed.';
      });
    }, H, historyDeleteGate(H));
    historyConfirm(H.clearBtn, 'clear', function () {
      return journalClear().then(function () { H.progressEl.textContent = 'The history is cleared.'; });
    }, H, historyClearGate(H));
    H.closeBtn.addEventListener('click', function () { historyClose(H); });
    function historyLogText() {
      var lines = [H.progressEl.textContent];
      for (var i = 0; i < H.listEl.childNodes.length; i++) lines.push(H.listEl.childNodes[i].textContent);
      return lines.join('\n');
    }
    H.saveLogBtn.addEventListener('click', function () { saveLogFile('undo-history', historyLogText()); });
    H.copyBtn.addEventListener('click', function () {
      copyToClipboard(historyLogText(), function (ok) {
        holdWidth(H.copyBtn);
        H.copyBtn.textContent = ok ? 'Copied' : 'Failed';
        setTimeout(function () { H.copyBtn.textContent = 'Copy Log'; }, 2000);
      });
    });
    // Unselect All clears what the filter hides too: a tick nobody can see would still
    // be undone or deleted.
    H.unselAllBtn.addEventListener('click', function () {
      H.selRuns = {};
      H.selEntries = {};
      historyDraw(H, true);
    });
    // A run partly ticked flips change by change, so its run's changes are read first.
    H.invertBtn.addEventListener('click', function () {
      if (H.busy) return;
      Promise.all(H.shownRuns.map(function (id) {
        var mine = Object.keys(H.selEntries).filter(function (k) { return k.indexOf(id + ':') === 0; });
        if (H.selRuns[id]) delete H.selRuns[id];
        else if (!mine.length) H.selRuns[id] = true;
        else {
          return historyEntriesOf(H, id).then(function (es) {
            es.forEach(function (e) { if (H.selEntries[e.id]) delete H.selEntries[e.id]; else H.selEntries[e.id] = true; });
          });
        }
        return null;
      })).then(function () { historyDraw(H, true); });
    });
    H.selAllBtn.addEventListener('click', function () {
      // A run ticked whole: its changes ticked singly go, or the count says them twice.
      H.shownRuns.forEach(function (id) {
        H.selRuns[id] = true;
        Object.keys(H.selEntries).forEach(function (k) { if (k.indexOf(id + ':') === 0) delete H.selEntries[k]; });
      });
      historyDraw(H, true);
    });

    // Another tab recording something redraws the list here, when it is showing.
    try {
      if (typeof window.BroadcastChannel === 'function') {
        H.channel = new window.BroadcastChannel(JOURNAL_DB);
        H.channel.onmessage = function (ev) {
          if (ev && ev.data && ev.data.settings) return;   // a settings save's own word (`markReaders`): its run, if any, comes apart
          // The runs read so far may have changed there; a ticked change stays ticked.
          var keep = {};
          Object.keys(H.selEntries).forEach(function (id) { if (H.byId[id]) keep[id] = H.byId[id]; });
          H.entries = {};
          H.byId = keep;
          historyStats(H);
          if (H.mode === 'list' && !H.busy) historyDraw(H, true, true);
        };
      }
    } catch (e) { /* redrawn on the next open */ }

    _history = H;
    wireEscape(H, 'gttxcore', closeOnly);
    document.body.appendChild(backdrop);
    historyFoot(H);
    historyStats(H);
    historyDraw(H);
    return H;
  }

  function historyShow(node, on) {
    toggleClass(node, 'gttxcore-hidden', !on);
  }

  // A line with the busy cursor before it, for as long as the work runs; the next line written
  // to the progress replaces it. Undo History's turns backwards, this being the dialog that undoes.
  function historyWorking(H, text) {
    H.progressEl.textContent = '';
    H.progressEl.appendChild(busyCursor('span', 'gttxcore-histbusy', true));
    H.progressEl.appendChild(el('span', null, text));
  }

  function historyBusy(H, on) {
    H.busy = on;
    historyFoot(H);
  }

  // A press that deletes history asks twice: the first press changes the caption, a
  // second within `PRESS_MS` does it.
  // `gate`, where given, is asked before the first press arms: it resolves true to arm as
  // usual, or false having taken the question over itself - handed `go` to act with.
  function historyConfirm(btn, ask, act, H, gate) {
    function go() {
      historyBusy(H, true);
      // What the action said stays (`H.said`) until the list is drawn for something the user does: the draw that follows it, and the one
      // the history's own change brings (`H.channel`, a few milliseconds later), leave the status line alone - each wrote its count over it.
      return act().then(function () {
        H.said = true;
        historyStats(H);
        return historyDraw(H, true, true);
      }, function (e) {
        H.progressEl.textContent = 'That failed: ' + (e && e.message ? e.message : e);
      }).then(function () { historyBusy(H, false); });
    }
    // Always asked (`pressTwice`, `always`): what leaves the history is in no Undo History.
    btn.addEventListener('click', function () {
      if (H.confirming === btn) { if (pressTwice(H, btn, 'always', ask)) go(); return; }
      if (gate) gate(go).then(function (ok) { if (ok) pressTwice(H, btn, 'always', ask); });
      else pressTwice(H, btn, 'always', ask);
    });
  }

  // Clear History with runs recorded since the last export - or never exported - asks in
  // a dialog of its own rather than by a second press: those runs are in no file, and
  // clearing them is the one step here that nothing can take back. Imported runs came from
  // a file, so they do not count.
  function historyClearGate(H) {
    return function (go) {
      return journalRuns().then(function (runs) {
        var since = stampAt(JOURNAL_EXPORT_KEY);
        var fresh = runs.filter(function (r) { return !r.imported && (r.at || 0) > since; });
        if (!fresh.length) return true;
        historyClearAsk(H, fresh, since, go);
        return false;
      }, function () { return true; });
    };
  }

  // Delete Selected... taking a run that holds the new ids of entities an undo put back (`remap`, `journalPop`) - ticked whole, or every
  // change of it ticked - says so before the second press: older changes to those entities are undone through it, and deleted, they no
  // longer can be (the user, 2026-11-19: "Go ahead", to a warning before deleting that run).
  function historyDeleteGate(H) {
    return function () {
      return journalRuns().then(function (runs) {
        var picked = {}, ids = 0;
        Object.keys(H.selEntries).forEach(function (id) { var e = H.byId[id]; if (e) { var r = (e._orig || e).run; picked[r] = (picked[r] || 0) + 1; } });
        var holders = runs.filter(function (r) {
          var n = 0;
          Object.keys(r.remap || {}).forEach(function (t) { n += Object.keys(r.remap[t] || {}).length; });
          if (!n || !(hasOwn(H.selRuns, r.id) || (picked[r.id] || 0) >= (r.count || 0))) return false;
          ids += n;
          return true;
        });
        if (holders.length) {
          H.progressEl.textContent = (holders.length === 1 ? 'A ticked run, "' + holders[0].label + '", holds' : plural(holders.length, 'ticked run') + ' hold') +
            ' the new id of ' + plural(ids, 'entity', 'entities') + ' an undo put back. Older changes to ' + (ids === 1 ? 'it' : 'them') +
            ' are undone through ' + (holders.length === 1 ? 'that run' : 'those runs') + ': deleted, they can no longer be undone. Press again to delete anyway.';
        }
        return true;
      }, function () { return true; });
    };
  }

  function historyClearAsk(H, fresh, since, go) {
    var changes = 0;
    fresh.forEach(function (r) { changes += r.count || 0; });
    var what = plural(fresh.length, 'run') + ' holding ' + plural(changes, 'change');
    var backdrop = el('div', 'gttxcore-backdrop');
    var modal = el('div', 'gttxcore-modal gttxcore-narrow');
    backdrop.appendChild(modal);
    var head = el('div', 'gttxcore-head');
    head.appendChild(el('div', 'gttxcore-title', PLUGIN_SHORT_NAME + ' - Clear History'));
    modal.appendChild(head);
    modal.appendChild(el('div', 'gttxcore-body gttxcore-clearask', (since
      ? what + ' were recorded after the history was last exported, on ' + new Date(since).toLocaleString() + '.'
      : 'The history has never been exported from this browser, and it holds ' + what + '.') +
      ' Clearing deletes them from this browser, and nothing can bring them back: Undo History ' +
      'could no longer undo them. Nothing in your library changes.'));
    var foot = el('div', 'gttxcore-foot');
    var exportBtn = button('Export, Then Clear', 'gttxcore-clearexport');
    exportBtn.className = exportBtn.className.replace('btn-secondary', 'btn-warning');
    var clearBtn = button('Clear Without Exporting', 'gttxcore-clearnow');
    paintButton(clearBtn, 'btn-danger');   // it destroys the history, and no copy is made first
    var closeBtn = button('Cancel', 'gttxcore-close');
    exportBtn.title = '# Save the whole history to a file first, as **Export** does, then clear it\nIf the ' +
      'export fails, nothing is cleared.';
    clearBtn.title = '# Delete the whole history from this browser now, with no file of it\nNothing ' +
      'in your library changes.';
    closeBtn.title = 'Back to Undo History, with nothing deleted.';
    [exportBtn, clearBtn, closeBtn].forEach(function (b) { foot.appendChild(b); });
    modal.appendChild(foot);
    var run = { modal: modal, backdrop: backdrop, closeBtn: closeBtn };
    function shut() {
      unwireEscape(run);
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
    }
    closeBtn.addEventListener('click', shut);
    clearBtn.addEventListener('click', function () { shut(); go(); });
    exportBtn.addEventListener('click', function () {
      shut();
      historyBusy(H, true);
      historyWorking(H, 'Saving the history…');
      journalExport().then(function (r) {
        H.progressEl.textContent = 'Saved ' + plural(r.entries, 'change') + ' in ' + plural(r.runs, 'run') +
          ' to ' + r.name + '.';
        return go();
      }, function (e) {
        H.progressEl.textContent = 'The export failed, so nothing was cleared: ' + (e && e.message ? e.message : e);
        historyBusy(H, false);
      });
    });
    wireEscape(run, 'gttxcore', closeOnly);
    document.body.appendChild(backdrop);
  }

  function historySelected(H) {
    return Object.keys(H.selRuns).length + Object.keys(H.selEntries).length;
  }

  // The one place that says what can be pressed. Close is green once a review has
  // nothing left to write, or an undo has run clean.
  function historyFoot(H) {
    var list = H.mode === 'list', review = H.mode === 'review', done = H.mode === 'done';
    historyShow(H.undoBtn, list);
    historyShow(H.replayBtn, list);
    historyShow(H.sinceBackupBtn, list);
    historyShow(H.deleteBtn, list);
    historyShow(H.redoBtn, list);
    H.redoBtn.disabled = !!H.busy || !shelfRead();
    historyShow(H.popLabel, review && !H.redoShelf && !H.replay);
    historyShow(H.proceedBtn, review);
    historyShow(H.backBtn, !list);
    historyShow(H.copyBtn, !list);
    historyShow(H.saveLogBtn, !list);
    H.undoBtn.disabled = H.replayBtn.disabled = H.deleteBtn.disabled = !!H.busy || !historySelected(H);
    var backupAt = stampAt(JOURNAL_BACKUP_KEY);
    H.sinceBackupBtn.disabled = !!H.busy || !backupAt;
    H.sinceBackupBtn.title = backupAt ? '# Tick every run recorded after the last backup, taken ' + historyWhen(backupAt) + '\n' +
      'Whatever the filter shows: what **Replay Selected...** writes again on a database put back from it.'
      : '# No backup is known here\n**Back Up and Export All** takes one, and an imported history brings the time of its own.';
    historyShow(H.unselAllBtn, list);
    historyShow(H.invertBtn, list);
    historyShow(H.selAllBtn, list);
    H.unselAllBtn.disabled = !!H.busy || !historySelected(H);
    H.invertBtn.disabled = !!H.busy || !H.shownRuns.length;
    H.selAllBtn.disabled = !!H.busy || H.shownRuns.every(function (id) { return H.selRuns[id]; });
    H.popBox.disabled = !!H.busy;
    // A pop has work to do even where nothing is written: what cancels out leaves the history.
    H.proceedBtn.disabled = !!H.busy || !(H.plan && (H.plan.writes.length ||
      (H.popBox.checked && H.plan.cancelled && H.plan.cancelled.length)));
    var hwrites = H.plan && !H.busy ? H.plan.writes.length : 0;
    // `Apply N Changes`, the count what a press writes (the UI audit's B9, 2026-11-23).
    var caption = (hwrites ? 'Apply ' + plural(hwrites, 'Change') : 'Apply') + pressDots('write');
    if (H.proceedBtn.textContent !== caption) H.proceedBtn.textContent = caption;
    H.backBtn.disabled = !!H.busy;
    // With nothing recorded there is nothing to save or clear; Import is how one arrives.
    var empty = H.recorded === 0;
    [H.exportBtn, H.importBtn, H.backupBtn, H.dropBtn, H.clearBtn].forEach(function (b) {
      if (!b._tip) b._tip = b.title;
      var none = empty && b !== H.importBtn;
      b.disabled = !!H.busy || !list || none;
      b.title = none ? heldTip('Nothing is recorded yet', b._tip) : b._tip;
    });
    if (!H.exportBtn.disabled && !historySelected(H)) {
      H.exportBtn.disabled = true;
      H.exportBtn.title = heldTip('Nothing is ticked', H.exportBtn._tip);
    }
    H.closeBtn.disabled = !!H.busy && H.mode === 'writing';
    // Green too while nothing is ticked: leaving loses no choice (the user, 2026-12-08).
    var clean = (review && H.plan && H.proceedBtn.disabled && !H.busy) || (done && !H.failed) || (!review && !done && !H.busy && !historySelected(H));
    H.closeBtn.className = H.closeBtn.className.replace(/\bbtn-(secondary|success)\b/, clean ? 'btn-success' : 'btn-secondary');
  }

  // The settings first: opened from a page that drew nothing of Core's, none are read yet, and the
  // limits would be the defaults. A failed read leaves them so.
  // A held-back button's tooltip: why first, as the lead, then what the button does - a laid-out tooltip's own lead a heading under it
  // (as `markStale` lays a title under its reason). Words put in front of a laid-out text left it drawn plain, its marks showing.
  function heldTip(why, tip) { return '# ' + why + '\n\n' + (tipIsRich(tip) ? '#' + tip : tip); }
  function historyStats(H) {
    return loadSettings(false).then(null, function () {}).then(function () { return historyStatsNow(H); });
  }
  function historyStatsNow(H) {
    var limits = journalLimits(), st = window.navigator && window.navigator.storage;
    return Promise.all([
      journalStats(),
      st && typeof st.persisted === 'function' ? st.persisted().then(null, function () { return null; }) : Promise.resolve(null),
      st && typeof st.estimate === 'function' ? st.estimate().then(null, function () { return null; }) : Promise.resolve(null),
    ]).then(function (r) {
      var s = r[0], persisted = r[1], est = r[2], alerts = [];
      H.recorded = s.entries;
      historyFoot(H);
      var mb = function (b) { return (b / 1048576).toFixed(b < 10485760 ? 1 : 0) + ' MB'; };
      var days = s.oldest == null ? 0 : Math.floor((Date.now() - s.oldest) / DAY_MS);
      H.noteEl.textContent = plural(s.entries, 'change') + ' in ' + plural(s.runs, 'run') + ', ' +
        mb(s.bytes) + ' of ' + mb(limits.bytes) +
        (s.oldest == null ? '' : ', the oldest ' + plural(days, 'day') + ' old') + '; kept ' +
        (limits.days ? 'for ' + plural(limits.days, 'day') : 'for ever') + '. ' +
        (persisted === true ? 'The browser protects this storage.'
          : persisted === false ? 'The browser has not agreed to protect this storage, so it may clear it when the disk is nearly full.'
            : 'This browser cannot say whether it protects this storage.');
      if (s.bytes >= limits.bytes * 0.8) {
        alerts.push('The history is past 80% of its size limit, so the oldest runs are dropped next. ' +
          'Back Up and Export All keeps them in a file first.');
      }
      if (limits.days && s.oldest != null && days >= limits.days - 7) {
        alerts.push('The oldest runs are within a week of the ' + plural(limits.days, 'day') + ' limit. ' +
          'Back Up and Export All keeps them in a file first.');
      }
      if (est && est.quota && est.quota - est.usage < est.quota * 0.1) {
        alerts.push('This browser is short of space for Stash\'s site, which is when it starts clearing ' +
          'sites\' storage. Back Up and Export All keeps the history in a file.');
      }
      H.alertEl.textContent = alerts.join(' ');
      historyShow(H.alertEl, alerts.length > 0);
    }, function (e) {
      H.noteEl.textContent = 'The history cannot be read in this browser: ' + (e && e.message ? e.message : e);
    });
  }

  // The runs that pass the filter, newest first, a page of them.
  // `quiet`: a draw no press asked for - after an action's own message, or for a change heard from the history - leaves that message.
  function historyDraw(H, keepOpen, quiet) {
    var token = ++H.drawing;
    if (!keepOpen) H.open = {};
    return journalRuns().then(function (runs) {
      var cheap = runs.filter(function (r) {
        return (!H.source || r.source === H.source) && (!H.from || r.at >= H.from) && (!H.to || r.at < H.to);
      });
      var deep = historyNarrow(H), kept = [], i = 0;
      function more() {
        if (token !== H.drawing) return null;
        while (i < cheap.length && kept.length <= H.shown) {
          var r = cheap[i++];
          if (!deep) { kept.push(r); continue; }
          if (H.find && !H.type && !(H.scope && !H.wide) && (String(r.label).toLowerCase().indexOf(H.find) !== -1 ||
              String(r.plugin || '').toLowerCase().indexOf(H.find) !== -1)) { kept.push(r); continue; }
          return historyEntriesOf(H, r.id).then(function (es) { return historyFilter(H, es); }).then(function (run) {
            return function (es) {
              if (es.length) kept.push(run);
              return more();
            };
          }(r));
        }
        return null;
      }
      return Promise.resolve(more()).then(function () {
        if (token !== H.drawing) return;
        historyRender(H, kept.slice(0, H.shown), cheap.length, kept.length > H.shown || i < cheap.length, keepOpen, quiet);
      });
    }, function (e) {
      H.progressEl.textContent = 'The history cannot be read: ' + (e && e.message ? e.message : e);
    });
  }

  function historyEntriesOf(H, runId) {
    if (hasOwn(H.entries, runId)) return Promise.resolve(H.entries[runId]);
    return journalEntries(runId).then(function (es) {
      H.entries[runId] = es;
      es.forEach(function (e) { H.byId[e.id] = e; });
      return es;
    });
  }

  // `keep`: where the list was scrolled stays - Show More, a run opened or ticked - once the open runs
  // have their changes drawn again; a new filter starts at the top.
  function historyRender(H, runs, total, more, keep, quiet) {
    var list = H.listEl, top = keep ? list.scrollTop : 0, waits = [];
    // A run recorded after the list was first drawn: recorded while it is open - flashed.
    if (!H.drawnAt) H.drawnAt = Date.now();
    H.shownRuns = runs.map(function (r) { return r.id; });
    while (list.firstChild) list.removeChild(list.firstChild);
    if (!runs.length) list.appendChild(el('div', 'gttxcore-line', total ? 'Nothing matches the filter.' : 'Nothing is recorded yet.'));
    runs.forEach(function (r) {
      var block = el('div', 'gttxcore-hrun');
      var row = el('div', 'gttxcore-hhead');
      // Its own kind for Shift-click ranges: runs with runs, changes with changes.
      // A run and its changes tick like a tree: the run ticks every change, a change taken
      // out of a ticked run leaves the rest ticked, every change ticked is the run ticked,
      // and some of them is a run partly ticked. Changes are keyed `<run>:<n>`, so a closed
      // run knows its own. Updated in place, never redrawn, so a Shift-click range keeps
      // the box it started from.
      var box = el('input', 'gttxcore-hbox gttxcore-hrunbox');
      box.type = 'checkbox';
      box.title = '# Tick every change of this run\nFor **Undo Selected...**, **Replay Selected...**, **Export Selected** and **Delete Selected...**.';
      var ebs = [];
      var mine = function () {
        return Object.keys(H.selEntries).filter(function (k) { return k.indexOf(r.id + ':') === 0; });
      };
      var runState = function () {
        box.checked = !!H.selRuns[r.id];
        box.indeterminate = !box.checked && mine().length > 0;
      };
      runState();
      box.addEventListener('change', function () {
        if (box.checked) H.selRuns[r.id] = true; else delete H.selRuns[r.id];
        mine().forEach(function (k) { delete H.selEntries[k]; });
        ebs.forEach(function (b) { b.checked = box.checked; });
        runState();
        historyFoot(H);
      });
      var toggle = el('span', 'gttxcore-htoggle gttx-fold');
      toggle.appendChild(el('span', 'gttx-twisty', H.open[r.id] ? '▾' : '▸'));
      toggle.appendChild(document.createTextNode(' ' + historyWhen(r.at) +
        ' · ' + historyWho(r) + ' · ' + (r.label || 'a write') + ' · ' + plural(r.count, 'change') +
        (r.imported ? ' · imported' : '') + (r.note ? ' · ' + r.note : '')));
      foldable(toggle, !!H.open[r.id], H.open[r.id] ? 'Fold this run\'s changes away.' : 'Show the changes this run made.');
      (H.toggles = H.toggles || {})[r.id] = toggle;
      toggle.addEventListener('click', function () {
        if (H.open[r.id]) delete H.open[r.id]; else H.open[r.id] = true;
        historyDraw(H, true).then(function () { if (H.toggles[r.id]) H.toggles[r.id].focus({ preventScroll: true }); }, function () {});
      });
      var back = el('a', 'gttxcore-hbackto', 'back to here');
      back.href = '#';
      back.title = '# Tick this run and every newer one, whatever the filter shows\nSo **Undo Selected...** ' +
        'takes the history back to before this run.';
      back.addEventListener('click', function (ev) {
        ev.preventDefault();
        journalRuns().then(function (all) {
          H.selRuns = {};
          H.selEntries = {};
          for (var k = 0; k < all.length; k++) {
            H.selRuns[all[k].id] = true;
            if (all[k].id === r.id) break;
          }
          historyDraw(H, true);
        });
      });
      row.appendChild(box);
      row.appendChild(toggle);
      row.appendChild(historySize(r.bytes, journalLimits().bytes));
      row.appendChild(back);
      block.appendChild(row);
      if (H.open[r.id]) {
        var inner = el('div', 'gttxcore-hentries', 'Reading…');
        block.appendChild(inner);
        waits.push(historyEntriesOf(H, r.id).then(function (es) {
          return historyNarrow(H) ? historyFilter(H, es) : es;
        }).then(function (es) {
          inner.textContent = '';
          es.forEach(function (e) {
            var line = el('div', 'gttxcore-hentry' + (e.undone ? ' gttxcore-hundone' : ''));
            var eb = el('input', 'gttxcore-hbox gttxcore-hentrybox');
            eb.type = 'checkbox';
            eb.checked = !!H.selEntries[e.id] || !!H.selRuns[r.id];
            ebs.push(eb);
            eb.addEventListener('change', function () {
              if (H.selRuns[r.id]) {
                delete H.selRuns[r.id];
                es.forEach(function (x) { if (x.id !== e.id) H.selEntries[x.id] = true; });
              } else if (eb.checked) H.selEntries[e.id] = true;
              else delete H.selEntries[e.id];
              if (es.every(function (x) { return H.selEntries[x.id]; })) {
                es.forEach(function (x) { delete H.selEntries[x.id]; });
                H.selRuns[r.id] = true;
              }
              runState();
              historyFoot(H);
            });
            line.appendChild(eb);
            line.appendChild(historyEntity(e));
            line.appendChild(el('span', null, ' - '));
            line.appendChild(historyChangeNode(e));
            if (e.undone) line.appendChild(el('span', null, ' (undone)'));
            else if (e.replayed) line.appendChild(el('span', null, ' (replayed)'));
            line.appendChild(historySize(e.bytes, journalLimits().bytes));
            inner.appendChild(line);
          });
        }));
      }
      list.appendChild(block);
      // Once a run: every redraw - typing in the filter, Show More, an undo - builds the blocks anew.
      H.flashed = H.flashed || {};
      if (r.at > H.drawnAt && !H.flashed[r.id]) { H.flashed[r.id] = true; updated(block); }
    });
    if (more) {
      var next = button('Show More', 'gttxcore-hmore');
      next.title = '# List the next ' + HISTORY_PAGE + ' runs\nOlder ones; nothing is read again.';
      next.addEventListener('click', function () { H.shown += HISTORY_PAGE; historyDraw(H, true); });
      list.appendChild(next);
    }
    list.scrollTop = top;
    Promise.all(waits).then(function () { list.scrollTop = top; });
    if (quiet && H.said) { historyFoot(H); return; }
    H.said = false;
    H.progressEl.textContent = (H.find || H.type || H.source || H.from || H.to
      ? 'Showing ' + plural(runs.length, 'run') + ' that match' + (more ? ', and there are more' : '') + '.'
      : 'Showing ' + runs.length + ' of ' + plural(total, 'run') + '.') +
      (historySelected(H) ? ' ' + historySelected(H) + ' ticked.' : '');
    historyFoot(H);
  }

  function historyLine(H, kind, e, reason) {
    var line = el('div', 'gttxcore-line gttxcore-h' + kind);
    line.appendChild(el('span', null, '[' + kind + '] '));
    line.appendChild(historyEntity(e));
    line.appendChild(el('span', null, ' - '));
    line.appendChild(historyChangeNode(historyInverse(e)));
    if (reason) line.appendChild(el('span', null, ' - ' + reason));
    H.listEl.appendChild(line);
  }

  // Everything ticked, read and checked against what the library holds now.
  // `replay`: the ticked changes planned to be written again (`journalReplayPlan`), not undone.
  function historyReview(H, replay) {
    if (H.busy || !historySelected(H)) return;
    historyBusy(H, true);
    H.replay = !!replay;
    H.progressEl.textContent = replay ? 'Checking what can be replayed…' : 'Checking what can still be undone…';
    Promise.all(Object.keys(H.selRuns).map(function (id) { return historyEntriesOf(H, id); })).then(function (lists) {
      var seen = {}, entries = [];
      lists.forEach(function (es) { es.forEach(function (e) { if (!seen[e.id]) { seen[e.id] = 1; entries.push(e); } }); });
      Object.keys(H.selEntries).forEach(function (id) {
        if (!seen[id] && H.byId[id]) { seen[id] = 1; entries.push(H.byId[id]); }
      });
      // The setting read fresh, not from the copy this page loaded with: it is changed on
      // Stash's settings page, which nothing here hears, often just before an undo.
      var fresh = loadSettings(true).then(null, function () { return settings(); });
      return Promise.all([replay ? journalReplayPlan(entries) : journalPlan(entries), fresh]);
    }).then(function (both) {
      var plan = both[0];
      H.plan = plan;
      H.mode = 'review';
      H.popBox.checked = !replay && truthy((both[1] || settings()).c8JournalUndoTakesOut);
      var list = H.listEl;
      while (list.firstChild) list.removeChild(list.firstChild);
      var ok = 0;
      plan.items.forEach(function (i) {
        if (i.status === 'ok') ok++;
        historyLine(H, i.status === 'ok' ? 'PLAN' : 'SKIP', i.entry, i.reason);
      });
      var gone = (plan.cancelled || []).length;
      var held = plan.items.filter(function (i) { return i.status === 'applied'; }).length;
      H.progressEl.textContent = plural(ok, 'change') + (replay ? ' can be replayed' : ' can be undone') +
        (held ? ', ' + plural(held, 'change') + ' already applied' : '') +
        (plan.items.length - gone - held > ok ? ', and ' + plural(plan.items.length - gone - held - ok, 'change') + ' will be skipped' : '') +
        (gone ? '; ' + plural(gone, 'change') + ' cancel out, ' + (replay ? 'made and undone' : 'undone and undone again') + ' in what is ticked' : '') +
        '. Nothing has been written.';
    }, function (e) {
      H.progressEl.textContent = 'The check failed: ' + (e && e.message ? e.message : e);
    }).then(function () { historyBusy(H, false); });
  }

  // Redo's review: the shelf's undo planned like any other, every line checked against the library now.
  function historyRedoReview(H) {
    if (H.busy) return;
    historyBusy(H, true);
    H.progressEl.textContent = 'Checking what can still be redone…';
    journalRedoPlan().then(function (r) {
      if (!r) { H.progressEl.textContent = 'Nothing to redo: a change was recorded since the last undo that took its changes out.'; return; }
      H.plan = r.plan;
      H.redoShelf = r.shelf;
      H.mode = 'review';
      var list = H.listEl, ok = 0;
      while (list.firstChild) list.removeChild(list.firstChild);
      r.plan.items.forEach(function (i) {
        if (i.status === 'ok') ok++;
        historyLine(H, i.status === 'ok' ? 'PLAN' : 'SKIP', i.entry, i.reason);
      });
      H.progressEl.textContent = plural(ok, 'change') + ' can be redone' +
        (r.plan.items.length > ok ? ', and ' + plural(r.plan.items.length - ok, 'change') + ' will be skipped' : '') +
        '. Nothing has been written.';
    }, function (e) {
      H.progressEl.textContent = 'The check failed: ' + (e && e.message ? e.message : e);
    }).then(function () { historyBusy(H, false); });
  }

  function historyProceed(H) {
    if (H.busy || !H.plan || H.proceedBtn.disabled) return;
    H.mode = 'writing';
    historyBusy(H, true);
    var redo = H.redoShelf || null, list = H.listEl, replay = !!H.replay, pop = redo ? true : !replay && !!H.popBox.checked;
    while (list.firstChild) list.removeChild(list.firstChild);
    journalUndo(H.plan, function (kind, text, w) {
      if (replay && kind === 'UNDO') kind = 'REPLAY';
      var line = el('div', 'gttxcore-line gttxcore-h' + kind);
      line.appendChild(el('span', null, '[' + kind + '] '));
      if (w) line.appendChild(historyEntity({ type: w.type, eid: w.id, name: w.name }));
      line.appendChild(el('span', null, (w ? ' - ' : '') + text));
      // What was put back, field by field, the way the review said it would be.
      if ((kind === 'UNDO' || kind === 'REPLAY') && !w.destroy && !w.move) {
        (w.entries || []).forEach(function (e) {
          line.appendChild(el('span', null, '; '));
          line.appendChild(historyChangeNode(historyInverse(e)));
        });
      }
      list.appendChild(line);
      // The newest line in view, as the run goes (the user, 2026-10-19).
      if (typeof list.scrollHeight === 'number') list.scrollTop = list.scrollHeight;
    }, { pop: pop, redo: redo, replay: replay }).then(function (res) {
      H.failed = res.failed;
      if (res.written) H.wrote = true;
      H.progressEl.textContent = (redo ? 'Redone: ' : replay ? 'Replayed: ' : 'Undone: ') + plural(res.written, 'entity', 'entities') + ' written' +
        (res.failed ? ', ' + plural(res.failed, 'failure') : '') + '. ' + (redo
        ? plural(res.redone || 0, 'change') + ' back in the history.'
        : pop ? plural(res.popped, 'change') + ' taken out of the history; what was skipped or failed is still there. ' +
          (res.shelved ? 'Redo... puts it back until the next change is recorded.'
            : res.shelved === false ? 'It is too large to keep for Redo, past ' + Math.round(SHELF_MAX / 1048576) + ' MB.' : '')
        : res.run ? (replay ? 'The replay is in the history, where Undo Selected... takes it back.' : 'The undo is in the history, where it can be undone in turn.')
          : res.tooLarge ? 'The ' + (replay ? 'replay' : 'undo') + ' itself is not in the history: it is more than half its size limit, so it cannot be undone in turn.'
            : '');
    }, function (e) {
      H.failed = 1;
      H.wrote = true;   // it may have written before it failed
      H.progressEl.textContent = 'The ' + (replay ? 'replay' : 'undo') + ' failed: ' + (e && e.message ? e.message : e);
    }).then(function () {
      H.plan = null;
      H.redoShelf = null;
      H.replay = false;
      H.selRuns = {};
      H.selEntries = {};
      H.entries = {};
      H.popBox.checked = false;
      H.mode = 'done';
      historyBusy(H, false);
      historyStats(H);
    });
  }

  function historyClose(H) {
    if (H.busy && H.mode === 'writing') return;
    unwireEscape(H);
    try { if (H.channel) H.channel.close(); } catch (e) { /* gone with the page */ }
    if (H.backdrop.parentNode) H.backdrop.parentNode.removeChild(H.backdrop);
    _history = null;
    if (H.wrote) refreshPage();
  }

  // What Stash's page shows, asked again: every query it has on screen, refetched through
  // Apollo, so an undo - which can touch entities no notice names, the scenes a restored
  // tag goes back on - is on the page behind the dialog once it closes. Apollo 3.4 names
  // it `refetchQueries`; an older one, `reFetchObservableQueries`. Without Apollo the page
  // stays as it is until the next navigation.
  function refreshPage() {
    var client = window.__APOLLO_CLIENT__;
    try {
      var p = client && typeof client.refetchQueries === 'function' ? client.refetchQueries({ include: 'active' })
        : client && typeof client.reFetchObservableQueries === 'function' ? client.reFetchObservableQueries() : null;
      // A refetch that fails - Stash gone meanwhile - leaves the page as it was, said nowhere.
      if (p && typeof p.then === 'function') p.then(null, function () {});
    } catch (e) {
      console.error('[gttxcore] refreshing the page after an undo:', e);
    }
  }

  // ── Undo History: where it opens from ─────────────────────────────────────
  //
  // Settings - Tasks lists it, since the yml declares it; a capture-phase listener takes
  // the click before Stash would queue a job, and only when the button sits under our own
  // heading. The top bar gets a button of its own beside Stash's Settings and Help, so the
  // history is one click from any page.
  function ownHistoryTask(btn) {
    if (String(btn.textContent || '').trim() !== HISTORY_TASK) return false;
    for (var node = btn, d = 0; node && d < 8; d++, node = node.parentElement) {
      var h3 = node.querySelector ? node.querySelector('h3') : null;
      if (h3 && headingIsOurs(h3.textContent)) return true;
      if (hasClass(node, 'setting-group')) return false;
    }
    return false;
  }

  function historyTaskTick() {
    var nodes = document.querySelectorAll ? document.querySelectorAll('button') : [];
    for (var i = 0; i < nodes.length; i++) {
      var b = nodes[i];
      if (ownHistoryTask(b) && !hasClass(b, 'btn-warning')) {
        b.className = String(b.className || '').replace(/\bbtn-(primary|secondary|info)\b/, '') + ' btn-warning';
      }
    }
  }

  var HISTORY_NAV_ID = 'gttxcore-undo-nav';
  // The ↶ in the top bar, flashed when a change is recorded: there is something new to undo.
  function navFlash() { updated(document.getElementById ? document.getElementById(HISTORY_NAV_ID) : null); }
  function historyNavTick() {
    var bar = document.querySelector ? document.querySelector('.navbar-buttons') : null;
    if (!bar) return;
    var btn = document.getElementById(HISTORY_NAV_ID);
    if (btn && btn.parentNode === bar) return;
    if (!btn) {
      injectStyle();     // its size and its ink; nothing else of ours may be on this page
      btn = el('button', 'btn btn-primary minimal nav-utility gttxcore-navbtn', '↶');
      btn.id = HISTORY_NAV_ID;
      btn.type = 'button';
      btn.title = '# Undo History\n' +
        'What the ᝯㄝₓ plugins wrote and what you saved in Stash\'s pages in this browser, to undo any of it.\n\n' +
        'On a scene\'s, tag\'s or other entity\'s page, narrowed to it, **Show Everything** a click away.\n' +
        '---\n' +
        'Not everything can be undone - the dialog links to what it cannot undo.';
      btn.setAttribute('aria-label', 'Undo History');
      // On an entity's page, narrowed to that entity; anywhere else, the whole history.
      btn.addEventListener('click', function () { openHistory(historyScopeHere()); });
    }
    // Before Stash's Settings link, else before the menu toggle, else at the end. The link
    // is found by reading each anchor's `href`, an exact value rather than a selector.
    var anchor = null, links = bar.querySelectorAll ? bar.querySelectorAll('a') : [];
    for (var i = 0; i < links.length && !anchor; i++) {
      if (String(links[i].getAttribute('href') || '') === '/settings') anchor = links[i];
    }
    while (anchor && anchor.parentNode && anchor.parentNode !== bar) anchor = anchor.parentNode;
    if (!anchor || anchor.parentNode !== bar) anchor = bar.querySelector('.nav-menu-toggle');
    if (anchor && anchor.parentNode === bar) bar.insertBefore(btn, anchor);
    else bar.appendChild(btn);
  }

  if (document.addEventListener) {
    document.addEventListener('click', function (event) {
      var t = event.target;
      var btn = t && t.closest ? t.closest('button') : null;
      if (!btn || !ownHistoryTask(btn)) return;
      if (event.preventDefault) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
      openHistory();
    }, true);
  }

  // ── Shift-click ranges in every ᝯㄝₓ dialog ───────────────────────────────
  //
  // A click on a checkbox is the anchor; a Shift-click sets every box between the anchor
  // and it to the state it just took. One listener for all the plugins' dialogs: a dialog
  // here is a `<prefix>-modal` inside a `<prefix>-backdrop` (Stash's own Bootstrap modals
  // sit in `.modal`, so they are never touched). Only boxes of the clicked box's own class
  // count - a box with none, its label's (`rangeKey`) - so a footer switch never joins a
  // range of lines, nor one column of boxes the next; disabled boxes and boxes under
  // a hidden section are skipped. A class's first word is its group (a line's several actions,
  // `sbs-recordbox sbs-a-validate-url`): the anchor is the last box of the clicked box's own
  // class, else the last of its group, so a click on another action never breaks a range, and
  // one begun on another still has an end (the user, 2026-11-01). Each box moves by a real `click()`, so whatever the
  // plugin listens for - `click` or `change` - sees it exactly as a click of its own.
  function rangeModal(node) {
    for (var n = node; n && n.parentNode; n = n.parentNode) {
      var own = /(^|\s)[a-z0-9]+-modal(\s|$)/.test(String(n.className || ''));
      if (own && /(^|\s)[a-z0-9]+-backdrop(\s|$)/.test(String(n.parentNode.className || ''))) return n;
    }
    return null;
  }
  function rangeHidden(box, modal) {
    for (var n = box; n && n !== modal; n = n.parentNode) {
      if (/(^|\s)([a-z0-9]+-)?hidden(\s|$)/.test(String(n.className || '')) || (n.style && n.style.display === 'none')) return true;
    }
    return false;
  }
  // A labeled box by its label's first class: a filter strip's labels each add a class of their own after it.
  function rangeKey(box) {
    return box.className || (box.parentNode && box.parentNode.tagName === 'LABEL' ? 'label:' + String(box.parentNode.className || '').split(' ')[0] : '');
  }
  var _ranging = false;
  // True while a range clicks its boxes: a handler whose work grows with the list does it once, after the range (a tab stood
  // still for most of a minute over a range of four thousand lines, each click redrawing a footer that reads every line).
  function ranging() { return _ranging; }
  function rangeClick(event) {
    var box = event.target;
    if (_ranging || !box || box.tagName !== 'INPUT' || box.type !== 'checkbox') return;
    var modal = rangeModal(box);
    if (!modal) return;
    var key = rangeKey(box), group = key.split(' ')[0], marks = modal._gttxAnchors = modal._gttxAnchors || {};
    var anchor = marks[key] || marks[' ' + group];
    marks[key] = marks[' ' + group] = box;
    if (!event.shiftKey || !anchor || anchor === box || rangeModal(anchor) !== modal) return;
    var all = modal.querySelectorAll('input'), boxes = [];
    for (var i = 0; i < all.length; i++) {
      if (all[i].type === 'checkbox' && rangeKey(all[i]).split(' ')[0] === group) boxes.push(all[i]);
    }
    var a = boxes.indexOf(anchor), b = boxes.indexOf(box);
    if (a < 0 || b < 0) return;
    var to = box.checked;
    _ranging = true;
    try {
      for (var j = Math.min(a, b); j <= Math.max(a, b); j++) {
        var x = boxes[j];
        if (x !== box && rangeKey(x) === key && !x.disabled && x.checked !== to && !rangeHidden(x, modal)) x.click();
      }
    } finally { _ranging = false; }
  }
  // A line whose words tick its box: a click on them is one on the box - `flip` is the plugin's own toggle - and a
  // Shift-click there is a range from the last box clicked, as one on the box is. The empty width beside the words, a link,
  // a button or a field is no click on the line (the user, 2026-11-04: "On the words only"; 2026-11-12: ranges there too).
  function inTickLine(node) {
    for (var n = node; n && n.className != null; n = n.parentNode) if (/(^|\s)gttx-tickline(\s|$)/.test(String(n.className))) return true;
    return false;
  }
  function tickLine(row, box, flip) {
    row.className += ' gttx-tickline';
    row.addEventListener('click', function (event) {
      var t = event && event.target;
      if (!t || t === row || box.disabled) return;
      for (var n = t; n && n !== row; n = n.parentNode) if (/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(String(n.tagName))) return;
      var was = box.checked;
      flip();
      if (box.checked !== was) rangeClick({ target: box, shiftKey: !!event.shiftKey });
    });
  }
  // ── A plan's lines with a box each ────────────────────────────────────────
  //
  // `tickList({ prefix, plan, size, key, fill, change })`: every entry of `plan` gives `size(entry)` lines, and each line a box,
  // ticked until unticked - a plan reviewed is a plan meant (the user, 2026-11-12: "PTP2RE: Does not support ticking actions,
  // like most GTTx SP"). Drawn a page of Lines Drawn at Once at a time under a bar pinned above the lines, DSP's: Previous and
  // Next land on the new page's first line, Top and Bottom jump within it. A tick is kept by the line's `key(entry, j)`, drawn
  // or not, as a default and the keys that differ from it - so Select All and Unselect All (`set`) cost nothing on a plan of
  // six figures, and reach every line. `fill(node, entry, j)` draws the line's words; `change()` hears every tick. The box is
  // `<prefix>-tick` and the words tick it too (`tickLine`), so Core's Shift-click ranges reach both. `freeze` grays every box
  // while the plan is being written.
  function tickList(o) {
    var P = o.prefix, base = true, flip = {}, flips = 0, at = 0, frozen = false;
    var starts = [], total = 0;
    o.plan.forEach(function (entry) { starts.push(total); total += o.size(entry); });
    var listEl = el('div', P + '-ticklist gttx-ticklist');
    // Line i's entry, by halving over where each entry's lines start.
    function lineAt(i) {
      var lo = 0, hi = starts.length - 1;
      while (lo < hi) {
        var mid = (lo + hi + 1) >> 1;
        if (starts[mid] <= i) lo = mid; else hi = mid - 1;
      }
      return { entry: o.plan[lo], j: i - starts[lo] };
    }
    function ticked(key) { return base !== hasOwn(flip, key); }
    function put(key, on) {
      if (frozen) return;
      var differs = on !== base;
      if (differs && !hasOwn(flip, key)) { flip[key] = true; flips++; } else if (!differs && hasOwn(flip, key)) { delete flip[key]; flips--; }
      if (o.change) o.change();
    }
    function row(i) {
      var x = lineAt(i), key = o.key(x.entry, x.j);
      var node = el('div', P + '-line ' + P + '-tickrow'), box = el('input', P + '-tick');
      box.type = 'checkbox';
      box.checked = ticked(key);
      box.disabled = frozen;
      box.title = '# Ticked, **Apply N Changes** writes this line with the others ticked\nUnticked, it is left alone.';
      box.addEventListener('change', function () { put(key, !!box.checked); });
      node.appendChild(box);
      o.fill(node, x.entry, x.j);
      tickLine(node, box, function () { box.checked = !box.checked; put(key, box.checked); });
      return node;
    }
    function jump(top) {
      var to = top ? listEl.firstChild : listEl.lastChild;
      if (to && to.scrollIntoView) to.scrollIntoView({ block: top ? 'start' : 'end' });
    }
    function pager(size, end) {
      var bar = el('div', P + '-pager gttx-pager');
      bar.appendChild(el('span', null, 'Lines ' + (at + 1) + '-' + end + ' of ' + total + ' - Select All and Unselect All reach every one. '));
      var prev = button('Previous ' + size, P + '-prevpage'), next = button('Next ' + Math.min(size, total - end), P + '-nextpage');
      var top = button('\u2912 Top', P + '-toppage'), bottom = button('\u2913 Bottom', P + '-bottompage');
      prev.disabled = at === 0;
      next.disabled = end >= total;
      prev.title = 'Show the ' + size + ' lines before these.';
      next.title = 'Show the lines after these.';
      top.title = 'Scroll to the first line of this page.';
      bottom.title = 'Scroll to the last line of this page.';
      prev.addEventListener('click', function () { if (!prev.disabled) { at = Math.max(0, at - size); draw(); jump(true); } });
      next.addEventListener('click', function () { if (!next.disabled) { at += size; draw(); jump(true); } });
      top.addEventListener('click', function () { jump(true); });
      bottom.addEventListener('click', function () { jump(false); });
      [prev, next, top, bottom].forEach(function (b) { bar.appendChild(b); });
      return bar;
    }
    function draw() {
      if (!o) return;
      var size = linesDrawn();
      if (at >= total) at = Math.max(0, Math.floor((total - 1) / size) * size);
      var end = Math.min(total, at + size);
      listEl.textContent = '';
      if (total > size) listEl.appendChild(pager(size, end));
      for (var i = at; i < end; i++) listEl.appendChild(row(i));
    }
    draw();
    return {
      el: listEl,
      total: function () { return total; },
      count: function () { return base ? total - flips : flips; },
      ticked: function (entry, j) { return ticked(o.key(entry, j)); },
      tickedKey: ticked,
      set: function (on) { if (frozen) return; base = !!on; flip = {}; flips = 0; draw(); if (o.change) o.change(); },
      freeze: function (on) { frozen = !!on; draw(); },
      // A Rescan's list stays in the log as it stood, every box grayed, its pager gone and its plan let go - a library-wide
      // plan is not held twice. Its ticks stay readable (`tickedKey`): PTP2RE's plan again allows only what they ticked.
      retire: function () {
        frozen = true;
        Array.prototype.slice.call(listEl.childNodes).forEach(function (n) {
          if (/(^|\s)gttx-pager(\s|$)/.test(String(n.className || ''))) listEl.removeChild(n);
          else if (n.firstChild && n.firstChild.tagName === 'INPUT') n.firstChild.disabled = true;
        });
        o = null;
        starts = [];
      },
      draw: draw,
    };
  }

  if (document.addEventListener) {
    document.addEventListener('click', rangeClick);
    // Shift held on a box or its label would otherwise highlight the text between the two.
    document.addEventListener('mousedown', function (event) {
      if (!event.shiftKey || !event.target || !rangeModal(event.target)) return;
      var t = event.target;
      var onBox = (t.tagName === 'INPUT' && t.type === 'checkbox') ||
        (t.closest && t.closest('label') && t.closest('label').querySelector('input[type="checkbox"]')) || inTickLine(t);
      if (onBox && event.preventDefault) event.preventDefault();
    });
  }

  // ── The settings page ─────────────────────────────────────────────────────
  //
  // The same treatment every ᝯㄝₓ plugin gives its own group - the description
  // split into a summary and a hover box, the group's own description behind
  // **Show more**, a labeled README link, and the red banner when the script
  // running here is not the one installed.
  var CORE_TASKS = ['Undo History...'];
  var CORE_PAGE = settingsPage({
    id: PLUGIN_ID, name: PLUGIN_NAME, shortName: PLUGIN_SHORT_NAME, version: PLUGIN_VERSION,
    prefix: 'gttxcore', keys: Object.keys(DEFAULTS), tasks: CORE_TASKS,
    readmeUrl: README_URL, readmeLabel: 'GTTx-Core/README.md', injectStyle: injectStyle,
  });


  function headingIsOurs(text) {
    var t = String(text == null ? '' : text).trim();
    if (t === PLUGIN_NAME) return true;
    t = t.replace(/\s*\([^()]*\)$/, '').replace(/\s+undefined$/, '').trim();
    return t === PLUGIN_NAME;
  }

  function hide(node) {
    if (node && node.style) node.style.display = 'none';
  }

  function foreignButton(node) {
    if (!node) return null;
    if (node.tagName === 'BUTTON') return node._nptOwn ? null : node;
    var kids = node.childNodes || [];
    for (var i = 0; i < kids.length; i++) {
      var found = foreignButton(kids[i]);
      if (found) return found;
    }
    return null;
  }

  var ROW_GAP = '.25rem';


  var SPACING_CLASS       = 'mx-1';


  function ensureRowSpacing(container) {
    if (!container) return;
    // A real element's `.style` is always a live CSSStyleDeclaration, never absent -
    // this guard only ever fires in the test harness, whose fake elements have no
    // `.style` until something sets one.
    if (!container.style) container.style = {};
    var cs = computedStyleOf(container);
    var display = (cs && cs.display) || '';
    var flexish = !display || display.indexOf('flex') !== -1 || display.indexOf('grid') !== -1;
    container._cpt2sBlockRow = !flexish;
    container.style.rowGap = flexish ? ROW_GAP : '';
  }

  function fillNeighbourGaps(container, button, m) {
    var step = Math.max(pxOf(m.left), pxOf(m.right));
    // Nothing on a side means our button is at that end of the row, where Stash's own
    // convention is the whole answer: `margin: 0 10px 0 0`, so no left margin to push it
    // off the edge its first button sits on, and a right margin to trail the last.
    return [
      'margin-left:' + sideMargin(neighbourGap(container, button, false), step, m.left) + 'px',
      'margin-right:' + sideMargin(neighbourGap(container, button, true), step, m.right) + 'px'
    ];
  }

  function nonZeroLength(value) {
    return !!value && value !== 'normal' && parseFloat(value) > 0;
  }

  function stashButtonMargins(container) {
    var kids = container.childNodes || [];
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      if (k._coopOwner || !hasClass(k, 'btn')) continue;
      var cs = computedStyleOf(k);
      if (!cs) return null;
      if (nonZeroLength(cs.marginLeft) || nonZeroLength(cs.marginRight)) {
        return { left: cs.marginLeft || '0px', right: cs.marginRight || '0px' };
      }
    }
    return null;
  }

  function pxOf(value) {
    var n = parseFloat(value);
    return n > 0 ? n : 0;
  }

  function sideMargin(info, step, own) {
    if (!info) return pxOf(own);
    if (info.gap === null) return 0;
    return Math.max(0, step - info.gap);
  }

  function neighbourGap(container, button, forward) {
    var kids = container.childNodes || [], idx = -1, i;
    for (i = 0; i < kids.length; i++) { if (kids[i] === button) { idx = i; break; } }
    if (idx === -1) return null;
    var near = forward ? 'marginLeft' : 'marginRight';
    var far = forward ? 'marginRight' : 'marginLeft';
    var dir = forward ? 1 : -1;
    var total = 0, seen = false;
    for (i = idx + dir; i >= 0 && i < kids.length; i += dir) {
      var k = kids[i];
      if (!k || !k.tagName) continue;
      seen = true;
      var cs = computedStyleOf(k);
      total += pxOf(cs && cs[near]);
      var action = borderingAction(k, !forward);
      if (action) {
        // A wrapper with a margin *and* an inset button is rare, but summing the two is
        // closer to the truth than picking one, and both are usually zero.
        if (action !== k) total += pxOf((computedStyleOf(action) || {})[near]);
        return { gap: total };
      }
      total += pxOf(cs && cs[far]);
    }
    return seen ? { gap: null } : null;
  }


  function borderingAction(node, fromEnd) {
    if (!node) return null;
    if (hasClass(node, 'btn')) return node;
    var kids = node.childNodes || [];
    for (var i = 0; i < kids.length; i++) {
      var k = kids[fromEnd ? kids.length - 1 - i : i];
      if (!k || !k.tagName) continue;
      var found = borderingAction(k, fromEnd);
      if (found) return found;
    }
    return null;
  }

  // ── Styles ────────────────────────────────────────────────────────────────
  //
  // A breathing ring: white, a green one fading in and out over it about once a second. Only the green ring's opacity moves, on a
  // `::after` of its own, which the compositor runs with no repaint; an animated box-shadow repainted the dialog each frame - 1.9 s
  // of every 3 on the main thread under Stash-Box Sync's 200,000-line Compare (the user, 2026-11-13: "SBS - Compare feels noticeably
  // more slugguish to react and Apply"). `inset`: the element's border widths, negated, so the green ring covers the white one.
  function breatheCss(sel, inset) {
    return sel + '{position:relative;box-shadow:0 0 0 2px var(--gttx-fg,#f5f8fa);}' + sel + '::after{content:"";position:absolute;inset:' + (inset || '0') +
      ';border-radius:inherit;box-shadow:0 0 0 3px #28a745;pointer-events:none;animation:gttx-breathe 1s ease-in-out infinite;}';
  }
  // The unprefixed `gttx-` rules - the hover card's box and the custom-field mark - are
  // this plugin's now, since the code that draws them is. Every caller still carries its
  // own copy of them for the moment; they are identical, so a duplicate rule costs
  // nothing, and removing them is a separate edit to the callers' pinned stylesheets.
  var CSS =
    '@font-face{font-family:"GTTx Brand";font-display:block;unicode-range:U+176F;' +
    'src:url(data:font/woff2;base64,' + BRAND_FONT.ta + ') format("woff2");}' +
    '@font-face{font-family:"GTTx Brand";font-display:block;unicode-range:U+311D;' +
    'src:url(data:font/woff2;base64,' + BRAND_FONT.e + ') format("woff2");}' +
    '@font-face{font-family:"GTTx Brand";font-display:block;unicode-range:U+2093;' +
    'src:url(data:font/woff2;base64,' + BRAND_FONT.x + ') format("woff2");}' +
    SYMBOL_FACES + FLAG_FACE +
    '.gttx-suggest{position:fixed;z-index:1800;max-height:16rem;overflow-y:auto;max-width:min(36rem,90vw);' +
    'background:var(--gttx-bg,#202b33);color:var(--gttx-fg2,#d6dee4);border:1px solid var(--gttx-border-strong,#425a6b);' +
    'border-radius:3px;box-shadow:0 2px 10px rgba(0,0,0,.55);font-size:var(--gttx-fs-strong,.85rem);text-align:left;}' +
    '.gttx-suggest-row{display:flex;gap:.5rem;justify-content:space-between;padding:.2rem .5rem;cursor:pointer;white-space:nowrap;}' +
    '.gttx-suggest-row:hover,.gttx-suggest-on{background:var(--gttx-border-strong,#425a6b);}' +
    '.gttx-suggest-note{color:var(--gttx-muted,#a7b6c2);}' +
    '.gttx-suggest-val .gttx-tagglyph,.gttx-suggest-val .gttx-cftip{margin:0 .35em 0 0;}' +
    '.gttx-nativemark{display:inline-flex;align-items:center;gap:.35rem;width:3.5rem;margin-left:.5rem;vertical-align:middle;}' +
    // Above Stash's own entity card (`.hover-popover-content`, z-index 2000), which a ringed pill opens on the same hover (the user,
    // 2026-11-13: "Its tooltip on scenes is sometimes overlapped by the entity toolcard").
    '.gttx-tipbox{display:none;position:fixed;left:0;top:0;z-index:2010;' +
    'width:20rem;max-width:90vw;padding:.5rem .65rem;background:var(--gttx-bg,#202b33);color:var(--gttx-fg2,#d6dee4);' +
    'border:1px solid var(--gttx-border-strong,#425a6b);border-radius:3px;font-size:var(--gttx-fs-body,.8rem);line-height:1.45;' +
    'white-space:pre-wrap;pointer-events:none;text-align:left;font-family:inherit;' +
    'box-shadow:0 2px 10px rgba(0,0,0,.55);}' +
    '.gttx-tipbox.gttx-tip-open{display:block;}' +
    '.gttx-tipbox.gttx-tip-large{width:30rem;font-size:var(--gttx-fs-title,1.1rem);line-height:1.5;padding:.7rem .9rem;}' +
    '.gttx-gloss{text-decoration:underline dotted;text-underline-offset:2px;cursor:help;}' +
    '.gttx-tipbox img,.gttx-tipbox video{display:block;width:100%;max-height:14rem;object-fit:contain;' +
    'margin-bottom:.4rem;border-radius:3px;background:var(--gttx-sunken,#111a20);}' +
    // Five across the box: past the copies of the rule above that the siblings carry.
    // Five to a line, more on a second: five and their gaps are 18.4rem, a sixth would need 22; the rest is slack for rounding.
    '.gttx-tipcards{display:flex;flex-wrap:wrap;max-width:19rem;gap:.35rem;margin-top:.4rem;white-space:normal;}' +
    '.gttx-tipbox .gttx-tipcard{flex:0 0 3.4rem;width:3.4rem;font-size:var(--gttx-fs-small,.75rem);line-height:1.2;text-align:center;}' +
    '.gttx-tipbox .gttx-tipcard img{display:block;width:3.4rem;height:5rem;max-height:none;object-fit:cover;margin:0 0 .15rem;}' +
    '.gttx-tipcard div{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;}' +
    // Over the picture's top corners, positioned against the fixed box itself - the
    // .7rem/.85rem insets are the box's own padding plus a step inside the picture.
    '.gttx-tip-rating{position:absolute;top:.7rem;left:.85rem;background:#ffb648;' +
    'color:#1b2429;font-weight:600;font-size:var(--gttx-fs-small,.75rem);line-height:1.4;padding:0 .35rem;' +
    'border-radius:3px;}' +
    '.gttx-tip-organized{position:absolute;top:.7rem;right:.85rem;font-size:var(--gttx-fs-strong,.85rem);' +
    'line-height:1;filter:drop-shadow(0 1px 2px rgba(0,0,0,.8));}' +
    // stashapp/stash#7139. react-select v5 gives the input container
    // `grid-template-columns:0 min-content`, so the search input is as wide as what has
    // been typed - two pixels with nothing in it - and a right-click in the box lands on
    // the value container instead. `1fr` gives the input the rest of the row, so the
    // pointer is over an input and the browser offers its own Paste. The sizer
    // pseudo-element shares the column and is unharmed; a long entry now scrolls inside
    // the input rather than widening the row, which is the better of the two anyway.
    '.gttx-selectpaste .react-select__input-container{grid-template-columns:0 1fr;}' +
    // ⓕ, after a field's name wherever one is named: one small gap, monospace at one size
    // (`monospace` twice, or the browser shrinks a relative size set in monospace alone).
    '.gttx-cftip{margin-left:.2em;font-family:monospace,monospace;font-size:1.25em;line-height:1;' +
    'color:var(--gttx-highlight,#ffc107);cursor:help;}' +
    '.gttx-glyph{font-family:monospace,monospace;font-size:1.25em;line-height:1;}' +
    // Two letters in a circle (`circled`): ⓕ, ⓣ and ⓢ. In a glyph's or a custom-field mark's place, the text's own font, smaller.
    '.gttx-circled{display:inline-block;padding:0 .3em;border:1px solid currentColor;border-radius:999px;font-family:inherit;font-size:.78em;' +
    'font-weight:700;line-height:1.3;letter-spacing:.02em;vertical-align:.1em;}' +
    ':root .gttx-glyph.gttx-circled,:root .gttx-cftip.gttx-circled{font-family:inherit;font-size:.78em;line-height:1.3;}' +
    // A shown tooltip takes the pointer (`plainOut`, `tipClose`); its links underlined.
    '.gttx-tipbox.gttx-tip-live{pointer-events:auto;}' +
    '.gttx-tipbox a.gttx-tr-link{text-decoration:underline;}' +
    // 🗈 half as large again, as on the cards (`CARD_NOTE_MARK`); line-height 0 keeps its line the height of the others.
    '.gttx-glyph.gttx-glyph-note{font-size:1.875em;line-height:0;}' +
    '.TruncatedText-tooltip .tooltip-inner.gttx-json-tip{white-space:pre-wrap;text-align:left;overflow-wrap:anywhere;max-width:min(48rem,90vw);}' +
    '.custom-fields .detail-item-title.gttx-cf-owned,.custom-fields-row .custom-fields-field label.gttx-cf-owned{color:var(--gttx-highlight,#ffc107);}' +
    '.gttx-headcount{color:var(--gttx-highlight,#ffc107);}' +
    '.gttx-headglyph{color:var(--gttx-highlight,#ffc107);margin-right:.35em;}.gttx-headglyph svg{vertical-align:-.2em;}' +
    // 🗈 half as large again before a heading too, as on the cards (the user, 2026-12-05: "The Annotation glyph in front of Annotations (count) is too small").
    '.gttx-headglyph.gttx-headglyph-note{font-size:1.5em;line-height:0;vertical-align:-.1em;}' +
    // A button's caption in a sentence: an orange outline around the text alone - no fill, never a click.
    // On two lines where its place is narrower than it (Manual Buttons Settings' longest; the user, 2026-11-17: "Either use 2 lines").
    '.gttx-btnword{display:inline-block;max-width:100%;padding:0 .35em;margin:0 .1em;border:1px solid var(--gttx-highlight,#ffc107);border-radius:.25rem;' +
    'line-height:1.35;white-space:normal;overflow-wrap:anywhere;vertical-align:top;}' +
    // In the margin right of the box, its column's own (a Bootstrap column is positioned); under the box where the row ends with it.
    '.gttx-pending-note{position:absolute;left:100%;top:.45rem;margin-left:-.5rem;white-space:nowrap;font-size:var(--gttx-fs-small,.75rem);font-weight:600;' +
    'color:var(--gttx-highlight,#ffc107);cursor:help;}' +
    '.gttx-pending-note.gttx-pending-under{position:static;margin:.15rem 0 0;}' +
    '.input-group>.gttx-pending-note.gttx-pending-under{flex-basis:100%;}' +
    // Beside a line, clear of its erase button (the user, 2026-11-17: "Move it to the right. It's currently partially under the erase button").
    '.input-group>.gttx-pending-note:not(.gttx-pending-under){margin-left:.5rem;}' +
    // An update's flash (`updated`): a ring in the highlight, 2.5 s - on for 0.1 s, off for 0.1 s, on again and
    // fading out over 2.3 s (the user, 2026-10-18). A ring, not a background: it leaves the text and a button's own colors as they are.
    // Its brightness is `--gttx-flash` (`flashPlan`), 1 to .2.
    '.gttx-updated{animation:gttx-updated 2.5s linear;border-radius:3px;}' +
    '@keyframes gttx-updated{0%,3.9%{box-shadow:0 0 0 2px color-mix(in srgb,var(--gttx-highlight,#ffc107) calc(var(--gttx-flash,1) * 100%),transparent);}' +
    '4%,7.9%{box-shadow:0 0 0 2px transparent;}8%{box-shadow:0 0 0 2px color-mix(in srgb,var(--gttx-highlight,#ffc107) calc(var(--gttx-flash,1) * 100%),transparent);}' +
    '100%{box-shadow:0 0 0 2px transparent;}}' +
    // A summary: the words about a setting in the page's sans-serif, its values as the row has them.
    '.gttx-prose{font-family:var(--font-family-sans-serif,var(--bs-font-sans-serif,sans-serif));}' +
    // A listed setting: our names stand in for Stash's text of the value, each with
    // its mark close behind it.
    '.gttx-cflisted .value > span:not(.gttx-cftipped){display:none;}' +
    '.gttx-cftipbox{display:none;position:fixed;left:0;top:0;' +
    'z-index:1600;width:max-content;max-width:min(48rem,60vw);padding:.5rem .65rem;' +
    'background:var(--gttx-bg,#202b33);color:var(--gttx-fg2,#d6dee4);border:1px solid var(--gttx-border-strong,#425a6b);border-radius:3px;' +
    'font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;white-space:pre-wrap;pointer-events:none;' +
    'text-align:left;box-shadow:0 2px 10px rgba(0,0,0,.55);}' +
    '.gttx-cftipped.gttx-cftip-open .gttx-cftipbox{display:block;}' +

    // **The duration warning.** The Bad Result Text Color past five seconds, the Highlighted
    // Text Color past one - UI / UX Customizations' colors, so the bands follow what the user
    // picked there; the size and the capitals are what this adds. `inherit` on the family so it stays the card's own typeface.
    '.gttx-durwarn{font-family:inherit;text-transform:uppercase;letter-spacing:.02em;}' +
    '.gttx-durwarn-red{font-size:1.25em;font-weight:700;color:var(--gttx-bad,#ff7b72);}' +
    '.gttx-durwarn-orange{color:var(--gttx-highlight,#ffc107);font-weight:600;}' +

    // Layout edit mode. An outline rather than a border, so nothing moves when it comes
    // on, and the owner's id in a corner label drawn from the attribute itself. Magenta,
    // which nothing else draws in, so an outlined control is never taken for a plugin's own.
    '.gttx-layoutmark{outline:1px dashed #ff00ff !important;outline-offset:1px;' +
    'position:relative;}' +
    '.gttx-layoutmark::after{content:attr(data-gttx-owner);position:absolute;' +
    'left:0;bottom:100%;font-size:.6rem;line-height:1;padding:1px 3px;' +
    'background:#ff00ff;color:#0b1116;border-radius:2px;pointer-events:none;' +
    'white-space:nowrap;z-index:5;}' +

    // ── The shared chrome and the settings page ──────────────────────────
    //
    // **Taken from a sibling's stylesheet rather than written**, which is what these
    // rules were missing for one release: this plugin sat outside the comparison in
    // `.tests/style.test.js`, so hand-written approximations of them drifted with
    // nothing to notice - and **Show more** came out with the browser's default button
    // chrome, a white box, because the rule lacked `padding:0;border:0;background:none`.
    // It is in that comparison now, against its siblings.
    '.gttxcore-backdrop{position:fixed;inset:0;top:0;left:0;right:0;bottom:0;' +
    'background:rgba(0,0,0,.6);z-index:1600;display:flex;align-items:center;' +
    'justify-content:center;}' +
    '.gttxcore-modal{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);' +
    'border-radius:4px;width:min(100rem,94vw);max-height:88vh;display:flex;' +
    'flex-direction:column;}' +
    '.gttxcore-head{padding:.75rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);}' +
    // A settings dialog's `corner`: the picture, then the name under it; the head holding it grows to its height.
    '.gttxcore-head.gttxcore-hascorner{display:flow-root;}' +
    // The head's lines stop at the corner rather than run under it (the user, 2026-11-02).
    '.gttxcore-hascorner>div{display:flow-root;}' +
    '.gttxcore-corner{float:right;margin:0 0 .35rem .75rem;padding:.25rem .5rem;display:flex;align-items:center;gap:.5rem;}' +
    // The picture in the button's text color, its sea the button's own (the user, 2026-11-02: white land, no dark sea).
    '.gttxcore-corner img{display:block;height:3.6rem;width:auto;aspect-ratio:2/1;object-fit:contain;filter:brightness(0) invert(1);}' +
    // Its name before it, a word to a line.
    '.gttxcore-corner span{width:min-content;font-size:var(--gttx-fs-strong,.85rem);line-height:1.2;text-align:left;}' +
    '.gttxcore-title{font-size:var(--gttx-fs-title,1.1rem);font-weight:600;}' +
    '.gttxcore-warn{color:var(--gttx-highlight,#ffc107);margin-top:.35rem;}' +
    '.gttxcore-note{color:var(--gttx-muted,#a7b6c2);margin-top:.35rem;}' +
    '.gttxcore-legend{color:var(--gttx-dim,#a0b0bc);margin-top:.35rem;font-size:var(--gttx-fs-body,.8rem);}' +
    '.gttxcore-progress{padding:.5rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);' +
    'color:var(--gttx-muted,#a7b6c2);white-space:pre-wrap;}' +
    '.gttxcore-log{flex:1 1 auto;overflow:auto;padding:.5rem 1rem;' +
    'font-family:monospace;font-size:var(--gttx-fs-body,.8rem);line-height:1.35;min-height:14rem;}' +
    '.gttxcore-line{white-space:pre-wrap;word-break:break-word;}' +
    '.gttxcore-foot{padding:.75rem 1rem;border-top:1px solid var(--gttx-border,#394b59);display:flex;' +
    'gap:.5rem;flex-wrap:wrap;align-items:center;}' +
    '.gttxcore-hunselall{margin-left:auto;}' +
    '.gttxcore-resetall{margin-left:auto;}' +
    // **`!important`, because a hidden utility that loses a cascade is not one.** Every
    // one of these rules is a single class, so the last one written wins - and this one
    // is written before the strips and rows that set their own `display`. A `-hidden` on
    // one of those did nothing at all, which is how Find & Replace shipped a row that
    // stayed on screen with the checkbox that reveals it switched off.
    '.gttxcore-hidden{display:none !important;}' +
    '.gttxcore-busy{color:var(--gttx-highlight,#ffc107);}' +
    '.gttxcore-histbusy:not(.gttxcore-spinner){display:inline-block;min-width:1em;margin-right:.45em;}' +
    '.gttxcore-spinner{display:inline-block;width:.9em;height:.9em;margin-right:.45em;' +
    'vertical-align:-.1em;border:2px solid currentColor;border-right-color:transparent;' +
    'border-radius:50%;animation:gttxcore-turn .8s linear infinite;}' +
    '@keyframes gttxcore-turn{to{transform:rotate(360deg);}}' +
    '.gttxcore-spinner-back{animation-direction:reverse;}' +
    // The sample's ring at the real one's 0.8 s a turn: 3.75 turns in 3 s, still for 0.2 s, back, still again.
    '.gttxcore-spinner-both{animation:gttxcore-both 6.4s linear infinite;}' +
    '@keyframes gttxcore-both{0%{transform:rotate(0deg);}46.875%,50%{transform:rotate(1350deg);}' +
    '96.875%,100%{transform:rotate(0deg);}}' +
    '.gttxcore-demobusy:not(.gttxcore-spinner){display:inline-block;min-width:1em;margin-right:.45em;}' +
    // A dropdown whose options carry a mark (`choices`' third): the label left, the mark right, in
    // the box and in the list. Each `::picker`/`::checkmark` rule alone, so a browser that knows
    // neither drops just those and keeps its native dropdown, the mark after the label.
    '.gttxcore-richchoice{min-width:13em;}' +
    '.gttxcore-richchoice,.gttxcore-richchoice::picker(select){appearance:base-select;}' +
    '.gttxcore-richchoice::picker(select){background:var(--gttx-card,#30404d);color:var(--gttx-fg,#f5f8fa);' +
    'border:1px solid var(--gttx-border,#394b59);border-radius:3px;padding:2px 0;}' +
    '.gttxcore-richchoice option::checkmark{display:none;}' +
    '.gttxcore-richchoice option,.gttxcore-richchoice selectedcontent{display:flex;justify-content:space-between;' +
    'align-items:center;gap:1.5em;}' +
    '.gttxcore-richchoice option{padding:2px 8px;}' +
    '.gttxcore-richchoice option:hover,.gttxcore-richchoice option:focus{background:var(--gttx-border,#394b59);}' +
    '.gttxcore-richchoice button{display:flex;flex:1;}' +
    '.gttxcore-richchoice selectedcontent{flex:1;}' +
    '.gttxcore-busymark{letter-spacing:.15em;}' +
    '.gttxcore-spinner-still{animation:none;width:.8em;height:.8em;margin-right:0;}' +
    '.gttxcore-own-group .gttxcore-sub-heading{white-space:pre-wrap;}' +
    '.gttxcore-own-group .gttxcore-sub-heading .gttxcore-p{margin:0 0 .35em;}' +
    '.gttxcore-own-group .gttxcore-sub-heading .gttxcore-p:last-child{' +
    'margin-bottom:0;}' +
    '.gttxcore-desc-collapsed .gttxcore-p:not(:first-child){display:none;}' +
    '.gttx-terse .sub-heading{display:none;}' +
    '.gttxcore-desc-toggle{display:block;margin-top:.25rem;padding:0;border:0;' +
    'background:none;color:var(--gttx-accent,#7cc4ff);font-size:var(--gttx-fs-body,.8rem);cursor:pointer;' +
    'text-decoration:underline;}' +
    '.gttxcore-stale{margin:.5rem 0;padding:.6rem .75rem;' +
    'border-left:4px solid var(--gttx-error,#ff7373);background:rgba(255,115,115,.14);color:var(--gttx-error,#ff7373);' +
    'font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;font-weight:600;}' +
    '.gttxcore-tipped{position:relative;}' +
    '.gttxcore-tip{margin-left:.35rem;cursor:pointer;opacity:.65;font-style:normal;' +
    'font-size:1.05em;}' +
    '.gttxcore-tip:hover,.gttxcore-tip:focus{opacity:1;outline:none;}' +
    '.gttxcore-tipbox{display:none;position:absolute;left:0;' +
    'bottom:calc(100% + .35rem);z-index:1500;width:max-content;max-width:100%;' +
    'padding:.5rem .65rem;background:var(--gttx-bg,#202b33);color:var(--gttx-fg2,#d6dee4);border:1px solid var(--gttx-border-strong,#425a6b);' +
    'border-radius:3px;font-size:var(--gttx-fs-sub,.95rem);line-height:1.45;white-space:pre-wrap;' +
    'pointer-events:none;box-shadow:0 2px 10px rgba(0,0,0,.55);}' +
    '.gttxcore-tipped.gttxcore-tip-open .gttxcore-tipbox{display:block;}' +
    '.gttxcore-readme{font-size:var(--gttx-fs-body,.8rem);margin-top:.35rem;' +
    'display:inline-block;}' +
    // This plugin's own: the dialog has no log and no counters, so it has a body and
    // three rows instead.
    // The shared modal is 100rem wide because the other dialogs hold monospace log
    // lines naming an entity, an id and two values. This one holds a few switches and
    // a sentence each, so at that width the text is a thin strip against the left edge
    // and the box reads as off-center. A plugin-local modifier beside the pinned rule,
    // the way `.cfbe-tall` adds a height, rather than an edit to what eight share.
    //
    // The width is `PropagateTagsAndPerformers`' own, not a second opinion:
    // `.narrow` already exists there and means the same thing - a dialog with no log
    // does not need the width the log lines earned - so it takes the sibling's value
    // the way `.tall` was settled. The extra height is on the body instead, which is
    // this plugin's alone, so the modifier stays byte-identical with the sibling's.
    '.gttxcore-modal.gttxcore-narrow{width:min(58rem,94vw);}' +
    '.gttxcore-modal.gttxcore-colsmodal{width:min(120rem,96vw);max-height:96vh;}' +
    '.gttxcore-fieldcols{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:1.5rem;}' +
    '@media (max-width:56rem){.gttxcore-fieldcols{grid-template-columns:minmax(0,1fr);}}' +
    '.gttxcore-body{padding:.75rem 1rem;overflow:auto;min-height:16rem;}' +
    '.gttxcore-devrow{padding:.5rem 0;border-bottom:1px solid var(--gttx-border-faint,#2b3a45);}' +
    '.gttxcore-devlabel{display:flex;align-items:center;gap:.5rem;margin:0;' +
    'cursor:pointer;font-weight:600;}' +
    '.gttxcore-devname{font-size:var(--gttx-fs-sub,.95rem);}' +
    '.gttxcore-devhelp{font-size:var(--gttx-fs-body,.8rem);color:var(--gttx-muted,#a7b6c2);margin-top:.25rem;' +
    'margin-left:1.6rem;}' +
    // Undo History Settings: a text box beside its caption; the one setting that can lose
    // history highlighted, caption and help, as a warning is everywhere here.
    '.gttxcore-jbox.gttxcore-wide{width:min(24rem,60vw);}' +
    '.gttxcore-jbox.gttxcore-wrap{font:inherit;resize:none;overflow:hidden;vertical-align:top;display:block;}' +
    '.gttxcore-devline{display:flex;align-items:center;flex-wrap:wrap;}' +
    '.gttxcore-fieldmark{margin-left:.4rem;}' +
    // A plugin's own link (`svr-tagicon` and the like) keeps the slot's spacing, not its margin too.
    '.gttxcore-fieldmark>a{margin-left:0!important;}' +
    // A switch's value opening a sentence of a description - "On:", "Off:" - in the value font.
    // A touch larger than the prose around it, so a switch's two answers stand out at a glance.
    '.gttx-switchval{font-family:"Courier New",Courier,monospace;font-size:1.15em;font-weight:600;}' +
    // A dropdown field is a box like the others, sized to what it says.
    '.gttxcore-jbox.gttxcore-choicebox{width:auto;max-width:min(24rem,60vw);}' +
    // All On and All Off at the right end of a settings dialog's footer.
    '.gttxcore-footgap{flex:1 1 auto;}' +
    // A section's heading in a settings dialog: a rule above it, its All On and All Off at the right.
    '.gttxcore-fieldhead{display:flex;align-items:center;gap:.35rem;margin:.9rem 0 0;padding-top:.5rem;' +
    'border-top:1px solid var(--gttx-border,#394b59);font-weight:600;}' +
    '.gttxcore-fieldhead:first-child{margin-top:0;padding-top:0;border-top:0;}' +
    '.gttxcore-fieldheadhelp{margin-bottom:.2rem;}' +
    '.gttxcore-devrow-end{border-bottom:0;}' +
    '.gttxcore-half{display:inline-block;width:50%;vertical-align:top;box-sizing:border-box;padding-right:.5rem;}' +
    // A phone's width: one to a line again.
    '@media (max-width:575.98px){.gttxcore-half{display:block;width:auto;padding-right:0;}}' +
    '.gttxcore-listdel,.gttxcore-listup,.gttxcore-listdown{margin-left:.5rem;padding:.1rem .45rem;line-height:1;}' +
    '.gttxcore-listdown{margin-left:.2rem;}' +
    '.gttxcore-trash{width:.8em;height:.9em;vertical-align:-.1em;}' +
    '.gttxcore-listadd,.gttxcore-listfill{margin:.25rem .5rem .5rem 0;}' +
    // A tag's mark beside its box: linked plain, or the Highlighted Text Color where no tag is named so.
    '.gttx-tagmark{text-decoration:none;cursor:pointer;}' +
    // No tag by that name or alias: a big red question mark, set in Courier New, the Bad Result color.
    '.gttx-tagmark-none{color:var(--gttx-bad,#ff7b72);cursor:help;font-family:"Courier New",Courier,monospace;' +
    'font-weight:700;font-size:1.35em;line-height:1;vertical-align:-.05em;}' +
    // A dialog's or a summary's ⓕ and 🔗 at the size the settings rows and the cards draw them.
    '.gttxcore-fieldmark,.gttxcore-summark{font-size:1.25em;line-height:1;}' +
    '.gttxcore-summark{margin-left:.3rem;}' +
    // A tag's 🔗 close after its closing quote: none of the margin a plugin gives its link beside a box.
    '.gttxcore-summark.gttxcore-tagslot{margin-left:.05rem;}' +
    '.gttxcore-summark.gttxcore-tagslot>*{margin-left:0!important;}' +
    // The tag icon: Stash's card icon, in the Highlighted Text Color, in proportion to the tag name it
    // goes with - in em, so the same proportion wherever it is drawn: a summary, a dialog's line (a
    // box takes the line's font from Stash's Bootstrap) and Stash's own value of a native setting.
    '.gttx-tagglyph{display:inline-block;width:1.2em;height:1.344em;margin:0 .05em 0 .15em;vertical-align:-.27em;' +
    'color:var(--gttx-highlight,#ffc107);}' +
    '.gttx-tagglyph svg{display:block;width:100%;height:100%;fill:currentColor;}' +
    '.gttx-leaf{display:inline-block;width:1em;height:1em;margin:0 .15em;vertical-align:-.15em;color:var(--gttx-good,#84d68a);}' +
    '.gttx-leaf svg{display:block;width:100%;height:100%;fill:none;stroke:currentColor;stroke-width:1.5;' +
    'stroke-linecap:round;stroke-linejoin:round;}' +
    // A settings group Core folds (`fold`), drawn as Stash draws the groups it folds itself.
    '.setting-group.gttx-folded>.collapsible-section{display:none!important;}' +
    '.setting-group.gttx-foldable>.setting{cursor:pointer;}' +
    '.setting-group:not(.gttx-folded) .gttx-fold-btn svg{transform:rotate(180deg);}' +
    '.gttx-fold-btn.gttx-fold-gap{visibility:hidden;pointer-events:none;}' +
    // The suite's heading (`suiteTick`) and the groups under it: folded away, or indented beneath it.
    '.setting-group.gttx-suite-hidden{display:none!important;}' +
    '.setting-group.gttx-suite-member{margin-left:1.25rem;border-left:2px solid var(--gttx-border,#394b59);padding-left:.75rem;}' +
    '.setting-group.gttx-suite-head>.setting{cursor:pointer;}' +
    // A mark that resolved to nothing leaves no gap before the words after it.
    '.gttxcore-summark:empty{display:none;}' +
    // A color in a summary: a square of it before its code, outlined in black so a color close to
    // the page's own still reads as a square.
    '.gttxcore-swatch{display:inline-block;width:.8em;height:.8em;margin-right:.3em;vertical-align:-.05em;' +
    'border:1px solid #000;border-radius:1px;}' +
    // Those two are at the marks' size already, so a ⓕ in one is not made larger again.
    '.gttxcore-fieldmark .gttx-cftip,.gttxcore-summark .gttx-cftip{font-size:1em;margin-left:0;}' +
    '.gttxcore-colorbox{width:3rem;height:1.6rem;padding:0 .1rem;background:var(--gttx-card,#30404d);' +
    'border:1px solid var(--gttx-border,#394b59);border-radius:3px;vertical-align:middle;cursor:pointer;}' +
    '.gttxcore-colorreset{margin:0 .5rem;}' +
    '.gttxcore-fieldbtns{display:inline-flex;gap:.35rem;margin-left:.5rem;}' +
    // UI / UX Customizations' samples: a column on the right of each color's row, lined up with it,
    // under the row's text at a narrow width. The marks and pills as ENM's and CFBE's are.
    '.gttxcore-demorow{display:flex;gap:1rem;flex-wrap:wrap;align-items:center;}' +
    '.gttxcore-rangebox{margin-left:.5rem;width:10rem;vertical-align:middle;}' +
    '.gttxcore-aside{margin-left:.5rem;color:var(--gttx-muted,#a7b6c2);}' +
    '.gttxcore-aside.gttxcore-namebad{color:var(--gttx-bad,#ff7b72);}' +
    '.gttxcore-namesbar{position:fixed;top:0;left:0;right:0;z-index:100000;padding:.4rem .8rem;text-align:center;background:var(--gttx-error-bg,#7a3b3b);}' +
    '.gttxcore-rangeval{display:inline-block;min-width:1.5em;margin-left:.4rem;font-variant-numeric:tabular-nums;}' +
    // Over a level's color: `:root .gttx-lv-semi` is two classes' weight, this is three.
    ':root .gttxcore-devlabel.gttxcore-inactive{color:var(--gttx-muted,#a7b6c2);}' +
    '.gttxcore-devmain{flex:1 1 22rem;min-width:0;}' +
    '.gttxcore-demo{flex:0 1 21rem;min-width:14rem;padding:.35rem .6rem;border:1px solid var(--gttx-border,#394b59);' +
    'border-radius:3px;font-size:var(--gttx-fs-body,.8rem);line-height:1.6;}' +
    '.gttxcore-demoline{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
    '.gttxcore-demodim{color:var(--gttx-muted,#a7b6c2);}' +
    '.gttxcore-demobold{font-weight:600;}' +
    '.gttxcore-demomark{border-radius:2px;padding:0 .1rem;}' +
    '.gttxcore-demopill{border-radius:3px;padding:0 .3rem;background:var(--gttx-card,#30404d);}' +
    '.gttxcore-demotoggle{font-size:var(--gttx-fs-body,.8rem);text-decoration:underline;}' +
    // The stale Rescan's own breathing, in the box's color rather than its !important one;
    // inline-block with a margin, so the line's overflow does not clip the glow.
    '.gttxcore-demorescan{display:inline-block;margin:4px 4px 4px 3px;padding:0 .45rem;font-size:inherit;' +
    'font-weight:700;cursor:default;pointer-events:none;}' + breatheCss('.gttxcore-demorescan', '-1px') +
    '.gttxcore-jbox{margin-left:.5rem;width:7rem;background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);' +
    'border-radius:3px;padding:.1rem .35rem;}' +
    // The three levels (`levelOf`): text in the level, a box's tick too. `:root` outranks
    // Stash's own `.setting h3` and a plugin's label color.
    ':root .gttx-lv-semi{color:' + LEVEL_COLOR.semi + '}:root .gttx-lv-hl{color:' + LEVEL_COLOR.hl + '}' +
    ':root .gttx-lv-strong{color:' + LEVEL_COLOR.strong + '}' +
    ':root .gttx-lv-semi input[type=checkbox]{accent-color:' + LEVEL_COLOR.semi + '}' +
    ':root .gttx-lv-hl input[type=checkbox]{accent-color:' + LEVEL_COLOR.hl + '}' +
    ':root .gttx-lv-strong input[type=checkbox]{accent-color:' + LEVEL_COLOR.strong + '}' +
    // An edit box its border, in the same level.
    ':root .gttx-lv-semi input[type=text]{border-color:' + LEVEL_COLOR.semi + '}' +
    ':root .gttx-lv-hl input[type=text]{border-color:' + LEVEL_COLOR.hl + '}' +
    ':root .gttx-lv-strong input[type=text]{border-color:' + LEVEL_COLOR.strong + '}' +
    // ⓕ, 🖬 and 🗈 in the UI / UX Customizations row, in the highlight as on the cards.
    '.gttxcore-hl-mark{color:var(--gttx-highlight,#ffc107);}' +
    // A Rescan whose listing another tab has since changed: bold, in the Highlighted Text
    // Color, breathing white and green about once a second (`breatheCss`).
    '@keyframes gttx-breathe{0%,100%{opacity:0;}50%{opacity:1;}}' +
    '.gttx-stale-rescan{font-weight:700 !important;color:var(--gttx-highlight,#ffc107) !important;}' + breatheCss('.gttx-stale-rescan', '-1px') +
    // Undo History: the list, a run a row, its changes indented under it.
    '.gttxcore-modal.gttxcore-history{width:min(100rem,94vw);}' +
    '.gttxcore-hfilter{padding:.35rem 1rem;border-bottom:1px solid var(--gttx-border,#394b59);display:flex;gap:.5rem;' +
    'flex-wrap:wrap;align-items:center;font-size:var(--gttx-fs-body,.8rem);}' +
    '.gttxcore-hscopename{flex:1 1 auto;} .gttxcore-hscopeoff{opacity:.65;text-decoration:line-through;}' +
    '.gttxcore-hfind{flex:1 1 14rem;min-width:8rem;background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);' +
    'border:1px solid var(--gttx-border,#394b59);border-radius:3px;padding:.1rem .35rem;}' +
    '.gttxcore-hselect,.gttxcore-hdate{background:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);border:1px solid var(--gttx-border,#394b59);' +
    'border-radius:3px;padding:.1rem .35rem;}' +
    // Whole pixels down the list: at .8rem the text's own line height is a fraction of a
    // pixel, rows land on fractional offsets, and a native checkbox snapped there draws a
    // pixel taller on every third row or so. So the line height, the paddings and the box
    // are all in px.
    '.gttxcore-rowbtns{display:flex;flex-direction:column;align-items:flex-end;gap:.35rem;}' +
    '.gttxcore-resetlist{font-size:var(--gttx-fs-strong,.85rem);min-height:8rem;max-height:50vh;}' +
    '.gttxcore-resetline{display:block;margin:0;font-weight:normal;}' +
    '.gttxcore-xferlist{font-family:var(--gttx-mono,monospace);font-size:var(--gttx-fs-body,.8rem);min-height:8rem;max-height:50vh;white-space:pre-wrap;word-break:break-all;}' +
    '.gttxcore-hlist{font-family:var(--gttx-mono,monospace);font-size:var(--gttx-fs-body,.8rem);min-height:16rem;line-height:20px;}' +
    '.gttxcore-hrun{padding:2px 0;border-bottom:1px solid var(--gttx-border-faint,#2b3a45);}' +
    // A run's line and a change's line are text that flows, not flex columns: as columns
    // a long name wrapped inside a column of its own and the change beside it in another.
    // The box is inline, its margins summing to the 20px line, and a hanging indent
    // starts every wrapped line after it.
    '.gttxcore-hhead{padding-left:19px;text-indent:-19px;}' +
    '.gttxcore-hplus{color:var(--gttx-good,#84d68a);font-weight:600;}.gttxcore-hminus{color:var(--gttx-bad,#ff7b72);font-weight:600;}' +
    '.gttxcore-hcfname{color:#48aff0;cursor:help;}' +
    '.gttxcore-hbackto{margin-left:.75rem;font-size:var(--gttx-fs-body,.8rem);color:var(--gttx-muted,#a7b6c2);white-space:nowrap;}' +
    '.gttxcore-hsize{margin-left:.5rem;font-size:var(--gttx-fs-body,.8rem);color:var(--gttx-muted,#a7b6c2);white-space:nowrap;}' +
    '.gttxcore-hpop{margin:0 .5rem;align-self:center;cursor:pointer;}' +
    '.gttxcore-htoggle{cursor:pointer;white-space:pre-wrap;word-break:break-word;}' +
    // A filter's or kind's tick drawn as an on/off button (`filterTick`): the box is kept, unseen, inside its label.
    'label.gttx-ftick.btn{font-size:var(--gttx-fs-body,.8rem);padding:.05rem .4rem;margin:0 .25rem .15rem 0;cursor:pointer;position:relative;-webkit-user-select:none;user-select:none;}' +
    'label.gttx-ftick.btn>input{position:absolute;opacity:0;width:0;height:0;margin:0;pointer-events:none;}' +
    'label.gttx-ftick.btn:has(>input:focus-visible){box-shadow:0 0 0 .15rem var(--gttx-highlight,#ffc107);}' +
    'label.gttx-ftick.btn.disabled{cursor:not-allowed;}' +
    'select.gttx-fchoice-sel{display:none !important;}.gttx-fchoice{vertical-align:middle;}.gttx-fchoice>.btn{font-size:var(--gttx-fs-body,.8rem);padding:.05rem .5rem;}' +
    // On, what is highlighted or dimmed inside - a count's numbers - is a dark red: the highlight does not read on orange. The caption
    // stays white (the user, 2026-12-11: "put back the white ink instead of the black. I don't like it. Keep the darder red instead of orange").
    'label.gttx-ftick.btn.btn-warning,label.gttx-ftick.btn.btn-warning:hover{color:#fff;}' +
    'label.gttx-ftick.btn.btn-warning>*{--gttx-highlight:#5c0000;--gttx-dim:#5c0000;--gttx-muted:#5c0000;}' +
    // The fold, every plugin's (`foldable`): a <summary> draws the same arrow in place of the browser's faint one.
    '.gttx-fold{cursor:pointer;-webkit-user-select:none;user-select:none;}' +
    // A plan's ticked lines (`tickList`): the pager pinned above them as they scroll, DSP's; the box a line's first word.
    '.gttx-pager{position:sticky;top:0;z-index:2;background:var(--gttx-bg,#202b33);margin:0;padding:.25rem 0;}' +
    '.gttx-pager .btn{margin-left:.35rem;}.gttx-ticklist input[type=checkbox]{margin:0 .35rem 0 0;vertical-align:middle;}' +
    // One focus ring (the UI audit's B14): whatever the keyboard lands on in a dialog of ours shows it, never a text box,
    // which has Stash's glow. Only :focus-visible, so a click draws none.
    '.gttx-fold:focus-visible,[class*="-backdrop"] :is(button,select,a,summary,[tabindex],input[type=checkbox],input[type=radio]):focus-visible' +
    '{outline:2px solid var(--gttx-accent,#7cc4ff);outline-offset:1px;}' +
    // A box wearing Stash's own classes is ours inside a dialog of ours: the ground, line and corner of every other box
    // there. Zero weight on the dialog, so a plugin's rule for its own box still wins; Stash's glow stays on focus.
    ':where([class*="-backdrop"]) :is(input,textarea):is(.text-input,.form-control){background-color:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);' +
    'border:1px solid var(--gttx-border,#394b59);border-radius:3px;box-shadow:none;}' +
    ':where([class*="-backdrop"]) :is(input,textarea):is(.text-input,.form-control):focus{background-color:var(--gttx-bg,#202b33);color:var(--gttx-fg,#f5f8fa);' +
    'border:1px solid var(--gttx-border,#394b59);}' +
    // The five text sizes (the UI audit's B1); every stylesheet reads them with the same value as its fallback.
    ':root{--gttx-fs-small:.75rem;--gttx-fs-body:.8rem;--gttx-fs-strong:.85rem;--gttx-fs-sub:.95rem;--gttx-fs-title:1.1rem;}' +
    // One size in every dialog (the user, 2026-11-04: smaller in a .8rem log), from the root rather than the text around
    // it; a line box shorter than the glyph, so a row laid out in whole pixels keeps its height.
    // As wide as it is high, the letters spaced (the user, 2026-12-07: "a bit wider (more like a rounded square). That should make the SB and ID letter a bit more readable").
    '.gttx-sbid{display:inline-flex;flex-direction:column;align-items:center;justify-content:center;box-sizing:border-box;margin-left:.4em;padding:2px 2px 2px calc(2px + .08em);border:1px solid currentColor;' +
    'letter-spacing:.08em;border-radius:4px;font-size:.55em;line-height:1;font-weight:700;vertical-align:middle;cursor:default;white-space:nowrap;color:var(--gttx-good,#84d68a);-webkit-user-select:none;user-select:none;}' +
    '.gttx-sbid.gttx-sbid-inline{margin:0 .15em;font-size:.6em;color:var(--gttx-highlight,#ffc107);}.gttx-idtag{display:none;}.gttx-nw{white-space:nowrap;}' +
    '.gttx-sbid.gttx-sbid-field{color:var(--gttx-highlight,#ffc107);}.gttx-sbid.gttx-sbid-pseudo{color:var(--gttx-bad,#ff7b72);}' +
    '.gttx-twisty,summary.gttx-fold::before,.gttx-deschead::before{display:inline-block;width:1.1em;margin-right:.2em;text-align:center;font-size:1.2rem;' +
    'line-height:.75;color:var(--gttx-fg,#f5f8fa);font-style:normal;}' +
    'summary.gttx-fold{list-style:none;}summary.gttx-fold::-webkit-details-marker{display:none;}' +
    'summary.gttx-fold::before{content:"▸";}details[open]>summary.gttx-fold::before{content:"▾";}' +
    '.gttx-deschead::before{content:"▾";}.gttx-deschead.gttx-descshut::before{content:"▸";}' +
    // An option ticked (the user, 2026-10-30): its words in the Highlighted Text Color, the tick left the browser's blue.
    // On a plugin's own option boxes alone (`gttx-opt`), never a row's tick nor a Show strip, which start all ticked.
    // One look at rest too (the UI audit's B7); the element in the selector outranks each plugin's own class.
    'label.gttx-opt{color:var(--gttx-muted,#a7b6c2);font-size:var(--gttx-fs-body,.8rem);cursor:pointer;}' +
    'label.gttx-opt:has(>input:checked),label.gttx-opt:has(>input:checked)>span{color:var(--gttx-highlight,#ffc107);}' +
    '.gttxcore-hentries{padding:2px 0 4px 26px;color:var(--gttx-muted,#a7b6c2);}' +
    '.gttxcore-hentry{padding-left:19px;text-indent:-19px;white-space:pre-wrap;word-break:break-word;}' +
    // An undone change dims its words, not its box: a dim box reads as disabled.
    '.gttxcore-hlist .gttxcore-hbox{width:13px;height:13px;margin:4px 6px 3px 0;vertical-align:top;}' +
    '.gttxcore-hundone>:not(.gttxcore-hbox){opacity:.65;}' +
    '.gttxcore-elink{text-decoration:none;}' +
    // A name that is a file's, the entity having no title of its own (`nameText`).
    '.gttx-file{font-style:italic;}' +
    '.gttxcore-elink:hover{text-decoration:underline;}' +
    '.gttxcore-hSKIP,.gttxcore-hWARN{color:var(--gttx-highlight,#ffc107);} .gttxcore-hERROR{color:var(--gttx-error,#ff7373);} .gttxcore-hUNDO,.gttxcore-hREPLAY{color:var(--gttx-good,#84d68a);}' +
    '.gttxcore-hmore{margin-top:.5rem;}' +
    '.gttxcore-navbtn{font-size:1.15rem;line-height:1;}' +
    // In the Highlighted Text Color, as a mark of something that writes: an Undo does. By id, because Stash's
    // own `button.minimal:hover:not(:disabled)` outranks any class selector, and every state
    // is named since Stash sets the color on each. Its hover background stays Stash's.
    '#gttxcore-undo-nav,#gttxcore-undo-nav:hover,#gttxcore-undo-nav:focus,' +
    '#gttxcore-undo-nav:active{color:var(--gttx-highlight,#ffc107);}' +
    // Every ᝯㄝₓ dialog and tooltip: GTTx Brand before the page's own fonts (`brandTick`), above
    // any plugin's own `font-family:inherit` there. Unset, the variable leaves them inheriting.
    BRAND_PREFIXES.map(function (p) { return ':root .' + p + '-modal,:root .' + p + '-tipbox'; }).join(',') +
    ',:root .gttx-tipbox,:root .gttx-cftipbox{font-family:var(--gttx-brand-font);}' +
    // Hover Card Text Size (`--gttx-hovercard-scale`) and Tooltip Text Size (`--gttx-tip-scale`, both set by `applyColors`): every box a
    // ᝯㄝₓ plugin draws - the shared one as a hover card or a plain tooltip, a custom field's, a setting's description - its type and
    // width by its factor, above each plugin's copy of the box's own rule. Unset, 1.
    // A word no wider box can hold - a URL with no hyphen - broken at its edge, not run past it (the user, 2026-11-18: "The text overflows its
    // box by about 50% to the right"); here, above every plugin's copy of the box's rule. `anywhere`, not `break-word`: a laid-out tip's value
    // column is sized by it too.
    ':root .gttx-tipbox{font-size:calc(var(--gttx-fs-body,.8rem) * var(--gttx-hovercard-scale,1));width:calc(20rem * var(--gttx-hovercard-scale,1));overflow-wrap:anywhere;}' +
    ':root .gttx-tipbox.gttx-tip-large{font-size:calc(var(--gttx-fs-title,1.1rem) * var(--gttx-hovercard-scale,1));width:calc(30rem * var(--gttx-hovercard-scale,1));}' +
    // A plain tooltip (`plainTake`): as wide as its words, wrapping where a browser's would.
    ':root .gttx-tipbox.gttx-tip-plain{font-size:calc(var(--gttx-fs-body,.8rem) * var(--gttx-tip-scale,1));width:max-content;' +
    'max-width:min(calc(28rem * var(--gttx-tip-scale,1)),90vw);}' +
    // Half as wide again where it asks (`data-gttx-wide`): the 🗈 counter's notes, each beside what it is on (the user, 2026-11-18: "Make it
    // wider to reduce wrapping the text as much. Problem shows up particualary with annotations on tags").
    ':root .gttx-tipbox.gttx-tip-plain.gttx-tip-wide{max-width:min(calc(42rem * var(--gttx-tip-scale,1)),90vw);}' +
    // A laid-out tooltip (`tipRender`): its blocks spaced, the type of each its own.
    ':root .gttx-tipbox.gttx-tip-rich{white-space:normal;}' +
    '.gttx-tip-rich .gttx-tr-lead{font-size:1.22em;line-height:1.25;font-weight:600;color:var(--gttx-fg,#f5f8fa);margin:0 0 .35em;}' +
    '.gttx-tip-rich .gttx-tr-p{margin:.45em 0;}' +
    '.gttx-tip-rich .gttx-tr-head{margin:.7em 0 .25em;font-size:.78em;letter-spacing:.07em;text-transform:uppercase;font-weight:600;color:var(--gttx-muted,#a7b6c2);}' +
    '.gttx-tip-rich .gttx-tr-headnote{text-transform:none;letter-spacing:normal;font-weight:400;font-size:1.1em;}' +
    '.gttx-tip-rich .gttx-tr-cols{column-gap:.9em;margin:.3em 0;}' +
    '.gttx-tip-rich .gttx-tr-cols>div{break-inside:avoid;}' +
    '.gttx-tip-rich .gttx-tr-list{margin:.3em 0;padding-left:1.1em;}' +
    '.gttx-tip-rich .gttx-tr-list li{margin:.15em 0;}' +
    // The label column as wide as its longest label up to about two fifths of the widest box, wrapping past it: a long one never squeezes
    // its value into a column a word wide (the user, 2026-11-18, the annotations counter's tooltip: "the what take entire 2nd line and
    // reason is squeezed in a vertical text box"). A length, never a share: a plain box is as wide as its text, and two fifths of that
    // wrapped a short label for nothing ("Some tooltips with just tags or performer are still seeing the tooltip wrapping early on small
    // string for no reason"). In ems of the box's own type: a plain one 35em at most, a wide one 52.5em, a hover card 25em.
    '.gttx-tip-rich .gttx-tr-kv{display:grid;grid-template-columns:fit-content(10em) minmax(0,1fr);gap:.2em .8em;margin:.45em 0;font-variant-numeric:tabular-nums;}' +
    '.gttx-tip-plain .gttx-tr-kv{grid-template-columns:fit-content(14em) minmax(0,1fr);}' +
    '.gttx-tip-plain.gttx-tip-wide .gttx-tr-kv{grid-template-columns:fit-content(21em) minmax(0,1fr);}' +
    '.gttx-tip-rich .gttx-tr-k{font-weight:600;color:var(--gttx-fg,#f5f8fa);}' +
    '.gttx-tip-rich .gttx-tr-rule{border-top:1px solid var(--gttx-border,#394b59);margin:.6em 0;}' +
    '.gttx-tip-rich .gttx-tr-kv.gttx-tr-quiet{font-size:.85em;margin-top:0;}' +
    '.gttx-tip-rich .gttx-tr-quiet .gttx-tr-k{font-style:italic;font-weight:400;color:var(--gttx-muted,#a7b6c2);}' +
    '.gttx-tip-rich .gttx-tr-quiet .gttx-tr-v{font-weight:600;}' +
    '.gttx-tip-rich .gttx-tr-quiet{color:var(--gttx-muted,#a7b6c2);font-size:.93em;}' +
    '.gttx-tip-rich .gttx-tr-warn{border-left:3px solid var(--gttx-highlight,#ffc107);padding:.1em 0 .1em .55em;margin:.55em 0;color:var(--gttx-fg,#f5f8fa);}' +
    '.gttx-tip-rich .gttx-tr-warnlabel{color:var(--gttx-highlight,#ffc107);font-weight:600;font-size:.8em;letter-spacing:.06em;text-transform:uppercase;margin-right:.4em;}' +
    '.gttx-tip-rich .gttx-tr-b{font-weight:600;color:var(--gttx-fg,#f5f8fa);}' +
    '.gttx-tip-rich .gttx-tr-note{color:var(--gttx-highlight,#ffc107);}' +
    // GTTx Symbols after the monospace, as the marks have it (`.gttx-glyph`): a field's `ᱜ╦╦🞮` drawn, not boxes.
    '.gttx-tip-rich .gttx-tr-code{font-family:var(--gttx-mono,monospace),monospace,' + SYMBOLS + ';font-size:.9em;background:var(--gttx-sunken,#111a20);border-radius:2px;padding:0 .25em;}' +
    '.gttx-tip-rich .gttx-tr-pill{display:inline-block;font-size:.8em;line-height:1.5;padding:0 .5em;border-radius:999px;border:1px solid var(--gttx-border-strong,#425a6b);vertical-align:.08em;}' +
    '.gttx-tip-rich .gttx-tr-good{border-color:var(--gttx-good,#84d68a);color:var(--gttx-good,#84d68a);}' +
    '.gttx-tip-rich .gttx-tr-bad{border-color:var(--gttx-bad,#ff7b72);color:var(--gttx-bad,#ff7b72);}' +
    '.gttx-tip-rich .gttx-tr-yellow{border-color:#ffe066;color:#ffe066;}' +
    '.gttx-tip-rich .gttx-tr-near{border-color:var(--sbs-ring-near,#ffe066);color:var(--sbs-ring-near,#ffe066);}' +
    '.gttx-tip-rich .gttx-tr-average{border-color:var(--gttx-average,#ffb648);color:var(--gttx-average,#ffb648);}' +
    '.gttx-tip-rich .gttx-tr-muted{border-color:var(--gttx-muted,#a7b6c2);color:var(--gttx-muted,#a7b6c2);}' +
    '.gttx-tip-rich .gttx-tr-swatch{display:inline-block;width:.8em;height:.8em;border-radius:2px;margin-right:.3em;vertical-align:-.05em;border:1px solid var(--gttx-border-strong,#425a6b);}' +
    // A quarter above the text (the user, 2026-11-11: "You can reduce a bit the font size count/total in the tooltip").
    ':root .gttx-tipbox .gttx-tip-lead{display:block;font-size:1.25em;line-height:1.2;font-weight:600;margin:0 0 .3em;}' +
    ':root .gttx-cftipbox,' + BRAND_PREFIXES.map(function (p) { return ':root .' + p + '-tipbox'; }).join(',') +
    '{font-size:calc(var(--gttx-fs-sub,.95rem) * var(--gttx-tip-scale,1));}' +
    // The marks' monospace with GTTx Symbols after it, above each plugin's copy of `.gttx-cftip`.
    ':root .gttx-cftip,:root .gttx-glyph{font-family:monospace,monospace,' + SYMBOLS + ';}' +
    // Every plain dropdown (`dropdown`) carries Stash's stacked arrows (Settings - Logs - Log
    // Level) whatever the theme does to a browser's own: `appearance:none` drops that, and the
    // pair comes back as an inline SVG. The element in the selector outranks each plugin's
    // `background` and `padding` on the same box.
    'select.gttx-select{-webkit-appearance:none;-moz-appearance:none;appearance:none;padding-right:1.4rem;' +
    'background-repeat:no-repeat;background-position:right .4rem center;' +
    'background-image:url("data:image/svg+xml;charset=utf-8,' +
    '%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%278%27 height=%2716%27%3E' +
    '%3Cpath fill=%27%23a7b6c2%27 d=%27M4 3l3 4H1z%27/%3E' +
    '%3Cpath fill=%27%23a7b6c2%27 d=%27M4 13l-3-4h6z%27/%3E%3C/svg%3E");}' +
    // A box with a list to pull down under it (`suggestBox`, one shown whole): one arrow, down.
    'input.gttx-suggest-box.gttx-suggest-box.gttx-suggest-clear{padding-right:2.6rem;background-position:right 1.5rem center;}' +
    'input.gttx-suggest-box.gttx-suggest-box{padding-right:1.4rem;background-repeat:no-repeat;background-position:right .4rem center;' +
    'background-image:url("data:image/svg+xml;charset=utf-8,' +
    '%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%278%27 height=%2716%27%3E' +
    '%3Cpath fill=%27%23a7b6c2%27 d=%27M4 11l-3-4h6z%27/%3E%3C/svg%3E");}';

  // A plugin's item in a list's "..." menu: ours in Stash's chrome and leading to a write,
  // so in the Highlighted Text Color, over Stash's own `div.dropdown-menu .dropdown-item` white.
  CSS += 'div.dropdown-menu .dropdown-item.gttx-sel-item{cursor:pointer;color:var(--gttx-highlight,#ffc107);}' +
    // Stash caps the menu at 300px and scrolls the rest, which our items pushed past on the
    // scenes list (13 entries, 350px, measured live). Lifted to the window's height, less the
    // toolbar above it, only on a menu holding ours: it still scrolls where the window is shorter.
    'div.dropdown-menu.gttx-sel-menu{max-height:calc(100vh - 7rem);}' +
    'div.dropdown-menu .dropdown-item.gttx-sel-item.gttx-sel-off{opacity:.3;cursor:not-allowed;}';

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var style = el('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  // A plain dropdown with the arrows every plugin's dropdowns share.
  function dropdown(className) {
    injectStyle();
    return el('select', (className ? className + ' ' : '') + 'gttx-select');
  }

  // ── The Dev Mods setting row, taken over by the dialog that edits it ──────
  //
  // Stash renders a STRING setting as a value span and an Edit button opening a one-line
  // text modal - which for eight flags spelled `LOG_BUTTON_VIS=ON, LOG_PTP2RE=OFF, …` is a
  // place to make a typo in. The value is replaced with the switches in words and Stash's
  // own button with one opening the dialog; both of Stash's are hidden rather than
  // removed, because React owns them and the setting must stay editable if this script
  // ever stops running.
  var DEV_LINE_ID = 'gttxcore-devmods-line';
  var DEV_BTN_ID = 'gttxcore-devmods-button';

  // What the switches say now, the way UI / UX Customizations' row says its own: the ones on, or that
  // none is. The logs' shared "to the Browser Console" is left off, or three of them on would
  // read as a paragraph.
  function devSummary(state) {
    var on = DEV_MODS.filter(function (m) { return state[m.key]; })
      .map(function (m) { return m.label.replace(/ to the Browser Console$/, ''); });
    return on.length ? 'On: ' + on.join(', ') + '.' : 'Every switch: Off.';
  }

  function devFieldTick() {
    var row = settingRow(PLUGIN_ID, 'b1DevMods');
    if (!row) return;
    var slot = byClass(row, 'value');
    var line = document.getElementById(DEV_LINE_ID);
    if (!line) {
      // The element the rows Core draws itself carry their summary in, so it reads as theirs.
      line = el('div', 'value gttxcore-devmods-sum');
      line.id = DEV_LINE_ID;
    }
    var text = devSummary(parseDevMods(settings().b1DevMods));
    var wasText = line._sumText;
    if (wasText !== text) {
      line._sumText = text;
      drawSummary(line, text);
      if (wasText != null) updated(line);
    }
    afterDescription(row, line);
    if (slot && slot !== line) hide(slot);

    var btn = document.getElementById(DEV_BTN_ID);
    if (!btn) {
      btn = settingButton('Dev Mods...', 'gttxcore-devbtn');
      btn.id = DEV_BTN_ID;
      btn._coopOwner = PLUGIN_ID;
      btn.title = '# Switches for working on these plugins, and each plugin\'s console logging\n' +
        'Nothing here changes your library, and all are ((off by default)).';
      btn.addEventListener('click', function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        openDevMods();
      });
    }
    var edit = foreignButton(row);
    if (edit) hide(edit);
    var btnHost = edit ? edit.parentNode : row;
    if (btn.parentNode !== btnHost) btnHost.appendChild(btn);
  }

  // ── Ticks ─────────────────────────────────────────────────────────────────

  // **Nothing is asked until something on the page depends on the answer.** This script
  // is loaded into every page of every Stash that has any ᝯㄝₓ plugin installed, and a
  // settings query per tab at boot is a query for a feature most tabs never reach. The
  // two things that need the settings are the tagger's duration sentence and this
  // plugin's own settings group, and both announce themselves in the DOM.
  function tick() {
    if (_plain && !_plain.node.isConnected) plainRelease();
    try { heldTick(); } catch (e) { fail(e); }
    if (dialogOpen()) {
      try { themeTick(); } catch (e) { fail(e); }
      try { dialogGloss(); } catch (e) { fail(e); }
      return;
    }
    var group = CORE_PAGE.group();
    var cards = document.querySelectorAll ?
      document.querySelectorAll('.scene-metadata') : [];
    var boxes = document.querySelectorAll ?
      document.querySelectorAll('.react-select__input-container') : [];
    var heads = headCountTargets();
    if (group || cards.length || boxes.length || heads.length || suiteOnPage()) {
      try { loadSettings(false); } catch (e) { /* a settings read is never fatal */ }
    }
    try { themeTick(); } catch (e) { fail(e); }
    try { symbolsTick(); } catch (e) { fail(e); }   // before brandTick, which reads the fonts it sets
    try { brandTick(); } catch (e) { fail(e); }
    try { durationTick(cards); } catch (e) { fail(e); }
    try { selectPasteTick(boxes); } catch (e) { fail(e); }
    try { headCountTick(heads); } catch (e) { fail(e); }
    try { ownedFieldTick(); } catch (e) { fail(e); }
    try { jsonTipTick(); } catch (e) { fail(e); }
    try { pendTick(); } catch (e) { fail(e); }
    try { layoutTick(); } catch (e) { fail(e); }
    try { historyNavTick(); } catch (e) { fail(e); }
    try { historyTaskTick(); } catch (e) { fail(e); }
    try { watchFlashes(); } catch (e) { fail(e); }
    try { selectionTick(); } catch (e) { fail(e); }
    if (group) { try { settingsTick(group); } catch (e) { fail(e); } }
    // Allow Changing an Animated GIF Image, Once lets a picture be lost: its name in the strong level, red.
    if (group) { try { var gifRow = settingRow(PLUGIN_ID, GIF_KEY); if (gifRow) markLevel(gifRow.querySelector('h3'), 'strong'); } catch (e) { fail(e); } }
    try { suiteTick(); } catch (e) { fail(e); }
    try { taskTerseTick(); } catch (e) { fail(e); }
    try { orderTick(); } catch (e) { fail(e); }
    // Last, so it reads the descriptions after the ticks above have split and folded them.
    try { glossaryTick(); } catch (e) { fail(e); }
  }

  function fail(e) { if (window.console && console.error) console.error('[gttxcore]', e); }

  // ── Counters on the cards ─────────────────────────────────────────────────
  //
  // Last in the row of counters Stash draws under a card - tags, performers, groups: ⓕ and
  // the number of custom fields, on the card of every entity that has them and holds at
  // least one, and on a scene card 🖬 and its number of files where it has more than one.
  // The files are in what the card was drawn from. The custom fields are too on a performer,
  // tag, group or studio card, and on the others are asked for a page of cards at once -
  // the cards mounting together join one batch per type - and kept a short while.
  // Registered at load, before the cards first render, through Stash's component patching.
  var CARD_TYPES = [
    { patch: 'SceneCard.Popovers', prop: 'scene', find: 'findScenes', node: 'scenes', files: true },
    { patch: 'ImageCard.Popovers', prop: 'image', find: 'findImages', node: 'images' },
    { patch: 'GalleryCard.Popovers', prop: 'gallery', find: 'findGalleries', node: 'galleries' },
    { patch: 'PerformerCard.Popovers', prop: 'performer', find: 'findPerformers', node: 'performers' },
    { patch: 'TagCard.Popovers', prop: 'tag', find: 'findTags', node: 'tags' },
    // No counter row of their own to patch: the whole card, whose `popovers` it is handed.
    { patch: 'GroupCard', prop: 'group', find: 'findGroups', node: 'groups', whole: true },
    { patch: 'StudioCard', prop: 'studio', find: 'findStudios', node: 'studios', whole: true },
  ];
  var CARD_SHARE_MS = 30000, CARD_BATCH_MS = 50, CARD_TIP_LINES = 10;
  var _cardFields = {}, _cardBatch = {};

  // One entity's custom fields: `{ name: value }`, from its batch.
  function cardFields(t, id) {
    var key = t.node + ':' + id, hit = _cardFields[key];
    if (hit && Date.now() - hit.at < CARD_SHARE_MS) return hit.p;
    if (!_cardBatch[t.node]) {
      var batch = _cardBatch[t.node] = { ids: [] };
      batch.p = new Promise(function (done) { setTimeout(done, CARD_BATCH_MS); }).then(function () {
        _cardBatch[t.node] = null;
        // `readByIds`: an entity deleted since the cards were drawn is only missing from the answer.
        return readByIds(batch.ids, function (some) {
          return gqlRequest('query GTTxCardFields($ids: [ID!]) { ' + t.find + '(ids: $ids, filter: { per_page: -1 }) { ' +
            t.node + ' { id custom_fields } } }', { ids: some });
        });
      }).then(function (d) {
        var out = {};
        ((((d || {})[t.find]) || {})[t.node] || []).forEach(function (e) { out[String(e.id)] = e.custom_fields || {}; });
        return out;
      }, function () { return {}; });
    }
    _cardBatch[t.node].ids.push(id);
    var p = _cardBatch[t.node].p.then(function (map) { return map[id] || {}; });
    _cardFields[key] = { at: Date.now(), p: p };
    return p;
  }

  // `words`: a note - longer, and cut only where a word ends, so a web address or a time in it stays whole and its link works (the user,
  // 2026-11-18: "tooltips you can move into and click: Does not seem to work"; a note cut at 60 characters lost its link).
  function cardValueText(v, words) {
    var t = typeof v === 'string' ? v : JSON.stringify(v);
    t = String(t).replace(/\s+/g, ' ');
    if (!words) return t.length > 60 ? t.slice(0, 59) + '\u2026' : t;
    var at = t.length > CARD_NOTE_CHARS ? t.indexOf(' ', CARD_NOTE_CHARS - 1) : -1;
    return at === -1 ? t : t.slice(0, at) + ' \u2026';
  }
  var CARD_NOTE_CHARS = 160;
  function cardFieldTip(fields) {
    var names = Object.keys(fields).sort(), more = names.length - CARD_TIP_LINES;
    return '# ' + plural(names.length, 'custom field') + '\n' + names.slice(0, CARD_TIP_LINES).map(function (n) {
      return tipEsc(n) + ' :: ' + tipEsc(cardValueText(fields[n]));
    }).join('\n') + (more > 0 ? '\n...and ' + more + ' more' : '');
  }
  // The notes in `NOTES_FIELD`, each its text (the user, 2026-11-16: "Find or invent a glyph for an annotation count to be added to
  // the badges"): 🗈, U+1F5C8 NOTE, from the block 🖬 is drawn from, so the two read as one family.
  // A scene's alternate titles or studios (ᝯㄝₓ Alternate Titles & Studios' fields, one a line), each its own line.
  function cardAltLines(v) { return String(v == null ? '' : v).split('\n').map(function (x) { return x.trim(); }).filter(Boolean); }
  function cardAltTip(list, word) {
    var more = list.length - CARD_TIP_LINES;
    return '# ' + plural(list.length, word) + '\n' + list.slice(0, CARD_TIP_LINES).map(function (x) { return '- ' + tipEsc(x); }).join('\n') +
      (more > 0 ? '\n...and ' + more + ' more' : '');
  }
  // Each note under what it is on (the user, 2026-11-18: "the tooltip on annotation-count only gives the note with no indication about
  // what. Not informative"): the card's entity itself, a field by its name, a tag or performer by its name where the card holds it, a
  // value by its text - one kept off said so.
  function cardNoteTip(list, ent, t) {
    var more = list.length - CARD_TIP_LINES;
    return '# ' + plural(list.length, 'annotation') + '\n' + list.slice(0, CARD_TIP_LINES).map(function (n) {
      return tipEsc(cardNoteWhat(n.key, ent, t)) + ' :: ' + tipNote(cardValueText(n.note, true));
    }).join('\n') + (more > 0 ? '\n...and ' + more + ' more' : '');
  }
  var NOTE_WHAT = { tag: 'Tag', performer: 'Performer', studio: 'Studio', group: 'Group', gallery: 'Gallery', scene: 'Scene', url: 'URL',
    alias: 'Alias', alttitle: 'Alternate title', image: 'Image', description: 'Description' };
  function cardNoteWhat(key, ent, t) {
    var k = String(key || ''), m = /^(-?)([a-z_]+)(?::(.*))?$/i.exec(k), one = (t && t.prop) || 'entity';
    if (!m || k === 'entity') return 'This ' + one;
    var word = NOTE_WHAT[m[2]] || (m[2].charAt(0).toUpperCase() + m[2].slice(1)).replace(/_/g, ' '), v = m[3];
    if (v != null && /^\d+$/.test(v)) {
      var x = ((ent && ent[m[2] + 's']) || []).filter(function (y) { return y && String(y.id) === v; })[0];
      v = x && x.name ? '"' + x.name + '"' : '[' + v + ']';
    } else if (v != null) v = '"' + v.replace(/^"|"$/g, '').replace(/""/g, '"') + '"';
    return word + (v != null ? ' ' + v : '') + (m[1] ? ', kept off' : '');
  }
  function cardFileTip(files) {
    var more = files.length - CARD_TIP_LINES;
    return plural(files.length, 'file') + ', the first the one Stash plays and names the scene by:\n' +
      files.slice(0, CARD_TIP_LINES).map(function (f) { return f.basename || f.path || f.id; }).join('\n') +
      (more > 0 ? '\n...and ' + more + ' more' : '');
  }

  // The counters, drawn like Stash's own: a minimal button in a wrapper div, the mark where
  // their icon is. `own` draws the rule and the group too, for a card Stash drew none on.
  // The highlight, as Scene Variants' ⸎ beside them is.
  var CARD_HIGHLIGHT = { color: 'var(--gttx-highlight,#ffc107)' };
  // A circled letter sits inside the cap height, so at the button's own size ⓕ read smaller
  // than the icons beside it and than the same ⓕ on the settings page. Scaled up to match that
  // one; line-height 1 keeps the counter row its height. The number to tune if it looks off.
  // ⓕ and 🖬 alike, and as Scene Variants' ⸎ counter (`.svr-vcount-mark`): monospace at one size.
  var CARD_MARK = { marginRight: '7px', fontSize: '1.25em', lineHeight: 1, fontFamily: 'monospace, monospace, ' + SYMBOLS };
  // 🗈 half as large again, here and wherever it is drawn (`.gttx-glyph-note`) (the user, 2026-11-16: "The Annotation glyph ... is a bit
  // too small. Grow it proportionally everywhere by 1.5 to see"); line-height 0 keeps the counter row its height, the glyph rising
  // into the button's padding.
  var CARD_NOTE_MARK = Object.assign({}, CARD_MARK, { fontSize: '1.875em', lineHeight: 0 });
  // ⓕ, ⓣ and ⓢ as their two letters in a circle (`circled`), as round as two letters let an outline be; line-height kept to the row's.
  var CARD_CIRCLE = { display: 'inline-block', marginRight: '7px', padding: '0 .3em', border: '1px solid currentColor', borderRadius: '999px',
    fontSize: '.78em', fontWeight: 700, lineHeight: 1.3, letterSpacing: '.02em', verticalAlign: '.08em', fontFamily: 'inherit' };
  // The mark before a heading drawn on a card too (`SAMPLES_GLYPH`): the row's height, the gap of the others.
  var CARD_SVG_MARK = { marginRight: '7px', lineHeight: 1 };
  // The faces ᝯㄝₓ Face Identifier keeps of a performer, counted from its field as it writes it (`{ v, m, s: [...] }`): 0 for anything else.
  function faceSampleCount(text) {
    try { var o = JSON.parse(String(text || 'null')); return o && Array.isArray(o.s) ? o.s.length : 0; } catch (e) { return 0; }
  }
  function CardCounts(React, Bootstrap) {
    return function (props) {
      var t = props.t, ent = props.ent;
      var st = React.useState(null), fields = st[0], setFields = st[1];
      var on = React.useState(settings()), s = on[0], setS = on[1];
      React.useEffect(function () {
        var live = true;
        loadSettings(false).then(function (now) {
          if (!live) return null;
          setS(now);
          if (!truthy(now.a7CardFieldCount) && !truthy(now.a8bCardNoteCount) && !(t.files && (truthy(now.a8cCardAltTitleCount) || truthy(now.a8dCardAltStudioCount))) &&
            !(t.prop === 'performer' && truthy(now.a8eCardSampleCount)) && !(t.files && truthy(now.a8fCardBoxCount))) return null;
          return ent.custom_fields ? ent.custom_fields : cardFields(t, String(ent.id));
        }).then(function (f) { if (live && f) setFields(f); }, function () {});
        return function () { live = false; };
      }, [ent.id]);
      var bx = React.useState(null), boxNames = bx[0], setBoxNames = bx[1];
      React.useEffect(function () {
        var live = true;
        if ((ent.stash_ids || []).length) stashBoxNames().then(function (n) { if (live) setBoxNames(n || {}); });
        return function () { live = false; };
      }, [ent.id]);
      var kids = [];
      // `html`: a drawn mark, Core's own SVG text, in place of a character.
      var counter = function (cls, title, mark, count, style, wide, html) {
        kids.push(React.createElement('div', wide ? { key: cls, className: cls, title: title, 'data-gttx-wide': 'true' } : { key: cls, className: cls, title: title },
          React.createElement(Bootstrap.Button, { className: 'minimal', style: CARD_HIGHLIGHT },
            html ? React.createElement('span', { className: 'gttx-card-mark', style: style, dangerouslySetInnerHTML: { __html: html } })
              : React.createElement('span', { className: 'gttx-card-mark', style: style || CARD_MARK }, mark),
            React.createElement('span', null, String(count)))));
      };
      var n = fields && truthy(s.a7CardFieldCount) ? Object.keys(fields).length : 0;
      if (n) counter('gttx-cfields', cardFieldTip(fields), CIRCLED['\u24d5'], n, CARD_CIRCLE);
      var files = t.files && truthy(s.a8CardFileCount) ? ent.files || [] : [];
      if (files.length > 1) counter('gttx-cfiles', cardFileTip(files), '\ud83d\uddac', files.length);
      var notes = fields && truthy(s.a8bCardNoteCount) ? notesOf(fields[(_fieldNames || {}).notes]).list : [];
      if (notes.length) counter('gttx-cnotes', cardNoteTip(notes, ent, t), '\ud83d\uddc8', notes.length, CARD_NOTE_MARK, true);
      // The profile picture counts with the samples (the user, 2026-12-05: "I thought the Face Sample counts always include the Profile
      // picture too"): a picture of their own, which Stash's address tells from its stand-in. Whether a face is read in it only
      // ᝯㄝₓ Face Identifier's gallery knows, and that is not read for a card.
      var counted = fields && t.prop === 'performer' && truthy(s.a8eCardSampleCount);
      var samples = counted ? faceSampleCount(fields[FACE_SAMPLES_FIELD]) : 0, own = counted && ent.image_path && !/[?&]default=true/.test(ent.image_path) ? 1 : 0;
      if (samples + own) counter('gttx-csamples', '# ' + plural(samples + own, 'face') + '\n' + (own ? 'Their profile picture' + (samples ? ' and ' + plural(samples, 'Face ID sample') : '') : plural(samples, 'Face ID sample')) +
        ': what ᝯㄝₓ Face Identifier matches this performer by.' + (own ? ' The picture counts as one whether or not a face is read in it: Review Face ID Samples says which.' : ''),
        '', samples + own, CARD_SVG_MARK, false, SAMPLES_GLYPH);
      // ⓣ and ⓢ, as ⓕ is drawn (the user, 2026-11-18: "Can we have some glyphs for alt-title-count and alt-studio-count? Core
      // settings, On by default"): a scene's alternate titles and alternate studios.
      var altT = fields && t.files && truthy(s.a8cCardAltTitleCount) ? cardAltLines(fields[(_fieldNames || {}).altTitles]) : [];
      if (altT.length) counter('gttx-calttitles', cardAltTip(altT, 'alternate title'), CIRCLED['\u24e3'], altT.length, CARD_CIRCLE);
      var altS = fields && t.files && truthy(s.a8dCardAltStudioCount) ? cardAltLines(fields[(_fieldNames || {}).altStudios]) : [];
      if (altS.length) counter('gttx-caltstudios', cardAltTip(altS, 'alternate studio'), CIRCLED['\u24e2'], altS.length, CARD_CIRCLE);
      // SB over ID with how many stash-ids name the entity (the user, 2026-12-07: "add them as a counter on cards for any entity
      // that supports Stash-ID. Should only count the real links and CF-stash-ID, not the pseudo"): its links in Stash and, on
      // a scene, the stash-ids of the variant custom field - a `pseudo:` line is a variant set ID, not one. Once where both name it.
      var boxOn = truthy(s.a8fCardBoxCount), links = boxOn ? boxLinks(ent.stash_ids, boxNames, t.node) : [];
      var keptIds = boxOn && fields && t.files ? String(fields[(_fieldNames || {}).svrStashId] || '').split('\n').map(trim).filter(function (v) {
        var id = '/' + v.replace(/^.*:/, '');
        return v && v.indexOf('pseudo:') !== 0 && !links.some(function (x) { return x[1].slice(-id.length) === id; });
      }) : [];
      // A variant set ID alone shows too, VS over ID in the bad color (the user, 2026-12-09: "If an entity only has variant set ID, it
      // should be shown ... Green wins over Orange, Orange wins over Red"): beside a stash-id it is still not counted.
      var setIds = boxOn && fields && t.files && !links.length && !keptIds.length ? String(fields[(_fieldNames || {}).svrStashId] || '').split('\n').map(trim).filter(function (v) { return v.indexOf('pseudo:') === 0; }) : [];
      var boxN = links.length + keptIds.length || setIds.length;
      if (boxN) {
        injectStyle();
        counter('gttx-cboxes', (setIds.length ? '# ' + plural(setIds.length, 'variant set ID') + ' only\nNo stash-box knows ' + (setIds.length === 1 ? 'this one' : 'these') +
          ': the variant custom field holds an id made in this Stash, which names the scene\'s variant set and nothing on a stash-box.\n' + setIds.map(tipEsc).join('\n')
          : '# ' + plural(links.length + keptIds.length, 'stash-id') + '\n') +
          links.map(function (x) { return tipEsc(tipText(x[0])) + ' :: ' + tipEsc(x[1]); }).concat(keptIds.map(function (v) {
            var at = /^([^\/\s:]+\.[^\/\s:]+):([^\s:\/]+)$/.exec(v);
            return 'In its custom field :: ' + tipEsc(at ? 'https://' + at[1] + '/' + t.node + '/' + at[2] : v);
          })).join('\n'), '', boxN, { marginRight: '7px', lineHeight: 1, fontSize: '1.16em', display: 'inline-block', verticalAlign: 'middle', position: 'relative', top: '-.12em' }, false,
          '<span class="gttx-sbid' + (links.length ? '' : keptIds.length ? ' gttx-sbid-field' : ' gttx-sbid-pseudo') + '" style="margin-left:0"><span>' + (setIds.length ? 'VS' : 'SB') + '</span><span>ID</span></span>');
      }
      if (!kids.length) return null;
      if (!props.own) return React.createElement(React.Fragment, null, kids);
      return React.createElement(React.Fragment, null, React.createElement('hr', { key: 'gttx-card-hr' }),
        React.createElement(Bootstrap.ButtonGroup, { key: 'gttx-card-group', className: 'card-popovers' }, kids));
    };
  }

  // The card's `card-popovers` group, found in what Stash rendered and rebuilt with `extra`
  // as its last child; null where it has none.
  function intoCardPopovers(React, el, extra) {
    if (!React.isValidElement(el)) return null;
    var kids = el.props && el.props.children;
    if (/(^|\s)card-popovers(\s|$)/.test(String((el.props && el.props.className) || ''))) {
      return React.cloneElement(el, null, React.Children.toArray(kids).concat([extra]));
    }
    if (kids == null) return null;
    var arr = React.Children.toArray(kids);
    for (var i = 0; i < arr.length; i++) {
      var placed = intoCardPopovers(React, arr[i], extra);
      if (placed) { arr[i] = placed; return React.cloneElement(el, null, arr); }
    }
    return null;
  }

  var _cardsPatched = false;
  function installCardCounts() {
    var api = window.PluginApi;
    if (_cardsPatched || !api || !api.patch || typeof api.patch.after !== 'function') return;
    var React = api.React, Bootstrap = (api.libraries || {}).Bootstrap;
    if (!React || !React.cloneElement || !Bootstrap || !Bootstrap.Button || !Bootstrap.ButtonGroup) return;
    _cardsPatched = true;
    var Counts = CardCounts(React, Bootstrap);
    CARD_TYPES.forEach(function (t) {
      api.patch.after(t.patch, function (props) {
        var result = arguments[arguments.length - 1];
        try {
          var ent = props && props[t.prop];
          // A compact card draws no counters of its own, so it gets none of ours either.
          if (!ent || ent.id == null || props.compact) return result;
          var mine = function (own) { return React.createElement(Counts, { key: 'gttx-card-counts', t: t, ent: ent, own: own }); };
          if (!t.whole) {
            return intoCardPopovers(React, result, mine(false)) || React.createElement(React.Fragment, null, result, mine(true));
          }
          if (!React.isValidElement(result) || !result.props || !('popovers' in result.props)) return result;
          var pop = result.props.popovers;
          return React.cloneElement(result, { popovers: (pop && intoCardPopovers(React, pop, mine(false))) ||
            React.createElement(React.Fragment, null, pop, mine(!pop)) });
        } catch (e) {
          fail(e);
          return result;
        }
      });
    });
  }

  function settingsTick(group) {
    CORE_PAGE.decorate(group);
    devFieldTick();
    journalRowTick(group);
    namesRowTick(group);
    globalsRowTick(group);
    transferRowTick(group);
  }

  // ── Every plugin's own chrome ─────────────────────────────────────────────
  //
  // What each ᝯㄝₓ plugin used to carry a copy of - near-identical copies that had
  // drifted only in renamed locals and inlined helpers: its settings group, its task
  // buttons on Settings → Tasks, Escape on its dialogs, the bulk-edit lease, its
  // installed version, its console gate, and the two fetch-interception helpers. Each takes
  // the caller's identity - id, name, class prefix, tasks - so the classes and ids on the
  // page are exactly the ones each plugin's own CSS and suites already use.

  var BTN_VARIANTS = /\bbtn-(secondary|primary|success|info|light|dark|link|warning)\b/g;
  var LEASE_TTL_MS = 300000;      // a lease lapses on its own, so a crashed run cannot hold the others off

  // `o`: { id, name, shortName, version, prefix, keys, tasks, readmeUrl, readmeLabel,
  // injectStyle, headingText }. `headingText(h3)` is what the group's heading says, for a
  // plugin that puts a node of its own inside that h3; the raw text by default. `keys` are the plugin's setting keys, which find its group by id; with
  // none (a plugin that has no settings) the group is found by its heading alone. `tasks`
  // are its task captions, which tell Settings → Tasks - headed with the same name - apart.
  // Returns `group()`, the plugin's settings group or null, and `decorate(group)`: the
  // description split into paragraphs with the rest behind Show more, each multi-paragraph
  // setting reduced to its summary with the rest in a hover box, the red banner when the
  // script running is not the one installed, and the labeled README link.
  function settingsPage(o) {
    if (o.id) _running[o.id] = true;
    var P = o.prefix;
    var keys = o.keys || [];
    var tasks = o.tasks || [];
    if (o.id && P) _linkPages.push({ id: o.id, name: o.name, prefix: P, tasks: tasks });
    var cls = function (n) { return P + '-' + n; };
    var headingText = o.headingText || function (h3) {
      return h3 && h3.textContent != null ? String(h3.textContent) : '';
    };

    function headingIsOurs(text) {
      var t = String(text == null ? '' : text).trim();
      if (t === o.name) return true;
      return t.replace(/\s*\([^()]*\)$/, '').replace(/\s+undefined$/, '').trim() === o.name;
    }

    // Settings → Tasks heads its group with the same name; the task buttons are what say
    // which page this is.
    function hasTaskButton(node) {
      var buttons = node && node.querySelectorAll ? node.querySelectorAll('button') : [];
      for (var i = 0; i < buttons.length; i++) {
        // A plugin's own button naming a task (`settingButton`: CFBE's on Locked Custom Fields) is no task of Stash's.
        if (!buttons[i]._coopOwner && tasks.indexOf(String(buttons[i].textContent || '').trim()) !== -1) return true;
      }
      return false;
    }

    function group() {
      // While a ᝯㄝₓ dialog covers the page there is no settings group to draw on: every plugin's tick asks once a
      // second, and its search of every heading over a dialog's tens of thousands of lines was most of what was left
      // of an Apply's page work.
      if (dialogOpen()) return null;
      // Every key rather than one named one: a release can rename every setting a plugin
      // has, and a single named anchor is exactly what such a rename breaks.
      var node = null, d, i;
      for (i = 0; i < keys.length && !node; i++) node = settingElement(o.id, keys[i]);
      for (d = 0; node && d < 10; d++, node = node.parentElement) {
        if (hasClass(node, 'setting-group')) return node;
      }
      // A Stash that sets no setting ids, or a plugin with no settings: the group headed
      // with the plugin's name that is not the Tasks page's. Every such heading, not the
      // first: Settings → Tasks can be in the document too, ahead of ours, and stopping at
      // it left a plugin with no settings - found by its heading alone - decorating nothing.
      var heads = document.querySelectorAll ? document.querySelectorAll('h3') : [];
      for (i = 0; i < heads.length; i++) {
        if (!headingIsOurs(headingText(heads[i]))) continue;
        for (node = heads[i], d = 0; node && d < 10 && !hasClass(node, 'setting-group'); d++) node = node.parentElement;
        var g = node && hasClass(node, 'setting-group') ? node : heads[i].parentElement;
        if (g && !hasTaskButton(g)) return g;
      }
      return null;
    }

    function split(g) {
      var sub = byClass(g, 'sub-heading');
      if (!sub) return;
      var kids = sub.childNodes || [];
      if (kids.length && hasClass(kids[0], cls('p'))) return;           // already split
      var text = sub.textContent || '';
      if (text.indexOf('\n') === -1) return;                            // nothing to split
      sub.textContent = '';
      text.split(/\n{2,}/).forEach(function (para) {
        var t = tipText(para);
        if (t) sub.appendChild(valueProse(el('div', cls('p')), t, true));
      });
    }

    function collapse(g) {
      var sub = byClass(g, 'sub-heading');
      if (!sub) return;
      var kids = sub.childNodes || [], paras = 0;
      for (var i = 0; i < kids.length; i++) if (hasClass(kids[i], cls('p'))) paras++;
      if (paras < 2 || document.getElementById(cls('desc-toggle'))) return;
      // A re-render drops the button and the class together, so the description returns
      // to collapsed rather than to a half-state with no way out of it.
      toggleClass(sub, cls('desc-collapsed'), true);
      var btn = el('button', cls('desc-toggle'), 'Show more');
      btn.id = cls('desc-toggle');
      btn.type = 'button';
      btn.addEventListener('click', function (e) {
        if (e && e.preventDefault) e.preventDefault();
        if (e && e.stopPropagation) e.stopPropagation();
        var open = hasClass(sub, cls('desc-collapsed'));
        toggleClass(sub, cls('desc-collapsed'), !open);
        btn.textContent = open ? 'Show less' : 'Show more';
      });
      sub.appendChild(btn);
    }

    function tipTrigger(node, row) {
      if (!node || node._gttxTipWired) return;
      node._gttxTipWired = true;
      var toggle = function (on) { var sub = byClass(row, 'sub-heading'); if (sub) toggleClass(sub, cls('tip-open'), on); };
      hoverFocus(node, function () { toggle(true); }, function () { toggle(false); });
    }

    // A setting with more than one paragraph shows its first on the row; the rest opens in
    // a box from the ⓘ mark, the summary, or the setting's name.
    function tip(key) {
      var row = settingRow(o.id, key);
      var sub = row && byClass(row, 'sub-heading');
      if (!sub) return;
      var kids = sub.childNodes || [];
      if (kids.length && hasClass(kids[0], cls('sum'))) return;         // already ours
      var text = sub.textContent || '';
      var cut = text.indexOf('\n\n');
      if (cut === -1) {
        // One paragraph: nothing to hide, but a switch's value in it is drawn as one.
        SWITCH_VALUE.lastIndex = 0;
        if (!SWITCH_VALUE.test(text) || (kids.length && hasClass(kids[0], cls('one')))) return;
        sub.textContent = '';
        sub.appendChild(valueProse(el('span', cls('one')), tipText(text), true));
        return;
      }
      var summary = tipText(text.slice(0, cut));
      var detail = text.slice(cut + 2).split(/\n{2,}/).map(tipText).filter(function (p) { return !!p; }).join('\n\n');
      if (!summary || !detail) return;
      sub.textContent = '';
      toggleClass(sub, cls('tipped'), true);
      var sum = valueProse(el('span', cls('sum')), summary, true);
      sub.appendChild(sum);
      // tabIndex, so the box can be reached and read without a mouse. A sibling of the
      // mark rather than a child, which would inherit an inline span's clipping.
      var mark = el('span', cls('tip'), 'ⓘ');
      mark.tabIndex = 0;
      sub.appendChild(mark);
      sub.appendChild(valueProse(el('span', cls('tipbox')), detail, true));
      tipTrigger(mark, row);
      tipTrigger(sum, row);
      tipTrigger(row.querySelector ? row.querySelector('h3') : null, row);
    }

    function installedFromHeading(g) {
      var h3 = g && g.querySelector ? g.querySelector('h3') : null;
      var m = /\(([^()]+)\)$/.exec(headingText(h3).trim());
      return m ? m[1].trim() : null;
    }

    function stale(g) {
      var installed = installedFromHeading(g);
      var node = document.getElementById(cls('stale-notice'));
      ensureReloadUiButton(o.id, g, !!installed && installed !== o.version);
      // No parenthesised version on the heading means Settings → Tasks, which heads its
      // group with the bare name - not a mismatch, and nothing to say.
      if (!installed || installed === o.version) {
        if (node && node.parentNode) node.parentNode.removeChild(node);
        return;
      }
      var sub = byClass(g, 'sub-heading');
      var parent = sub && sub.parentNode ? sub.parentNode : g;
      var before = sub && sub.parentNode ? sub : g.firstChild;
      if (node && node.parentNode === parent) return;
      if (node && node.parentNode) node.parentNode.removeChild(node);
      var box = el('div', cls('stale'), '⚠ This page is still running ' + o.shortName + ' ' + o.version + ', but ' +
        installed + ' is installed. Press Ctrl+Shift+R (⌘+Shift+R on a Mac) to reload it: your browser has cached ' +
        'the older script, and everything this plugin does until then is that older code.');
      box.id = cls('stale-notice');
      parent.insertBefore(box, before);
    }

    function readme(g) {
      if (document.getElementById(cls('readme-link'))) return;
      var link = el('a', cls('readme'), o.readmeLabel);
      link.id = cls('readme-link');
      link.href = o.readmeUrl;
      link.target = linkTarget();
      link.rel = 'noreferrer';
      link.title = '# Open this plugin\'s documentation for the version it was published at';
      link.style = 'display:inline-block;margin-top:.35rem;font-size:var(--gttx-fs-body,.8rem);';
      var sub = byClass(g, 'sub-heading');
      if (sub && sub.parentNode) { sub.parentNode.insertBefore(link, sub.nextSibling); return; }
      var header = byClass(g, 'setting');
      var box = header && header.childNodes && header.childNodes[0];
      (box || g).appendChild(link);
    }

    // Verbose Descriptions off: the group's description and each setting's are hidden (`gttx-terse`, a class of Core's own
    // sheet, whichever plugin's group it is) and stand as the tooltip of the name they were under. The line saying what a
    // row's settings hold now is no `.sub-heading` and stays. Nothing is touched until Core's settings are read.
    function terse(g) {
      if (!_settings) return;
      var off = !truthy(settings().a4kVerboseDescriptions), rows = g.querySelectorAll ? g.querySelectorAll('.setting') : [];
      if (!off && !hasClass(g, 'gttx-terse')) return;
      injectStyle();
      toggleClass(g, 'gttx-terse', off);
      for (var i = 0; i < rows.length; i++) {
        var h = rows[i].querySelector('h3'), sub = byClass(rows[i], 'sub-heading');
        if (!h || !sub) continue;
        if (!off) { if (h._gttxDesc) { h.removeAttribute('title'); h._gttxDesc = null; } continue; }
        var sum = byClass(sub, cls('sum')), box = byClass(sub, cls('tipbox'));
        var text = trim(sum && box ? sum.textContent + '\n\n' + box.textContent : String(sub.textContent || '').replace(/Show (more|less)$/, ''));
        if (!text || h._gttxDesc === text || (h.getAttribute('title') && !h._gttxDesc)) continue;
        h._gttxDesc = text;
        h.setAttribute('title', '# ' + tipEsc(trim(h.textContent)) + '\n' + tipEsc(text));
      }
    }

    // Every tick, not only when something is missing: React re-renders this panel on any
    // settings change, and the class is what makes the paragraph breaks visible.
    function decorate(g) {
      if (!g) return;
      if (o.injectStyle) o.injectStyle();
      if (!hasClass(g, cls('own-group'))) toggleClass(g, cls('own-group'), true);
      split(g);
      collapse(g);          // after the split: it counts the paragraphs
      fold(g);
      keys.forEach(tip);
      terse(g);             // after the tips: it reads what they drew
      stale(g);             // before the README link, which outlives it
      readme(g);
    }

    // A Stash that folds plugin groups folds only those with a setting or hook of their own in the
    // `.yml`; a plugin whose every setting is in a dialog got no chevron and stood open among
    // folded siblings. One with no settings at all has nothing to fold and gets none. Fold Every
    // ᝯㄝₓ Plugin's Settings (`a4bFoldGroups`) folds every group with settings, on any Stash. Such a group is given Stash's own chevron and click, folded to start as
    // theirs are - and only where some other group on the page folds, so a Stash that folds none
    // is left alone. The fold is a class on the group: React leaves a class it did not set.
    function fold(g) {
      var head = childByClass(g, 'setting'), section = childByClass(g, 'collapsible-section');
      if (!head || !section) return;
      // Nothing to fold: a plugin with no settings at all. Its rows are anywhere under the section - a
      // `.yml` setting's in Stash's `div.plugin-settings`, a dialog row of ours straight in it.
      var bare = !(section.querySelector && section.querySelector('.setting')), was = document.getElementById(cls('fold'));
      // The room kept for a chevron gives way to the chevron once a row has come: a dialog row is drawn a tick after the group.
      if (was && (bare || !hasClass(was, 'gttx-fold-gap'))) return;
      if (was && was.parentNode) was.parentNode.removeChild(was);
      if (hasClass(g, 'collapsible')) return;
      // Fired here, as `linkTarget` fires it: a page with no other reason to read Core's settings would
      // read the switch off forever. The fold comes on the tick after the read.
      if (!_settings && !_settingsInFlight) {
        try { loadSettings(false); } catch (e) { /* a settings read is never fatal */ }
      }
      // Its sibling plugin groups only: Settings → Tasks folds groups of its own (Scan, Generate) and
      // can be in the document too, which on 0.31 gave one plugin a chevron among unfolded groups.
      var groups = (g.parentNode && g.parentNode.childNodes) || [];
      var folds = truthy(settings().a4bFoldGroups) || truthy(settings().a0SuiteGroup);
      for (var i = 0; i < groups.length && !folds; i++) folds = groups[i] !== g && hasClass(groups[i], 'collapsible');
      if (!folds) return;
      injectStyle();
      var btn = el('button', 'btn btn-minimal setting-group-collapse-button gttx-fold-btn');
      btn.id = cls('fold');
      btn.type = 'button';
      btn.innerHTML = CHEVRON_SVG;
      var right = head.childNodes && head.childNodes.length > 1 ? head.childNodes[head.childNodes.length - 1] : head;
      // Nothing to fold, among groups that fold: the chevron's room is kept, unseen and out of reach, so this row's
      // Disable button stands under its siblings' (the user, 2026-12-06: "its [Disable] button is not align with other plugins vertically").
      if (bare) {
        btn.className += ' gttx-fold-gap';
        btn.disabled = true;
        btn.tabIndex = -1;
        btn.setAttribute('aria-hidden', 'true');
        right.appendChild(btn);
        return;
      }
      var set = function (folded) {
        toggleClass(g, 'gttx-folded', folded);
        btn.title = folded ? 'Show this plugin\'s settings' : 'Hide this plugin\'s settings';
      };
      btn.addEventListener('click', function (ev) {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        set(!hasClass(g, 'gttx-folded'));
      });
      // The heading's click as Stash's: anywhere on it but a button or a link.
      head.addEventListener('click', function (ev) {
        for (var t = ev && ev.target; t && t !== head; t = t.parentNode) {
          var n = String(t.nodeName || '').toLowerCase();
          if (n === 'button' || n === 'a') return;
        }
        set(!hasClass(g, 'gttx-folded'));
      });
      toggleClass(g, 'gttx-foldable', true);
      g._gttxFoldSet = set;   // the suite's remembered state is put back through it (`suiteTick`)
      right.appendChild(btn);
      set(true);
    }

    return { group: group, decorate: decorate, tip: tip, installedFromHeading: installedFromHeading };
  }

  // Font Awesome's chevron-down, which Stash's own fold button draws; turned up while open.
  var CHEVRON_SVG = '<svg class="svg-inline--fa fa-fw" viewBox="0 0 512 512" aria-hidden="true" focusable="false" ' +
    'style="height:1em;"><path fill="currentColor" d="M233.4 406.6c12.5 12.5 32.8 12.5 45.3 0l192-192c12.5-12.5 ' +
    '12.5-32.8 0-45.3s-32.8-12.5-45.3 0L256 338.7 86.6 169.4c-12.5-12.5-32.8-12.5-45.3 0s-12.5 32.8 0 45.3l192 192z"/></svg>';

  // ── The ᝯㄝₓ suite under one heading ──────────────────────────────────────
  //
  // Gather the ᝯㄝₓ Suite Under One Heading (`a0SuiteGroup`, off): on Settings → Plugins and Settings →
  // Tasks, one heading of ours - "ᝯㄝₓ Suite For Stash (Core: <its version>)", or the plugin with the latest
  // release date if newer than Core's - in front of the first ᝯㄝₓ group, folded to start, every ᝯㄝₓ
  // group beneath it folded to start too. Nothing of Stash's is moved: the heading is one node of ours
  // beside React's groups, the rest classes (React leaves a class it did not set), all checked again
  // every tick; switched off, the next tick takes the heading and the classes away.
  // Each fold is remembered in Core's own stored settings (`z1SuiteFolds`, `{ "settings|ᝯㄝₓ Core": true }`,
  // true = open), so it is the same in every browser: one write a moment after the clicks stop, named
  // `…State` so Undo History leaves it out, and carried into a save of Core's settings from Stash's page
  // (`suiteCarry`), whose copy of the map is the one it opened with.
  // A group's fold is Stash's own where Stash folds it (its button pressed, its `show` read) or Core's
  // (`fold`, the `gttx-folded` class); a group neither folds is left as it is.
  var SUITE_NAME = 'ᝯㄝₓ Suite For Stash', SUITE_KEY = 'z1SuiteFolds', SUITE_SAVE_MS = 1500;
  var SUITE_ABBR = { GTTxCore: 'Core', CustomFieldsBulkEditor: 'CFBE', DeSpicer: 'DSP', EntityNameMaintainer: 'ENM',
    FindEntitiesByTextContent: 'FRETC', MergePerformerTagsToScenes: 'MPTTS', NormalizeParentTags: 'NPT', OrphanCleanup: 'OC',
    PerformerAutoTag: 'PAT', PropagateTagsAndPerformers: 'PTP2RE', SceneFilenameManager: 'SFM', SceneVariants: 'SVR',
    StashBoxSync: 'SBS', TagBundleClipboard: 'TBC', TagHarmonizer: 'THM', GroupOrganizer: 'GRO', AlternateTitlesAndStudios: 'ATS', Annotator: 'ANN', FaceIdentifier: 'FID', FindDuplicateUrls: 'FDU' };
  var _suiteFolds = null, _suiteSaveTimer = null, _suiteSaveFailed = false, _suiteLabel = null, _suitePkgs = null;

  // Each plugin's release date, as Stash's package list gives it (`GTTx-Core` → `GTTxCore`); a plugin
  // copied in by hand has none there, and then Core is named.
  function suiteLabel() {
    if (!_suitePkgs) {
      _suitePkgs = gqlRequest('query GTTxSuitePackages { installedPackages(type: Plugin) { package_id version date } }', null)
        .then(function (d) {
          var best = { id: PLUGIN_ID, version: PLUGIN_VERSION, at: -Infinity };
          var rows = ((d || {}).installedPackages || []).map(function (p) {
            var raw = String(p.package_id || '').replace(/^GTTx-/, '');
            return { id: raw === 'Core' ? PLUGIN_ID : raw, version: String(p.version || '').replace(/-[0-9a-f]{7,}$/, ''), at: Date.parse(p.date) };
          }).filter(function (p) { return GTTX_IDS.indexOf(p.id) !== -1 && isFinite(p.at); })
            .sort(function (a, b) { return GTTX_IDS.indexOf(a.id) - GTTX_IDS.indexOf(b.id); });
          rows.forEach(function (p) { if (p.id === PLUGIN_ID) best.at = p.at; });
          // Core when it is the latest or as late; else the latest - on a tie, the first in the suite's order.
          rows.forEach(function (p) { if (p.id !== PLUGIN_ID && p.at > best.at) best = p; });
          _suiteLabel = suiteLabelOf(best.id, best.id === PLUGIN_ID ? PLUGIN_VERSION : best.version);
        }, function () { _suiteLabel = suiteLabelOf(PLUGIN_ID, PLUGIN_VERSION); });
    }
    return _suiteLabel || suiteLabelOf(PLUGIN_ID, PLUGIN_VERSION);
  }
  function suiteLabelOf(id, version) { return SUITE_NAME + ' (' + (SUITE_ABBR[id] || id) + ': ' + version + ')'; }

  // A ᝯㄝₓ group: its own heading starts with the mark. On Settings → Plugins it carries the version in
  // brackets, on Settings → Tasks the bare name - which is what tells the two lists apart.
  function suiteMember(g) {
    if (!hasClass(g, 'setting-group') || hasClass(g, 'gttx-suite-head')) return null;
    var head = childByClass(g, 'setting'), h3 = head && head.querySelector ? head.querySelector('h3') : null;
    var text = h3 ? String(h3.textContent || '').trim() : '';
    if (text.indexOf('ᝯㄝₓ ') !== 0) return null;
    var v = /\s*\((\d+\.\d+[^)]*)\)/.exec(text);
    return { kind: v ? 'settings' : 'tasks', name: v ? text.slice(0, v.index).trim() : text, version: v ? v[1] : null };
  }

  // A ᝯㄝₓ plugin's group on the page: Settings → Tasks holds no group of Core's, and its suite heading needs
  // Core's settings all the same - opened first, or reloaded there, it read the switch as off.
  function suiteOnPage() {
    var all = document.querySelectorAll ? document.querySelectorAll('.setting-group') : [];
    for (var i = 0; i < all.length; i++) if (suiteMember(all[i])) return true;
    return false;
  }

  // Verbose Descriptions off, on Settings → Tasks: each ᝯㄝₓ task's description is hidden and stands as the tooltip of the task's
  // name, as a setting's does on Settings → Plugins (the user, 2026-12-09: "When verbosity is Off, the GTTx SP task still extra
  // verbose descriptions"). The class is on the task's row: a tasks group has no description of its own.
  function taskTerseTick() {
    if (!_settings || dialogOpen()) return;
    var off = !truthy(settings().a4kVerboseDescriptions), all = document.querySelectorAll ? document.querySelectorAll('.setting-group') : [];
    for (var i = 0; i < all.length; i++) {
      var m = suiteMember(all[i]), rows = m && m.kind === 'tasks' && all[i].querySelectorAll ? all[i].querySelectorAll('.setting') : [];
      for (var j = 0; j < rows.length; j++) {
        var row = rows[j], h = row.querySelector('h3'), sub = byClass(row, 'sub-heading');
        if (!h || !sub || (!off && !hasClass(row, 'gttx-terse'))) continue;
        if (off) injectStyle();
        toggleClass(row, 'gttx-terse', off);
        if (!off) { if (h._gttxDesc) { h.removeAttribute('title'); h._gttxDesc = null; } continue; }
        var text = trim(String(sub.textContent || '').replace(/Show (more|less)$/, ''));
        if (!text || h._gttxDesc === text || (h.getAttribute('title') && !h._gttxDesc)) continue;
        h._gttxDesc = text;
        h.setAttribute('title', '# ' + tipEsc(trim(h.textContent)) + '\n' + tipEsc(text));
      }
    }
  }

  // Open, shut, or between (a fold of Stash's still sliding): null where the group does not fold.
  function suiteFoldOf(g) {
    var section = childByClass(g, 'collapsible-section');
    if (hasClass(g, 'collapsible') && section) {
      if (hasClass(section, 'collapsing')) return { busy: true };
      return { open: hasClass(section, 'show') };
    }
    if (hasClass(g, 'gttx-foldable')) return { open: !hasClass(g, 'gttx-folded') };
    return null;
  }
  function suiteSetFold(g, open) {
    if (hasClass(g, 'collapsible')) {
      var btns = g.querySelectorAll ? g.querySelectorAll('.setting-group-collapse-button') : [];
      for (var i = 0; i < btns.length; i++) if (!hasClass(btns[i], 'gttx-fold-btn')) { btns[i].click(); return; }
      return;
    }
    if (g._gttxFoldSet) g._gttxFoldSet(!open); else toggleClass(g, 'gttx-folded', !open);
  }

  function suiteRemember(key, open) {
    if (_suiteFolds[key] === open) return;
    _suiteFolds[key] = open;
    clearTimeout(_suiteSaveTimer);
    _suiteSaveTimer = setTimeout(function () {
      writePluginSettings(PLUGIN_ID, (function () { var o = {}; o[SUITE_KEY] = JSON.stringify(_suiteFolds); return o; }()), 'GTTxSuiteState')
        .then(function () { _suiteSaveFailed = false; }, function (e) {
          if (_suiteSaveFailed) return;
          _suiteSaveFailed = true;
          if (window.console && console.warn) console.warn('[gttxcore] the suite\'s folds could not be saved; they stay as shown', e);
        });
    }, SUITE_SAVE_MS);
  }

  // Stash's settings page saves the copy of Core's map it opened with: the folds remembered since go
  // with it rather than being put back to that copy.
  function suiteCarry(init) {
    if (!_suiteFolds || !init || typeof init.body !== 'string') return init;
    try {
      var body = JSON.parse(init.body), v = body.variables || {};
      if ((v.plugin_id || v.id) !== PLUGIN_ID || !v.input || typeof v.input !== 'object' || /GTTxSuiteState/.test(body.query || '')) return init;
      v.input[SUITE_KEY] = JSON.stringify(_suiteFolds);
      var out = {};
      for (var k in init) if (hasOwn(init, k)) out[k] = init[k];
      out.body = JSON.stringify(body);
      return out;
    } catch (e) { return init; }
  }

  function suiteHeadFor(kind, container) {
    var heads = container.childNodes || [];
    for (var i = 0; i < heads.length; i++) if (hasClass(heads[i], 'gttx-suite-head')) return heads[i];
    var g = el('div', 'setting-group gttx-suite-head');
    g.setAttribute('data-gttx-suite', kind);
    var row = g.appendChild(el('div', 'setting'));
    var left = row.appendChild(el('div'));
    g._gttxH3 = left.appendChild(el('h3'));
    g._gttxSub = left.appendChild(el('div', 'sub-heading'));
    var btn = row.appendChild(el('div')).appendChild(el('button', 'btn btn-minimal setting-group-collapse-button gttx-fold-btn'));
    btn.type = 'button';
    btn.innerHTML = CHEVRON_SVG;
    g._gttxBtn = btn;
    // The heading's click, as a group's: anywhere on it but a link.
    row.addEventListener('click', function (ev) {
      for (var t = ev && ev.target; t && t !== row; t = t.parentNode) if (String(t.nodeName || '').toLowerCase() === 'a') return;
      suiteRemember('suite|' + kind, hasClass(g, 'gttx-folded'));
      suiteTick();
    });
    return g;
  }

  // ── The ᝯㄝₓ plugins in order ─────────────────────────────────────────────
  //
  // On Settings → Plugins and Settings → Tasks, Core's group first, then the other ᝯㄝₓ plugins in `SUITE_ORDER` - the user's
  // order (2026-11-24): the plugins used on any entity at any time, then those of a curation pass in the order it runs them, what
  // writes to files or deletes last. One the list does not name comes after them, by version, the highest number first, a tie
  // by name, as all of them were ordered before (the user, 2026-11-09). By plugin id: a name is its manifest's to change.
  // Stash lists plugins by name (Settings → Plugins, since its #7018) or as it read their folders (a released Stash, and Settings → Tasks),
  // so one named or filed before Core - Alternate Titles & Studios - came first. React's groups stay where React put them:
  // every child of the list gets a CSS `order`, the ᝯㄝₓ block keeping the place of its first group, everything else its own.
  // The list is Bootstrap's `.card`, a flex column, on Settings → Tasks and a released Stash's Settings → Plugins; develop's wraps
  // its groups in a plain block `div` (its filterable list), made a flex column here once - a column of full-width blocks either
  // way. Keyboard focus still follows Stash's order.
  // A group's id is read off the `plugin-<id>-<key>` id Stash gives each of its settings and its version off its heading
  // (Settings → Plugins); where either is missing - Settings → Tasks, a group whose settings are not drawn - both come from
  // Stash's plugin list, read once a page.
  var ORDER_STEP = 100, _orderKnown = null, _orderAsked = false;
  var SUITE_ORDER = ['CustomFieldsBulkEditor', 'TagBundleClipboard', 'FindEntitiesByTextContent', 'Annotator', 'FindDuplicateUrls', 'TagHarmonizer',
    'NormalizeParentTags', 'StashBoxSync', 'FaceIdentifier', 'EntityNameMaintainer', 'PerformerAutoTag', 'MergePerformerTagsToScenes',
    'PropagateTagsAndPerformers', 'SceneVariants', 'GroupOrganizer', 'AlternateTitlesAndStudios', 'SceneFilenameManager',
    'OrphanCleanup', 'DeSpicer'];
  // A plugin's place in the list, or the list's length for one it does not name.
  function suiteRank(id) { var i = SUITE_ORDER.indexOf(id); return i < 0 ? SUITE_ORDER.length : i; }
  // Stash's plugins by name, `{ id, v }` each: null until the list is in.
  function orderKnown() {
    if (!_orderAsked) {
      _orderAsked = true;
      gqlRequest('query GTTxPluginOrder { plugins { id name version } }', null).then(function (d) {
        var m = {};
        ((d || {}).plugins || []).forEach(function (p) { if (p && p.name) m[String(p.name)] = { id: String(p.id || ''), v: String(p.version || '') }; });
        _orderKnown = m;
      }, function () { _orderKnown = {}; });
    }
    return _orderKnown;
  }
  function versionParts(v) { return String(v || '').replace(/-.*$/, '').split('.').map(function (x) { return parseInt(x, 10) || 0; }); }
  // Negative where `a` is the higher version.
  function versionDesc(a, b) {
    var x = versionParts(a), y = versionParts(b);
    for (var i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (y[i] || 0) - (x[i] || 0);
    return 0;
  }
  function orderTick() {
    if (!/^\/settings/.test(window.location.pathname) || !document.querySelectorAll) return;
    var all = document.querySelectorAll('.setting-group'), boxes = [];
    for (var i = 0; i < all.length; i++) if (suiteMember(all[i]) && boxes.indexOf(all[i].parentNode) === -1) boxes.push(/** @type {any} */ (all[i].parentNode));
    boxes.forEach(function (box) {
      var kids = [], members = [], first = -1, need = false;
      // Every child but text and comments: a node of ours among React's takes a place too.
      for (var c = box.firstChild; c; c = c.nextSibling) if (c.nodeType !== 3 && c.nodeType !== 8) kids.push(c);
      kids.forEach(function (k, n) {
        var m = suiteMember(k);
        if (!m) return;
        if (first < 0) first = n;
        var own = k.querySelector ? k.querySelector('[id^="plugin-"]') : null, id = (/^plugin-([^-]+)-/.exec(own ? String(own.id) : '') || [])[1] || '';
        if (!id || !m.version) need = true;
        members.push({ g: k, name: m.name, id: id, v: m.version });
      });
      if (need) {
        var known = orderKnown();
        if (!known) return;   // the list asked for: ordered on a tick once it is in
        members.forEach(function (it) { var p = known[it.name] || {}; if (!it.id) it.id = p.id || ''; if (!it.v) it.v = p.v || ''; });
      }
      members.sort(function (a, b) {
        if ((a.name === PLUGIN_NAME) !== (b.name === PLUGIN_NAME)) return a.name === PLUGIN_NAME ? -1 : 1;
        return suiteRank(a.id) - suiteRank(b.id) || versionDesc(a.v, b.v) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
      });
      if (!box._gttxOrderFlex && window.getComputedStyle && box.style) {
        box._gttxOrderFlex = true;
        if (window.getComputedStyle(box).display === 'block') { box.style.display = 'flex'; box.style.flexDirection = 'column'; }
      }
      var place = function (n, o) { var s = String(o); if (n.style.order !== s) n.style.order = s; };
      kids.forEach(function (k, n) { if (!suiteMember(k)) place(k, n * ORDER_STEP); });
      members.forEach(function (it, r) { place(it.g, first * ORDER_STEP + Math.min(r, ORDER_STEP - 1)); });
    });
  }

  function suiteTick() {
    var on = truthy(settings().a0SuiteGroup);
    var all = document.querySelectorAll ? document.querySelectorAll('.setting-group') : [];
    if (!on) {
      for (var i = 0; i < all.length; i++) {
        var x = all[i];
        if (hasClass(x, 'gttx-suite-head')) { if (x.parentNode) x.parentNode.removeChild(x); continue; }
        toggleClass(x, 'gttx-suite-hidden', false);
        toggleClass(x, 'gttx-suite-member', false);
        // A group Core folded for the suite is opened again, as it stood before.
        if (x._gttxSuite && hasClass(x, 'gttx-foldable') && x._gttxFoldSet) x._gttxFoldSet(false);
        x._gttxSuite = null;
      }
      return;
    }
    if (!_suiteFolds) {
      if (!_settings) return;   // the remembered folds are read with Core's settings: wait for them
      try { _suiteFolds = JSON.parse((_pluginsRaw[PLUGIN_ID] || {})[SUITE_KEY] || '{}') || {}; } catch (e) { _suiteFolds = {}; }
      if (typeof _suiteFolds !== 'object' || Array.isArray(_suiteFolds)) _suiteFolds = {};
    }
    injectStyle();
    var label = suiteLabel(), lists = [];
    for (var j = 0; j < all.length; j++) {
      var g = all[j], m = suiteMember(g);
      if (!m) continue;
      var list = null;
      for (var q = 0; q < lists.length; q++) if (lists[q].container === g.parentNode) list = lists[q];
      if (!list) lists.push(list = { container: g.parentNode, kind: m.kind, groups: [] });
      list.groups.push({ g: g, key: m.kind + '|' + m.name });
    }
    lists.forEach(function (block) {
      var head = suiteHeadFor(block.kind, block.container), first = block.groups[0].g;
      if (first.previousSibling !== head) block.container.insertBefore(head, first);
      var open = _suiteFolds['suite|' + block.kind] === true, stale = 0;
      block.groups.forEach(function (it) {
        var grp = it.g, warn = !!(grp.querySelector && grp.querySelector('[id$="-stale-notice"]'));
        if (warn) stale++;
        // A group warning that the page runs an older script stays in view, the suite folded or not.
        toggleClass(grp, 'gttx-suite-hidden', !open && !warn);
        toggleClass(grp, 'gttx-suite-member', true);
        var st = suiteFoldOf(grp);
        if (!st || st.busy) return;
        var mem = grp._gttxSuite;
        if (!mem || mem.key !== it.key) {
          // First seen - the page drawn, or redrawn by React: the remembered fold, shut if none.
          var want = _suiteFolds[it.key] === true;
          grp._gttxSuite = { key: it.key, last: want, at: Date.now() };
          if (st.open !== want) suiteSetFold(grp, want);
        } else if (st.open !== mem.last) {
          // Stash's fold slides after our own press: a mismatch in the first moments is that slide, not you.
          if (Date.now() - mem.at < 2000) return;
          mem.last = st.open;
          suiteRemember(it.key, st.open);
        }
      });
      toggleClass(head, 'gttx-folded', !open);
      if (head._gttxH3.textContent !== label) head._gttxH3.textContent = label;
      var sub = block.groups.length + ' ᝯㄝₓ plugins' + (stale ? ' - ⚠ ' + stale + (stale === 1 ? ' runs' : ' run') +
        ' an older script, shown below: reload the page (Ctrl+Shift+R)' : '');
      if (head._gttxSub.textContent !== sub) head._gttxSub.textContent = sub;
      var tip = (open ? 'Fold the ᝯㄝₓ plugins away under this heading' : 'Show the ᝯㄝₓ plugins, each folded as you left it') +
        ' - Gather the ᝯㄝₓ Suite Under One Heading, in ᝯㄝₓ Core\'s settings, turns this off.';
      if (head._gttxBtn.title !== tip) { head._gttxBtn.title = tip; head.firstChild.title = tip; }
    });
  }

  // The bulk-edit lease: a plugin writing across the library holds one, and the others'
  // reactions to its writes stand down until it is released or lapses.
  function lease(owner, label, ttl) {
    var c = coop();
    var ms = ttl || LEASE_TTL_MS;
    var held = { owner: owner, label: label, until: Date.now() + ms };
    c.leases.push(held);
    return {
      // Put back where a lapse swept it: a pass that stalled past the TTL - a slow server, a laptop
      // asleep - would otherwise run unleased to its end, and every sibling react to its writes.
      renew: function () {
        held.until = Date.now() + ms;
        if (c.leases.indexOf(held) === -1) c.leases.push(held);
      },
      release: function () { var i = c.leases.indexOf(held); if (i !== -1) c.leases.splice(i, 1); },
    };
  }

  // A live lease held by any plugin but `owner`, lapsed ones swept first; else null.
  function foreignLease(owner) {
    var c = coop();
    var now = Date.now();
    for (var i = c.leases.length - 1; i >= 0; i--) if (c.leases[i].until <= now) c.leases.splice(i, 1);
    for (var j = 0; j < c.leases.length; j++) if (c.leases[j].owner !== owner) return c.leases[j];
    return null;
  }

  // The version Stash has installed, read fresh - the manifest's, which can be newer than
  // the script this browser is running. Null when it cannot be read.
  function installedVersion(pluginId, opName) {
    return gqlRequest('query ' + opName + ' { plugins { id version } }', null).then(function (data) {
      var list = (data && data.plugins) || [];
      for (var i = 0; i < list.length; i++) if (list[i] && String(list[i].id) === pluginId) return list[i].version || null;
      return null;
    }, function () { return null; });
  }

  // The `[<prefix> gate]` console channel Dev Mods' Log Button Visibility switch opens: `log`
  // every line, `once` a line only when it differs from the last on its channel.
  function gate(prefix) {
    var last = {};
    var on = function () { return !!coop().logButtonVisInfo; };
    return {
      log: function (line) { if (on()) console.info('[' + prefix + ' gate] ' + line); },
      once: function (channel, line) {
        if (!on()) { last = {}; return; }
        if (last[channel] === line) return;
        last[channel] = line;
        console.info('[' + prefix + ' gate] ' + line);
      },
    };
  }

  // A task button's caption if it is one of `tasks` in `pluginName`'s own group on Settings →
  // Tasks, else null. Answered from the button's own SettingGroup and no further: climbing
  // past it reaches the panel holding every plugin's group, whose first h3 is whichever
  // plugin is listed first - how a same-named task of another plugin was once hijacked. A
  // Stash that puts no `setting-group` on that box gets the any-ancestor walk, the behavior
  // every release before the group check shipped.
  function ownTaskName(btn, pluginName, tasks) {
    var label = (btn.textContent || '').trim();
    if (tasks.indexOf(label) === -1) return null;
    var fallback = null;
    for (var node = btn, depth = 0; node && depth < 8; depth++, node = node.parentElement) {
      var heading = node.querySelector ? node.querySelector('h3') : null;
      var ours = !!heading && (heading.textContent || '').trim() === pluginName;
      if (hasClass(node, 'setting-group')) return ours ? label : null;
      if (ours) fallback = label;
    }
    return fallback;
  }

  function paintButton(btn, variant) {
    if (hasClass(btn, variant)) return;                                  // already ours
    var c = String(btn.className || '').replace(BTN_VARIANTS, '');
    btn.className = c.replace(/\s+/g, ' ').trim() + ' ' + variant;
  }

  // A filter's or kind's tick drawn as an on/off button, as Find & Replace's filter buttons are: the highlight variant
  // while on, gray while off (the user, 2026-12-11: "those filter/kinds ticks should become ON/OFF button, except
  // '[] Remember choices'"). The checkbox stays inside its label, unseen, so the keyboard, a screen reader and every
  // reader of `.checked` find what they found. `checked` and `disabled` set by code fire no event, so both are wrapped
  // on this one box and the label is painted at every set: it can never show a state the box does not hold.
  // A property set by code fires no event: each of `keys` is wrapped on this one node, and `paint` runs at every set.
  function repaintOnSet(node, keys, paint) {
    keys.forEach(function (k) {
      var proto = Object.getPrototypeOf(node), d = proto && Object.getOwnPropertyDescriptor(proto, k), held = node[k];
      Object.defineProperty(node, k, { configurable: true, enumerable: true,
        get: function () { return d && d.get ? d.get.call(node) : held; },
        set: function (v) { if (d && d.set) d.set.call(node, v); else held = v; paint(); } });
    });
    node.addEventListener('change', paint);
  }
  // A filter's choice of two or three modes, drawn as joined buttons with the one in force lit (the user, 2026-12-11: "2 joined
  // buttons [In][Out] with the one in force lit"). The dropdown stays where it was, unseen, and holds the value: a press sets it
  // and fires its `change`, so its handler and every reader of `.value` find what they found. Code sets the mode by `.value`
  // alone: `selectedIndex` and an option's `selected` are not watched.
  function filterChoice(sel) {
    var group = el('span', 'btn-group gttx-fchoice'), btns = [];
    function paint() {
      btns.forEach(function (b) {
        var on = b._gttxValue === sel.value;
        paintButton(b, on ? 'btn-warning' : 'btn-secondary');
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.disabled = !!sel.disabled;
      });
    }
    for (var i = 0; i < sel.childNodes.length; i++) (function (o) {
      if (o.tagName !== 'OPTION') return;
      var b = group.appendChild(button(o.textContent, 'gttx-fchoice-' + o.value));
      b._gttxValue = o.value;
      b.addEventListener('click', function () {
        if (sel.disabled || sel.value === o.value) return;
        sel.value = o.value;
        var ev;
        try { ev = new Event('change', { bubbles: true }); } catch (e) { ev = document.createEvent('Event'); ev.initEvent('change', true, true); }
        sel.dispatchEvent(ev);
      });
      btns.push(b);
    })(sel.childNodes[i]);
    repaintOnSet(sel, ['value', 'disabled'], paint);
    sel.className += ' gttx-fchoice-sel';
    sel.parentNode.insertBefore(group, sel.nextSibling);
    paint();
    return group;
  }
  function filterTick(label, box) {
    function paint() {
      paintButton(label, box.checked ? 'btn-warning' : 'btn-secondary');
      var off = !!box.disabled, has = hasClass(label, 'disabled');
      if (off !== has) label.className = off ? label.className + ' disabled' : label.className.replace(/\s*\bdisabled\b/g, '');
    }
    repaintOnSet(box, ['checked', 'disabled'], paint);
    // An option's muted and highlight text colors (`gttx-opt`) are a tick's, not a button's.
    label.className = (label.className ? label.className.replace(/\s*\bgttx-opt\b/, '') + ' ' : '') + 'btn btn-sm gttx-ftick';
    paint();
    return label;
  }

  // Every task button of the plugin's own, painted `variantFor(caption)` - orange for a task
  // that writes, blue for one that only reads.
  function paintTaskButtons(pluginName, tasks, variantFor) {
    // Every plugin's tick asks, once a second each: while a ᝯㄝₓ dialog covers the Tasks page there is nothing to
    // repaint, and the page-wide search over a dialog's tens of thousands of lines is the cost.
    if (dialogOpen()) return;
    var nodes = document.querySelectorAll ? document.querySelectorAll('button') : [];
    for (var i = 0; i < nodes.length; i++) {
      var name = ownTaskName(nodes[i], pluginName, tasks);
      if (name) paintButton(nodes[i], variantFor(name));
    }
  }

  // Escape on a dialog clicks the button `pick(run)` names - by default whichever of Close
  // and Cancel is shown and enabled - and nothing else: mid-write, where both are hidden,
  // the key does nothing. Only the topmost of a plugin's dialogs answers, so a warning
  // opened over another closes alone. The listener is on `document`, since the modal is not
  // focusable. `prefix` names the plugin's `-hidden` and `-backdrop` classes.
  // The ᝯㄝₓ dialogs open now, from `wireEscape` to `unwireEscape` - and only while each one's backdrop is still on the
  // page, so a dialog taken away some other way never leaves the page paused. While one covers the page, the tick
  // leaves the page alone: its scans over a dialog listing tens of thousands of lines cost Stash-Box Sync's Apply
  // about a third of its time (2026-10-17).
  var _openRuns = [];
  function dialogOpen() {
    _openRuns = _openRuns.filter(function (o) {
      return o.run._onEscape && o.run.backdrop && document.body && document.body.contains && document.body.contains(o.run.backdrop);
    });
    // One kept hidden is not open: Entity Name Maintainer scans a handed-over rename unseen, and the page's work goes on.
    return _openRuns.some(function (o) { return !hasClass(o.run.backdrop, o.prefix + '-hidden'); });
  }
  // An open dialog's heads get their glossary marks once, read from the dialog alone.
  function dialogGloss() {
    _openRuns.forEach(function (o) {
      var m = o.run.modal || o.run.backdrop;
      if (o.glossed || !m || !m.querySelectorAll || GLOSS_PREFIXES.indexOf(o.prefix) === -1) return;
      o.glossed = true;
      glossaryMark(m, m.querySelectorAll('.' + o.prefix + '-head'));
    });
  }

  // Escape shuts a datalist's list, not the dialog under it (audit ui-audit-2026-11-19.md, F21): the browser sends the key to the page as it shuts
  // its own list, and says nowhere that one was showing. So a box with a `list` is marked when its list may have opened - a
  // press, typing, an arrow key - and unmarked when it has shut - a pick, Enter, leaving the box; an Escape on a marked box
  // is the list's. At worst one Escape too many is asked for, never a dialog lost with what was typed in it.
  var _listBox = null, _listWatch = false;
  function listWatch(ev) {
    var t = ev && ev.target;
    if (!t || t.tagName !== 'INPUT' || !t.getAttribute || !t.getAttribute('list')) return;
    var k = ev.type === 'keydown' ? ev.key : '';
    if (ev.type === 'mousedown' || k === 'ArrowDown' || k === 'ArrowUp' || (ev.type === 'input' && ev.inputType !== 'insertReplacementText')) _listBox = t;
    else if (_listBox === t && (ev.type !== 'keydown' || k === 'Enter' || k === 'Tab')) _listBox = null;
  }
  // The standard footer buttons' tooltips, for one a dialog built without (the UI audit's A1: the way out in eight
  // plugins, Copy Log in three). By the button's name on the run and, where the name is shared, its caption; one a
  // dialog wrote is never replaced. Every dialog passes through `wireEscape` once built, so it is asked there.
  var EXIT_TIP = '# Leave this dialog\nNothing more is written. **Escape** does the same.';
  var FOOT_TIPS = [
    ['closeBtn', null, EXIT_TIP], ['cancelBtn', null, EXIT_TIP],
    ['copyBtn', 'Copy Log', '# Copy the whole log to the clipboard\nEvery line since this dialog opened, not only the ones on screen.'],
    ['saveLogBtn', 'Save Log', '# Download the whole log as a text file\nWhat **Copy Log** copies, named by the date and time.'],
    ['rescanBtn', 'Rescan', '# Read the library again\nAnd list against it as it is now.'],
    ['stopBtn', 'Stop', '# Stop after the request in flight\nWhat has been written stays written.'],
    ['undoBtn', 'Undo', '# Put back what this dialog wrote\nWhile it stays open; it cannot account for changes made elsewhere since.']];
  function footTips(run) {
    FOOT_TIPS.forEach(function (t) {
      var b = run && run[t[0]];
      if (b && typeof b === 'object' && !b.title && (!t[1] || b.textContent === t[1])) b.title = t[2];
    });
  }
  // **A dialog keeps its keys and its wheel** (the user, 2026-12-05: "the [Home] [End] and scrolling action is transfered to
  // the background window ... Fix in Core for every plugin's dialog"). No dialog takes the browser's focus, so Home and End
  // went to whatever had it - the Stash page under the dialog, seen live 2026-12-05 - and a wheel turned past a list's end,
  // or over a part that does not scroll, moved that page as well. While a dialog is open, the top one has both: the keys
  // scroll the box around what was pressed last, else the dialog's tallest, unless a text box has them; a wheel that nothing
  // under the pointer can follow is stopped. Stash's own dialogs are not touched.
  // shortcut: a finger's drag on a touch screen still moves the page under a dialog; `overscroll-behavior` when asked for.
  function scrollsY(n) {
    if (!n || n.nodeType !== 1 || n.scrollHeight <= n.clientHeight + 1) return false;
    var o = window.getComputedStyle(n).overflowY;
    return o === 'auto' || o === 'scroll';
  }
  function scrollsX(n) {
    if (!n || n.nodeType !== 1 || n.scrollWidth <= n.clientWidth + 1) return false;
    var o = window.getComputedStyle(n).overflowX;
    return o === 'auto' || o === 'scroll';
  }
  function dialogBox(run, from) {
    for (var x = from; x && x.nodeType === 1; x = x.parentNode) {
      if (scrollsY(x)) return x;
      if (x === run.backdrop) break;
    }
    var best = null;
    Array.prototype.forEach.call(run.backdrop.querySelectorAll('*'), function (n) { if (scrollsY(n) && (!best || n.clientHeight > best.clientHeight)) best = n; });
    return best;
  }
  var SCROLL_KEYS = { Home: 1, End: 1, PageUp: 1, PageDown: 1, ArrowUp: 1, ArrowDown: 1, ' ': 1, Spacebar: 1 }, LINE_PX = 40;
  function dialogKey(run, ev) {
    var space = ev.key === ' ' || ev.key === 'Spacebar';
    if (!SCROLL_KEYS[ev.key] || ev.ctrlKey || ev.altKey || ev.metaKey || (ev.shiftKey && !space) || ev.defaultPrevented) return false;
    var top = null, t = ev.target, tag = t && t.tagName ? String(t.tagName).toLowerCase() : '', arrow = ev.key.indexOf('Arrow') === 0;
    _openRuns.forEach(function (o) { if (o.run.backdrop && !hasClass(o.run.backdrop, o.prefix + '-hidden')) top = o.run; });
    if (top !== run || !run.backdrop.querySelectorAll) return false;
    // A box typed in keeps its caret keys, a list its own; a tick or a radio keeps its arrows.
    if (tag === 'textarea' || tag === 'select' || (t && t.isContentEditable) || (tag === 'input' && (arrow || !/^(checkbox|radio|button|submit|reset)$/i.test(t.type || '')))) return false;
    // Space presses what holds the focus - a button, a tick, a link, a fold: only one on nothing scrolls, and then the dialog, a page
    // down or with Shift up, never the page behind it (the user, 2026-12-07: "click on an empty space in that dialog, press space, and
    // background window start scrolling down by a nearly a full page").
    if (space && (/^(button|a|input|summary|label|video|audio)$/.test(tag) || (t && t.tabIndex >= 0))) return false;
    var box = dialogBox(run, t && run.backdrop.contains(t) ? t : null);
    if (ev.preventDefault) ev.preventDefault();   // with nothing to scroll, the page under the dialog still stays where it is
    if (!box) return true;
    var page = Math.max(LINE_PX, box.clientHeight - LINE_PX);
    box.scrollTop = ev.key === 'Home' ? 0 : ev.key === 'End' ? box.scrollHeight : box.scrollTop + (space ? (ev.shiftKey ? -page : page) : ev.key === 'PageDown' ? page : ev.key === 'PageUp' ? -page : ev.key === 'ArrowDown' ? LINE_PX : -LINE_PX);
    return true;
  }
  function dialogWheel(run, ev) {
    if (ev.ctrlKey) return false;   // the browser's zoom
    var dx = ev.deltaX || 0, dy = ev.deltaY || 0;
    if (ev.shiftKey && !dx) { dx = dy; dy = 0; }
    for (var x = ev.target; x && x.nodeType === 1; x = x.parentNode) {
      if (dy && scrollsY(x) && (dy < 0 ? x.scrollTop > 0 : x.scrollTop + x.clientHeight < x.scrollHeight - 1)) return false;
      if (dx && scrollsX(x) && (dx < 0 ? x.scrollLeft > 0 : x.scrollLeft + x.clientWidth < x.scrollWidth - 1)) return false;
      if (x === run.backdrop) break;
    }
    ev.preventDefault();
    return true;
  }
  function wireEscape(run, prefix, pick) {
    var linkWas = dialogOpen();
    footTips(run);
    if (run.backdrop && run.backdrop.addEventListener) run.backdrop.addEventListener('wheel', function (ev) { dialogWheel(run, ev); }, { passive: false });
    if (!_listWatch) {
      _listWatch = true;
      ['mousedown', 'input', 'change', 'focusout'].forEach(function (t) { document.addEventListener(t, listWatch, true); });
    }
    // Every dialog opens through here: the tags read now, so the first lines it names a tag in carry the marks.
    var thm = tagMarksApi();
    if (thm && typeof thm.warm === 'function') thm.warm();
    var choose = pick || function (r) {
      var order = [r.closeBtn, r.cancelBtn];
      for (var i = 0; i < order.length; i++) {
        var b = order[i];
        if (b && !b.disabled && !hasClass(b, prefix + '-hidden')) return b;
      }
      return null;
    };
    run._onEscape = function (ev) {
      if (!ev || (ev.key !== 'Escape' && ev.keyCode !== 27)) { if (ev) { listWatch(ev); dialogKey(run, ev); } return; }   // an arrow key opens a list, Enter shuts it
      if (_listBox && ev.target === _listBox) { _listBox = null; return; }   // the list's Escape
      if (run.backdrop && document.querySelectorAll) {
        var all = document.querySelectorAll('.' + prefix + '-backdrop');
        if (all.length && all[all.length - 1] !== run.backdrop) return;
      }
      var b = choose(run);
      if (!b) return;
      if (ev.preventDefault) ev.preventDefault();
      b.click();
    };
    document.addEventListener('keydown', run._onEscape);
    _openRuns.push({ run: run, prefix: prefix });
    // The first dialog a press opens: the address names what was pressed, until the last dialog closes.
    if (_press && !linkWas) { _linkKey = _press; linkKeep(_linkKey); linkWrite(_linkKey); }
  }

  // The way out of a settings dialog that asks before it discards (the UI audit's F17; the user, 2026-11-23: "ask before
  // discarding"): `leaveGuard(btn, { dirty, close, rest })`. A press with nothing changed closes; with something changed -
  // `dirty()` - the button counts down `Discard Changes? (5)` and only a second press within those seconds closes. `rest()`
  // puts the button's own caption and tooltip back once the count runs out. `off()` stops a count as the dialog shuts some
  // other way; `armed()` is for the dialog's own redraw, which leaves the button alone meanwhile.
  var LEAVE_SECONDS = 5;
  function leaveGuard(btn, o) {
    var timer = null, armed = false;
    function stop() { if (timer) clearInterval(timer); timer = null; }
    function off() { stop(); if (!armed) return; armed = false; o.rest(); }
    function press() {
      if (armed || !o.dirty() || !asks('leave')) { stop(); armed = false; o.close(); return; }
      armed = true;
      var secs = LEAVE_SECONDS;
      var count = function () {
        if (secs <= 0) { off(); return; }
        btn.textContent = 'Discard Changes? (' + secs-- + ')';
      };
      btn.title = '# What was changed here is not saved\nPress again to close and discard it. **Save** keeps it.';
      count();
      timer = setInterval(count, 1000);
    }
    return { press: press, off: off, armed: function () { return armed; } };
  }

  function unwireEscape(run) {
    if (run._onEscape) document.removeEventListener('keydown', run._onEscape);
    run._onEscape = null;
    _openRuns = _openRuns.filter(function (o) { return o.run !== run; });
    fileLinksLeft();
    if (_page.paused) pageChanged();   // the page woken as its last dialog closes, not a second later
    if (_linkKey) setTimeout(linkLeft, 50);   // after a dialog that closes to open its next
  }

  // ── The address names the open dialog ───────────────────────────────────────
  //
  // (the user, 2026-12-10: "restart the same task when refreshing the window after a plugin update, instead of having to find
  // it in the now very long list. Should also apply to tasks on entities"). While a dialog a press opened is open, the address
  // carries `gttx=<what was pressed>`; a page loaded with it presses that again, once, and nothing more. A task is named
  // `<plugin id>/<caption>`, so its address can be kept as a bookmark: a task button only ever opens its dialog. An element of
  // ours on a page is named by its id, or a class no other element has, and is pressed again only in the tab that pressed it
  // (`sessionStorage`), on the page it was on: an address from elsewhere never presses a page's button. Of a page's element, only
  // the dialog its press opens at once is named - one it opens after a read, or after a write, never is, so a reload never writes.
  var LINK_PARAM = 'gttx', LINK_KEPT = 'gttx.link', LINK_WAIT_MS = 20000, LINK_TASK_MS = 5000;
  // The search string with the parameter set or taken off, everything else of it as it was: Stash's own are never re-encoded.
  function linkSearch(search, key) {
    var s = String(search || '').replace(/([?&])gttx=[^&]*(&|$)/, function (m, a, b) { return b ? a : ''; });
    return key ? s + (s ? '&' : '?') + LINK_PARAM + '=' + encodeURIComponent(key).replace(/%2F/g, '/').replace(/%20/g, '+') : s;
  }
  function linkRead() {
    var m = /[?&]gttx=([^&]*)/.exec(String((window.location && window.location.search) || ''));
    if (!m) return '';
    try { return decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch (e) { return ''; }
  }
  function linkWrite(key) {
    var loc = window.location, h = window.history;
    if (!loc || !h || !h.replaceState) return;
    var was = (loc.search || ''), to = linkSearch(was, key);
    if (to === was) return;
    // Stash's router keeps its own entry in the state: handed back as it is. No entry is added, so Back goes where it went.
    try { h.replaceState(h.state, '', loc.pathname + to + (loc.hash || '')); } catch (e) { console.warn('[gttx] the address was left as it was: ' + (e && e.message)); }
  }
  function linkKept() { try { return window.sessionStorage.getItem(LINK_KEPT) || ''; } catch (e) { return ''; } }
  // A browser that keeps nothing presses no page button again; a task's address still works.
  function linkKeep(key) { try { if (key) window.sessionStorage.setItem(LINK_KEPT, key); else window.sessionStorage.removeItem(LINK_KEPT); } catch (e) { return; } }
  function linkLeft() { if (!_linkKey || dialogOpen()) return; _linkKey = ''; linkKeep(''); linkWrite(''); }
  function linkOurs(word) { return /^[A-Za-z0-9]+-[A-Za-z0-9_-]+$/.test(word) && _linkPages.some(function (p) { return word.indexOf(p.prefix + '-') === 0; }); }
  // A task's key as its plugin and caption, or null.
  function linkTask(key) {
    var at = key.indexOf('/');
    if (at < 1) return null;
    var page = _linkPages.filter(function (p) { return p.id === key.slice(0, at); })[0];
    var name = page ? page.tasks.filter(function (t) { return t.replace(/\.\.\.$/, '') === key.slice(at + 1); })[0] : null;
    return name ? [page, name] : null;
  }
  // What a press names: a task of ours, or the nearest element of ours with an id, or a class no other element has. '' for neither.
  function linkKeyOf(node) {
    var btn = node && node.closest ? node.closest('button') : null, i;
    for (i = 0; btn && i < _linkPages.length; i++) {
      var n = ownTaskName(btn, _linkPages[i].name, _linkPages[i].tasks);
      if (n) return _linkPages[i].id + '/' + n.replace(/\.\.\.$/, '');
    }
    for (var at = node, up = 0; at && at.getAttribute && up < 4; at = at.parentNode, up++) {
      if (at.id && linkOurs(at.id)) return at.id;
      var cs = String(at.getAttribute('class') || '').split(/\s+/);
      for (i = 0; i < cs.length; i++) if (linkOurs(cs[i]) && document.querySelectorAll('.' + cs[i]).length === 1) return cs[i];
    }
    return '';
  }
  // The one thing to press for a key, there and not off - a page's element only for the key this tab kept.
  /** @returns {any} */
  function linkFind(key) {
    var t = linkTask(key), i;
    if (t) {
      var nodes = document.querySelectorAll('button'), hit = [];
      for (i = 0; i < nodes.length; i++) if (ownTaskName(nodes[i], t[0].name, t[0].tasks) === t[1]) hit.push(nodes[i]);
      return hit.length === 1 && !hit[0].disabled ? hit[0] : null;
    }
    if (!linkOurs(key) || linkKept() !== key) return null;
    var all = document.querySelectorAll('.' + key);
    /** @type {any} */
    var one = document.getElementById(key) || (all.length === 1 ? all[0] : null);
    return one && !one.disabled ? one : null;
  }
  // Every press outside a dialog, before the plugin's own handler: what it names, for the dialog it opens at once.
  function linkPress(e) {
    _press = '';
    if (!e || !e.target || dialogOpen()) return;
    var key = linkKeyOf(e.target);
    if (!key) return;
    _press = key;
    // A page's element names only the dialog its press opens at once. A task's button only ever opens its dialog, some after a
    // read (four of thirty-two, seen live 2026-12-10), so it is waited for.
    setTimeout(function () { if (_press === key) _press = ''; }, key.indexOf('/') === -1 ? 0 : LINK_TASK_MS);
  }
  // A page loaded with the parameter: its button pressed once it is there, on this page, while no dialog is open.
  function linkOpen() {
    var key = linkRead(), path = window.location && window.location.pathname, until = Date.now() + LINK_WAIT_MS;
    if (!key) { linkKeep(''); return; }
    var look = function () {
      if (dialogOpen() || (window.location && window.location.pathname) !== path) return;
      var b = linkFind(key);
      if (b) {
        b.click();
        // Pressed and no dialog of it: the address would press it at every reload.
        setTimeout(function () { if (!_linkKey) { linkKeep(''); linkWrite(''); } }, LINK_TASK_MS + 50);
        return;
      }
      if (Date.now() < until) { setTimeout(look, 500); return; }
      linkKeep(''); linkWrite('');
      console.info('[gttx] nothing on this page to press for "' + key + '": taken off the address.');
    };
    look();
  }

  // ── A run dialog's log ──────────────────────────────────────────────────────
  //
  // The log of a task dialog that plans and writes: `spin`, `log`, `scheduleFlush`,
  // `flush`, `disarmUndo` and `focus`, installed on the dialog's prototype. They read the
  // instance's `logEl`, `lines`, `pending`, `undoBtn` and `modal`, and `flush` ends in the
  // instance's own `renderProgress`. `prefix` names the classes each line carries, so the
  // plugin's own CSS styles them; `own` lists the methods a plugin keeps a copy of its own.
  // `linesDrawn` is exported beside it, for the progress line that says how much is shown.
  // **The busy cursor**: a `tag` with `cls` and `gttxcore-busy`, in the Busy Cursor style (or
  // `style`, a `BUSY_CURSORS` value) and the Highlighted Text Color, turning until it leaves the
  // page - so whoever drew it only has to take it out. `back` runs it the other way. Put it on
  // the page as it is made: a frame change finding it detached stops it.
  function busyCursor(tag, cls, back, style) {
    var c = busyStyle(style), node = el(tag, (cls ? cls + ' ' : '') + 'gttxcore-busy');
    if (!c[2]) {
      node.className += ' gttxcore-spinner' + (back ? ' gttxcore-spinner-back' : '');
      return node;
    }
    var f = c[2].split(''), i = 0;
    if (back) f.reverse();
    node.textContent = f[0];
    var t = setInterval(function () {
      if (node.isConnected === false || !node.parentNode) { clearInterval(t); return; }
      node.textContent = f[++i % f.length];
    }, c[3]);
    return node;
  }
  // **An update's flash**: a ring around `node` in the Highlighted Text Color, on 0.1 s, off 0.1 s,
  // then on and fading out over 2.3 s, where Flash Updates is on - or as `on` says, for its sample. Paced per
  // element (`flashPlan`, the user 2026-10-18): none within 2 s of the last, a trigger then kept for
  // the moment the 2 s are up; each one that starts before the last has played out a step dimmer,
  // down to a fifth; each quiet 2 s a step brighter again. The class comes off when the time is up,
  // played or not: a line out of view is not drawn (`content-visibility`), its flash never runs, and
  // would show stale when scrolled to.
  function updated(node, on) {
    if (!node || !(on == null ? truthy(settings().a9dFlashUpdates) : on)) return node;
    var st = node._gttxFlash, now = Date.now(), plan = flashPlan(st, now);
    if (plan.wait) {
      if (!st.pending) {
        st.held = now;   // when the change came: a timer late in a background tab must not count as a quiet spell
        st.pending = setTimeout(function () {
          st.pending = null;
          if (node.isConnected !== false) updated(node, on);
        }, plan.wait);
      }
      return node;
    }
    node._gttxFlash = { at: now, level: plan.level, pending: null };
    if (node.style && node.style.setProperty) node.style.setProperty('--gttx-flash', String(plan.level));
    // Started by the class alone; one still playing restarted through its animations - never by reading the layout,
    // which a list flashing line by line (an Apply over hundreds of tags) paid for in full on every line.
    if (!hasClass(node, 'gttx-updated')) toggleClass(node, 'gttx-updated', true);
    else if (typeof node.getAnimations === 'function') node.getAnimations().forEach(function (a) { a.cancel(); a.play(); });
    else {
      toggleClass(node, 'gttx-updated', false);
      void node.offsetWidth;   // the restart: a class taken off and put back in one frame does not replay
      toggleClass(node, 'gttx-updated', true);
    }
    clearTimeout(node._gttxFlashOff);
    node._gttxFlashOff = setTimeout(function () { toggleClass(node, 'gttx-updated', false); }, FLASH_MS);
    return node;
  }
  // When an element's next flash may play, and how bright: `{ wait }` while it is held, else
  // `{ wait: 0, level }`. `st` is its last flash, `{ at, level, held }` - `held`, when a change kept for
  // the end of the hold came - or none. Dimmer when the change came before the last flash played out.
  function flashPlan(st, now) {
    if (!st) return { wait: 0, level: 1 };
    var gap = now - st.at, came = (st.held || now) - st.at;
    if (gap < FLASH_HOLD_MS) return { wait: FLASH_HOLD_MS - gap };
    var level = came < FLASH_MS ? st.level - FLASH_STEP : st.level + FLASH_STEP * Math.floor(gap / FLASH_HOLD_MS);
    return { wait: 0, level: Math.round(Math.max(FLASH_FLOOR, Math.min(1, level)) * 10) / 10 };
  }
  // **The text a ᝯㄝₓ element shows, changed by the page rather than typed**: a button's caption, a
  // count, a progress line, a summary. Found by one observer over the page: a text node changed, or
  // an element's text set (`textContent`: a text node out or in), inside a dialog's backdrop or an
  // element marked `gttx-live`, or a plugin's button on Stash's own page - never the busy cursor, a tooltip, or `gttx-noflash`. A line added
  // to a list is an element added, not text changed, so a log does not light line by line.
  var FLASH_ROOTS = BRAND_PREFIXES.map(function (p) { return '.' + p + '-backdrop'; }).concat('.gttx-live').join(',');
  var FLASH_SKIP = '.gttxcore-busy,.gttx-tipbox,.gttx-cftipbox,.gttx-noflash';
  function flashTargets(records) {
    var out = [];
    (records || []).forEach(function (r) {
      var t = null;
      // Text written again as it was is no change: every dialog redraws its captions on each tick.
      if (r.type === 'characterData') t = r.target && r.oldValue !== r.target.nodeValue ? r.target.parentNode : null;
      else if (r.type === 'childList' && (hasText(r.addedNodes) || hasText(r.removedNodes)) &&
        textOf(r.addedNodes) !== textOf(r.removedNodes)) t = r.target;
      if (!t || t.nodeType !== 1 || !t.closest || t.closest(FLASH_SKIP)) return;
      // Ours: in a dialog, marked live, or a plugin's button on Stash's page (`_coopOwner`, for `insertOrdered`).
      var btn = t.closest('button');
      if (!t.closest(FLASH_ROOTS) && !(btn && btn._coopOwner)) return;
      if (out.indexOf(t) === -1) out.push(t);
    });
    return out;
  }
  function textOf(nodes) {
    var out = '';
    for (var i = 0; nodes && i < nodes.length; i++) if (nodes[i].nodeType === 3) out += nodes[i].nodeValue;
    return out;
  }
  function hasText(nodes) {
    for (var i = 0; nodes && i < nodes.length; i++) if (nodes[i].nodeType === 3 && trim(nodes[i].nodeValue)) return true;
    return false;
  }
  var _flashWatch = null;
  function watchFlashes() {
    if (_flashWatch || typeof MutationObserver !== 'function' || !document.body) return;
    try {
      _flashWatch = new MutationObserver(function (records) {
        if (!truthy(settings().a9dFlashUpdates)) return;
        flashTargets(records).forEach(function (t) { updated(t); });
      });
      _flashWatch.observe(document.body, { childList: true, characterData: true, characterDataOldValue: true, subtree: true });
    } catch (e) { _flashWatch = null; }
  }
  // The `BUSY_CURSORS` entry for `v`, the setting's where none is given; the default for any other.
  function busyStyle(v) {
    if (v == null) v = settings().a9cBusyCursor;
    for (var i = 0; i < BUSY_CURSORS.length; i++) if (BUSY_CURSORS[i][0] === v) return BUSY_CURSORS[i];
    return busyStyle(BUSY_DEFAULT);
  }
  var RUN_FLUSH_MS = 100;
  // How many lines a dialog draws at once - every plugin's log, listing and pick list - from UI
  // Customizations' Lines Drawn at Once, the rest kept in memory. Read at the moment it is used.
  // Read on first use, as `linkTarget` is: the first call answers the default while the read is in flight.
  function linesDrawn(s) {
    if (!s && !_settings && !_settingsInFlight) {
      try { loadSettings(false); } catch (e) { /* a settings read is never fatal */ }
    }
    var n = parseInt(String((s || settings()).a9bLinesDrawn), 10);
    if (!(n > 0)) return LINES_DRAWN_DEFAULT;
    return Math.max(100, Math.min(10000, n));
  }

  // A log line's parts as nodes (`drawParts(node, parts, prefix)`), the run log's and a tick list's: a link where a part names a
  // page, its quotes and the words around it plain; a tag's box with its image; a card on anything else with a page of its own.
  function drawParts(node, parts, P) {
    parts.forEach(function (seg) {
      var span, holder;
      if (seg.href) {
        span = el('a', P + '-elink');
        span.href = seg.href;
        span.target = linkTarget();
        span.rel = 'noopener noreferrer';
        // A part naming an entity ends in its own id: drawn as the id switch says (`idCut`), the log's text whole.
        holder = quotedLink(span, seg.ent ? idCut(seg.text, seg.ent.id) : seg.text);
      } else {
        span = holder = el('span', null, seg.ent ? idCut(seg.text, seg.ent.id) : seg.text);
      }
      if (seg.title) span.title = seg.title;
      // A segment naming a tag opens the box with the tag's image above the same
      // text; one with no image of its own keeps the `title` it already had.
      if (seg.tip) tagTip(span, seg.tip, seg.title);
      // Anything else with a page of its own opens a card that says which one it is.
      if (seg.ent) entityTip(span, seg.ent.type, seg.ent.id);
      node.appendChild(holder);
    });
  }

  function runLog(proto, prefix, own) {
    var P = prefix;
    var methods = {
      // A cursor cycling under the last log line for as long as work is in flight, and
      // gone the moment it is not. A sibling of the lines rather than part of one, so it
      // survives a flush that appends under it - `flush` moves it back to the end - and
      // it carries no `-line` class, since it is not a log line and must not be read back
      // as one. The dialog's state is what says whether it runs.
      spin: function (on) {
        if (!on) {
          if (this.spinEl && this.spinEl.parentNode) this.spinEl.parentNode.removeChild(this.spinEl);
          this.spinEl = null;
          return;
        }
        if (!this.spinEl) this.spinEl = busyCursor('div', P + '-spin');
        this.logEl.appendChild(this.spinEl);
      },
      // `parts` is optional: a line passed as parts is rendered as spans, so each name can
      // carry its own tooltip. `lines` keeps the plain string either way - Copy Log hands
      // over text, and a tooltip is not text.
      log: function (kind, message, parts) {
        var line = '[' + kind + '] ' + message;
        this.logged = (this.logged || 0) + 1;
        this.lines.push(line);
        // Bounded, because the copy buffer is what a library-wide pass grows without limit.
        this.logDropped = (this.logDropped || 0) + keepLog(this.lines);
        this.pending.push({ kind: kind, line: line, parts: parts || null });
        this.scheduleFlush();
      },
      scheduleFlush: function () {
        var self = this;
        if (this.flushTimer) return;
        this.flushTimer = setTimeout(function () {
          self.flushTimer = null;
          self.flush();
        }, RUN_FLUSH_MS);
      },
      // Only the tail is rendered: a first run on a large library can plan six figures of
      // changes, and one node per change is a page that stops responding.
      flush: function () {
        if (!this.pending.length) return;
        var pending = this.pending;
        this.pending = [];
        // Out of the way while the lines land, so the cursor is neither counted against
        // the render cap nor left in the middle of the log.
        if (this.spinEl && this.spinEl.parentNode) this.logEl.removeChild(this.spinEl);
        pending.forEach(function (p) {
          var node = el('div', P + '-line ' + P + '-' + p.kind, p.parts ? null : p.line);
          // The line looks exactly like every other one: the spans exist to hang a title
          // on, and carry no styling of their own. An underline and a help cursor were
          // tried and read as decoration on a log that has none elsewhere.
          if (p.parts) {
            node.appendChild(el('span', null, '[' + p.kind + '] '));
            drawParts(node, p.parts, P);
          }
          this.logEl.appendChild(idMarks(node));
        }, this);
        while (this.logEl.childNodes && this.logEl.childNodes.length > linesDrawn()) {
          this.logEl.removeChild(this.logEl.firstChild);
        }
        if (this.spinEl) this.logEl.appendChild(this.spinEl);
        if (typeof this.logEl.scrollHeight === 'number') this.logEl.scrollTop = this.logEl.scrollHeight;
        this.renderProgress();
      },
      // A first press taken back (`pressTwice`), whichever button it was on; Undo's caption with its dots while it asks.
      disarmUndo: function () {
        pressDisarm(this);
        if (this.undoBtn) this.undoBtn.textContent = 'Undo' + pressDots('write');
      },
      focus: function () {
        if (this.modal && this.modal.scrollIntoView) this.modal.scrollIntoView();
      },
    };
    for (var name in methods) {
      if (hasOwn(methods, name) && (own || []).indexOf(name) === -1) proto[name] = methods[name];
    }
  }

  // What an entity is called: its title or name, else its first file's name, else its folder's.
  function firstBasename(files) {
    return (files && files.length && files[0].basename) || '';
  }

  function displayName(ent) {
    return ent.title || ent.name || firstBasename(ent.files) || firstBasename(ent.visual_files) ||
      (ent.folder && ent.folder.basename) || null;
  }

  // A response for a request a plugin answers itself instead of sending.
  function fakeOk(payload) {
    return new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }

  // Whether a mutation's response says it landed: an ok status and no `errors` in the body.
  // A body that cannot be read is taken as landed, as the status already said.
  function mutationSucceeded(p) {
    return p.then(function (resp) {
      if (!resp || !resp.ok) return false;
      var clone;
      try { clone = resp.clone(); } catch (e) { return true; }
      return clone.json().then(function (json) { return !json || !json.errors; }, function () { return true; });
    }, function () { return false; });
  }

  // ── The seven entity-types, and the text on them ──────────────────────────
  //
  // For a plugin that reads every text field of every entity-type - Entity Name
  // Maintainer's scan for an old name, Find Entities by Text Content's search. `fields` is
  // a list of *candidates*, not a promise: which of them the running Stash actually has is
  // settled by one introspection query (`describeFields`). A schema guessed wrong would
  // otherwise fail the whole query and report as "nothing found", which is the one
  // failure mode a search must not have.
  //
  //   nameField  the field a rename moves
  //   extra      the display fields that are not searchable text - a file's basename, a
  //              gallery's folder - so a hit can name an entity with no title
  //   mutation   the single-entity update, and `input` its input type; there is no bulk
  //              input carrying free text
  var ENTITY_TYPES = {
    scenes: {
      key: 'scenes', label: 'Scene', plural: 'Scenes', gqlType: 'Scene',
      find: 'findScenes', list: 'scenes', one: 'findScene', route: '/scenes/',
      mutation: 'sceneUpdate', input: 'SceneUpdateInput', nameField: 'title',
      extra: 'files { basename }',
      fields: ['title', 'code', 'details', 'director', 'urls', 'custom_fields'],
    },
    images: {
      key: 'images', label: 'Image', plural: 'Images', gqlType: 'Image',
      find: 'findImages', list: 'images', one: 'findImage', route: '/images/',
      mutation: 'imageUpdate', input: 'ImageUpdateInput', nameField: 'title',
      extra: 'visual_files { ... on ImageFile { basename } ... on VideoFile { basename } }',
      fields: ['title', 'code', 'details', 'photographer', 'urls', 'custom_fields'],
    },
    galleries: {
      key: 'galleries', label: 'Gallery', plural: 'Galleries', gqlType: 'Gallery',
      find: 'findGalleries', list: 'galleries', one: 'findGallery', route: '/galleries/',
      mutation: 'galleryUpdate', input: 'GalleryUpdateInput', nameField: 'title',
      extra: 'files { basename } folder { basename }',
      fields: ['title', 'code', 'details', 'photographer', 'urls', 'custom_fields'],
    },
    performers: {
      key: 'performers', label: 'Performer', plural: 'Performers', gqlType: 'Performer',
      find: 'findPerformers', list: 'performers', one: 'findPerformer', route: '/performers/',
      mutation: 'performerUpdate', input: 'PerformerUpdateInput', nameField: 'name',
      extra: '',
      fields: ['name', 'disambiguation', 'alias_list', 'details', 'urls', 'tattoos',
        'piercings', 'measurements', 'career_length', 'custom_fields'],
    },
    studios: {
      key: 'studios', label: 'Studio', plural: 'Studios', gqlType: 'Studio',
      find: 'findStudios', list: 'studios', one: 'findStudio', route: '/studios/',
      mutation: 'studioUpdate', input: 'StudioUpdateInput', nameField: 'name',
      extra: '',
      fields: ['name', 'aliases', 'details', 'urls', 'custom_fields'],
    },
    groups: {
      key: 'groups', label: 'Group', plural: 'Groups', gqlType: 'Group',
      find: 'findGroups', list: 'groups', one: 'findGroup', route: '/groups/',
      mutation: 'groupUpdate', input: 'GroupUpdateInput', nameField: 'name',
      extra: '',
      fields: ['name', 'aliases', 'synopsis', 'director', 'urls', 'custom_fields'],
    },
    tags: {
      key: 'tags', label: 'Tag', plural: 'Tags', gqlType: 'Tag',
      find: 'findTags', list: 'tags', one: 'findTag', route: '/tags/',
      mutation: 'tagUpdate', input: 'TagUpdateInput', nameField: 'name',
      extra: '',
      fields: ['name', 'aliases', 'description', 'custom_fields'],
    },
  };
  var ENTITY_ORDER = ['scenes', 'images', 'galleries', 'performers', 'studios', 'groups', 'tags'];

  // The label a filter row and a hit line both wear. One label per *concept*, shared
  // across types on purpose: Details means the same thing on a Scene and on a Performer,
  // and a user turning it off means both.
  var ENTITY_FIELD_LABEL = {
    title: 'Title', name: 'Name', code: 'Code', details: 'Details',
    description: 'Description', synopsis: 'Synopsis', director: 'Director',
    photographer: 'Photographer', urls: 'URLs', aliases: 'Aliases',
    alias_list: 'Aliases', disambiguation: 'Disambiguation', tattoos: 'Tattoos',
    piercings: 'Piercings', measurements: 'Measurements', career_length: 'Career length',
  };

  var MATCH_CONTEXT = 48;     // characters of surrounding text shown either side of a hit
  var MATCH_ELLIPSIS = '…';

  function unwrapType(t) {
    // NON_NULL and LIST wrappers carry the real type in `ofType`. `[String!]!` is four
    // deep - NON_NULL, LIST, NON_NULL, SCALAR - which is what the query has to ask for.
    var kind = null;
    while (t) {
      if (t.kind === 'LIST') kind = 'list';
      if (t.kind === 'SCALAR' || t.kind === 'OBJECT' || t.kind === 'ENUM') {
        return { kind: kind || (t.name === 'Map' ? 'map' : 'string'), name: t.name };
      }
      t = t.ofType;
    }
    return { kind: kind || 'string', name: null };
  }

  // One plugin's copy of the table, and the queries it sends. `op` is the prefix of every
  // operation name (`ENM`, `FRETC`), which is what the plugin's suites answer on. The
  // table is the caller's own copy, so a type a plugin adds to it is its alone. `request`
  // sends them, Core's `gqlRequest` by default: a plugin that wraps `fetch` passes the
  // one that marks a request as its own, so its wrapper does not read its own reads.
  // Returns { types, order, fieldLabel, introspect, describeFields, pageQuery, cachedFields }.
  function entityTypes(op, request) {
    var send = request || gqlRequest;
    var types = {};
    ENTITY_ORDER.forEach(function (k) {
      var spec = {}, p;
      for (p in ENTITY_TYPES[k]) if (hasOwn(ENTITY_TYPES[k], p)) spec[p] = ENTITY_TYPES[k][p];
      spec.fields = spec.fields.slice();
      types[k] = spec;
    });
    // Cached for the life of the page: the schema cannot change without a restart.
    var shapes = null;

    // One aliased `__type` query over the seven types: `typeProp` names the type in the
    // table (`gqlType` or `input`), `listProp` the list asked of it (`fields`, or
    // `inputFields` for an input type, which has no `fields`). Answers
    // `{typeKey: {fieldName: {kind, name}}}`.
    function introspect(typeProp, listProp, opName) {
      var parts = ENTITY_ORDER.map(function (k) {
        return k + ': __type(name: "' + types[k][typeProp] + '") { ' + listProp + ' { name type ' +
          '{ kind name ofType { kind name ofType { kind name ofType { kind name } } } } } }';
      });
      return send('query ' + opName + ' { ' + parts.join(' ') + ' }', null)
        .then(function (data) {
          var out = {};
          ENTITY_ORDER.forEach(function (k) {
            var known = {};
            ((data[k] || {})[listProp] || []).forEach(function (f) { known[f.name] = unwrapType(f.type); });
            out[k] = known;
          });
          return out;
        });
    }

    // Per type, the candidate fields this Stash has as text: `[{name, kind}]`, kind
    // `string`, `list` or `map`.
    function describeFields() {
      if (shapes) return Promise.resolve(shapes);
      return introspect('gqlType', 'fields', op + '_Shapes').then(function (known) {
        var out = {};
        ENTITY_ORDER.forEach(function (k) {
          var keep = [];
          types[k].fields.forEach(function (name) {
            if (!hasOwn(known[k], name)) return;
            var shape = known[k][name];
            // A String scalar, a list of them, or the custom-field Map. Anything else
            // wearing a name asked for - a date, a number, an object - is not text.
            if (name === 'custom_fields') {
              if (shape.name === 'Map') keep.push({ name: name, kind: 'map' });
              return;
            }
            if (shape.name !== 'String') return;
            keep.push({ name: name, kind: shape.kind === 'list' ? 'list' : 'string' });
          });
          out[k] = keep;
        });
        shapes = out;
        return out;
      });
    }

    function pageQuery(spec, fieldShapes) {
      var sel = ['id'];
      fieldShapes.forEach(function (f) { sel.push(f.name); });
      // `extra` holds only the display fields that are *not* in the table, so nothing is
      // ever selected twice - which GraphQL refuses outright.
      if (spec.extra) sel.push(spec.extra);
      return 'query ' + op + '_Scan($f: FindFilterType) { ' + spec.find + '(filter: $f) { count ' +
        spec.list + ' { ' + sel.join(' ') + ' } } }';
    }

    return {
      types: types, order: ENTITY_ORDER.slice(), fieldLabel: ENTITY_FIELD_LABEL,
      introspect: introspect, describeFields: describeFields, pageQuery: pageQuery,
      // What `describeFields` last answered, for a write that follows a scan.
      cachedFields: function () { return shapes; },
    };
  }

  // Where `needle` occurs in `text`, as offsets. Case is folded by `fold`, which keeps the
  // length - but **a field whose fold still changes length is refused rather than
  // searched**: an offset into the folded string would not point at the same character in
  // the original, and everything downstream slices the *original* at those offsets - the
  // context on a hit line, and the splice a replacement writes back. A refused field comes
  // back empty and marked `refused`. `cased` compares the text as it is, which folds
  // nothing and so refuses nothing.
  function occurrences(text, needle, cased) {
    var out = [];
    if (!needle) return out;
    var raw = String(text);
    var hay = cased ? raw : fold(raw);
    if (hay.length !== raw.length) { out.refused = true; return out; }
    var n = cased ? String(needle) : fold(needle);
    var i = 0;
    while ((i = hay.indexOf(n, i)) !== -1) {
      out.push(i);
      i += n.length;
    }
    return out;
  }

  // The three pieces a hit line is drawn from. Whitespace is collapsed but nothing
  // trimmed: a details field is prose with newlines in it, a line is one line, and the
  // space either side of a match is part of what the line shows. `from` and `to` are the window's ends in `text`, for a
  // caller that rewrites the window from what the whole text holds (Find & Replace's preview).
  function matchContext(text, at, len) {
    var flat = function (t) { return t.replace(/\s+/g, ' '); };
    var s = String(text);
    var from = Math.max(0, at - MATCH_CONTEXT);
    var to = Math.min(s.length, at + len + MATCH_CONTEXT);
    return {
      pre: (from > 0 ? MATCH_ELLIPSIS : '') + flat(s.slice(from, at)),
      hit: flat(s.slice(at, at + len)),
      post: flat(s.slice(at + len, to)) + (to < s.length ? MATCH_ELLIPSIS : ''),
      from: from, to: to,
      whole: from > 0 || to < s.length ? s : null,   // what a copy of a cut window takes (`copyWhole`)
    };
  }

  // ── The selection menu ───────────────────────────────────────────────────
  //
  // Ticking cards on a list page makes Stash show a "..." menu of operations on just
  // those. A plugin adds an item there with `selectionMenuItem({ owner, label, cls, show,
  // tip, run })`: `show(type, ids)` says whether it belongs on this list (the type is the
  // plural, `scenes`), `run(type, ids)` is the click. One reconciler for every plugin's
  // items, since each holding on to "last in the menu" fought the others. The items go
  // after Stash's own, by label - an order that needs nothing from the plugins.
  //
  // react-bootstrap mounts the menu only while it is open, and tears it down on close, so
  // there is nothing to hold on to: every tick, and every DOM change, decides again.
  var SEL_ROUTES = {
    scenes: /^\/scenes\/(\d+)(?:[/?#]|$)/, images: /^\/images\/(\d+)(?:[/?#]|$)/,
    galleries: /^\/galleries\/(\d+)(?:[/?#]|$)/, performers: /^\/performers\/(\d+)(?:[/?#]|$)/,
    groups: /^\/groups\/(\d+)(?:[/?#]|$)/, studios: /^\/studios\/(\d+)(?:[/?#]|$)/,
    tags: /^\/tags\/(\d+)(?:[/?#]|$)/,
  };
  var SEL_ROW_WALK_MAX = 8;     // ancestors climbed from a checkbox looking for its row
  var _selItems = [];

  function selectionMenuItem(spec) {
    _selItems = _selItems.filter(function (x) { return !(x.owner === spec.owner && x.label === spec.label); });
    _selItems.push(spec);
    _selItems.sort(function (a, b) { return a.label < b.label ? -1 : a.label > b.label ? 1 : 0; });
    selectionTick();
  }

  // A list view's type, from the route. Four list views do not name what they list: a
  // detail page's tabs go through `useTabKey`, which puts the tab in the URL, three tab
  // keys are not the plural of what they list, and a gallery routes its images tab by hand
  // to `/galleries/<id>` and `/galleries/<id>/add`. All four render the same `Filtered*List`
  // with the same menu. Read off stashapp/stash `develop` (Gallery.tsx, Group.tsx,
  // Studio.tsx, Performer.tsx), 2026-08-13. On the whole path: `add` alone is far too common.
  var SEL_ALIASES = [
    [/^\/galleries\/\d+(?:\/add)?$/, 'images'],
    [/^\/groups\/\d+\/subgroups$/, 'groups'],
    [/^\/studios\/\d+\/childstudios$/, 'studios'],
    [/^\/performers\/\d+\/appearswith$/, 'performers'],
  ];
  function listType() {
    var path = String((window.location && window.location.pathname) || '')
      .replace(/[?#].*$/, '').replace(/\/+$/, '');
    for (var i = 0; i < SEL_ALIASES.length; i++) {
      if (SEL_ALIASES[i][0].test(path)) return SEL_ALIASES[i][1];
    }
    var seg = path.split('/').pop();
    return hasOwn(SEL_ROUTES, seg) ? seg : null;
  }

  // A plain recursive walk: the test harness's DOM has no selector engine, and text nodes
  // carry no tagName.
  function selCollect(node, match, out) {
    out = out || [];
    var kids = node && node.childNodes;
    for (var i = 0; kids && i < kids.length; i++) {
      var c = kids[i];
      if (!c || !c.tagName) continue;
      if (match(c)) out.push(c);
      selCollect(c, match, out);
    }
    return out;
  }

  // Every distinct id of this type linked to from inside `node`, with how many links
  // point at each, in first-seen order.
  function selIdsUnder(node, route) {
    var seen = {}, out = [];
    selCollect(node, function (n) {
      if (n.tagName !== 'A' || !n.getAttribute) return false;
      var m = route.exec(n.getAttribute('href') || '');
      if (m) {
        if (!hasOwn(seen, m[1])) { seen[m[1]] = { id: m[1], links: 0 }; out.push(seen[m[1]]); }
        seen[m[1]].links++;
      }
      return false;
    });
    return out;
  }

  // A checked box says "this row is selected"; the row's own link says which entity. Climb
  // until an ancestor links somewhere. **More than one id outside a row is a container** -
  // a table's select-all box resolves to the whole table, and taking that as a selection
  // would widen a write to the list. **Inside a row (`grid-card` or `<tr>`) it is a relative
  // of the same type** - a tag card links its parent tag - and the row's own link is the one
  // it renders twice (thumbnail and title), so strictly the most links wins; a tie refuses.
  // A box in no row - a filter's or a sidebar's - is never a card's, though climbing far enough
  // from it can reach a list holding one card.
  function selIsRow(n) { return n.tagName === 'TR' || /(^|\s)grid-card(\s|$)/.test(String(n.className || '')); }
  function selRowId(box, route) {
    var n = box.parentNode, inRow = false;
    for (var depth = 0; n && depth < SEL_ROW_WALK_MAX; depth++) {
      inRow = inRow || selIsRow(n);
      var found = selIdsUnder(n, route);
      if (found.length && !inRow) return null;
      if (found.length === 1) return found[0].id;
      if (found.length > 1) {
        if (!selIsRow(n)) return null;
        var best = found[0], tied = false;
        for (var i = 1; i < found.length; i++) {
          if (found[i].links > best.links) { best = found[i]; tied = false; }
          else if (found[i].links === best.links) tied = true;
        }
        return tied ? null : best.id;
      }
      n = n.parentNode;
    }
    return null;
  }

  function selectedIds(type) {
    var seen = {}, ids = [];
    selCollect(document.body, function (n) {
      return n.tagName === 'INPUT' && String(n.type).toLowerCase() === 'checkbox' && !!n.checked;
    }).forEach(function (box) {
      var id = selRowId(box, SEL_ROUTES[type]);
      if (id && !hasOwn(seen, id)) { seen[id] = true; ids.push(id); }
    });
    return ids;
  }

  // Stash gives the menu's toggle `id="more-menu"`. The fallback matches a menu by what is
  // in it - the selection operations, which Stash puts there and nowhere else - so it
  // cannot capture the sort or display-mode dropdown.
  function findSelectionMenu() {
    var toggle = document.getElementById('more-menu');
    var menu = toggle && toggle.parentNode ? toggle.parentNode.querySelector('.dropdown-menu') : null;
    if (menu) return menu;
    var all = document.querySelectorAll('.dropdown-menu');
    for (var i = 0; i < all.length; i++) {
      var items = selCollect(all[i], function (n) { return hasClass(n, 'dropdown-item'); });
      for (var j = 0; j < items.length; j++) {
        var text = String(items[j].textContent || '').replace(/\s+/g, ' ').replace(/^ | $/g, '').toLowerCase();
        if (text === 'select all' || text === 'select none') return all[i];
      }
    }
    return null;
  }

  // Stash's own count of the selection: it keeps a card ticked on another page, or one a filter
  // hid, which no box on this page shows (stashapp/stash#5341). Null where it draws none.
  function stashSelectedCount() {
    var n = selCollect(document.body, function (c) { return hasClass(c, 'selected-count'); })[0];
    var v = n ? parseInt(n.textContent, 10) : NaN;
    return isFinite(v) ? v : null;
  }

  function selectionTick() {
    var found = document.querySelectorAll('.gttx-sel-item'), have = [];
    for (var i = 0; i < found.length; i++) have.push(found[i]);
    var type = _selItems.length ? listType() : null;
    var menu = type ? findSelectionMenu() : null;
    var ids = menu ? selectedIds(type) : [];
    // More selected than this page shows ticked: an item would act on this page's alone while
    // Stash's own act on all, so ours are drawn off, saying why.
    var count = menu ? stashSelectedCount() : null, off = count !== null && count > ids.length;
    var key = type + ':' + ids.join(',') + (off ? ':off' + count : '');
    var want = ids.length ? _selItems.filter(function (x) { return x.show(type, ids); }) : [];
    var kids = menu ? menu.childNodes : [];
    var tail = Array.prototype.slice.call(kids, kids.length - want.length);
    if (have.length === want.length && have.every(function (n, k) {
      return n._gttxSel === want[k] && n._gttxSelKey === key && tail[k] === n;
    })) return;
    have.forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
    if (want.length) {
      injectStyle();
      if (!hasClass(menu, 'gttx-sel-menu')) menu.className += ' gttx-sel-menu';
      // Down to the window's foot from below the toggle, where the menu opens - the stylesheet's
      // cap assumes a toggle near the top - and never under Stash's own 300px.
      var toggle = document.getElementById('more-menu');
      if (toggle && toggle.getBoundingClientRect && window.innerHeight) {
        menu.style.maxHeight = Math.max(300, Math.floor(window.innerHeight - toggle.getBoundingClientRect().bottom - 16)) + 'px';
      }
    }
    want.forEach(function (x) {
      // An <a> with no href, the shape react-bootstrap's own Dropdown.Item renders.
      var item = el('a', 'dropdown-item gttx-sel-item' + (x.cls ? ' ' + x.cls : '') + (off ? ' gttx-sel-off' : ''), x.label);
      item.title = off ? '# Stash has ' + count + ' selected, ' + ids.length + ' of them ticked on this page\nThis acts on ' +
        'the ticked cards it can see, so it is off. Tick them on one page, or use **Select None** and tick again here.'
        : x.tip(type, ids);
      item._gttxSel = x;
      item._gttxSelKey = key;
      // The ids selected when the menu was opened, not when the click lands.
      var at = ids.slice();
      item.addEventListener('click', function (ev) {
        if (ev && ev.preventDefault) ev.preventDefault();
        if (off) return;
        // Stash's own items close the menu as they act; a plain <a> does not, and the open
        // menu stood over the dialog the click opened (seen live). Its toggle closes it.
        var toggle = document.getElementById('more-menu');
        if (toggle && hasClass(menu, 'show')) toggle.click();
        x.run(type, at);
      });
      menu.appendChild(item);
    });
  }

  // ── The export other plugins bind ─────────────────────────────────────────
  //
  // One object, replaced outright by a newer evaluation. Callers bind the functions they
  // want at load - `ui: requires:` guarantees this script has finished by then - so a
  // call site reads exactly as it did when the block was local.
  //
  // `version` is a floor for a log line rather than a handshake, the same rule
  // `coop().api` follows: a caller feature-detects what it needs and names this number
  // when something is missing.
  var api = {
    version: PLUGIN_VERSION,
    hasOwn: hasOwn, hasClass: hasClass, el: el, stripEllipsis: stripEllipsis,
    pickControl: pickControl,
    byClass: byClass, gqlRequest: gqlRequest, moveFile: moveFile, caseOnly: caseOnly, entityFile: entityFile, nameText: nameText, nameLead: nameLead, entityText: entityText, fileLink: fileLink, pathInLibrary: pathInLibrary, gqlAnswer: gqlAnswer, notice: notice, tagSettings: tagSettings, tagSettingsOf: tagSettingsOf, pluginRunning: pluginRunning, pluginConfig: pluginConfig, settingElement: settingElement,
    fieldNames: fieldNames, fieldNamesNow: fieldNamesNow, whenFieldNames: whenFieldNames, fieldNameList: FIELD_NAMES, fieldNameRegister: fieldNameRegister,
    fieldNamedBy: fieldNamedBy, fieldRenamesWaiting: fieldRenamesWaiting, fieldRenameProblem: fieldRenameProblem, fieldNameFollow: fieldNameFollow,
    markStale: markStale, clearStale: clearStale, onWritten: onWritten, tipEsc: tipEsc, tipNote: tipNote, tipPill: tipPill, tipPlain: tipPlain, tipIsRich: tipIsRich, ownedFields: ownedFields, fieldKeeper: fieldKeeper, ownedTags: ownedTags,
    settingRow: settingRow, coopObject: coopObject, coop: coop, settle: settle, settled: settled, waitingOn: waitingOn,
    domBus: domBus, pageTick: pageTick, plural: plural, copyToClipboard: copyToClipboard,
    keepLog: keepLog, droppedLine: droppedLine, logKeep: logKeep,
    splitTerms: splitTerms, nameMatchesAny: nameMatchesAny,
    linkTarget: linkTarget, NOTE_MAX: NOTE_MAX, notesOf: notesOf, notesText: notesText, noteKey: noteKey, noteSet: noteSet,
    timeSecs: timeSecs, noteOwnTime: noteOwnTime, noteSceneTimes: noteSceneTimes, urlLink: urlLink, linkText: linkText, caseSensitive: caseSensitive, fold: fold, officialNames: officialNames,
    countWord: countWord, akaName: akaName, showIds: showIds, idTag: idTag, idCut: idCut, idMarks: idMarks, officialTagNames: officialTagNames, tagIndex: tagIndex, resolveTagSetting: resolveTagSetting, pressTwice: pressTwice, pressDisarm: pressDisarm, pressDots: pressDots, asks: asks, holdWidth: holdWidth, fieldLocks: fieldLocks, readByIds: readByIds, akaOf: akaOf,
    tagTipImage: tagTipImage, tipBox: tipBox, tipPlace: tipPlace, tipRatingBadge: tipRatingBadge,
    tipOpen: tipOpen, tipClose: tipClose, tagTip: tagTip,
    tipText: tipText, tagTipNames: tagTipNames, tagLinkTitle: tagLinkTitle, tagDecor: tagDecor, tagMarksRefresh: tagMarksRefresh, tagText: tagText, tagQuoted: tagQuoted, tagTextIn: tagTextIn, quotedLink: quotedLink,
    tagHasDetail: tagHasDetail, tagTooltip: tagTooltip, lowerId: lowerId, partsText: partsText,
    entityTipStars: entityTipStars, entityTipName: entityTipName, entityTipCountry: entityTipCountry, countryTable: countryTable,
    entityTipGender: entityTipGender, entityTipLines: entityTipLines, entityTipDetail: entityTipDetail, boxMark: boxMark, headGlyph: headGlyph,
    entityTip: entityTip, cfTipCarriers: cfTipCarriers, cfTipTitle: cfTipTitle,
    cfTipLoad: cfTipLoad, cfTipPlace: cfTipPlace, cfTipOpen: cfTipOpen,
    cfTipArm: cfTipArm, cfTipTick: cfTipTick, cfTipMark: cfTipMark, anyStale: anyStale,
    reloadUiAnchor: reloadUiAnchor, ensureReloadUiButton: ensureReloadUiButton, staleReloadButton: staleReloadButton,
    findActionByLabel: findActionByLabel, detailButtonContainer: detailButtonContainer,
    ensureRowSpacing: ensureRowSpacing, applyButtonSpacing: applyButtonSpacing, insertOrdered: insertOrdered,
    insertBeforeImportantAction: insertBeforeImportantAction, findEditContainer: findEditContainer, formUnsaved: formUnsaved, UNSAVED_TIP: UNSAVED_TIP, tickLine: tickLine, ranging: ranging, tickList: tickList, drawParts: drawParts,
    showDefaults: showDefaults, settingDefaults: settingDefaults, movedDefaults: movedDefaults, movingDefaults: movingDefaults, listShown: listShown,
    settingsPage: settingsPage, settingsDialog: settingsDialog, fieldHeading: fieldHeading, tagMark: tagMark, tagNamed: tagNamed, tagSuggest: tagSuggest, historyBox: historyBox, exitTip: EXIT_TIP, fieldSuggest: fieldSuggest, suggestBox: suggestBox, putValue: putValue, suggestSetting: suggestSetting, tagGlyph: tagGlyph, leafGlyph: leafGlyph, trashIcon: trashIcon, foldable: foldable, foldDesc: foldDesc, headCountsOn: headCountsOn, btnWords: btnWords, valueProse: valueProse, drawSummary: drawSummary, settingButton: settingButton, parentLevel: parentLevel, atLevel: atLevel, markLevel: markLevel, levelRow: levelRow, afterDescription: afterDescription, logsToConsole: logsToConsole, lease: lease, foreignLease: foreignLease, installedVersion: installedVersion,
    gate: gate, ownTaskName: ownTaskName, paintButton: paintButton, filterTick: filterTick, filterChoice: filterChoice, paintTaskButtons: paintTaskButtons,
    wireEscape: wireEscape, unwireEscape: unwireEscape, leaveGuard: leaveGuard, dialogOpen: dialogOpen, displayName: displayName, linkSearch: linkSearch,
    isAnimatedGif: isAnimatedGif, animatedGifAt: animatedGifAt, gifAllowed: gifAllowed, gifHold: gifHold,
    pictureData: function (url) { return journalPicture(function (u, o) { return fetch(u, o); }, url); },
    fakeOk: fakeOk, mutationSucceeded: mutationSucceeded, writePluginSettings: writePluginSettings, button: button, dropdown: dropdown,
    styleOnce: styleOnce, sharedRead: sharedRead, hasField: hasField, hide: hide, truthy: truthy, trim: trim, escapeRe: escapeRe, nptApi: nptApi, jobWrite: jobWrite,
    pickTagByNameOrAlias: pickTagByNameOrAlias,
    runLog: runLog, linesDrawn: function () { return linesDrawn(); },
    busyCursor: busyCursor, updated: updated, flashPlan: flashPlan, flashTargets: flashTargets, selectionMenuItem: selectionMenuItem,
    entityTypes: entityTypes, occurrences: occurrences, matchContext: matchContext, download: download, saveLogFile: saveLogFile, dontShowAgain: dontShowAgain, deleteRecorded: deleteRecorded, mergeRecorded: mergeRecorded, wholeInput: wholeInput, undoRun: undoRun, wordChars: WORD_CHARS,
  };
  ns.core = api;
  // The surface this plugin's own suite drives, beside the one its callers bind. Separate
  // because they answer different questions: `core` is the contract every other plugin depends
  // on, this is the inside of the two features that are only this plugin's.
  ns.gttxcore = {
    whenFieldNames: whenFieldNames, openNames: openNames, seedFieldNames: function (plugins) { if (!_fieldNames) namesRead(fieldNames(plugins)); }, fieldNames: fieldNames, fieldReg: fieldReg, fieldNameProblem: fieldNameProblem, fieldNameRegister: fieldNameRegister, namesSummary: namesSummary,
    busySwing: busySwing, busyPhase: busyPhase,
    durationBand: durationBand, durationTick: durationTick, durationClear: durationClear,
    selectPasteTick: selectPasteTick, nativeAsk: nativeAsk, dialogKey: dialogKey, dialogWheel: dialogWheel,
    glossary: function () { return (window.__GTTx__ || {}).glossary || null; }, glossaryFind: glossaryFind, glossaryMark: glossaryMark,
    glossaryTick: glossaryTick,
    headCountTick: headCountTick, headCountTargets: headCountTargets, headCountClear: headCountClear,
    parseDevMods: parseDevMods, formatDevMods: formatDevMods, applyDevMods: applyDevMods,
    devMods: DEV_MODS, openDevMods: openDevMods, openJournalSettings: openJournalSettings, openGlobals: openGlobals,
    journalSummary: journalSummary, globalsSummary: globalsSummary, tick: tick,
    openTransfer: openTransfer, transferExport: transferExport, transferPlan: transferPlan, openReset: openReset, resetPlan: resetPlan,
    settings: function () { return settings(); },
    // Forced, because the tick only reads them when the page shows something that
    // depends on the answer - which a suite driving the dialog directly does not.
    load: function () { return loadSettings(true); },
    // For a suite that changes the stored map behind the page's back.
    configChanged: configChanged,
  };
  if (_previous) {
    log('[gttxcore] replacing the ' + (_previous.version || 'unknown') +
      ' evaluation already on this page.');
  }

  coop();          // bring the shared object into its full shape whoever loads first

  // Replaced outright, like the export: a newer evaluation's closures are the ones called.
  coop().journal = {
    record: journalRecord, runs: journalRuns, entries: journalEntries,
    stats: journalStats, clear: journalClear,
    plan: journalPlan, undo: journalUndo, remove: journalRemove, open: openHistory, fromInputs: journalFromInputs,
    redoPlan: journalRedoPlan, replayPlan: journalReplayPlan,
    pass: journalPass, limits: journalLimits,
    exportAll: journalExport, importTexts: journalImport,
    entity: historyEntity,   // for the suite
  };
  installJournalCapture();
  showDefaults(PLUGIN_ID, seedValues);

  var _timer = null;
  function start() {
    if (_timer) clearInterval(_timer);
    _timer = setInterval(tick, TICK_MS);
    var bus = domBus();
    if (bus && bus.subscribe) bus.subscribe(onMutation);
    tick();
  }

  var _pending = null;
  var _selPending = null;
  function onMutation() {
    // The menu is mounted the instant the user opens it and has to carry the items before
    // they read it, so it is decided on the mutation itself, not a tick later. Once it carries
    // them, later changes under it are taken together, or each one walks the whole page.
    if (_selItems.length) {
      if (!document.querySelectorAll('.gttx-sel-item').length) { try { selectionTick(); } catch (e) { fail(e); } }
      else if (!_selPending) {
        _selPending = setTimeout(function () { _selPending = null; try { selectionTick(); } catch (e) { fail(e); } }, 100);
      }
    }
    if (_pending) return;
    _pending = setTimeout(function () { _pending = null; tick(); }, OBSERVE_MS);
  }

  // Compiled at load where the table is already here, and otherwise by the first tick that
  // finds it - either way as part of the page, not by whichever dialog first shows a term.
  // Run once over nothing as well: V8 compiles a pattern's code the first time it runs, not
  // when the RegExp is made, and that code stays with the page. Left to the first dialog to
  // run them, it was counted as what that dialog kept after closing.
  glossaryFind('', {});
  document.addEventListener('click', glossaryOutsideTap);
  linkOpen();
  window.addEventListener('load', function () { installCardCounts(); start(); });
  window.addEventListener('popstate', tick);
  installPlayerTime();   // before the tooltips: its mark is read by their listener
  installPlainTips();
  installCardCounts();
  watchOtherTabs();
  start();
}());
