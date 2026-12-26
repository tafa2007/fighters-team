/* Trial KPI calculator.
 *
 * Type the numbers the sheet records and the score follows the rule sheet line
 * for line: Efficiency 35, Quality 55, Cost 10 and the 40-point bonus on top,
 * AHT target 290s, C-SAT floor 85% waived under 5 surveys, tardiness on the
 * month total, Compliance go/no-go, the bonus tiers, and the two general rules
 * (under 5 working days is out of rank, under 50 calls waives AHT).
 *
 * A line with nothing typed into it takes its full marks and is tagged assumed,
 * the same way the KPI tab does it.
 */
(function () {
  'use strict';

  var AHT_TARGET = 290, CSAT_TARGET = 85;

  function num(v) {
    if (v === null || v === undefined || String(v).trim() === '') return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }
  function ps(pct, target, weight) {
    if (pct === null) return null;
    if (pct <= target - 10) return 0;
    return Math.max(0, Math.min(weight, pct / target * weight));
  }
  function ps5(pct, target, weight) {
    if (pct === null) return null;
    if (pct <= target - 5) return 0;
    return Math.max(0, Math.min(weight, pct / target * weight));
  }
  function round1(n) { return Math.round(n * 10) / 10; }

  var ITEMS = [
    { key: 'tardy', block: 'Efficiency', label: 'Tardy', weight: 5, target: '15 min on the month total',
      inputs: [{ k: 'tardyMin', label: 'Tardy minutes this month', step: 1 }],
      calc: function (v) {
        var m = num(v.tardyMin);
        if (m === null) return { points: 5, assumed: true, note: 'No tardy minutes typed.' };
        return { points: m <= 15 ? 5 : 0, assumed: false, note: round1(m) + ' min this month' };
      } },
    { key: 'absent', block: 'Efficiency', label: 'Absenteeism', weight: 10, target: '0 days · 1 per sick or emergency, 5 per no-show',
      inputs: [{ k: 'sickDays', label: 'Sick + emergency days', step: 1 }, { k: 'noShowDays', label: 'No-show days', step: 1 }],
      calc: function (v) {
        var s = num(v.sickDays), n = num(v.noShowDays);
        if (s === null && n === null) return { points: 10, assumed: true, note: 'No absence days typed.' };
        return { points: Math.max(0, 10 - (s || 0) - 5 * (n || 0)), assumed: false, note: (s || 0) + ' sick, ' + (n || 0) + ' no-show' };
      } },
    { key: 'adherence', block: 'Efficiency', label: 'Adherence', weight: 10, target: '95% · 10 below target scores nothing',
      inputs: [{ k: 'adherencePct', label: 'Adherence %', step: 0.1 }],
      calc: function (v) {
        var p = ps(num(v.adherencePct), 95, 10);
        if (p === null) return { points: 10, assumed: true, note: 'No adherence % typed.' };
        return { points: p, assumed: false, note: num(v.adherencePct) + '% against 95%' };
      } },
    { key: 'break', block: 'Efficiency', label: 'Break Time %', weight: 5, target: '95% · 10 below target scores nothing',
      inputs: [{ k: 'breakPct', label: 'Break time %', step: 0.1 }],
      calc: function (v) {
        var p = ps(num(v.breakPct), 95, 5);
        if (p === null) return { points: 5, assumed: true, note: 'No break time % typed.' };
        return { points: p, assumed: false, note: num(v.breakPct) + '% against 95%' };
      } },
    { key: 'productivity', block: 'Efficiency', label: 'Agent Productivity', weight: 5, target: '86%',
      inputs: [{ k: 'productivityPct', label: 'Productivity %', step: 0.1 }],
      calc: function (v) {
        var p = ps(num(v.productivityPct), 86, 5);
        if (p === null) return { points: 5, assumed: true, note: 'No productivity % typed.' };
        return { points: p, assumed: false, note: num(v.productivityPct) + '% against 86%' };
      } },

    { key: 'cc', block: 'Quality', label: 'Compliance Critical', weight: 18, target: '99.50% · go or no-go',
      inputs: [{ k: 'compliancePct', label: 'Compliance %', step: 0.01 }],
      calc: function (v) {
        var c = num(v.compliancePct);
        if (c === null) return { points: 18, assumed: true, note: 'No compliance % typed.' };
        return { points: c >= 99.5 ? 18 : 0, assumed: false, note: c + '% · ' + (c >= 99.5 ? 'go' : 'no-go') };
      } },
    { key: 'eu', block: 'Quality', label: 'End User Critical', weight: 12, target: '95% · 4 per error',
      inputs: [{ k: 'euErrors', label: 'End-user errors', step: 1 }],
      calc: function (v) {
        var e = num(v.euErrors);
        if (e === null) return { points: 12, assumed: true, note: 'No end-user errors typed.' };
        return { points: Math.max(0, 12 - 4 * e), assumed: false, note: e + ' error' + (e === 1 ? '' : 's') };
      } },
    { key: 'bc', block: 'Quality', label: 'Business Critical', weight: 5, target: '90% · 1 per error',
      inputs: [{ k: 'bcErrors', label: 'Business errors', step: 1 }],
      calc: function (v) {
        var e = num(v.bcErrors);
        if (e === null) return { points: 5, assumed: true, note: 'No business errors typed.' };
        return { points: Math.max(0, 5 - e), assumed: false, note: e + ' error' + (e === 1 ? '' : 's') };
      } },
    { key: 'nc', block: 'Quality', label: 'Non Critical', weight: 4, target: '0 errors · go or no-go',
      inputs: [{ k: 'ncErrors', label: 'Non-critical errors', step: 1 }],
      calc: function (v) {
        var e = num(v.ncErrors);
        if (e === null) return { points: 4, assumed: true, note: 'No non-critical errors typed.' };
        return { points: e === 0 ? 4 : 0, assumed: false, note: e === 0 ? 'no non-critical errors' : e + ' non-critical error' + (e === 1 ? '' : 's') };
      } },
    { key: 'audit', block: 'Quality', label: 'Quality Audit', weight: 4, target: '0 errors · CC 1.5, EU 1, BC 0.5',
      inputs: [{ k: 'auditCc', label: 'Audit CC errors', step: 1 }, { k: 'auditEu', label: 'Audit EU errors', step: 1 }, { k: 'auditBc', label: 'Audit BC errors', step: 1 }],
      calc: function (v) {
        var a = num(v.auditCc), b = num(v.auditEu), c = num(v.auditBc);
        if (a === null && b === null && c === null) return { points: 4, assumed: true, note: 'No audit errors typed.' };
        var ded = 1.5 * (a || 0) + 1 * (b || 0) + 0.5 * (c || 0);
        return { points: Math.max(0, 4 - ded), assumed: false, note: ded ? round1(ded) + ' deducted' : 'no audit errors' };
      } },
    { key: 'complaints', block: 'Quality', label: 'Quality Complaints', weight: 4, target: '0 complaints · 1 per complaint',
      inputs: [{ k: 'complaints', label: 'Complaints', step: 1 }],
      calc: function (v) {
        var c = num(v.complaints);
        if (c === null) return { points: 4, assumed: true, note: 'No complaint count typed.' };
        return { points: Math.max(0, 4 - c), assumed: false, note: c + ' complaint' + (c === 1 ? '' : 's') };
      } },
    { key: 'rejection', block: 'Quality', label: 'Rejection', weight: 3, target: 'Always full marks by the team rule',
      inputs: [],
      calc: function () { return { points: 3, assumed: true, note: 'Full marks by the team rule; no separate data.' }; } },
    { key: 'quiz', block: 'Quality', label: 'Quiz', weight: 3, target: 'Always full marks by the team rule',
      inputs: [],
      calc: function () { return { points: 3, assumed: true, note: 'Full marks by the team rule; no separate data.' }; } },
    { key: 'accuracy', block: 'Quality', label: 'Data Accuracy', weight: 2, target: 'Always full marks by the team rule',
      inputs: [],
      calc: function () { return { points: 2, assumed: true, note: 'Full marks by the team rule; no separate data.' }; } },

    { key: 'ahtDaily', block: 'Cost', label: 'AHT Daily', weight: 10, target: '290s for the whole team',
      inputs: [{ k: 'aht', label: 'AHT in seconds', step: 1 }],
      calc: function (v) {
        var a = num(v.aht);
        if (a === null) return { points: 10, assumed: true, note: 'No AHT typed.' };
        if (a <= 0) return { points: 10, assumed: true, note: 'AHT must be above zero.' };
        return { points: Math.max(0, Math.min(10, 10 * AHT_TARGET / a)), assumed: false, note: a + 's against 290s' };
      } },

    { key: 'bonusAht', block: 'Bonus', label: 'Bonus AHT', weight: 15, target: '290s · 285s gives 10, 280s with a clean compliance gives 15',
      inputs: [],
      calc: function (v) {
        var a = num(v.aht), c = num(v.compliancePct);
        if (a === null) return { points: 15, assumed: true, note: 'No AHT typed.' };
        if (a <= AHT_TARGET - 10 && (c === null || c >= 99.5)) return { points: 15, assumed: false, note: a + 's · 10 below target' + (c === null ? ', compliance not typed so taken as passing' : '') };
        if (a <= AHT_TARGET - 5) return { points: 10, assumed: false, note: a + 's · 5 below target' };
        if (a <= AHT_TARGET) return { points: 5, assumed: false, note: a + 's · on target' };
        return { points: 0, assumed: false, note: a + 's · above target' };
      } },
    { key: 'bonusQa', block: 'Bonus', label: 'QA & Quality Complaints', weight: 5, target: '0 critical errors gives 3, 0 complaints adds 2',
      inputs: [],
      calc: function (v) {
        var e = num(v.euErrors), b = num(v.bcErrors), c = num(v.compliancePct), comp = num(v.complaints);
        if (e === null && b === null && c === null && comp === null) return { points: 5, assumed: true, note: 'No errors or complaints typed.' };
        var errors = (c !== null && c < 99.5 ? 1 : 0) + (e || 0) + (b || 0);
        if (errors > 0) return { points: 0, assumed: false, note: errors + ' critical error' + (errors === 1 ? '' : 's') };
        var pts = 3 + (comp === null || comp === 0 ? 2 : 0);
        return { points: pts, assumed: comp === null, note: comp === null ? '3 for no errors, 2 assumed: no complaint count' : (comp === 0 ? 'no errors, no complaints' : 'no errors, ' + comp + ' complaints') };
      } },
    { key: 'bonusAbsent', block: 'Bonus', label: 'Bonus Absenteeism', weight: 5, target: '0 sick, 0 emergency, 0 no-show',
      inputs: [],
      calc: function (v) {
        var s = num(v.sickDays), n = num(v.noShowDays);
        if (s === null && n === null) return { points: 5, assumed: true, note: 'No absence days typed.' };
        return { points: Math.max(0, 5 - (s || 0) - 5 * (n || 0)), assumed: false, note: (s || 0) + ' sick, ' + (n || 0) + ' no-show' };
      } },
    { key: 'csat', block: 'Bonus', label: 'C-SAT', weight: 10, target: '85% · 5 below target scores nothing · under 5 surveys is waived',
      inputs: [{ k: 'csatPct', label: 'C-SAT %', step: 0.1 }, { k: 'surveys', label: 'Surveys', step: 1 }],
      calc: function (v) {
        var sv = num(v.surveys), c = num(v.csatPct);
        if (sv !== null && sv < 5) return { points: 0, assumed: false, waived: true, note: 'Waived: ' + sv + ' surveys, under 5' };
        if (c === null) return { points: 10, assumed: true, note: 'No C-SAT % typed.' };
        var p = ps5(c, CSAT_TARGET, 10);
        return { points: p, assumed: false, note: c + '% against 85%' };
      } },
    { key: 'bonusAdherence', block: 'Bonus', label: 'Bonus Adherence', weight: 5, target: '97% or above',
      inputs: [],
      calc: function (v) {
        var a = num(v.adherencePct);
        if (a === null) return { points: 5, assumed: true, note: 'No adherence % typed.' };
        return { points: a >= 97 ? 5 : 0, assumed: false, note: a + '% against 97%' };
      } }
  ];

  var BLOCKS = [
    { key: 'Efficiency', weight: 35 },
    { key: 'Quality', weight: 55 },
    { key: 'Cost', weight: 10 },
    { key: 'Bonus', weight: 40 }
  ];

  function compute(values) {
    var wd = num(values.workingDays), calls = num(values.calls);
    var outOfRank = wd !== null && wd < 5;
    var ahtWaived = calls !== null && calls < 50;
    var rows = [], total = 0, possible = 0, assumedPoints = 0;
    ITEMS.forEach(function (it) {
      var r = it.calc(values);
      var weight = it.weight, points = r.points, assumed = r.assumed, waived = !!r.waived;
      var note = r.note || '';
      if (outOfRank) { points = 0; weight = 0; assumed = false; waived = false; note = 'Out of rank: ' + wd + ' working days this month'; }
      else if (ahtWaived && (it.key === 'ahtDaily' || it.key === 'bonusAht')) { points = 0; weight = 0; assumed = false; waived = false; note = 'Waived: ' + calls + ' calls this month, under 50'; }
      else if (waived) { weight = 0; }
      var row = { key: it.key, block: it.block, label: it.label, target: it.target, weight: weight, fullWeight: it.weight, points: points, assumed: assumed, waived: waived, note: note };
      rows.push(row);
      total += points; possible += weight;
      if (assumed) assumedPoints += points;
    });
    total = round1(total); possible = round1(possible); assumedPoints = round1(assumedPoints);
    var pct = total;
    var tier = pct >= 100 ? 2000 : pct >= 90 ? 1500 : pct >= 85 ? 1000 : 0;
    return { rows: rows, total: total, possible: possible, assumedPoints: assumedPoints, pct: round1(pct), tier: tier, outOfRank: outOfRank, ahtWaived: ahtWaived };
  }

  // The roster comes from what the signed-in app already holds on this device, so
  // the page itself carries no names and no Cisco IDs. Signed out, only the bare
  // IDs remain so the calculator still has something to pick from.
  var AGENTS = (function () {
    var out = [];
    try {
      var raw = localStorage.getItem('trial-payload.v1') || localStorage.getItem('team-data.v2') || '';
      var d = raw ? JSON.parse(raw) : null;
      var rows = (d && d.payload && d.payload.performance) || (d && d.team) || [];
      for (var i = 0; i < rows.length; i++) {
        if (rows[i] && rows[i].id) out.push([String(rows[i].id), String(rows[i].name || '')]);
      }
    } catch (e) {}
    if (!out.length) out = [['7109', ''], ['5964', ''], ['7762', ''], ['7222', ''], ['7126', ''], ['7259', ''], ['8168', ''], ['8003', ''], ['6924', ''], ['5891', ''], ['7940', ''], ['8326', '']];
    return out;
  })();

  var CSS = [
    '.kc-wrap{display:grid;gap:12px;padding:4px 2px 28px;color:#fff;font:inherit}',
    '.kc-head{display:grid;gap:4px}',
    '.kc-title{margin:0;font-size:17px;font-weight:700;color:#fff}',
    '.kc-sub{margin:0;font-size:12px;line-height:1.5;color:#ffffff9e}',
    '.kc-summary{position:sticky;top:0;z-index:3;display:grid;gap:6px;padding:12px 14px;border-radius:14px;background:#1b1614f2;border:1px solid rgba(226,164,76,.32);box-shadow:0 10px 30px -18px #000}',
    '.kc-sumbar{display:flex;align-items:baseline;gap:8px}',
    '.kc-pct{font-size:26px;font-weight:800;color:#fff;font-variant-numeric:tabular-nums;line-height:1}',
    '.kc-of{font-size:12px;font-weight:600;color:#fff9}',
    '.kc-tier{margin-inline-start:auto;font-size:11.5px;font-weight:700;color:#f0c98a;text-align:right}',
    '.kc-sumline{margin:0;font-size:11px;color:#ffffff9e}',
    '.kc-bar{height:6px;border-radius:999px;background:#ffffff1a;overflow:hidden}',
    '.kc-fill{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#e2a44c,#f3cd93)}',
    '.kc-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:2px}',
    '.kc-btn{border:1px solid rgba(226,164,76,.45);background:#e2a44c1f;color:#f0c98a;border-radius:10px;padding:7px 11px;font:inherit;font-size:11.5px;font-weight:600;cursor:pointer}',
    '.kc-btn-quiet{border-color:rgba(255,255,255,.18);background:#ffffff0d;color:#ffffffc7}',
    '.kc-context{display:grid;gap:8px;grid-template-columns:1fr 1fr;padding:12px 14px;border-radius:14px;background:#ffffff08;border:1px solid rgba(255,255,255,.07)}',
    '.kc-context .kc-field:first-child{grid-column:1 / -1}',
    '.kc-field{display:grid;gap:4px}',
    '.kc-flabel{font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:#f0c98a}',
    '.kc-input,.kc-select{width:100%;box-sizing:border-box;padding:8px 10px;border-radius:10px;border:1px solid rgba(255,255,255,.14);background:#ffffff0a;color:#fff;font:inherit;font-size:13px;font-variant-numeric:tabular-nums}',
    '.kc-input:focus,.kc-select:focus{outline:none;border-color:rgba(226,164,76,.6)}',
    '.kc-select option{background:#1b1614;color:#fff}',
    '.kc-block{display:grid;gap:8px;margin-top:6px}',
    '.kc-blockhead{display:flex;align-items:baseline;gap:8px;padding:0 2px}',
    '.kc-blockname{margin:0;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#f0c98a;font-weight:700}',
    '.kc-blockweight{margin-inline-start:auto;font-size:10.5px;color:#ffffff73}',
    '.kc-row{display:grid;gap:6px;padding:11px 13px;border-radius:14px;background:#ffffff08;border:1px solid rgba(255,255,255,.07)}',
    '.kc-rowhead{display:flex;align-items:baseline;gap:8px}',
    '.kc-label{font-size:13px;font-weight:600;color:#fff}',
    '.kc-pts{margin-inline-start:auto;font-size:14px;font-weight:700;color:#fff;font-variant-numeric:tabular-nums}',
    '.kc-pts small{font-size:10.5px;font-weight:600;color:#ffffff73}',
    '.kc-target{margin:0;font-size:10.5px;line-height:1.4;color:#ffffff73}',
    '.kc-inputs{display:grid;gap:6px;grid-template-columns:repeat(auto-fit,minmax(120px,1fr))}',
    '.kc-note{margin:0;font-size:10.5px;line-height:1.4;color:#ffffff9e}',
    '.kc-chip{font-size:9.5px;line-height:1.3;padding:2px 7px;border-radius:999px;color:#ffffffb8;background:#e2a44c1a;border:1px solid rgba(226,164,76,.32);white-space:nowrap}',
    '.kc-chip-off{color:#ffffff8a;background:#ffffff0f;border-color:rgba(255,255,255,.16)}',
    '.kc-delta{font-size:11px;font-weight:700;font-variant-numeric:tabular-nums}',
    '.kc-up{color:#7fd39b}.kc-down{color:#e88a8a}',
    '.kc-foot{margin:0;font-size:10.5px;line-height:1.5;color:#ffffff73}',
    '.kc-overlay{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;background:#15100f}',
    '.kc-overlay-head{display:flex;align-items:center;gap:10px;padding:14px 16px 10px;border-bottom:1px solid rgba(226,164,76,.18)}',
    '.kc-overlay-title{margin:0;font-size:14px;font-weight:700;color:#fff}',
    '.kc-overlay-close{margin-inline-start:auto;border:1px solid rgba(255,255,255,.18);background:#ffffff0d;color:#fff;border-radius:10px;padding:6px 12px;font:inherit;font-size:12px;cursor:pointer}',
    '.kc-overlay-body{flex:1;overflow:auto;-webkit-overflow-scrolling:touch;padding:12px 14px 30px}',
    '.kc-tile-open{cursor:pointer}',
    '.kc-switch{display:flex;gap:6px;margin:0 0 10px;padding:3px;border-radius:12px;background:#ffffff0a;border:1px solid rgba(255,255,255,.09)}',
    '.kc-switch-btn{flex:1;border:0;background:transparent;color:#ffffff9e;border-radius:9px;padding:8px 6px;font:inherit;font-size:11.5px;font-weight:600;cursor:pointer}',
    '.kc-switch-btn.kc-on{background:#e2a44c26;color:#f0c98a;border:1px solid rgba(226,164,76,.4)}',
    '.kc-embed{padding-top:2px}'
  ].join('');

  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function fmt(n) {
    var v = round1(n);
    return (v % 1 === 0 ? v.toFixed(1) : String(v));
  }
  function signed(n) {
    var v = round1(n);
    if (!v) return '';
    return (v > 0 ? '+' : '') + (v % 1 === 0 ? v.toFixed(1) : String(v));
  }

  function mount(root) {
    if (!root || root.getAttribute('data-kc-ready')) return;
    root.setAttribute('data-kc-ready', '1');

    var values = SAVED.values;
    var base = SAVED.base;
    var agentId = SAVED.agentId;

    var wrap = document.createElement('div');
    wrap.className = 'kc-wrap';

    var head = document.createElement('div');
    head.className = 'kc-head';
    head.innerHTML = '<p class="kc-title">KPI Calculator</p>' +
      '<p class="kc-sub">Type what the sheet records and the score follows the rule sheet line for line. ' +
      'A line you leave empty takes its full marks and is tagged assumed. Nothing here is saved.</p>';
    wrap.appendChild(head);

    var summary = document.createElement('div');
    summary.className = 'kc-summary';
    wrap.appendChild(summary);

    var context = document.createElement('div');
    context.className = 'kc-context';
    var opts = '<option value="">New number</option>' + AGENTS.map(function (a) {
      return '<option value="' + a[0] + '">' + a[0] + (a[1] ? ' · ' + esc(a[1]) : '') + '</option>';
    }).join('');
    context.innerHTML =
      '<label class="kc-field"><span class="kc-flabel">Agent</span><select class="kc-select kc-agent">' + opts + '</select></label>' +
      '<label class="kc-field"><span class="kc-flabel">Cisco ID</span><input class="kc-input kc-id" type="text" inputmode="numeric" placeholder="e.g. 7109" /></label>' +
      '<label class="kc-field"><span class="kc-flabel">Working days</span><input class="kc-input" type="number" step="1" min="0" data-k="workingDays" placeholder="e.g. 15" /></label>' +
      '<label class="kc-field"><span class="kc-flabel">Calls</span><input class="kc-input" type="number" step="1" min="0" data-k="calls" placeholder="e.g. 900" /></label>';
    wrap.appendChild(context);

    var blocksHost = document.createElement('div');
    wrap.appendChild(blocksHost);

    var foot = document.createElement('p');
    foot.className = 'kc-foot';
    foot.textContent = 'Weights exactly as the sheet prints them: Efficiency 35, Quality 55, Cost 10, and the 40-point bonus on top. ' +
      'Under 5 working days is out of rank, under 50 calls waives AHT, and fewer than 5 surveys waives C-SAT.';
    wrap.appendChild(foot);

    root.appendChild(wrap);

    BLOCKS.forEach(function (b) {
      var blockEl = document.createElement('div');
      blockEl.className = 'kc-block';
      blockEl.setAttribute('data-block', b.key);
      blockEl.innerHTML = '<div class="kc-blockhead"><p class="kc-blockname">' + esc(b.key) + '</p>' +
        '<span class="kc-blockweight">' + b.weight + ' points</span></div>';
      blocksHost.appendChild(blockEl);
    });

    var rowEls = {};
    ITEMS.forEach(function (it) {
      var blockEl = blocksHost.querySelector('[data-block="' + it.block + '"]');
      var row = document.createElement('div');
      row.className = 'kc-row';
      row.setAttribute('data-key', it.key);
      var inputs = it.inputs.map(function (f) {
        return '<label class="kc-field"><span class="kc-flabel">' + esc(f.label) + '</span>' +
          '<input class="kc-input" type="number" step="' + (f.step || 1) + '" data-k="' + f.k + '" placeholder="—" /></label>';
      }).join('');
      row.innerHTML =
        '<div class="kc-rowhead"><span class="kc-label">' + esc(it.label) + '</span>' +
        '<span class="kc-pts">—</span><span class="kc-tags"></span></div>' +
        '<p class="kc-target">' + esc(it.target) + '</p>' +
        (inputs ? '<div class="kc-inputs">' + inputs + '</div>' : '') +
        '<p class="kc-note"></p>';
      blockEl.appendChild(row);
      rowEls[it.key] = row;
    });

    function refresh() {
      var res = compute(values);
      summary.innerHTML =
        '<div class="kc-sumbar"><span class="kc-pct">' + fmt(res.pct) + '%</span>' +
        '<span class="kc-of">of ' + fmt(res.possible) + (res.possible < 140 ? ' (max ' + fmt(res.possible) + '%)' : '') + '</span>' +
        '<span class="kc-tier">' + (res.tier ? 'Bonus tier ' + res.tier.toLocaleString('en-US') : 'No bonus tier') + '</span></div>' +
        '<div class="kc-bar"><span class="kc-fill" style="width:' + Math.max(0, Math.min(100, res.pct / Math.max(1, res.possible) * 100)) + '%"></span></div>' +
        '<p class="kc-sumline">' + fmt(res.total) + ' points · ' + fmt(res.assumedPoints) + ' of them assumed' +
        (agentId ? ' · ' + esc(agentId) : '') +
        (res.outOfRank ? ' · out of rank, no score' : '') + '</p>' +
        '<div class="kc-actions">' +
        '<button type="button" class="kc-btn kc-base">' + (base ? 'Update the base' : 'Pin this as the base') + '</button>' +
        (base ? '<button type="button" class="kc-btn kc-btn-quiet kc-clearbase">Clear the base</button>' : '') +
        '<button type="button" class="kc-btn kc-btn-quiet kc-reset">Clear every field</button>' +
        '</div>' +
        (base ? '<p class="kc-sumline">Against the base: ' + (res.total - base.total >= 0 ? '+' : '') + fmt(res.total - base.total) + ' points' +
          (base.tier !== res.tier ? ' · tier ' + (base.tier || 'none') + ' → ' + (res.tier || 'none') : '') + '</p>' : '');

      res.rows.forEach(function (r) {
        var row = rowEls[r.key];
        row.querySelector('.kc-pts').innerHTML = fmt(r.points) + ' <small>of ' + fmt(r.fullWeight) + '</small>';
        var tags = '';
        if (r.assumed) tags += '<span class="kc-chip">ASSUMED</span>';
        if (r.waived) tags += '<span class="kc-chip kc-chip-off">WAIVED</span>';
        if (base) {
          var before = 0;
          base.rows.forEach(function (b) { if (b.key === r.key) before = b.points; });
          var d = r.points - before;
          if (d) tags += '<span class="kc-delta ' + (d > 0 ? 'kc-up' : 'kc-down') + '">' + signed(d) + '</span>';
        }
        row.querySelector('.kc-tags').innerHTML = tags;
        row.querySelector('.kc-note').textContent = r.note;
      });

      summary.querySelector('.kc-base').addEventListener('click', function () {
        base = { rows: res.rows.map(function (r) { return { key: r.key, points: r.points }; }), total: res.total, tier: res.tier }; SAVED.base = base;
        refresh();
      });
      var clearBase = summary.querySelector('.kc-clearbase');
      if (clearBase) clearBase.addEventListener('click', function () { base = null; SAVED.base = null; refresh(); });
      summary.querySelector('.kc-reset').addEventListener('click', function () {
        values = {}; SAVED.values = values; base = null; SAVED.base = null;
        root.querySelectorAll('input[data-k]').forEach(function (i) { i.value = ''; });
        refresh();
      });
    }

    wrap.addEventListener('input', function (e) {
      var k = e.target && e.target.getAttribute('data-k');
      if (!k) return;
      values[k] = e.target.value;
      refresh();
    });
    context.querySelector('.kc-agent').addEventListener('change', function (e) {
      agentId = e.target.value || ''; SAVED.agentId = agentId;
      context.querySelector('.kc-id').value = agentId;
      refresh();
    });
    context.querySelector('.kc-id').addEventListener('input', function (e) {
      agentId = String(e.target.value || '').trim(); SAVED.agentId = agentId;
      refresh();
    });

    root.querySelectorAll('input[data-k]').forEach(function (i) { if (values[i.getAttribute('data-k')] !== undefined) i.value = values[i.getAttribute('data-k')]; });
    if (agentId) { var ag = context.querySelector('.kc-agent'); if (ag) ag.value = agentId; context.querySelector('.kc-id').value = agentId; }
    refresh();
  }

  function injectCss() {
    if (document.getElementById('kc-css')) return;
    var st = document.createElement('style');
    st.id = 'kc-css';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function standalone() {
    var host = document.getElementById('kpi-calc');
    if (!host) return false;
    injectCss();
    mount(host);
    return true;
  }

  var SAVED = { values: {}, base: null, agentId: '' };

  function inApp() {
    injectCss();
    function attach() {
      var tab = document.querySelector('.team-kpitab');
      if (!tab || tab.querySelector('[data-kc-host]')) return;
      var host = document.createElement('div');
      host.setAttribute('data-kc-host', '1');
      host.innerHTML = '<div class="kc-switch" role="tablist">' +
        '<button type="button" class="kc-switch-btn kc-on" data-kc-tab="scores" role="tab">Scores from the sheet</button>' +
        '<button type="button" class="kc-switch-btn" data-kc-tab="calc" role="tab">Calculator</button></div>' +
        '<div id="kpi-calc" class="kc-embed"></div>';
      tab.insertBefore(host, tab.firstChild);
      var box = host.querySelector('#kpi-calc');
      box.style.display = 'none';
      mount(box);
      host.querySelectorAll('.kc-switch-btn').forEach(function (btn) {
        btn.addEventListener('click', function (ev) {
          ev.preventDefault();
          var calc = btn.getAttribute('data-kc-tab') === 'calc';
          host.querySelectorAll('.kc-switch-btn').forEach(function (b) { b.classList.toggle('kc-on', b === btn); });
          box.style.display = calc ? '' : 'none';
          Array.prototype.forEach.call(tab.children, function (ch) {
            if (ch !== host) ch.style.display = calc ? 'none' : '';
          });
        });
      });
    }
    attach();
    var mo = new MutationObserver(function () { attach(); });
    mo.observe(document.body, { childList: true, subtree: true });
  }

  window.KpiCalc = { compute: compute, items: ITEMS, mount: mount };

  function start() {
    if (!standalone()) inApp();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
