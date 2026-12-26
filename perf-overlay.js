/* Performance numbers from the 23 Dec report, laid over the app's own read.
 *
 * The sheet's Performance tab is the app's source, and it still holds the older
 * pull (writes to it are refused by the account). This file puts the report's
 * numbers on top of that read, by Cisco ID, so the Performance tab shows the
 * report without any change to the app or to the sheet.
 *
 * Nothing is written anywhere. If the file is missing or the request fails, the
 * app keeps exactly what the server sent, as before.
 */
(function () {
  var orig = window.fetch ? window.fetch.bind(window) : null;
  if (!orig) return;

  var FILE = "performance.json";
  var rows = null, at = 0, inflight = null;

  function load() {
    if (rows && Date.now() - at < 300000) return Promise.resolve(rows);
    if (inflight) return inflight;
    inflight = orig(FILE + "?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r && r.ok ? r.json() : null; })
      .then(function (j) {
        rows = (j && j.rows) || null;
        at = Date.now();
        inflight = null;
        return rows;
      })
      .catch(function () { inflight = null; return rows; });
    return inflight;
  }

  function overlay(payload) {
    if (!payload || !Array.isArray(payload.performance)) return Promise.resolve(payload);
    return load().then(function (list) {
      if (!list || !list.length) return payload;
      var by = {};
      payload.performance.forEach(function (x) { if (x && x.id) by[String(x.id)] = x; });
      list.forEach(function (f) {
        var id = String((f && f.id) || "");
        if (!id) return;
        var base = by[id] || {};
        var row = {};
        for (var k in base) row[k] = base[k];
        for (var k2 in f) if (k2 !== "id") row[k2] = f[k2];
        row.id = id;
        by[id] = row;
      });
      var out = [];
      for (var key in by) out.push(by[key]);
      payload.performance = out;
      return payload;
    });
  }

  window.fetch = function (input, init) {
    var url = "";
    try { url = typeof input === "string" ? input : (input && input.url) || ""; } catch (e) {}
    if (!url || url.indexOf("data=1") === -1) return orig(input, init);
    return orig(input, init).then(function (res) {
      if (!res || !res.ok) return res;
      return res.clone().json().then(function (j) {
        if (!j || j.ok !== true) return res;
        return overlay(j).then(function (mod) {
          return new Response(JSON.stringify(mod), {
            status: 200,
            headers: { "Content-Type": "application/json" }
          });
        });
      }).catch(function () { return res; });
    });
  };
})();
