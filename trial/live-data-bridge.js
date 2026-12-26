/* Trial data bridge.
 *
 * The trial (V1.50) was built to read its own Supabase mirror, and that mirror
 * is a day behind the sheet the live app reads. This bridge makes the trial
 * read the same server the live app reads, for today's date in Cairo, so the
 * five data views (seat plan, performance, quality, quality comments and
 * attendance) show what live shows.
 *
 * It only rewrites reads. Nothing is written anywhere, and the live app does
 * not load this file.
 */
(function () {
  var EP = "https://script.google.com/macros/s/AKfycbyp5FkNRMjRX4d5go7ysCz_ZyK2R07VgWmpLHOHnNCkGWwrErS20y41X79CKSKhaIwm/exec";
  var origFetch = window.fetch.bind(window);
  var innerFetch = origFetch;
  var busy = false;
  var cache = null, cacheAt = 0, cacheToken = "";
  var attCache = {};
  /* One request at a time. The trial asks for five views at once, and each of
     them used to start its own copy of the same server call: six identical
     requests from one tap is what made Refresh fail now and then. */
  var inflight = null;
  var lastGood = null, lastGoodToken = "";
  var LG_KEY = "trial-lastgood.v1", PL_KEY = "trial-payload.v1";
  (function () {
    try {
      var raw = localStorage.getItem(PL_KEY);
      if (raw) { var o = JSON.parse(raw); if (o && o.payload && o.payload.ok === true) lastGood = o.payload; }
    } catch (e) {}
  })();
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  /* The KPI needs two lists from the same payload: the summary rows (compliance
     and non-critical) and the comment rows (end-user, business, complaints).
     With either one missing it silently scores full marks, so both are kept
     here, in the shape the app's own KPI reads. */
  function appSummary(j) {
    return (j.qualitySummary || []).map(function (x) {
      return {
        label: x.label || x.name || "", name: x.name || "", id: String(x.id),
        compliance: num(x.compliance), endUser: num(x.endUser), business: num(x.business),
        nonCritical: num(x.nonCritical),
        evaluations: x.evaluations === null || x.evaluations === undefined ? null : num(x.evaluations),
        sumCompliance: num(x.sumCompliance), sumEndUser: num(x.sumEndUser),
        sumBusiness: num(x.sumBusiness), sumNonCritical: num(x.sumNonCritical),
        summary: !!x.summary
      };
    });
  }
  function appComments(j) {
    return (j.quality || []).map(function (x) {
      return { id: String(x.id || ""), target: String(x.target || ""), accuracy: String(x.accuracy || "") };
    }).filter(function (x) { return x.id; });
  }
  function appPerf(j) {
    return (j.performance || []).map(function (x) {
      return {
        id: String(x.id), name: x.name || "", teamLeader: x.teamLeader || "",
        exceedingBreak: x.exceedingBreak || "", productivity: x.productivity || "",
        surveys: x.surveys, csat: x.csat || "", itProblem: x.itProblem || "",
        followUp: x.followUp || "", training: x.training || "", nrWoBreak: x.nrWoBreak || "",
        adherence: x.adherence || "", wc: x.wc || "", aht: x.aht || "", tardiness: x.tardiness || ""
      };
    });
  }
  function fillQuality(j) {
    try {
      var rows = appSummary(j);
      if (!rows.length) return;
      var arr = window.__QUALITY_SUMMARY || (window.__QUALITY_SUMMARY = []);
      arr.length = 0;
      for (var i = 0; i < rows.length; i++) arr.push(rows[i]);
      window.__QUALITY_READY__ = true;
      window.__QUALITY_AT__ = Date.now();
      try {
        localStorage.setItem(LG_KEY, JSON.stringify({
          at: Date.now(), quality: appComments(j), summary: rows, perf: appPerf(j)
        }));
      } catch (e) {}
    } catch (e) {}
  }

  function token() {
    try {
      var v = JSON.parse(localStorage.getItem("team-session.v2") || "{}");
      return v && v.token ? v.token : "";
    } catch (e) { return ""; }
  }
  function today() {
    return new Intl.DateTimeFormat("en-CA", {
      year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Africa/Cairo"
    }).format(new Date());
  }
  function reply(obj) {
    return new Response(JSON.stringify(obj), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  }
  function num(v) {
    if (v === null || v === undefined || v === "") return null;
    var n = Number(v);
    return isNaN(n) ? null : n;
  }
  var MARK = {
    "حضر": "attended", "خلّص": "done", "خلص": "done", "مريض": "sick",
    "ماجاش": "noshow", "أجازة": "annual", "اجازة": "annual",
    off: "done", attended: "attended", done: "done", sick: "sick",
    noshow: "noshow", annual: "annual"
  };
  function markKey(v) {
    var s = String(v || "").trim();
    return MARK[s] || MARK[s.toLowerCase()] || s.toLowerCase();
  }
  /* The sheet keeps the mark time as "5:16 am"; turn it into a stamp the app
     can print, in Cairo time, instead of a flat midnight. */
  function markedAt(day, time) {
    var m = String(time || "").trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i);
    if (!m) return day + "T00:00:00+02:00";
    var h = parseInt(m[1], 10), ap = (m[3] || "").toLowerCase();
    if (ap === "pm" && h < 12) h += 12;
    if (ap === "am" && h === 12) h = 0;
    return day + "T" + (h < 10 ? "0" : "") + h + ":" + m[2] + ":00+02:00";
  }
  /* The floor is the seat's own letter on the plan (T = Floor 3, B = Floor 5),
     which is what the live app prints; the sheet's area column can lag. */
  function floorFor(seat, area) {
    var s = String(seat || "").trim().toUpperCase();
    if (s.charAt(0) === "T") return "Dokki Floor 3";
    if (s.charAt(0) === "B") return "Dokki Floor 5";
    return area || "";
  }

  var extraCache = null, extraAt = 0, extraToken = "";
  /* The rule sheet's four per-agent inputs live in the sheet's KPI Extra tab. */
  async function kpiExtra() {
    var t = token();
    if (extraCache && extraToken === t && Date.now() - extraAt < 60000) return extraCache;
    try {
      var ctl = typeof AbortController === "function" ? new AbortController() : null;
      var timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 6000) : null;
      var r = await origFetch(EP + "?kpiextra=1&t=" + Date.now() + "&token=" + encodeURIComponent(t), ctl ? { cache: "no-store", signal: ctl.signal } : { cache: "no-store" });
      if (timer) clearTimeout(timer);
      var j = await r.json();
      if (!j || j.ok !== true) return null;
      var map = {};
      (j.rows || []).forEach(function (x) { if (x && x.id) map[String(x.id)] = x; });
      await mergeStatic(map);
      extraCache = map; extraAt = Date.now(); extraToken = t;
      return map;
    } catch (e) { return null; }
  }


  // Fallback numbers that live with the site itself: Handled Calls and the two flags,
  // one row per Cisco ID. The sheet's KPI Extra tab wins when it holds a manual value.
  var staticCache = null, staticAt = 0;
  var SITE = "https://tafa2007.github.io/fighters-team/trial/";
  async function mergeStatic(map) {
    try {
      if (!staticCache && window.__KPI_EXTRA_DATA__) {
        staticCache = window.__KPI_EXTRA_DATA__;
        staticAt = Date.now() + 86400000;
      }
      if (!staticCache || Date.now() - staticAt > 300000) {
        var r2 = await origFetch(SITE + "kpi-extra.json?t=" + Date.now(), { cache: "no-store" });
        if (r2 && r2.ok) { staticCache = await r2.json(); staticAt = Date.now(); }
      }
      var ag = (staticCache && staticCache.agents) || {};
      Object.keys(ag).forEach(function (id) {
        var f = ag[id] || {}, cur = map[id] || {};
        map[id] = {
          id: id,
          workingDays: cur.workingDays != null ? cur.workingDays : (f.workingDays != null ? f.workingDays : (cur.attendedDays != null ? cur.attendedDays : null)),
          calls: cur.calls != null ? cur.calls : (f.calls != null ? f.calls : null),
          financialFlag: cur.financialFlag === true ? true : f.financialComplaint === true,
          disputeDelay: cur.disputeDelay === true ? true : f.disputeDelay === true
        };
      });
    } catch (e) {}
  }

  /* One attempt, with a ceiling: a call that never answers must not hang the
     page. Twelve seconds is well past the server's usual one to two. */
  async function fetchPayload(t) {
    var ctl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 12000) : null;
    try {
      var r = await origFetch(EP + "?data=1&t=" + Date.now() + "&token=" + encodeURIComponent(t),
        ctl ? { cache: "no-store", signal: ctl.signal } : { cache: "no-store" });
      if (timer) clearTimeout(timer);
      if (!r || !r.ok) return null;
      var j = await r.json();
      if (!j || j.ok !== true) return null;
      await overlayPerf(j);
      return j;
    } catch (e) { if (timer) clearTimeout(timer); return null; }
  }
  async function payload() {
    var t = token();
    if (!t) return null;
    if (cache && cacheToken === t && Date.now() - cacheAt < 45000) return cache;
    if (inflight && inflight.token === t) return inflight.promise;
    var p = (async function () {
      var j = await fetchPayload(t);
      if (!j) { await sleep(600); j = await fetchPayload(t); }
      if (j) {
        cache = j; cacheAt = Date.now(); cacheToken = t;
        lastGood = j; lastGoodToken = t;
        try { localStorage.setItem(PL_KEY, JSON.stringify({ at: Date.now(), payload: j })); } catch (e) {}
        fillQuality(j);
        showPeriod(j);
        return j;
      }
      /* Nothing came back twice. The last good read is the honest answer: the
         same numbers the team already saw, instead of an empty view. */
      if (lastGood && (!lastGoodToken || lastGoodToken === t)) {
        fillQuality(lastGood);
        showPeriod(lastGood);
        return lastGood;
      }
      return null;
    })();
    inflight = { token: t, promise: p };
    p.then(function () { if (inflight && inflight.promise === p) inflight = null; },
           function () { if (inflight && inflight.promise === p) inflight = null; });
    return p;
  }

  async function attendance(day) {
    var t = token();
    if (!t) return [];
    if (attCache[day] && Date.now() - attCache[day].at < 20000) return attCache[day].rows;
    try {
      var r = await origFetch(EP + "?date=" + day + "&token=" + encodeURIComponent(t), { cache: "no-store" });
      if (!r.ok) return [];
      var j = await r.json();
      var rows = (j && Array.isArray(j.rows) ? j.rows : []).map(function (x) {
        return {
          day: day,
          member_id: String(x.id),
          mark: markKey(x.mark),
          marked_at: markedAt(day, x.time),
          members: { name: x.name || "" }
        };
      });
      attCache[day] = { at: Date.now(), rows: rows };
      return rows;
    } catch (e) { return []; }
  }

  /* The report's own numbers for this period, kept with the trial so the
     Performance tab can show them while the sheet still carries the older
     pull. One row per Cisco ID, same keys the server sends. */
  var perfFile = null, perfFileAt = 0;
  var PERF_SITE = "https://tafa2007.github.io/fighters-team/trial/";
  async function overlayPerf(j) {
    try {
      /* A build can carry the numbers inside itself (the phone app has no site
         to fetch from): the embedded copy wins and nothing is requested. */
      if (!perfFile && window.__PERF_DATA__ && window.__PERF_DATA__.rows) {
        perfFile = window.__PERF_DATA__;
        perfFileAt = Date.now() + 86400000;
      }
      if (!perfFile || Date.now() - perfFileAt > 300000) {
        var pr = await Promise.race([
          origFetch(PERF_SITE + "performance.json?t=" + Date.now(), { cache: "no-store" }),
          new Promise(function (res) { setTimeout(function () { res(null); }, 6000); })
        ]);
        if (pr && pr.ok) { perfFile = await pr.json(); perfFileAt = Date.now(); }
      }
      var rows = (perfFile && perfFile.rows) || [];
      if (!rows.length) return;
      var byId = {};
      (j.performance || []).forEach(function (x) { byId[String(x.id)] = x; });
      rows.forEach(function (f) {
        var id = String(f.id || "");
        if (!id) return;
        var base = byId[id] || {};
        var row = {};
        for (var k in base) row[k] = base[k];
        for (var k2 in f) if (k2 !== "id") row[k2] = f[k2];
        row.id = id;
        byId[id] = row;
      });
      var out = [];
      for (var key in byId) out.push(byId[key]);
      j.performance = out;
    } catch (e) {}
  }

  function perfRows(j) {
    return (j.performance || []).map(function (x) {
      return {
        member_id: String(x.id),
        name: x.name || "",
        team_leader: x.teamLeader || "",
        exceeding_break: x.exceedingBreak || "",
        productivity: x.productivity || "",
        surveys: x.surveys,
        csat: x.csat || "",
        it_problem: x.itProblem || "",
        follow_up: x.followUp || "",
        training: x.training || "",
        nr_wo_break: x.nrWoBreak || "",
        adherence: x.adherence || "",
        wc: x.wc || "",
        aht: x.aht || "",
        tardiness: x.tardiness || ""
      };
    });
  }

  function qualityRows(j) {
    return (j.qualitySummary || []).map(function (x) {
      return {
        label: x.label || x.name || "",
        name: x.name || "",
        member_id: String(x.id),
        compliance: num(x.compliance),
        end_user: num(x.endUser),
        business: num(x.business),
        non_critical: num(x.nonCritical),
        evaluations: x.evaluations === null || x.evaluations === undefined ? null : num(x.evaluations),
        sum_compliance: num(x.sumCompliance),
        sum_end_user: num(x.sumEndUser),
        sum_business: num(x.sumBusiness),
        sum_non_critical: num(x.sumNonCritical),
        is_summary: !!x.summary
      };
    });
  }

  function planRows(j) {
    return ((j.seat && j.seat.rows) || []).map(function (x) {
      return {
        member_id: String(x.id),
        seat: x.seat || "",
        shift: x.shift || "",
        status: x.status || "",
        members: {
          name: x.name || "",
          tl: x.tl || "",
          loc: x.loc || "",
          area: floorFor(x.seat, x.area)
        }
      };
    });
  }

  function membersRows(j) {
    var seatOf = {};
    ((j.seat && j.seat.rows) || []).forEach(function (x) { seatOf[String(x.id)] = x.seat || ""; });
    return ((j.roster && j.roster.rows) || []).map(function (x) {
      var id = String(x.id);
      return {
        id: id,
        name: x.name || "",
        seat: x.seat || "",
        tl: x.tl || "",
        shift: x.shift || "",
        loc: x.loc || "",
        area: floorFor(seatOf[id] || x.seat, x.area),
        role: x.role || "member"
      };
    });
  }


  /* The KPI tab used to score from its own stored inputs, which lag the sheet.
     These two fields come from the same Performance tab the live app reads, so
     the score is built on the sheet's own AHT and Tardiness. Anything the sheet
     does not carry is left out, and the KPI rules then treat that line as
     assumed, exactly as they do for live. */
  function monthKey() {
    return today().slice(0, 7);
  }
  function minutesOf(v) {
    var m = /^(\d+):([0-5]?\d)(?::([0-5]?\d))?$/.exec(String(v || "").trim());
    if (!m) return null;
    var mins = Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number(m[3]) / 60 : 0);
    return Math.round(mins * 100) / 100;
  }
  function kpiRows(j) {
    var month = monthKey();
    return (j.performance || []).map(function (x) {
      var row = { month: month, member_id: String(x.id) };
      var aht = Number(String(x.aht || "").replace(/[^0-9.]/g, ""));
      if (isFinite(aht) && aht > 0) row.aht = aht;
      var tm = minutesOf(x.tardiness);
      if (tm !== null) row.tardy_minutes = tm;
      return row;
    });
  }
  /* The stored inputs hold the admin's own lines (break %, audit, quiz, ...).
     The sheet owns AHT and Tardiness, so those two are overwritten from it and
     nothing else is touched. */
  function mergeKpi(stored, j) {
    var fromSheet = {};
    kpiRows(j).forEach(function (r) { fromSheet[r.member_id] = r; });
    var month = monthKey();
    var seen = {};
    var out = stored.map(function (r) {
      var id = String(r.member_id == null ? "" : r.member_id);
      var src = fromSheet[id];
      var row = {};
      for (var k in r) row[k] = r[k];
      if (src) {
        seen[id] = true;
        row.aht = src.aht;
        row.tardy_minutes = src.tardy_minutes;
        if (!row.month) row.month = src.month;
      }
      return row;
    });
    for (var id2 in fromSheet) {
      if (seen[id2]) continue;
      var r2 = fromSheet[id2];
      out.push({ month: r2.month || month, member_id: id2, aht: r2.aht, tardy_minutes: r2.tardy_minutes });
    }
    return out;
  }
  /* The bundle prints the quality period as a fixed date. The sheet's quality
     rows carry their own date, so the header shows the newest one instead. */
  function qualityDate(j) {
    var rows = j.quality || [], best = null, bestT = -1;
    for (var i = 0; i < rows.length; i++) {
      var t = Date.parse(String(rows[i] && rows[i].date || ""));
      if (isFinite(t) && t > bestT) { bestT = t; best = String(rows[i].date).trim(); }
    }
    return best;
  }
  function showPeriod(j) {
    var label = qualityDate(j);
    if (!label) return;
    window.__QUALITY_PERIOD__ = label;
    try {
      var nodes = document.querySelectorAll("bdi");
      for (var i = 0; i < nodes.length; i++) {
        if (nodes[i].textContent && nodes[i].textContent.trim() === "18 Dec 2026") nodes[i].textContent = label;
      }
    } catch (e) {}
  }

  function urlOf(input) {
    return typeof input === "string" ? input : (input && input.url) || "";
  }
  /* Calls the fetch that would have run without this bridge, without looping
     back into the bridge when the app's own wrapper calls window.fetch. */
  function delegate(input, init) {
    if (busy) return origFetch(input, init);
    busy = true;
    try { return innerFetch(input, init); } finally { busy = false; }
  }

  function bridge(input, init) {
    var url = urlOf(input);
    if (url.indexOf("/rest/v1/") === -1) return delegate(input, init);
    var day = today();
    if (/\/rest\/v1\/plans\?/.test(url)) {
      return payload().then(function (j) { return j ? reply([{ day: day }]) : delegate(input, init); });
    }
    if (/\/rest\/v1\/plan_rows\?/.test(url)) {
      var wanted = (url.match(/day=eq\.([0-9]{4}-[0-9]{2}-[0-9]{2})/) || [])[1] || day;
      if (wanted !== day) return delegate(input, init);
      return payload().then(function (j) { return j ? reply(planRows(j)) : delegate(input, init); });
    }
    if (/\/rest\/v1\/members\?/.test(url)) {
      return payload().then(function (j) { return j ? reply(membersRows(j)) : delegate(input, init); });
    }
    if (/\/rest\/v1\/performance\?/.test(url)) {
      return payload().then(function (j) { return j ? reply(perfRows(j)) : delegate(input, init); });
    }
    if (/\/rest\/v1\/quality_summary\?/.test(url)) {
      return payload().then(function (j) { return j ? reply(qualityRows(j)) : delegate(input, init); });
    }
    if (/\/rest\/v1\/kpi_inputs\?/.test(url) && !(init && /post|patch|delete/i.test(String(init.method || "get")))) {
      /* origFetch, not delegate: going back through the app's own fetch wrapper
         would land here again and loop. */
      return payload().then(function (j) {
        if (!j) return origFetch(input, init);
        return origFetch(input, init).then(function (res) {
          return res.clone().json().then(function (stored) {
            var rows = mergeKpi(Array.isArray(stored) ? stored : [], j);
            return Promise.race([kpiExtra(), new Promise(function (res) { setTimeout(function () { res(null); }, 7000); })]).then(function (map) {
              if (!map) return reply(rows);
              rows.forEach(function (r) {
                var x = map[String(r.member_id == null ? "" : r.member_id)];
                if (!x) return;
                if (x.workingDays != null) r.workingDays = x.workingDays;
                if (x.calls != null) r.calls = x.calls;
                if (x.financialFlag === true) r.financialFlag = true;
                if (x.disputeDelay === true) r.disputeDelay = true;
              });
              return reply(rows);
            });
          }).catch(function () { return reply(kpiRows(j)); });
        }).catch(function () { return reply(kpiRows(j)); });
      });
    }
    if (/\/rest\/v1\/attendance\?/.test(url)) {
      var attDay = (url.match(/day=eq\.([0-9]{4}-[0-9]{2}-[0-9]{2})/) || [])[1] || day;
      return attendance(attDay).then(function (rows) { return reply(rows); });
    }
    return delegate(input, init);
  }

  /* The app swaps window.fetch for its own wrapper once its bundle runs, so the
     bridge has to survive that: whatever gets assigned becomes the thing we
     delegate to, and window.fetch keeps returning the bridge. */
  try {
    Object.defineProperty(window, "fetch", {
      configurable: true,
      enumerable: true,
      get: function () { return bridge; },
      set: function (fn) { if (typeof fn === "function" && fn !== bridge) innerFetch = fn; }
    });
  } catch (e) {
    window.fetch = bridge;
  }
  /* Some bundles replace window.fetch straight on the object; keep the bridge
     in place and treat whatever they installed as the thing to delegate to. */
  setInterval(function () {
    if (window.fetch !== bridge) {
      var next = window.fetch;
      if (typeof next === "function") innerFetch = next;
      window.fetch = bridge;
    }
  }, 400);
  /* The header re-renders on tab changes; re-apply the sheet's quality date. */
  setInterval(function () {
    if (!window.__QUALITY_PERIOD__) return;
    try {
      /* Cheap: only the header's own <bdi> nodes, never the whole document. */
      var nodes = document.querySelectorAll("bdi");
      for (var i = 0; i < nodes.length; i++) {
        if (nodes[i].textContent && nodes[i].textContent.trim() === "18 Dec 2026") {
          nodes[i].textContent = window.__QUALITY_PERIOD__;
        }
      }
    } catch (e) {}
  }, 2000);

  window.__trialBridge = { payload: payload, today: today };
})();
