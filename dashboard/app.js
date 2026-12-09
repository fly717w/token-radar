// Token Launch Radar — the dashboard. Reads window.RADAR (written beside dashboard/ by main.ts)
// and renders: a KPI strip, a sortable + filterable board of pre-token protocols ranked by the
// radar-2 implied value, a per-protocol detail view (factor decomposition + farm plan), and a
// separate live-token view at market prices. No network: every byte it shows is in data.js, and
// the page recomputes each row's implied value from the row's own figures so the screenshots
// and the code visibly agree.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var watchSet = {};
  (DATA.watchlist || []).forEach(function (s) { watchSet[s] = true; });
  var state = { q: '', category: 'all', chain: 'all', segment: 'all', sort: 'rank', dir: 1, selected: null };

  /* ---------- formatting ---------- */
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtFull(n) {
    return '$' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* ---------- the model, recomputed in the page ----------
     The same arithmetic as the model that wrote board.json: a row's implied value from its own
     TVL, 7-day change, age, category and chain count, under the constants data.js states. */
  function factorsOf(row) {
    var m = DATA.model;
    var cat = (DATA.category_factors && DATA.category_factors[row.category]) || 1;
    var nChains = Math.max(1, row.chains.length);
    var breadth = Math.min(m.breadth_cap, 1 + (nChains - 1) * m.breadth_per_chain);
    var growthPct = Math.min(m.growth_cap, Math.max(m.growth_floor, row.change_7d === null ? 0 : row.change_7d));
    var growthMult = 1 + (growthPct / 100) * m.growth_weight;
    var age = row.age_days === null ? m.unknown_age_days : row.age_days;
    var maturityMult = m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    var base = m.base_multiple * cat * breadth;
    var implied = Math.max(1, Math.round(row.tvl_usd * base * growthMult * maturityMult));
    return { cat: cat, breadth: breadth, base: base, growthPct: growthPct, growthMult: growthMult, maturityMult: maturityMult, implied: implied };
  }

  function segmentOf(row) { return watchSet[row.slug] ? 'watch' : 'early'; }

  function signalOf(row) {
    var g = row.change_7d;
    if (g !== null && g >= 20) return ['momentum', 'Momentum'];
    if (g !== null && g <= -15) return ['cooling', 'Cooling'];
    if (row.age_days !== null && row.age_days <= 90) return ['new', 'New'];
    if (row.age_days !== null && row.age_days >= 730) return ['established', 'Established'];
    if (g !== null && g >= 5) return ['accumulating', 'Accumulating'];
    return null;
  }

  /* ---------- farm plans: the model's generator, ported ----------
     Same inputs (category, chains, TVL, age), same steps as the board's farm_steps. */
  function chainOf(p) { return p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function gasFor(chain) {
    var c = String(chain).toLowerCase();
    if (c.indexOf('ethereum') >= 0 || c === 'eth') return 'about $6 of gas';
    if (c.indexOf('bitcoin') >= 0 || c.indexOf('bsc') >= 0 || c.indexOf('bnb') >= 0) return 'about $1 of gas';
    return 'well under $1 of gas';
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Stake $' + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var steps = [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and ' + gasFor(chain), time: '15 minutes to set up' }
    ];
    if (p.chains.length > 1) {
      var second = p.chains[1];
      steps.push({ text: 'Repeat a smaller position on ' + second + ' so the farm is visible on two chains, not one.', cost: '$' + Math.max(25, Math.floor(capital / 2)) + ' of capital and ' + gasFor(second), time: '10 minutes' });
    }
    steps.push(
      { text: 'Make one qualifying action each week on ' + chain + ', such as a deposit, a borrow, a swap or a vote, and never two on the same day.', cost: gasFor(chain) + ' a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    );
    return steps.slice(0, 7);
  }

  /* ---------- derived collections ---------- */
  function counts(list, keyFn) {
    var map = {};
    list.forEach(function (r) { keyFn(r).forEach(function (k) { map[k] = (map[k] || 0) + 1; }); });
    return Object.keys(map).map(function (k) { return [k, map[k]]; }).sort(function (a, b) { return b[1] - a[1] || (a[0] < b[0] ? -1 : 1); });
  }
  var categories = counts(DATA.rows, function (r) { return r.category ? [r.category] : []; });
  var chains = counts(DATA.rows, function (r) { return r.chains; }).slice(0, 28);

  function visibleRows() {
    var rows = DATA.rows.filter(function (r) {
      if (state.segment === 'watch' && segmentOf(r) !== 'watch') return false;
      if (state.segment === 'early' && segmentOf(r) !== 'early') return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (state.q) {
        var q = state.q.toLowerCase();
        if (r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0) return false;
      }
      return true;
    });
    var key = state.sort, dir = state.dir;
    rows.sort(function (a, b) {
      var va, vb;
      if (key === 'name') { va = a.name.toLowerCase(); vb = b.name.toLowerCase(); return (va < vb ? -1 : va > vb ? 1 : 0) * dir; }
      if (key === 'growth') { va = a.change_7d === null ? -Infinity : a.change_7d; vb = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'tvl') { va = a.tvl_usd; vb = b.tvl_usd; }
      else if (key === 'implied') { va = a.implied_value_usd; vb = b.implied_value_usd; }
      else if (key === 'ratio') { va = a.implied_value_usd / a.tvl_usd; vb = b.implied_value_usd / b.tvl_usd; }
      else if (key === 'age') { va = a.age_days === null ? -1 : a.age_days; vb = b.age_days === null ? -1 : b.age_days; }
      else { va = a.rank; vb = b.rank; }
      return (va - vb) * dir || (a.rank - b.rank);
    });
    return rows;
  }

  /* ---------- chrome (header, KPIs, toolbar) ---------- */
  function medianRatio() {
    var rs = DATA.rows.map(function (r) { return r.implied_value_usd / r.tvl_usd; }).sort(function (a, b) { return a - b; });
    return rs[Math.floor(rs.length / 2)];
  }
  function headerHtml() {
    var early = DATA.rows.filter(function (r) { return segmentOf(r) === 'early'; }).length;
    return '' +
    '<div class="masthead"><div class="brand"><div class="mark" aria-hidden="true"></div><div>' +
    '<h1>Token Launch <span class="thin">Radar</span></h1>' +
    '<p class="tagline">Pre-token protocols ranked by implied value — TVL, seven-day growth and time running tokenless, priced sector by sector. Every row opens to its math and its farm plan.</p>' +
    '</div></div>' +
    '<div class="asof">snapshot <b>' + esc(DATA.as_of) + '</b><br>model <b>' + esc(DATA.model_version) + '</b> · DefiLlama index, frozen</div></div>' +
    '<div class="kpis">' +
    '<div class="kpi"><div class="v">' + DATA.universe_size + '</div><div class="k">Protocols scanned</div></div>' +
    '<div class="kpi"><div class="v">' + DATA.watchlist_size + '<em> / ' + DATA.watchlist_size + '</em></div><div class="k">Watchlist covered</div></div>' +
    '<div class="kpi"><div class="v">' + early + '</div><div class="k">Early finds below the floor</div></div>' +
    '<div class="kpi"><div class="v">' + DATA.rows.length + '</div><div class="k">Rows ranked</div></div>' +
    '<div class="kpi"><div class="v">' + medianRatio().toFixed(2) + '<em>x</em></div><div class="k">Median implied / TVL</div></div>' +
    '</div>';
  }
  function toolbarHtml() {
    var catOpts = '<option value="all">All categories</option>' + categories.map(function (c) {
      return '<option value="' + esc(c[0]) + '"' + (state.category === c[0] ? ' selected' : '') + '>' + esc(c[0]) + ' (' + c[1] + ')</option>';
    }).join('');
    var chainOpts = '<option value="all">All chains</option>' + chains.map(function (c) {
      return '<option value="' + esc(c[0]) + '"' + (state.chain === c[0] ? ' selected' : '') + '>' + esc(c[0]) + ' (' + c[1] + ')</option>';
    }).join('');
    function seg(id, label) {
      return '<button type="button" data-seg="' + id + '" aria-pressed="' + (state.segment === id) + '">' + label + '</button>';
    }
    return '<div class="toolbar">' +
      '<div class="segments" role="group" aria-label="Segment">' +
      seg('all', 'All ranked') + seg('watch', 'Watchlist') + seg('early', 'Early finds') + seg('live', 'Live tokens') + '</div>' +
      '<select id="f-category" aria-label="Category">' + catOpts + '</select>' +
      '<select id="f-chain" aria-label="Chain">' + chainOpts + '</select>' +
      '<input id="f-q" type="search" placeholder="Search name or slug" value="' + esc(state.q) + '" aria-label="Search">' +
      '<span class="count" id="f-count"></span></div>';
  }

  /* ---------- board table ---------- */
  var SORTS = [['rank', '#'], ['name', 'Protocol'], ['tvl', 'TVL'], ['growth', '7d change'], ['implied', 'Implied value'], ['ratio', 'Impl / TVL'], ['age', 'Age']];
  function boardHtml(rows) {
    if (state.segment === 'live') return liveHtml();
    var head = SORTS.map(function (s) {
      var arrow = state.sort === s[0] ? ' <span class="dir">' + (state.dir === 1 ? '▲' : '▼') + '</span>' : '';
      var numeric = s[0] !== 'rank' && s[0] !== 'name';
      return '<th class="sortable' + (numeric ? ' num' : '') + '" data-sort="' + s[0] + '">' + s[1] + arrow + '</th>';
    }).join('') + '<th>Signal</th><th>Segment</th>';
    var body;
    if (!rows.length) {
      body = '<tr><td colspan="9"><div class="empty">No protocols match these filters. Loosen a filter to see more of the board.</div></td></tr>';
    } else {
      body = rows.map(function (r) {
        var sig = signalOf(r);
        var g = r.change_7d;
        return '<tr data-slug="' + esc(r.slug) + '"' + (r.rank <= 3 ? ' class="top3"' : '') + '>' +
          '<td class="rank">' + r.rank + '</td>' +
          '<td><span class="name">' + esc(r.name) + '<span class="slug">' + esc(r.slug) + '</span></span><br><span class="cat">' + esc(r.category || 'Uncategorised') + '</span></td>' +
          '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
          '<td class="num ' + (g === null ? '' : g >= 0 ? 'pos' : 'neg') + '">' + fmtPct(g) + '</td>' +
          '<td class="num"><b>' + fmtUsd(r.implied_value_usd) + '</b></td>' +
          '<td class="num">' + (r.implied_value_usd / r.tvl_usd).toFixed(2) + 'x</td>' +
          '<td class="num">' + fmtAge(r.age_days) + '</td>' +
          '<td>' + (sig ? '<span class="badge b-' + sig[0] + '">' + sig[1] + '</span>' : '<span class="chains">—</span>') + '</td>' +
          '<td><span class="seg ' + (segmentOf(r) === 'watch' ? 'seg-watch' : 'seg-early') + '">' + (segmentOf(r) === 'watch' ? 'Watchlist' : 'Early find') + '</span><br><span class="chains">' + esc(r.chains.slice(0, 3).join(' · ')) + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</span></td>' +
          '</tr>';
      }).join('');
    }
    return '<div class="tablewrap"><table><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table></div>';
  }
  function liveHtml() {
    var body = DATA.live.map(function (r) {
      var g = r.change_7d;
      return '<tr><td><span class="name">' + esc(r.name) + '<span class="slug">' + esc(r.slug) + '</span></span><br><span class="cat">' + esc(r.category || 'Uncategorised') + '</span></td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num"><b>' + fmtUsd(r.mcap_usd) + '</b></td>' +
        '<td class="num ' + (g === null ? '' : g >= 0 ? 'pos' : 'neg') + '">' + fmtPct(g) + '</td>' +
        '<td class="chains">' + esc(r.chains.slice(0, 3).join(' · ')) + '</td></tr>';
    }).join('');
    return '<div class="tablewrap"><table><thead><tr><th>Protocol (token already trades)</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">7d change</th><th>Chains</th></tr></thead><tbody>' + body + '</tbody></table></div>' +
      '<footer>These protocols already have a token, so the board shows the <b>market’s own value</b>, never the model’s. They are listed for context and are not ranked.</footer>';
  }

  /* ---------- detail view ---------- */
  function barPct(mult, lo, hi) { return Math.max(4, Math.min(100, ((mult - lo) / (hi - lo)) * 100)); }
  function detailHtml(r) {
    var f = factorsOf(r);
    var steps = farmSteps(r);
    function factorRow(label, value, mult, lo, hi, note) {
      return '<tr><td>' + label + '</td><td class="num">' + value + '</td>' +
        '<td><span class="bar"><i style="width:' + barPct(mult, lo, hi).toFixed(0) + '%"></i></span></td>' +
        '<td class="num">x' + mult.toFixed(3) + '</td><td class="chains">' + note + '</td></tr>';
    }
    var plan = steps.map(function (s) {
      return '<li><div class="txt">' + esc(s.text) + '<div class="tags">' +
        '<span class="tag">cost <b>' + esc(s.cost) + '</b></span><span class="tag">time <b>' + esc(s.time) + '</b></span></div></div></li>';
    }).join('');
    var agrees = f.implied === r.implied_value_usd;
    return '<button class="backbtn" id="d-back" type="button">← Back to the board</button>' +
      '<div class="detail-head"><h2>' + esc(r.name) + '</h2>' +
      '<span class="cat">' + esc(r.category || 'Uncategorised') + '</span>' +
      '<span class="seg ' + (segmentOf(r) === 'watch' ? 'seg-watch' : 'seg-early') + '">' + (segmentOf(r) === 'watch' ? 'Watchlist' : 'Early find') + '</span>' +
      (signalOf(r) ? '<span class="badge b-' + signalOf(r)[0] + '">' + signalOf(r)[1] + '</span>' : '') + '</div>' +
      '<div class="detail-grid"><div class="card"><h3>Why it ranks #' + r.rank + ' — the implied value, factor by factor</h3>' +
      '<table class="factors"><thead><tr><th>Factor</th><th class="num">Figure</th><th></th><th class="num">Multiplier</th><th>Basis</th></tr></thead><tbody>' +
      factorRow('TVL base', fmtFull(r.tvl_usd), DATA.model.base_multiple, 0, 0.5, 'house anchor 0.25 x TVL') +
      factorRow('Sector', esc(r.category || '—'), f.cat, 0.7, 1.3, 'sector factor for ' + esc(r.category || 'uncategorised')) +
      factorRow('Breadth', r.chains.length + (r.chains.length === 1 ? ' chain' : ' chains'), f.breadth, 1, 1.1, '+2% per extra chain, capped') +
      factorRow('Growth', fmtPct(r.change_7d), f.growthMult, 0.7, 1.6, '7-day TVL change, clamped') +
      factorRow('Maturity', fmtAge(r.age_days), f.maturityMult, 0.6, 1.0, 'time running with no token') +
      '</tbody></table>' +
      '<p class="check">Check: ' + fmtFull(r.tvl_usd) + ' x ' + f.base.toFixed(4) + ' x ' + f.growthMult.toFixed(3) + ' x ' + f.maturityMult.toFixed(3) +
      ' = <b>' + fmtFull(f.implied) + '</b>' + (agrees ? ' — recomputed in this page, matches the board.' : ' (board carries ' + fmtFull(r.implied_value_usd) + ')') + '</p>' +
      '<div class="meta" style="margin-top:14px">' +
      '<div><div class="k">Implied value</div><div class="v mono">' + fmtFull(r.implied_value_usd) + '</div></div>' +
      '<div><div class="k">Implied / TVL</div><div class="v mono">' + (r.implied_value_usd / r.tvl_usd).toFixed(2) + 'x</div></div>' +
      '<div><div class="k">Listed on the index</div><div class="v mono">' + esc(r.listed_at || 'unknown') + '</div></div>' +
      '<div><div class="k">Chains</div><div class="v">' + esc(r.chains.join(', ') || '—') + '</div></div>' +
      '</div></div>' +
      '<div class="card"><h3>Farm plan — ' + steps.length + ' steps</h3><ol class="plan">' + plan + '</ol></div>' +
      '</div>';
  }

  /* ---------- render + events ---------- */
  function render() {
    if (state.selected) {
      var row = null;
      DATA.rows.forEach(function (r) { if (r.slug === state.selected) row = r; });
      if (row) {
        app.innerHTML = headerHtml() + detailHtml(row);
        app.setAttribute('aria-busy', 'false');
        document.getElementById('d-back').addEventListener('click', function () { state.selected = null; render(); });
        return;
      }
      state.selected = null;
    }
    var rows = state.segment === 'live' ? [] : visibleRows();
    app.innerHTML = headerHtml() + toolbarHtml() + boardHtml(rows) +
      (state.segment === 'live' ? '' : '<footer>Model <b>' + esc(DATA.model_version) + '</b>: implied = TVL x (0.25 x sector x breadth) x growth x maturity, from the snapshot’s own figures only. Live-token protocols are never ranked; open the <b>Live tokens</b> segment for them at market prices.</footer>');
    app.setAttribute('aria-busy', 'false');
    bindToolbar();
    var count = document.getElementById('f-count');
    if (count) count.textContent = state.segment === 'live' ? DATA.live.length + ' live protocols' : rows.length + ' of ' + DATA.rows.length + ' ranked';
    Array.prototype.forEach.call(app.querySelectorAll('tbody tr[data-slug]'), function (tr) {
      tr.addEventListener('click', function () { state.selected = tr.getAttribute('data-slug'); render(); window.scrollTo(0, 0); });
    });
    Array.prototype.forEach.call(app.querySelectorAll('th[data-sort]'), function (th) {
      th.addEventListener('click', function () {
        var k = th.getAttribute('data-sort');
        if (state.sort === k) state.dir = -state.dir;
        else { state.sort = k; state.dir = k === 'rank' || k === 'name' ? 1 : -1; }
        render();
      });
    });
  }
  function bindToolbar() {
    Array.prototype.forEach.call(app.querySelectorAll('[data-seg]'), function (b) {
      b.addEventListener('click', function () { state.segment = b.getAttribute('data-seg'); render(); });
    });
    var cat = document.getElementById('f-category');
    if (cat) cat.addEventListener('change', function () { state.category = cat.value; render(); });
    var ch = document.getElementById('f-chain');
    if (ch) ch.addEventListener('change', function () { state.chain = ch.value; render(); });
    var q = document.getElementById('f-q');
    if (q) q.addEventListener('input', function () {
      state.q = q.value;
      var rows = visibleRows();
      var wrap = app.querySelector('.tablewrap');
      if (wrap) wrap.outerHTML = boardHtml(rows);
      var count = document.getElementById('f-count');
      if (count) count.textContent = rows.length + ' of ' + DATA.rows.length + ' ranked';
      rebindRows();
    });
  }
  function rebindRows() {
    Array.prototype.forEach.call(app.querySelectorAll('tbody tr[data-slug]'), function (tr) {
      tr.addEventListener('click', function () { state.selected = tr.getAttribute('data-slug'); render(); window.scrollTo(0, 0); });
    });
    Array.prototype.forEach.call(app.querySelectorAll('th[data-sort]'), function (th) {
      th.addEventListener('click', function () {
        var k = th.getAttribute('data-sort');
        if (state.sort === k) state.dir = -state.dir;
        else { state.sort = k; state.dir = k === 'rank' || k === 'name' ? 1 : -1; }
        render();
      });
    });
  }

  // Hooks for the entry's screenshot script: the same functions the UI uses, so a captured
  // screen is always a screen the page itself can show.
  window.__radar = {
    showDetail: function (slug) { state.selected = slug; render(); },
    showBoard: function () { state.selected = null; render(); },
    applyState: function (p) { for (var k in p) state[k] = p[k]; state.selected = null; render(); }
  };

  render();
})();
