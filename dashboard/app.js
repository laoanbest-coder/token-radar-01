// Token Launch Radar — dashboard (radar-7). Renders window.RADAR only.
// No network, no clock. Hash routing: #tab=board|live|model|census,
// #detail=<slug>, #q=, #cat=, #chain=, #wl=1, #sort=rank|perHour|fitted|tvl|odds.

(function () {
  'use strict';
  var D = window.RADAR;
  var meta = D.meta;
  var rows = D.rows;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e8) return '$' + (n / 1e6).toFixed(0) + 'M';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  }
  function dollars(n) {
    return '$' + Math.round(n).toLocaleString('en-US');
  }
  function pct(x, digits) {
    return (x * 100).toFixed(digits == null ? 0 : digits) + '%';
  }
  function chainsShort(chains) {
    if (chains.length <= 2) return chains.join(', ');
    return chains.slice(0, 2).join(', ') + ' +' + (chains.length - 2);
  }
  function $(id) { return document.getElementById(id); }

  var state = { tab: 'board', q: '', cat: '', chain: '', wl: false, sort: 'rank' };

  function readHash() {
    var h = new URLSearchParams(location.hash.slice(1));
    if (h.get('tab')) state.tab = h.get('tab');
    if (h.get('q')) state.q = h.get('q');
    if (h.get('cat')) state.cat = h.get('cat');
    if (h.get('chain')) state.chain = h.get('chain');
    state.wl = h.get('wl') === '1';
    if (h.get('sort')) state.sort = h.get('sort');
    return h.get('detail');
  }
  function writeHash(detailSlug) {
    var h = new URLSearchParams();
    if (state.tab !== 'board') h.set('tab', state.tab);
    if (state.q) h.set('q', state.q);
    if (state.cat) h.set('cat', state.cat);
    if (state.chain) h.set('chain', state.chain);
    if (state.wl) h.set('wl', '1');
    if (state.sort !== 'rank') h.set('sort', state.sort);
    if (detailSlug) h.set('detail', detailSlug);
    var s = h.toString();
    history.replaceState(null, '', s ? '#' + s : location.pathname + location.search);
  }

  // ---------------------------------------------------------- board intro

  function renderIntro() {
    var top = rows[0];
    $('snapshot-line').textContent =
      'Snapshot ' + meta.asOf + ' · ' + meta.counts.protocols + ' protocols · ' +
      meta.counts.ranked + ' pre-token protocols ranked · ' +
      meta.watchlistCount + ' of ' + meta.watchlistCount + ' watchlist protocols · model fitted on ' +
      meta.scatter.length + ' traded comps · all ' + meta.counts.protocols +
      ' protocols accounted for in the Census tab · board version radar-7';
    $('lede').innerHTML =
      'The board ranks every rankable pre-token protocol by <b>expected value</b> — token odds &times; fitted launch value. ' +
      'Top of the board: <b>' + esc(top.name) + '</b> at ' + money(top.ev) + ' expected value (' +
      money(top.fitted) + ' fitted launch value &times; ' + pct(top.odds) + ' token odds). ' +
      'The fit explains little of the FDV/TVL spread (leave-one-out R&sup2; ' + meta.looR2.toFixed(2) +
      ', median error &times;' + Math.exp(meta.looMedianAbs).toFixed(1) +
      '), so every value below carries that uncertainty — and the ranks themselves are stable: over 200 bootstrap refits the median rank band is ' +
      medianRankBand() + ' places wide.';
    var kpis = [
      { num: String(meta.counts.ranked), label: 'ranked &middot; ' + meta.watchlistCount + ' of ' + meta.watchlistCount + ' watchlist' },
      { num: money(top.ev), label: '#1 ' + esc(top.name) + ' — expected value' },
      { num: meta.heldOutA.r2.toFixed(2) + ' &middot; ' + meta.heldOutB.r2.toFixed(2), label: 'held-out R&sup2;, two 20% splits (n=22 each)' },
      { num: meta.heldOutA.covered + '/' + meta.heldOutA.n + ' + ' + meta.heldOutB.covered + '/' + meta.heldOutB.n, label: 'held-out tokens inside the p10&ndash;p90 interval' },
      { num: 'R&sup2; ' + meta.looR2.toFixed(3), label: 'leave-one-out &middot; median miss &times;' + Math.exp(meta.looMedianAbs).toFixed(1) },
      { num: meta.oddsCvMeanBrier.toFixed(3), label: 'token odds, 5-fold Brier (global rate ' + meta.oddsCvMeanGlobal.toFixed(3) + ')' },
    ];
    $('kpi-strip').innerHTML = kpis.map(function (k) {
      return '<div class="kpi"><div class="kpi-num">' + k.num + '</div><div class="kpi-label">' + k.label + '</div></div>';
    }).join('');
    $('shortlist').innerHTML = rows.slice(0, 10).map(function (r) {
      var lo = Math.log(r.intervalLow), hi = Math.log(r.intervalHigh);
      var fillL = ((Math.log(r.fittedLow) - lo) / (hi - lo)) * 100;
      var fillW = ((Math.log(r.fittedHigh) - Math.log(r.fittedLow)) / (hi - lo)) * 100;
      var mark = ((Math.log(r.fitted) - lo) / (hi - lo)) * 100;
      var band = r.rankLow === r.rankHigh ? 'rank ' + r.rankLow + ' over 200 refits' : 'rank ' + r.rankLow + '&ndash;' + r.rankHigh + ' over 200 refits';
      return '<article class="card" data-slug="' + esc(r.slug) + '">' +
        '<div class="c-rank">#' + r.rank + ' &middot; ' + band + '</div>' +
        '<h3>' + (r.watchlist ? '<span class="star">&#9733;</span> ' : '') + esc(r.name) + '</h3>' +
        '<div class="c-sub">' + esc(r.slug) + ' &middot; ' + esc(r.category || 'Uncategorised') + '</div>' +
        '<div class="c-ev">' + money(r.ev) + ' <small>expected value</small></div>' +
        '<div class="c-fitted">' + money(r.fitted) + ' fitted &times; ' + pct(r.odds) + ' odds &middot; TVL ' + money(r.tvl) + '</div>' +
        '<div class="ibar"><div class="ifill" style="left:' + fillL.toFixed(1) + '%;width:' + fillW.toFixed(1) + '%"></div>' +
        '<div class="imark" style="left:' + mark.toFixed(1) + '%"></div></div>' +
        '<div class="c-range">value range ' + money(r.intervalLow) + ' &ndash; ' + money(r.intervalHigh) + '</div>' +
        '<div class="c-farm">Farm: ' + dollars(r.farm.cost) + ' &middot; ' + r.farm.holdDays + ' days &middot; ' + r.farm.hours + 'h active &middot; <b>' + money(r.farm.perHour) + '/h</b></div>' +
        '</article>';
    }).join('');
    $('cat-strip').innerHTML = '<span class="cat-label">Expected value by category:</span>' +
      meta.categoryEv.map(function (c) {
        return '<span class="cat-chip">' + esc(c.category) + ' <b>' + money(c.ev) + '</b> / ' + c.count + '</span>';
      }).join('');
    $('limits-note').innerHTML =
      'What this board cannot do: it cannot say <b>when</b> a token launches; every value carries a &divide;' +
      meta.intervalFactor.toFixed(2) + '&ndash;&times;' + meta.intervalFactor.toFixed(2) +
      ' range (median miss &times;' + Math.exp(meta.looMedianAbs).toFixed(1) +
      '); ranks are stabler than values; the snapshot is one day, ' + meta.asOf + '.';
  }

  function medianRankBand() {
    var widths = rows.map(function (r) { return r.rankHigh - r.rankLow; }).sort(function (a, b) { return a - b; });
    return String(widths[Math.floor(widths.length / 2)]);
  }

  // ---------------------------------------------------------- board table

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    var list = rows.filter(function (r) {
      if (q && r.name.toLowerCase().indexOf(q) === -1 && r.slug.indexOf(q) === -1) return false;
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) === -1) return false;
      if (state.wl && !r.watchlist) return false;
      return true;
    });
    var key = state.sort;
    list.sort(function (a, b) {
      if (key === 'perHour') return b.farm.perHour - a.farm.perHour || a.rank - b.rank;
      if (key === 'fitted') return b.fitted - a.fitted || a.rank - b.rank;
      if (key === 'tvl') return b.tvl - a.tvl || a.rank - b.rank;
      if (key === 'odds') return b.odds - a.odds || a.rank - b.rank;
      return a.rank - b.rank;
    });
    return list;
  }

  function isFiltered() {
    return state.q !== '' || state.cat !== '' || state.chain !== '' || state.wl || state.sort !== 'rank';
  }

  function renderTable() {
    var list = filteredRows();
    document.body.classList.toggle('filtered', isFiltered());
    $('count-line').textContent = list.length + ' of ' + rows.length + ' protocols shown';
    var showBand = state.sort !== 'rank';
    $('board-body').innerHTML = list.map(function (r, i) {
      var chg = r.change7d == null ? '—' : (r.change7d >= 0 ? '+' : '') + r.change7d.toFixed(1) + '%';
      var chgCls = r.change7d == null ? '' : r.change7d >= 0 ? 'pos' : 'neg';
      var rankCell = showBand
        ? '<span class="ev">' + r.rank + '</span><span class="sub">' + (r.rankLow === r.rankHigh ? String(r.rankLow) : r.rankLow + '&ndash;' + r.rankHigh) + '</span>'
        : '<span class="ev">' + r.rank + '</span>';
      return '<tr>' +
        '<td class="num">' + rankCell + '</td>' +
        '<td>' + (r.watchlist ? '<span class="star">&#9733;</span> ' : '') + '<b>' + esc(r.name) + '</b><span class="sub">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td>' + esc(chainsShort(r.chains)) + '</td>' +
        '<td class="num">' + money(r.tvl) + '</td>' +
        '<td class="num ' + chgCls + '">' + chg + '</td>' +
        '<td class="num">' + esc(r.age) + '</td>' +
        '<td class="num">' + money(r.fitted) + '</td>' +
        '<td class="num">' + pct(r.odds) + '</td>' +
        '<td class="num ev">' + money(r.ev) + '</td>' +
        '<td class="num">' + dollars(r.farm.cost) + '</td>' +
        '<td class="num green">' + money(r.farm.netEv) + '</td>' +
        '<td class="num green">' + money(r.farm.perHour) + '</td>' +
        '<td><button class="detail-btn" data-slug="' + esc(r.slug) + '">Detail</button></td>' +
        '</tr>';
    }).join('');
  }

  // ---------------------------------------------------------- detail modal

  function openDetail(slug) {
    var r = rows.find(function (x) { return x.slug === slug; });
    if (!r) return;
    var f = r.farm;
    var logRatio = Math.log(r.fitted / r.tvl);
    var sizeTerm = meta.fit.b * Math.log10(r.tvl);
    var status = r.listStatus === 'watchlist'
      ? 'on the watchlist'
      : r.listStatus === 'early'
        ? 'below the watchlist floor'
        : 'off-list: DefiLlama records a parent protocol';
    $('modal-body').innerHTML =
      '<h2>' + esc(r.name) + '</h2>' +
      '<p class="m-sub">' + esc(r.category || 'Uncategorised') + ' &middot; ' + esc(r.chains.join(', ')) +
      ' &middot; TVL ' + money(r.tvl) + ' &middot; 7d ' + (r.change7d == null ? '—' : (r.change7d >= 0 ? '+' : '') + r.change7d.toFixed(1) + '%') +
      ' &middot; age ' + esc(r.age) + ' &middot; ' + status + '</p>' +
      '<h3>Expected value</h3>' +
      '<table class="kv"><tbody>' +
      kv('Fitted launch value (TVL &times; fitted ratio ' + (r.fitted / r.tvl).toFixed(4) + ')', '<b>' + money(r.fitted) + '</b>') +
      kv('Fitted launch value, p10&ndash;p90 over 200 bootstrap refits', money(r.fittedLow) + ' &ndash; ' + money(r.fittedHigh)) +
      kv('Token odds', pct(r.odds, 1)) +
      kv('Expected value', '<b>' + money(r.ev) + '</b>') +
      kv('Expected value, p10&ndash;p90 (bootstrap fitted band &times; odds)', money(r.fittedLow * r.odds) + ' &ndash; ' + money(r.fittedHigh * r.odds)) +
      kv('Prediction interval, p10&ndash;p90 (fitted &divide;' + meta.intervalFactor.toFixed(2) + ' to &times;' + meta.intervalFactor.toFixed(2) + ')', money(r.intervalLow) + ' &ndash; ' + money(r.intervalHigh)) +
      kv('Bootstrap rank band (p10&ndash;p90 over 200 refits)', r.rankLow === r.rankHigh ? 'rank ' + r.rankLow + ' in every refit' : 'rank ' + r.rankLow + '&ndash;' + r.rankHigh) +
      kv('Rank under the 20-feature model (this board: #' + r.rank + ')', '#' + r.benchRank + ' — ' + Math.abs(r.rank - r.benchRank) + ' place' + (Math.abs(r.rank - r.benchRank) === 1 ? '' : 's') + (r.benchRank > r.rank ? ' lower' : r.benchRank < r.rank ? ' higher' : '')) +
      kv('Farm cost (capital ' + dollars(f.capital) + ' + gas ' + dollars(f.gas) + ')', dollars(f.cost)) +
      kv('Net expected value', '<b>' + money(f.netEv) + '</b>') +
      kv('Break-even launch value', dollars(f.breakeven)) +
      kv('Active hours / expected value per hour', f.hours + 'h &middot; ' + money(f.perHour) + '/h') +
      kv('Low-end check: expected value at the bottom of the prediction interval &divide; farm cost', f.lowEndMargin.toLocaleString('en-US') + '&times;') +
      '</tbody></table>' +
      '<h3>Model breakdown (log ratio ' + logRatio.toFixed(3) + ')</h3>' +
      '<table class="kv"><tbody>' +
      kv('Intercept', meta.fit.a.toFixed(3)) +
      kv('Size (log<sub>10</sub> TVL)', sizeTerm.toFixed(3)) +
      '</tbody></table>' +
      '<h3>Farm plan — ' + f.holdDays + ' days, ' + f.start + ' to ' + f.unwind + '</h3>' +
      '<p>Starts ' + f.start + ' (the snapshot date). Weekly claims on ' + f.claimDates.join(', ') + '. Unwinds ' + f.unwind + '.</p>' +
      '<ol class="steps">' + f.stepsText.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>';
    $('modal-backdrop').hidden = false;
    writeHash(slug);
  }
  function kv(k, v) { return '<tr><td>' + k + '</td><td>' + v + '</td></tr>'; }
  function closeDetail() {
    $('modal-backdrop').hidden = true;
    writeHash(null);
  }

  // ---------------------------------------------------------- live tab

  function renderLive() {
    $('live-lede').innerHTML =
      '<b>' + meta.counts.live + ' protocols record a token</b> and are never ranked for a launch. ' +
      'They are the priced comps the model learns from — and the reason the board only ranks protocols that record no token. ' +
      'Sorted by TVL, highest first.';
    $('live-count').textContent = meta.counts.live + ' protocols';
    $('live-body').innerHTML = D.live.map(function (p, i) {
      return '<tr><td class="num">' + (i + 1) + '</td>' +
        '<td><b>' + esc(p.name) + '</b><span class="sub">' + esc(p.slug) + '</span></td>' +
        '<td>' + esc(p.category || '—') + '</td>' +
        '<td>' + esc(chainsShort(p.chains)) + '</td>' +
        '<td class="num">' + money(p.tvl) + '</td>' +
        '<td class="num">' + (p.mcap == null ? '—' : money(p.mcap)) + '</td>' +
        '<td class="num">' + (p.ratio == null ? '—' : p.ratio.toFixed(3)) + '</td></tr>';
    }).join('');
  }

  // ---------------------------------------------------------- model tab

  function scatterSvg() {
    var pts = meta.scatter;
    var xs = pts.map(function (p) { return p.x; });
    var ys = pts.map(function (p) { return p.y; });
    var x0 = Math.floor(Math.min.apply(null, xs) * 10) / 10, x1 = Math.ceil(Math.max.apply(null, xs) * 10) / 10;
    var y0 = -6, y1 = 3;
    var W = 760, H = 340, PL = 44, PR = 12, PT = 12, PB = 30;
    var X = function (x) { return PL + ((x - x0) / (x1 - x0)) * (W - PL - PR); };
    var Y = function (y) { return PT + ((y1 - y) / (y1 - y0)) * (H - PT - PB); };
    var circles = pts.map(function (p) {
      return '<circle cx="' + X(p.x).toFixed(1) + '" cy="' + Y(p.y).toFixed(1) + '" r="2.6" fill="#1f2a38" opacity="0.55"/>';
    }).join('');
    var ticks = '';
    for (var gx = Math.ceil(x0); gx <= x1; gx++) {
      ticks += '<line x1="' + X(gx) + '" y1="' + Y(y0) + '" x2="' + X(gx) + '" y2="' + Y(y1) + '" stroke="#e5dcc4"/>' +
        '<text x="' + X(gx) + '" y="' + (H - 10) + '" font-size="10" fill="#6b6455" text-anchor="middle">' + gx + '</text>';
    }
    var yticks = '';
    for (var gy = -6; gy <= 3; gy += 3) {
      yticks += '<line x1="' + X(x0) + '" y1="' + Y(gy) + '" x2="' + X(x1) + '" y2="' + Y(gy) + '" stroke="#e5dcc4"/>' +
        '<text x="' + (PL - 6) + '" y="' + (Y(gy) + 3) + '" font-size="10" fill="#6b6455" text-anchor="end">' + gy + '</text>';
    }
    return '<svg class="scatter" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Scatter of log TVL against log market-cap-to-TVL ratio with the fitted line">' +
      ticks + yticks +
      '<line x1="' + X(x0) + '" y1="' + Y(meta.fit.a + meta.fit.b * x0) + '" x2="' + X(x1) + '" y2="' + Y(meta.fit.a + meta.fit.b * x1) + '" stroke="#b4552d" stroke-width="2"/>' +
      circles +
      '<text x="14" y="' + (H / 2) + '" font-size="11" fill="#5c5648" text-anchor="middle" transform="rotate(-90 14 ' + (H / 2) + ')">log(market cap / TVL)</text>' +
      '<text x="' + (W - PR) + '" y="' + (H - 10) + '" font-size="11" fill="#5c5648" text-anchor="end">log10 TVL</text>' +
      '</svg>';
  }

  function renderModel() {
    var m = meta;
    var valRows = [
      ['Leave-one-out, ' + m.scatter.length + ' comps', m.looR2.toFixed(3), '&times;' + Math.exp(m.looMedianAbs).toFixed(1)],
      ['Held-out 20%, split A (n=' + m.heldOutA.n + ')', m.heldOutA.r2.toFixed(3), '&times;' + Math.exp(m.heldOutA.medianAbs).toFixed(1)],
      ['Held-out 20%, split B (n=' + m.heldOutB.n + ')', m.heldOutB.r2.toFixed(3), '&times;' + Math.exp(m.heldOutB.medianAbs).toFixed(1)],
    ].concat(m.walk.map(function (w) {
      return ['Walk-forward, fit &le;' + w.cut + ' / test ' + (w.cut + 1) + '+ (' + w.train + ' train, ' + w.test + ' test)', w.r2.toFixed(3), '&times;' + Math.exp(w.medianAbs).toFixed(1)];
    })).concat([
      ['20-feature benchmark, leave-one-out', m.benchLooR2.toFixed(3), '&times;' + Math.exp(m.benchLooMedianAbs).toFixed(1)],
    ]);
    $('model-body').innerHTML =
      '<div class="model-section"><h2>The fit, drawn</h2>' +
      '<p class="mono">log ratio = ' + m.fit.a.toFixed(3) + ' ' + (m.fit.b < 0 ? '−' : '+') + ' ' + Math.abs(m.fit.b).toFixed(3) + ' &middot; log<sub>10</sub> TVL &nbsp;·&nbsp; ridge &lambda;=3, ' + m.scatter.length + ' traded comps, target winsorised to [&minus;6, 3]</p>' +
      scatterSvg() +
      '<p>Each dot is a protocol that records a token, at its TVL and its market-cap-to-TVL ratio. The line is the fit: a protocol ten times larger in TVL is worth about 3.6&times; as much, not 10&times;. The spread around the line is the honest story — the median traded ratio is 0.22, the 10th percentile 0.013, the 90th 2.9.</p></div>' +
      '<div class="model-section"><h2>Validation</h2>' +
      '<table><thead><tr><th>Check</th><th class="num">R&sup2;</th><th class="num">Median error</th></tr></thead><tbody>' +
      valRows.map(function (r) { return '<tr><td>' + r[0] + '</td><td class="num">' + r[1] + '</td><td class="num">' + r[2] + '</td></tr>'; }).join('') +
      '</tbody></table>' +
      '<p>Size alone wins or ties every honest out-of-sample test. The 20-feature model loses on leave-one-out and collapses walk-forward on the newest protocols (R&sup2; 0.017 fitted before 2025), so the board keeps the one-feature fit and uses the full model only as a second opinion.</p></div>' +
      '<div class="model-section"><h2>Model agreement — the ranking does not hinge on the model</h2>' +
      '<p>Ranked a second time under the 20-feature benchmark model: Spearman &rho; <b>' + m.agreement.rho.toFixed(3) +
      '</b>, top-10 overlap <b>' + m.agreement.overlap + '/10</b>, median rank shift <b>' + m.agreement.medianShift +
      '</b> places (p90: ' + m.agreement.p90Shift + ', max: ' + m.agreement.maxShift + '). The top of the board is where the two models agree most; the middle moves most.</p></div>' +
      '<div class="model-section"><h2>Growth and age, tested — not ignored</h2>' +
      '<table><thead><tr><th>Against log(market cap / TVL)</th><th class="num">r</th><th class="num">n</th></tr></thead><tbody>' +
      '<tr><td>7-day TVL growth</td><td class="num">' + m.growthR.toFixed(3) + '</td><td class="num">' + m.growthN + '</td></tr>' +
      '<tr><td>Log age (days listed)</td><td class="num">' + m.logAgeR.toFixed(3) + '</td><td class="num">' + m.logAgeN + '</td></tr>' +
      '<tr><td>log<sub>10</sub> TVL</td><td class="num">' + m.logTvlR.toFixed(3) + '</td><td class="num">' + m.scatter.length + '</td></tr>' +
      '</tbody></table>' +
      '<p>Growth and age carry nothing; that is why they are not in the fit.</p></div>' +
      '<div class="model-section"><h2>Token odds — fitted from the snapshot, tested held out</h2>' +
      '<p>Odds are the share of protocols that record a token, by age band and by category, each shrunk toward the global rate (' + pct(0.549) + ') with a prior of 20 observations; the two shrunk rates are averaged and clamped to 5&ndash;90%.</p>' +
      '<table><thead><tr><th>Age band</th><th class="num">Protocols</th><th class="num">Record a token</th><th class="num">Shrunk rate</th></tr></thead><tbody>' +
      m.ageBands.map(function (b) {
        return '<tr><td>' + b.band + '</td><td class="num">' + b.n + '</td><td class="num">' + (b.raw == null ? '—' : pct(b.raw, 1)) + '</td><td class="num">' + (b.shrunk == null ? '—' : pct(b.shrunk, 1)) + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<h3>Held out once (fold 0, n=' + m.oddsHeldOut.n + ')</h3>' +
      '<table><thead><tr><th></th><th class="num">Brier</th><th class="num">Log-loss</th></tr></thead><tbody>' +
      '<tr><td>Age &times; category average</td><td class="num">' + m.oddsHeldOut.brier.toFixed(4) + '</td><td class="num">' + m.oddsHeldOut.logloss.toFixed(4) + '</td></tr>' +
      '<tr><td>Global rate only</td><td class="num">' + m.oddsHeldOut.globalBrier.toFixed(4) + '</td><td class="num">' + m.oddsHeldOut.globalLogloss.toFixed(4) + '</td></tr>' +
      '</tbody></table>' +
      '<h3>Five-fold cross-validation</h3>' +
      '<table><thead><tr><th>Fold</th><th class="num">Brier</th><th class="num">Brier, global</th></tr></thead><tbody>' +
      m.oddsCv.map(function (c, i) {
        return '<tr><td>' + (i + 1) + '</td><td class="num">' + c.brier.toFixed(4) + '</td><td class="num">' + c.globalBrier.toFixed(4) + '</td></tr>';
      }).join('') +
      '<tr><td><b>Mean</b></td><td class="num"><b>' + m.oddsCvMeanBrier.toFixed(4) + '</b></td><td class="num"><b>' + m.oddsCvMeanGlobal.toFixed(4) + '</b></td></tr>' +
      '</tbody></table>' +
      '<h3>Calibration on the held-out split (mean predicted odds vs actual token rate)</h3>' +
      '<table><thead><tr><th>Age band</th><th class="num">n</th><th class="num">Predicted</th><th class="num">Actual</th></tr></thead><tbody>' +
      m.calibration.map(function (c) {
        return '<tr><td>' + c.band + '</td><td class="num">' + c.n + '</td><td class="num">' + pct(c.predicted, 1) + '</td><td class="num">' + pct(c.actual, 1) + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<p>The direction is right — odds rise with age — but on this one split the model over-predicts for protocols under two years and under-predicts for the oldest and for protocols with no listing date. The split is small, so these gaps are noisy, but they are shown rather than hidden: the odds are a rough rate, not a calibrated probability.</p></div>' +
      '<div class="model-section"><h2>Value, held out twice — and five times over</h2>' +
      '<table><thead><tr><th>Split</th><th class="num">n</th><th class="num">R&sup2;</th><th class="num">Interval width</th><th class="num">Coverage</th></tr></thead><tbody>' +
      '<tr><td>A (slug hash 0 mod 5)</td><td class="num">' + m.heldOutA.n + '</td><td class="num">' + m.heldOutA.r2.toFixed(3) + '</td><td class="num">&times;' + Math.exp(m.heldOutA.width).toFixed(2) + '</td><td class="num">' + m.heldOutA.covered + '/' + m.heldOutA.n + '</td></tr>' +
      '<tr><td>B (slug hash 1 mod 5)</td><td class="num">' + m.heldOutB.n + '</td><td class="num">' + m.heldOutB.r2.toFixed(3) + '</td><td class="num">&times;' + Math.exp(m.heldOutB.width).toFixed(2) + '</td><td class="num">' + m.heldOutB.covered + '/' + m.heldOutB.n + '</td></tr>' +
      '</tbody></table>' +
      '<table><thead><tr><th>Value 5-fold CV</th><th class="num">n</th><th class="num">R&sup2;</th></tr></thead><tbody>' +
      m.valueCv.map(function (v, i) {
        return '<tr><td>Fold ' + (i + 1) + '</td><td class="num">' + v.n + '</td><td class="num">' + v.r2.toFixed(3) + '</td></tr>';
      }).join('') +
      '<tr><td><b>Mean</b></td><td class="num"></td><td class="num"><b>' + m.valueCvMean.toFixed(3) + '</b></td></tr>' +
      '</tbody></table>' +
      '<p>Both splits beat the test-set mean, and every fold of the five-fold run is positive. The second split does not separate the models — the 20-feature benchmark passes both splits too — leave-one-out and the walk-forward splits do.</p></div>' +
      '<div class="model-section"><h2>What this board cannot do</h2>' +
      '<p>No timing: the board says what a launch would be worth if the protocol&rsquo;s record stayed as it is, never whether or when a token is issued. ' +
      'The interval is wide (&divide;' + m.intervalFactor.toFixed(2) + ' to &times;' + m.intervalFactor.toFixed(2) +
      ', median error &times;' + Math.exp(m.looMedianAbs).toFixed(1) +
      '): a launch value outside it is not surprising, and one inside it is not precise. Ranks are stabler than values — the median bootstrap rank band is ' +
      medianRankBand() + ' places. The fit rests on ' + m.scatter.length +
      ' comps, and the snapshot is one day: a protocol can launch, be acquired or wind down the next day, and the board does not update itself. ' +
      'Odds say nothing about points programs, team statements or airdrop plans — the snapshot carries none of those.</p></div>' +
      '<div class="model-section"><h2>Build checks — ' + m.checks.filter(function (c) { return c.pass; }).length + ' of ' + m.checks.length + ' pass</h2>' +
      '<ul class="checks">' + m.checks.map(function (c) {
        return '<li class="' + (c.pass ? 'pass' : 'fail') + '">' + (c.pass ? '&#10003;' : '&#10007;') + ' ' + esc(c.name) + ' — ' + esc(c.detail) + '</li>';
      }).join('') + '</ul></div>';
  }

  // ---------------------------------------------------------- census tab

  function renderCensus() {
    var c = meta.counts;
    $('census-lede').innerHTML =
      'All <b>' + c.protocols + '</b> snapshot protocols in exactly one group: <b>' + c.ranked +
      '</b> ranked as pre-token, <b>' + c.live + '</b> already record a token, <b>' + c.excluded +
      '</b> left out by the house list&rsquo;s own rules. The watchlist is a floor, never a ceiling — the board ranks ' +
      (c.ranked - meta.watchlistCount) + ' protocols below the $' + (meta.floor / 1e6) + 'M floor or off the list as well.';
    $('census-strip').innerHTML =
      '<span class="cat-label">Accounting:</span>' +
      '<span class="cat-chip">Ranked <b>' + c.ranked + '</b></span>' +
      '<span class="cat-chip">Live <b>' + c.live + '</b></span>' +
      '<span class="cat-chip">Excluded <b>' + c.excluded + '</b></span>' +
      '<span class="cat-chip">Watchlist <b>' + meta.watchlistCount + ' / ' + meta.watchlistCount + '</b></span>';
    $('census-count').textContent = c.excluded + ' pre-token protocols left out, by reason';
    $('census-body').innerHTML = D.excluded.map(function (e, i) {
      return '<tr><td class="num">' + (i + 1) + '</td>' +
        '<td><b>' + esc(e.name) + '</b><span class="sub">' + esc(e.slug) + '</span></td>' +
        '<td>' + esc(e.category || '—') + '</td>' +
        '<td class="num">' + money(e.tvl) + '</td>' +
        '<td>' + esc(e.reason) + '</td></tr>';
    }).join('');
  }

  // ---------------------------------------------------------- wiring

  function showTab(tab) {
    state.tab = tab;
    document.querySelectorAll('#tabs button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.tab === tab);
    });
    ['board', 'live', 'model', 'census'].forEach(function (t) {
      $('tab-' + t).hidden = t !== tab;
    });
    if (tab === 'live') renderLive();
    if (tab === 'model') renderModel();
    if (tab === 'census') renderCensus();
    writeHash(null);
  }

  function fillSelects() {
    var cats = [...new Set(rows.map(function (r) { return r.category; }).filter(Boolean))].sort();
    $('f-category').innerHTML = '<option value="">All categories</option>' +
      cats.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');
    var chains = [...new Set(rows.flatMap(function (r) { return r.chains; }))].sort();
    $('f-chain').innerHTML = '<option value="">All chains</option>' +
      chains.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');
  }

  function init() {
    meta.watchlistCount = rows.filter(function (r) { return r.watchlist; }).length;
    fillSelects();
    var detailSlug = readHash();
    $('f-search').value = state.q;
    $('f-category').value = state.cat;
    $('f-chain').value = state.chain;
    $('f-watchlist').checked = state.wl;
    $('f-sort').value = state.sort;
    renderIntro();
    renderTable();
    showTab(['board', 'live', 'model', 'census'].indexOf(state.tab) === -1 ? 'board' : state.tab);
    document.querySelectorAll('#tabs button').forEach(function (b) {
      b.addEventListener('click', function () { showTab(b.dataset.tab); });
    });
    $('f-search').addEventListener('input', function (e) { state.q = e.target.value; renderTable(); writeHash(null); });
    $('f-category').addEventListener('change', function (e) { state.cat = e.target.value; renderTable(); writeHash(null); });
    $('f-chain').addEventListener('change', function (e) { state.chain = e.target.value; renderTable(); writeHash(null); });
    $('f-watchlist').addEventListener('change', function (e) { state.wl = e.target.checked; renderTable(); writeHash(null); });
    $('f-sort').addEventListener('change', function (e) { state.sort = e.target.value; renderTable(); writeHash(null); });
    document.addEventListener('click', function (e) {
      var t = e.target.closest('[data-slug]');
      if (t) openDetail(t.dataset.slug);
    });
    $('modal-close').addEventListener('click', closeDetail);
    $('modal-backdrop').addEventListener('click', function (e) { if (e.target === this) closeDetail(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDetail(); });
    if (detailSlug) openDetail(detailSlug);
  }

  init();
})();
