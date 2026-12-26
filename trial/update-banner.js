/* Trial update banner.
 *
 * One feed file (updates.json) carries everything we publish to the trial:
 * an app version bump or a data push. Each entry has a unique id and one line
 * per change. The page shows the entries this device has not dismissed yet, in
 * the same card the live app uses for its release notice. Dismissing stores the
 * ids locally, so the same update never comes back on that device.
 */
(function () {
  var FEED = "https://tafa2007.github.io/fighters-team/trial/updates.json?v=2";
  var KEY = 'trial-updates.seen.v1';

  function seen() {
    try { var v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; }
    catch (e) { return []; }
  }
  function remember(ids) {
    try { localStorage.setItem(KEY, JSON.stringify(seen().concat(ids).slice(-80))); } catch (e) {}
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function render(list) {
    var card = el('div', 'team-release trial-updates');
    card.setAttribute('role', 'status');
    card.appendChild(el('p', 'team-release-title', 'What changed in the trial'));
    var newest = list[0] || {};
    var meta = [newest.version ? 'Version ' + newest.version : '', newest.date || ''].filter(Boolean).join(' \u00b7 ');
    if (meta) card.appendChild(el('p', 'team-release-meta', meta));
    var ul = el('ul', 'team-release-list');
    var lines = [];
    list.forEach(function (u) {
      (u.changes || []).forEach(function (line) { lines.push(line); });
    });
    var shown = lines.slice(0, 3);
    shown.forEach(function (line) { ul.appendChild(el('li', null, line)); });
    if (lines.length > shown.length) {
      ul.appendChild(el('li', null, '+' + (lines.length - shown.length) + ' more changes'));
    }
    card.appendChild(ul);
    if (list.some(function (u) { return u.kind === 'app'; })) {
      var note = el('p', 'team-release-meta', 'The new app file is sent in the chat.');
      card.appendChild(note);
    }
    var actions = el('div', 'team-release-actions');
    var close = el('button', 'team-release-later', 'Got it');
    close.type = 'button';
    actions.appendChild(close);
    card.appendChild(actions);
    close.onclick = function () {
      remember(list.map(function (u) { return u.id; }));
      var host = card.parentNode;
      card.remove();
      if (host && !host.children.length) host.remove();
    };
    return card;
  }

  function start() {
    fetch(FEED, { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (feed) {
        if (!feed || !Array.isArray(feed.updates) || !feed.updates.length) return;
        var done = seen();
        var fresh = feed.updates.filter(function (u) { return u && u.id && done.indexOf(u.id) === -1; });
        if (!fresh.length) return;
        var host = el('div', 'trial-updates-host');
        host.appendChild(render(fresh));
        document.body.insertBefore(host, document.body.firstChild);
      })
      .catch(function () {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
