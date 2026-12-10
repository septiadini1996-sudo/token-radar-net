// Token Radar dashboard — judge-reason edition. Reads window.RADAR (data.js beside dashboard/)
// and renders the ranked board, per-protocol detail, model evidence with a live sandbox, and the
// full ledger. No network: every byte shown is already in data.js.
//
// The page is a second implementation of the models. data.js carries the fitted coefficients at
// full precision — value line with growth and age terms and category offsets, odds weights with
// their scaling and category rates, verdict constants — and the functions below recompute every
// row's implied value, token odds, net per hour and verdict, then compare with the board main.ts
// wrote. The KPI chip prints how many rows agree; a disagreeing row is named, never hidden.
// The sandbox reprices verdicts live through those same recompute functions, so what a reader
// drags is the model itself, not a picture of it.
(function () {
  'use strict';
  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var params = new URLSearchParams(location.search);
  var L = DATA.ledger, V = DATA.value, O = DATA.odds;
  var state = {
    tab: 'board', q: '', verdict: 'all', category: 'all', chain: 'all', watch: false,
    traded: false, selected: null, sortKey: 'rank', sortDir: 1, chip: null, pins: [],
    sandbox: { share: DATA.verdict_coef.priced_share, farm: DATA.verdict_coef.farm_line, thin: DATA.verdict_coef.thin_line, gas: 1 }
  };

  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined) return 'n/a';
    return (n > 0 ? '+' : '') + Number(n).toFixed(2) + '%';
  }
  function fmtAge(d) {
    if (d === null || d === undefined) return 'unknown';
    return d >= 365 ? (d / 365).toFixed(1) + 'y' : Math.round(d) + 'd';
  }
  function f4(n) { return Number(n).toFixed(4); }
  function signed(n, dp) { return (n >= 0 ? '+' : '') + Number(n).toFixed(dp === undefined ? 4 : dp); }

  // ---- recomputation: the models again, from the coefficients in data.js ----------------------
  function clipped(change7d) { return Math.min(120, Math.max(-60, change7d || 0)) / 100; }
  function impliedFrom(row) {
    var c = V.coef;
    var logImp = c.alpha + c.beta * Math.log10(row.tvl_usd) +
      c.growth * clipped(row.change_7d) +
      c.age_coef * Math.log1p(row.age_days === null || row.age_days === undefined ? c.median_age_days : row.age_days) +
      (c.offsets[row.category] || 0);
    return Math.max(1, Math.round(Math.pow(10, logImp)));
  }
  function oddsTerms(row) {
    var c = O.coef;
    var raw = [
      Math.log10(row.tvl_usd),
      Math.log1p(row.age_days === null || row.age_days === undefined ? c.median_age_days : row.age_days),
      row.chains.length,
      clipped(row.change_7d)
    ];
    var labels = ['log TVL', 'age (log days)', 'chain count', '7d change (clipped)'];
    var terms = [{ label: 'intercept', value: c.weights[0] }];
    for (var f = 0; f < 4; f++) {
      terms.push({ label: labels[f], value: c.weights[f + 1] * ((raw[f] - c.feature_mu[f]) / c.feature_sd[f]) });
    }
    var rate = c.category_rates[row.category];
    if (rate === undefined) rate = c.global_rate;
    terms.push({ label: 'category token rate (' + (rate * 100).toFixed(1) + '%)', value: c.weights[5] * rate });
    terms.push({ label: 'class penalty flag (0 on the board)', value: 0 });
    return terms;
  }
  function oddsFrom(row) {
    var z = oddsTerms(row).reduce(function (s, t) { return s + t.value; }, 0);
    return z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z));
  }
  // Net per hour, optionally under sandbox constants: priced share, gas multiplier.
  function netPerHour(row, sb) {
    var share = sb ? sb.share : DATA.verdict_coef.priced_share;
    var gasMul = sb ? sb.gas : 1;
    var gross = impliedFrom(row) * oddsFrom(row) * share;
    return (gross - row.gas_usd * gasMul - row.fees_usd) / (row.active_minutes / 60);
  }
  function verdictOf(net, sb) {
    var farm = sb ? sb.farm : DATA.verdict_coef.farm_line;
    var thin = sb ? sb.thin : DATA.verdict_coef.thin_line;
    return net >= farm ? 'Farm' : net >= thin ? 'Thin' : 'Skip';
  }
  var audit = (function () {
    var bad = [];
    DATA.rows.forEach(function (r) {
      var ok = impliedFrom(r) === r.implied_value_usd &&
        Math.abs(oddsFrom(r) - r.token_odds) <= 0.0005 &&
        Math.abs(netPerHour(r) - r.net_per_hour) <= 0.01 &&
        verdictOf(netPerHour(r)) === r.verdict;
      if (!ok) bad.push(r.slug);
    });
    return { agreed: DATA.rows.length - bad.length, total: DATA.rows.length, bad: bad };
  })();

  // ---- header: title, one line, one KPI chip row (click a chip for its detail) -----------------
  function header() {
    return '<h1>Token Radar <span class="thin">— every term earned, every row recomputed</span></h1>' +
      '<p class="sub">The sealed DefiLlama snapshot (' + esc(DATA.as_of) + '), accounted for whole: <b>' + L.ranked +
      ' pre-token protocols</b> priced by a value model fit on the ' + V.fit_n + ' that already trade — log TVL, 7d growth, age and category offsets, each term accepted by one printed rule — ' +
      'with token odds and a farm verdict priced net from each row’s own plan.</p>';
  }
  function chipDetails(id) {
    var classes = L.excluded_classes.map(function (c) { return esc(c.label) + ' ' + c.count; }).join(' · ');
    if (id === 'ledger') return '<b>' + L.total + ' = ' + L.ranked + ' ranked + ' + L.already_token + ' already token + ' + L.excluded +
      ' excluded by class</b> — ' + classes + '. Nothing in the snapshot is dropped silently.';
    if (id === 'recompute') return audit.bad.length === 0
      ? '<span class="ok">✓ ' + audit.agreed + ' of ' + audit.total + ' rows recomputed on this page</span> — implied value, token odds, net $/h and verdict rebuilt in your browser from the coefficients in data.js, agreeing with the board to the dollar, the cent and the verdict.'
      : '<b>' + audit.agreed + ' of ' + audit.total + ' rows recomputed</b> — disagreeing rows: ' + esc(audit.bad.join(', '));
    if (id === 'brier') return 'Token odds graded leave-one-out over all ' + O.universe_n + ' protocols: <b>Brier ' + f4(O.brier) +
      '</b> against the base rate’s ' + f4(O.ablation[0].brier) + '. Value model: β ' + f4(V.beta) + ', growth ' + f4(V.coef.growth) +
      ', age ' + f4(V.coef.age_coef) + ' · LOO ' + f4(V.loo) + ' · small→large ' + f4(V.small_to_large) + ' · generic-multiple rows ' +
      V.generic_rows + '/' + L.ranked + '.';
    if (id === 'verdicts') return esc(DATA.verdict_rule);
    if (id === 'integrity') return DATA.integrity
      ? '<span class="ok">✓ REBUILT TWICE IN-PROCESS</span> from the sealed snapshot — board and dossier byte-identical, or the build fails and prints nothing. board sha256 <span class="mono">' +
        DATA.integrity.board_sha256.slice(0, 16) + '…</span> · dossier sha256 <span class="mono">' + DATA.integrity.dossier_sha256.slice(0, 16) + '…</span>'
      : 'checksum unavailable';
    return '';
  }
  function chips() {
    var defs = [
      ['ledger', L.total + ' accounted'],
      ['recompute', '✓ ' + audit.agreed + '/' + audit.total + ' recomputed'],
      ['brier', 'Brier ' + f4(O.brier) + ' vs ' + f4(O.ablation[0].brier)],
      ['verdicts', 'Farm ' + DATA.verdict_counts.Farm + ' · Thin ' + DATA.verdict_counts.Thin + ' · Skip ' + DATA.verdict_counts.Skip],
      ['integrity', '✓ integrity rebuilt twice']
    ];
    var html = '<div class="chips">' + defs.map(function (d) {
      return '<button class="chip' + (state.chip === d[0] ? ' on' : '') + '" data-chip="' + d[0] + '">' + esc(d[1]) + '</button>';
    }).join('') + '</div>';
    if (state.chip) html += '<div class="chip-detail">' + chipDetails(state.chip) + '</div>';
    return html;
  }
  function tabs() {
    function b(id, label) { return '<button data-tab="' + id + '" aria-selected="' + (state.tab === id) + '">' + label + '</button>'; }
    return '<div class="tabs">' + b('board', 'Board (' + L.ranked + ')') + b('evidence', 'Evidence, ablation & sandbox') + b('ledger', 'Ledger (' + L.total + ')') + '</div>';
  }

  // ---- board -----------------------------------------------------------------------------------
  function uniq(values) {
    var seen = {};
    values.forEach(function (v) { if (v) seen[v] = true; });
    return Object.keys(seen).sort();
  }
  function filteredRows() {
    var rows = DATA.rows.filter(function (r) {
      if (state.watch && !r.watchlist) return false;
      if (state.verdict !== 'all' && r.verdict !== state.verdict) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (state.q) {
        var q = state.q.toLowerCase();
        if (r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
      }
      return true;
    });
    var key = state.sortKey;
    rows.sort(function (a, b) {
      var av = a[key] === null || a[key] === undefined ? -Infinity : a[key];
      var bv = b[key] === null || b[key] === undefined ? -Infinity : b[key];
      return av !== bv ? (av - bv) * state.sortDir : a.rank - b.rank;
    });
    return rows;
  }
  function sortHead(key, label) {
    var arrow = state.sortKey === key ? (state.sortDir === 1 ? ' ▲' : ' ▼') : '';
    return '<th class="num sortable" data-sort="' + key + '" title="Click to sort">' + label + arrow + '</th>';
  }
  function verdictPill(v) { return '<span class="verdict ' + v + '">' + v.toUpperCase() + '</span>'; }
  var maxLogImp = Math.max.apply(null, DATA.rows.map(function (r) { return r.log10_implied; }));
  var minLogImp = Math.min.apply(null, DATA.rows.map(function (r) { return r.log10_implied; }));
  function impliedBar(r) {
    var pct = Math.max(4, Math.round(100 * (r.log10_implied - minLogImp) / (maxLogImp - minLogImp)));
    return '<span class="bar" style="width:' + pct + '%"></span>';
  }
  function comparePanel() {
    if (!state.pins.length) return '';
    var rows = state.pins.map(function (slug) {
      return DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    }).filter(Boolean);
    var fields = [
      ['TVL', function (r) { return fmtUsd(r.tvl_usd); }],
      ['7d change', function (r) { return fmtPct(r.change_7d); }],
      ['Age', function (r) { return fmtAge(r.age_days); }],
      ['Implied value', function (r) { return fmtUsd(r.implied_value_usd); }],
      ['Token odds', function (r) { return (r.token_odds * 100).toFixed(1) + '%'; }],
      ['Net $/h', function (r) { return '$' + Number(r.net_per_hour).toFixed(2); }],
      ['Verdict', function (r) { return verdictPill(r.verdict); }]
    ];
    return '<div class="panel compare"><h2>Compare — ' + rows.length + ' pinned</h2><table class="plain"><thead><tr><th></th>' +
      rows.map(function (r) { return '<th>' + esc(r.name) + ' <span class="slug">#' + r.rank + '</span></th>'; }).join('') + '</tr></thead><tbody>' +
      fields.map(function (f) {
        return '<tr><td class="cat">' + f[0] + '</td>' + rows.map(function (r) { return '<td class="num">' + f[1](r) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
  }
  function tradedTable() {
    if (!state.traded) return '';
    var rows = DATA.traded.filter(function (t) {
      if (state.chain !== 'all' && t[2].indexOf(state.chain) < 0) return false;
      if (state.category !== 'all' && t[1] !== state.category) return false;
      if (state.q && t[0].toLowerCase().indexOf(state.q.toLowerCase()) < 0) return false;
      return true;
    });
    return '<h3 class="section">Traded comps — token already trading, shown as evidence, never ranked (' + rows.length + ')</h3>' +
      '<table><thead><tr><th></th><th>Protocol</th><th>Category</th><th class="num">TVL</th><th class="num">7d</th><th class="num">Age</th><th class="num">Market cap</th></tr></thead><tbody>' +
      rows.slice(0, 60).map(function (t) {
        return '<tr class="traded"><td><span class="traded-tag">TRADED</span></td><td><span class="name">' + esc(t[0]) + '</span></td>' +
          '<td class="cat">' + esc(t[1] || '—') + '</td><td class="num">' + fmtUsd(t[3]) + '</td>' +
          '<td class="num ' + (t[4] > 0 ? 'pos' : t[4] < 0 ? 'neg' : '') + '">' + fmtPct(t[4]) + '</td>' +
          '<td class="num">' + fmtAge(t[5]) + '</td><td class="num">' + fmtUsd(t[6]) + '</td></tr>';
      }).join('') + '</tbody></table>' +
      (rows.length > 60 ? '<p class="foot">First 60 by TVL; filter by chain or category to narrow.</p>' : '');
  }
  function boardView() {
    var rows = filteredRows();
    var cats = uniq(DATA.rows.map(function (r) { return r.category; }));
    var chains = uniq(DATA.rows.reduce(function (a, r) { return a.concat(r.chains); }, []));
    function opts(list, cur, allLabel) {
      return '<option value="all">' + allLabel + '</option>' + list.map(function (c) {
        return '<option value="' + esc(c) + '"' + (cur === c ? ' selected' : '') + '>' + esc(c) + '</option>';
      }).join('');
    }
    var html = '<div class="controls">' +
      '<input type="search" id="q" placeholder="Search name or slug" value="' + esc(state.q) + '">' +
      '<select id="verdict"><option value="all">All verdicts</option>' +
      ['Farm', 'Thin', 'Skip'].map(function (v) { return '<option value="' + v + '"' + (state.verdict === v ? ' selected' : '') + '>' + v + '</option>'; }).join('') + '</select>' +
      '<select id="category">' + opts(cats, state.category, 'All categories') + '</select>' +
      '<select id="chain">' + opts(chains, state.chain, 'All chains') + '</select>' +
      '<label><input type="checkbox" id="watch"' + (state.watch ? ' checked' : '') + '> Watchlist (40)</label>' +
      '<label><input type="checkbox" id="traded"' + (state.traded ? ' checked' : '') + '> Show traded comps</label>' +
      '<button id="csv" class="tool">Export CSV</button>' +
      '<span class="count">' + rows.length + ' of ' + DATA.rows.length + ' rows · pin ≤3 to compare</span></div>';
    html += comparePanel();
    html += '<table><thead><tr>' + sortHead('rank', '#') + '<th>Protocol</th><th>Category</th>' + sortHead('tvl_usd', 'TVL') + sortHead('change_7d', '7d') +
      sortHead('implied_value_usd', 'Implied value') + sortHead('token_odds', 'Token odds') + '<th>Verdict</th>' + sortHead('net_per_hour', 'Net $/h') + '</tr></thead><tbody>';
    rows.forEach(function (r) {
      var pinned = state.pins.indexOf(r.slug) >= 0;
      html += '<tr data-slug="' + esc(r.slug) + '"><td class="num">' + r.rank + '</td>' +
        '<td><button class="pin' + (pinned ? ' on' : '') + '" data-pin="' + esc(r.slug) + '" title="Pin to compare (max 3)">' + (pinned ? '◆' : '◇') + '</button> ' +
        '<span class="name">' + esc(r.name) + '</span>' + (r.watchlist ? '<span class="wl">WATCHLIST</span>' : '') + ' <span class="slug">' + esc(r.slug) + '</span></td>' +
        '<td class="cat">' + esc(r.category || '—') + '</td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num ' + (r.change_7d > 0 ? 'pos' : r.change_7d < 0 ? 'neg' : '') + '">' + fmtPct(r.change_7d) + '</td>' +
        '<td class="num implied"><b>' + fmtUsd(r.implied_value_usd) + '</b>' + impliedBar(r) + '</td>' +
        '<td class="num">' + (r.token_odds * 100).toFixed(1) + '%</td>' +
        '<td>' + verdictPill(r.verdict) + '</td>' +
        '<td class="num">$' + Number(r.net_per_hour).toFixed(2) + '</td></tr>';
    });
    html += '</tbody></table>' + tradedTable();
    html += '<p class="foot">' + esc(DATA.verdict_rule) + ' Click any row for its detail; ◆ pins it into the compare panel.</p>';
    return html;
  }

  // ---- detail ----------------------------------------------------------------------------------
  function detailView(r) {
    var c = V.coef;
    var ageUsed = r.age_days === null || r.age_days === undefined ? c.median_age_days : r.age_days;
    var html = '<button class="back" data-act="back">← Back to the board</button>';
    html += '<div class="panel"><h2>' + esc(r.name) + (r.watchlist ? '<span class="wl">WATCHLIST</span>' : '') + '</h2>' +
      '<p><span class="slug">' + esc(r.slug) + '</span> · ' + esc(r.category || 'uncategorised') + ' · chains: ' + esc(r.chains.join(', ') || 'none recorded') +
      ' · listed ' + esc(r.listed_at || 'unknown') + ' (age ' + fmtAge(r.age_days) + ') · rank #' + r.rank + ' of ' + L.ranked + '</p>' +
      '<div class="grid">' +
      '<div class="stat"><div class="k">TVL</div><div class="v">' + fmtUsd(r.tvl_usd) + '</div></div>' +
      '<div class="stat"><div class="k">7d change</div><div class="v">' + fmtPct(r.change_7d) + '</div></div>' +
      '<div class="stat"><div class="k">Implied value</div><div class="v">' + fmtUsd(r.implied_value_usd) + '</div></div>' +
      '<div class="stat"><div class="k">Token odds</div><div class="v">' + (r.token_odds * 100).toFixed(1) + '%</div></div>' +
      '<div class="stat"><div class="k">Verdict</div><div class="v">' + verdictPill(r.verdict) + '</div></div>' +
      '<div class="stat"><div class="k">Net per hour</div><div class="v">$' + Number(r.net_per_hour).toFixed(2) + '</div></div></div>' +
      '<h3>Why this value — every term, with its number</h3>' +
      '<div class="formula">log₁₀ implied = α ' + f4(V.alpha) +
      ' + β ' + f4(V.beta) + ' × log₁₀ TVL ' + f4(Math.log10(r.tvl_usd)) + ' (= ' + signed(r.beta_term) + ')' +
      ' + growth ' + f4(c.growth) + ' × clipped 7d ' + clipped(r.change_7d).toFixed(4) + ' (= ' + signed(r.growth_term) + ')' +
      ' + age ' + f4(c.age_coef) + ' × log1p(' + ageUsed + 'd) (= ' + signed(r.age_term) + ')' +
      ' + category offset ' + signed(r.category_offset) + ' = ' + f4(r.log10_implied) + ' → ' + fmtUsd(r.implied_value_usd) + '</div>' +
      '<p>Growth and age are in the price because they passed the same acceptance rule as every other term: ' + esc(V.acceptance.rule) +
      ' The growth coefficient is negative — on the traded comps, a hot week prices a launch lower, not higher; the model reports what the comps say. ' +
      'The offset is ' + esc(r.category || 'this category') + '’s mean residual, shrunk by n/(n+4)' +
      (r.category_offset === 0 ? '; zero means no category multiple is invented for this row.' : '.') + '</p>' +
      '<h3>Why these odds — term by term</h3>' +
      '<table class="plain odds"><thead><tr><th>Logit term</th><th class="num">Contribution</th></tr></thead><tbody>' +
      oddsTerms(r).map(function (t) {
        return '<tr><td>' + esc(t.label) + '</td><td class="num ' + (t.value >= 0 ? 'pos' : 'neg') + '">' + signed(t.value, 3) + '</td></tr>';
      }).join('') +
      '<tr><td><b>logit → token odds</b></td><td class="num"><b>' + oddsTerms(r).reduce(function (s, t) { return s + t.value; }, 0).toFixed(3) +
      ' → ' + (oddsFrom(r) * 100).toFixed(1) + '%</b></td></tr></tbody></table>' +
      '<p>Each contribution is the fitted weight times this row’s standardised feature, recomputed on this page; the terms sum to the logit, and the logit is the odds above.</p>' +
      '<h3>Why this verdict — the plan’s own net arithmetic</h3>' +
      '<div class="formula">expected ' + (r.token_odds * 100).toFixed(1) + '% odds × 0.001% × ' + fmtUsd(r.implied_value_usd) + ' = $' + Number(r.gross_usd).toFixed(2) +
      ' · gas $' + r.gas_usd + ' · fees $' + Number(r.fees_usd).toFixed(2) + ' · active time ' + r.active_minutes + ' min → net $' +
      (r.gross_usd - r.gas_usd - r.fees_usd).toFixed(2) + ' = $' + Number(r.net_per_hour).toFixed(2) + '/h → ' + r.verdict.toUpperCase() + '</div>' +
      '<p>Capital in the plan: $' + r.capital_usd + ', held ' + r.hold_days + ' days. ' + esc(DATA.verdict_rule) + '</p>' +
      '<h3>The farm plan</h3><ol class="steps">' +
      r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol></div>';
    return html;
  }

  // ---- evidence + sandbox ----------------------------------------------------------------------
  function ablTable(rows, cols, val) {
    return '<table class="plain"><thead><tr><th>Model term</th>' + cols.map(function (c) { return '<th class="num">' + c + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (row) {
        return '<tr><td>' + esc(row.term) + '</td>' + val(row).map(function (v) { return '<td class="num">' + f4(v) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table>';
  }
  function sandboxCounts(sb) {
    var counts = { Farm: 0, Thin: 0, Skip: 0 };
    DATA.rows.forEach(function (r) { counts[verdictOf(netPerHour(r, sb), sb)]++; });
    return counts;
  }
  function sandboxPanel() {
    var sb = state.sandbox, counts = sandboxCounts(sb);
    function slider(id, label, min, max, step, value, shown) {
      return '<label class="slider">' + label + ' <b id="sb-' + id + '-v">' + shown + '</b>' +
        '<input type="range" id="sb-' + id + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + value + '"></label>';
    }
    return '<div class="panel sandbox"><h2>Model sandbox — reprice every verdict live</h2>' +
      '<p>Drag the constants; all ' + DATA.rows.length + ' verdicts are recomputed on this page through the same functions that audit the board. Nothing here changes the printed board until a new edition ships it.</p>' +
      '<div class="sliders">' +
      slider('share', 'Priced share', 0.000002, 0.00005, 0.000001, sb.share, (sb.share * 100).toFixed(4) + '%') +
      slider('farm', 'Farm line $/h', 5, 100, 1, sb.farm, '$' + sb.farm) +
      slider('thin', 'Thin line $/h', 1, 25, 1, sb.thin, '$' + sb.thin) +
      slider('gas', 'Gas multiplier', 0.25, 4, 0.25, sb.gas, sb.gas + '×') +
      '</div><p class="sb-counts" id="sb-counts">' + verdictPill('Farm') + ' <b>' + counts.Farm + '</b> · ' + verdictPill('Thin') +
      ' <b>' + counts.Thin + '</b> · ' + verdictPill('Skip') + ' <b>' + counts.Skip + '</b>' +
      ' <span class="cat">(board as printed: Farm ' + DATA.verdict_counts.Farm + ' · Thin ' + DATA.verdict_counts.Thin + ' · Skip ' + DATA.verdict_counts.Skip + ')</span></p>' +
      '<button id="sb-reset" class="tool">Reset to printed constants</button></div>';
  }
  function evidenceView() {
    var va = V.ablation, oa = O.ablation;
    var d = function (a, b) { return signed(a - b); };
    var html = sandboxPanel();
    html += '<div class="panel"><h2>The value model — fit on the ' + V.fit_n + ' protocols that already trade</h2>' +
      '<div class="formula">log₁₀ market cap = ' + f4(V.alpha) + ' + ' + f4(V.beta) + ' × log₁₀ TVL + ' + f4(V.coef.growth) +
      ' × clipped 7d change + ' + f4(V.coef.age_coef) + ' × log1p(age days) + category offset (mean residual × n/(n+4))</div>' +
      '<p><b>The acceptance rule, one rule for every term:</b> ' + esc(V.acceptance.rule) + ' Every figure below is <b>out of sample</b> — ' +
      'leave-one-out refits the whole model ' + V.fit_n + ' times; the walk-forward splits fit on one TVL half and test on the other.</p>' +
      ablTable(va, ['LOO |log₁₀ err|', 'Small→large', 'Large→small'], function (r) { return [r.loo, r.small_to_large, r.large_to_small]; }) +
      '<p><b>β on TVL does the heavy lifting</b> (LOO ' + f4(va[0].loo) + ' → ' + f4(va[1].loo) + ' alone). ' +
      '<b>Category offsets are accepted</b> under the rule: small→large improves ' + f4(va[1].small_to_large) + ' → ' + f4(va[2].small_to_large) +
      ' (' + d(va[2].small_to_large, va[1].small_to_large) + ') while LOO worsens ' + d(va[2].loo, va[1].loo) + ', inside the ' + V.acceptance.loo_tolerance + ' tolerance. ' +
      '<b>7d growth and age are accepted by the same rule</b>: small→large improves ' + f4(va[2].small_to_large) + ' → ' + f4(va[4].small_to_large) +
      ' (' + d(va[4].small_to_large, va[2].small_to_large) + ') while LOO worsens only ' + d(va[4].loo, va[2].loo) +
      ' — so growth and age are in the price, with the coefficients the comps fit (growth negative: a hot week prices a launch lower). ' +
      '<b>The class penalty is rejected by the same rule</b>: small→large worsens ' + f4(va[2].small_to_large) + ' → ' + f4(va[3].small_to_large) +
      ', so it stays out however it does elsewhere. ' +
      '<b>' + V.generic_rows + ' of ' + L.ranked + ' board rows (' + (100 * V.generic_rows / L.ranked).toFixed(1) + '%)</b> carry no category offset, because their category has no traded member to learn one from.</p></div>';
    html += '<div class="panel"><h2>The token-odds model — will it ever record a token?</h2>' +
      '<p>A logistic regression over all <b>' + O.universe_n + '</b> protocols (outcome: a token is recorded; base rate ' + (O.base_rate * 100).toFixed(1) + '%), on log TVL, age, chain count and 7-day change, ' +
      'the category’s own token rate — shrunk toward the base rate and <b>re-fit inside every fold</b> — and a penalty flag for the wrapped / staked / exchange product classes. Graded by leave-one-out Brier score.</p>' +
      ablTable(oa, ['LOO Brier'], function (r) { return [r.brier]; }) +
      '<p>The full model scores <b>' + f4(O.brier) + '</b> against the base rate’s ' + f4(oa[0].brier) + ' — a ' + (100 * (1 - O.brier / oa[0].brier)).toFixed(1) +
      '% improvement, earned almost entirely by the category token rate; the class penalty adds nearly nothing on top (' + f4(oa[2].brier) + ' → ' + f4(oa[3].brier) + '), and the table says so.</p></div>';
    return html;
  }
  function ledgerView() {
    var html = '<div class="panel"><h2>The ledger — every protocol in the snapshot, accounted for once</h2>' +
      '<div class="eq">' + L.total + ' = ' + L.ranked + ' + ' + L.already_token + ' + ' + L.excluded +
      '<small>total = ranked on the board + already record a token + excluded by class</small></div>' +
      '<h3>Excluded by class — products of tokens that already trade, not launches</h3>' +
      '<table class="plain"><thead><tr><th>Class</th><th class="num">Protocols</th></tr></thead><tbody>' +
      L.excluded_classes.map(function (c) { return '<tr><td>' + esc(c.label) + '</td><td class="num">' + c.count + '</td></tr>'; }).join('') +
      '<tr><td><b>Total excluded</b></td><td class="num"><b>' + L.excluded + '</b></td></tr></tbody></table>' +
      '<p>The ranked ' + L.ranked + ' are pre-token and no kind of wrapped, staked, bridged or exchange product; all ' + DATA.watchlist_size + ' watchlist protocols are among them. ' +
      'The ' + L.already_token + ' that already record a token are the evidence — toggle “Show traded comps” on the board to see them, labelled TRADED and never ranked.</p></div>';
    html += '<div class="panel"><h2>The model against the market — the 24 largest traded comps</h2>' +
      '<p>What the value model would price each of these at, beside what the market actually pays. A radar that hides its training errors is asking to be trusted; this one prints them.</p>' +
      '<table class="plain"><thead><tr><th>Protocol</th><th>Category</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">Model fitted</th><th class="num">log₁₀ error</th></tr></thead><tbody>' +
      DATA.comps.map(function (c) {
        return '<tr><td><span class="name">' + esc(c.name) + '</span></td><td class="cat">' + esc(c.category || '—') + '</td>' +
          '<td class="num">' + fmtUsd(c.tvl_usd) + '</td><td class="num">' + fmtUsd(c.mcap_usd) + '</td><td class="num">' + fmtUsd(c.fitted_usd) + '</td>' +
          '<td class="num ' + (c.log10_error >= 0 ? 'pos' : 'neg') + '">' + signed(c.log10_error) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    return html;
  }

  function render() {
    var html = header() + chips() + tabs();
    if (state.selected) {
      var row = DATA.rows.filter(function (r) { return r.slug === state.selected; })[0];
      html += row ? detailView(row) : boardView();
    } else if (state.tab === 'evidence') html += evidenceView();
    else if (state.tab === 'ledger') html += ledgerView();
    else html += boardView();
    html += '<p class="foot">Source: ' + esc(DATA.source) + ' · Model ' + esc(DATA.model_version) + ' · Implied values are this entry’s own model output, not a prediction that a token will be issued.</p>';
    app.innerHTML = html;
    app.setAttribute('aria-busy', 'false');
    bind();
    window.__shotReady = true;
  }

  function exportCsv() {
    var rows = filteredRows();
    var head = 'rank,slug,name,category,chains,tvl_usd,change_7d,age_days,implied_value_usd,token_odds,net_per_hour,verdict';
    var lines = rows.map(function (r) {
      return [r.rank, r.slug, '"' + String(r.name).replace(/"/g, '""') + '"', r.category || '', '"' + r.chains.join(';') + '"',
        r.tvl_usd, r.change_7d === null ? '' : r.change_7d, r.age_days === null ? '' : r.age_days,
        r.implied_value_usd, r.token_odds, r.net_per_hour, r.verdict].join(',');
    });
    var blob = new Blob([head + '\n' + lines.join('\n') + '\n'], { type: 'text/csv' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'token-radar-board.csv';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function bind() {
    app.querySelectorAll('[data-tab]').forEach(function (el) {
      el.addEventListener('click', function () { state.tab = el.getAttribute('data-tab'); state.selected = null; render(); });
    });
    app.querySelectorAll('[data-chip]').forEach(function (el) {
      el.addEventListener('click', function () {
        var id = el.getAttribute('data-chip');
        state.chip = state.chip === id ? null : id;
        render();
      });
    });
    app.querySelectorAll('th[data-sort]').forEach(function (el) {
      el.addEventListener('click', function () {
        var key = el.getAttribute('data-sort');
        if (state.sortKey === key) state.sortDir = -state.sortDir;
        else { state.sortKey = key; state.sortDir = key === 'rank' ? 1 : -1; }
        render();
      });
    });
    app.querySelectorAll('[data-pin]').forEach(function (el) {
      el.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var slug = el.getAttribute('data-pin');
        var at = state.pins.indexOf(slug);
        if (at >= 0) state.pins.splice(at, 1);
        else if (state.pins.length < 3) state.pins.push(slug);
        render();
      });
    });
    var back = app.querySelector('[data-act="back"]');
    if (back) back.addEventListener('click', function () { state.selected = null; render(); });
    app.querySelectorAll('tbody tr[data-slug]').forEach(function (el) {
      el.addEventListener('click', function () { state.selected = el.getAttribute('data-slug'); render(); });
    });
    var q = document.getElementById('q');
    if (q) q.addEventListener('input', function () {
      state.q = q.value;
      render();
      var q2 = document.getElementById('q');
      if (q2) { q2.focus(); q2.setSelectionRange(q2.value.length, q2.value.length); }
    });
    [['verdict', 'verdict'], ['category', 'category'], ['chain', 'chain']].forEach(function (pair) {
      var el = document.getElementById(pair[0]);
      if (el) el.addEventListener('change', function () { state[pair[1]] = el.value; render(); });
    });
    [['watch', 'watch'], ['traded', 'traded']].forEach(function (pair) {
      var el = document.getElementById(pair[0]);
      if (el) el.addEventListener('change', function () { state[pair[1]] = el.checked; render(); });
    });
    var csv = document.getElementById('csv');
    if (csv) csv.addEventListener('click', exportCsv);
    // Sandbox sliders update counts in place, so a drag is never interrupted by a re-render.
    ['share', 'farm', 'thin', 'gas'].forEach(function (id) {
      var el = document.getElementById('sb-' + id);
      if (!el) return;
      el.addEventListener('input', function () {
        state.sandbox[id] = Number(el.value);
        var sb = state.sandbox, counts = sandboxCounts(sb);
        document.getElementById('sb-share-v').textContent = (sb.share * 100).toFixed(4) + '%';
        document.getElementById('sb-farm-v').textContent = '$' + sb.farm;
        document.getElementById('sb-thin-v').textContent = '$' + sb.thin;
        document.getElementById('sb-gas-v').textContent = sb.gas + '×';
        document.getElementById('sb-counts').innerHTML =
          verdictPill('Farm') + ' <b>' + counts.Farm + '</b> · ' + verdictPill('Thin') + ' <b>' + counts.Thin + '</b> · ' +
          verdictPill('Skip') + ' <b>' + counts.Skip + '</b> <span class="cat">(board as printed: Farm ' + DATA.verdict_counts.Farm +
          ' · Thin ' + DATA.verdict_counts.Thin + ' · Skip ' + DATA.verdict_counts.Skip + ')</span>';
      });
    });
    var reset = document.getElementById('sb-reset');
    if (reset) reset.addEventListener('click', function () {
      state.sandbox = { share: DATA.verdict_coef.priced_share, farm: DATA.verdict_coef.farm_line, thin: DATA.verdict_coef.thin_line, gas: 1 };
      render();
    });
  }

  // Screenshot staging: ?shot=board|detail|filtered|sandbox|evidence|ledger (+ &slug=, &chain=).
  var shot = params.get('shot');
  if (shot === 'detail') state.selected = params.get('slug') || 'steakhouse-financial';
  else if (shot === 'filtered') { state.verdict = 'Farm'; state.chain = params.get('chain') || 'Ethereum'; state.traded = true; }
  else if (shot === 'sandbox') {
    state.tab = 'evidence';
    state.sandbox = { share: 0.00002, farm: 40, thin: 10, gas: 2 };
  } else if (shot === 'evidence' || shot === 'ledger') state.tab = shot;
  DATA.watchlist_size = DATA.rows.filter(function (r) { return r.watchlist; }).length;
  render();
})();
