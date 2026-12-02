// Token Launch Radar dashboard, radar-5. Reads window.RADAR (written by
// main.ts) and renders the board, the shortlist, the live-token view, the
// model panel and the per-protocol detail. No network.
const D = window.RADAR;
const $ = (id) => document.getElementById(id);
const money = (v) => {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  const sign = v < 0 ? '−' : '';
  if (a >= 1e9) return sign + '$' + (a / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return sign + '$' + (a / 1e6).toFixed(1) + 'M';
  if (a >= 1e3) return sign + '$' + (a / 1e3).toFixed(1) + 'K';
  return sign + '$' + Math.round(a);
};
const pct = (v) => (v === null || v === undefined ? '—' : (v > 0 ? '+' : '') + v.toFixed(1) + '%');
const age = (d) => (d === null || d === undefined ? '—' : d >= 365 ? (d / 365).toFixed(1) + 'y' : d + 'd');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- header facts and lede
$('facts').textContent =
  `Snapshot 14 November 2026 · ${D.meta.protocols_total} protocols · ` +
  `${D.meta.rankable_total} pre-token protocols ranked · ${D.meta.watchlist_ranked} of ` +
  `${D.meta.watchlist_total} watchlist protocols · model fitted on ${D.meta.comps_used} traded comps · ` +
  `all ${D.meta.protocols_total} protocols accounted for in the Census tab · board version ${D.model_version}`;
const m = D.model;
const topRow = D.rows[0];
$('lede').innerHTML =
  `The board ranks every rankable pre-token protocol by <b>expected value</b> — token odds × fitted launch value. ` +
  `Top of the board: <b>${esc(topRow.name)}</b> at ${money(topRow.implied_value_usd)} expected value ` +
  `(${money(topRow.fitted_fdv_usd)} fitted launch value × ${(topRow.token_odds * 100).toFixed(0)}% token odds). ` +
  `The fit explains little of the FDV/TVL spread (leave-one-out R² ${m.loo.r2.toFixed(2)}, median error ×${Math.exp(m.loo.median_abs_log_error).toFixed(1)}), ` +
  `so every value below carries that uncertainty — the limits panel under the shortlist states what the board cannot do. ` +
  `The ranks themselves are stable: over 200 bootstrap refits the median rank band is ${m.bootstrap.median_band_width} places wide.`;

// ---------- shortlist: the top 10 as decision cards, interval bar included
const iv = m.interval;
const top10 = D.rows.slice(0, 10);
const loAll = Math.min(...top10.map((r) => Math.log(r.fitted_fdv_usd / iv.factor)));
const hiAll = Math.max(...top10.map((r) => Math.log(r.fitted_fdv_usd * iv.factor)));
const posOf = (logV) => ((logV - loAll) / (hiAll - loAll)) * 100;
$('shortsub').textContent =
  `Each card is one protocol to farm next: its expected value, the odds behind it, and what farming costs in money and hours. ` +
  `The bar is the honest range — the fitted value's p10–p90 prediction interval (÷${iv.factor} to ×${iv.factor}) on a log scale, with the fitted value marked. ` +
  `Click a card for the full plan.`;
$('shortlist').innerHTML = top10.map((r) => {
  const lo = Math.log(r.fitted_fdv_usd / iv.factor);
  const hi = Math.log(r.fitted_fdv_usd * iv.factor);
  const at = Math.log(r.fitted_fdv_usd);
  return `<article class="card" data-slug="${esc(r.slug)}" tabindex="0">
    <div class="rank">#<b>${r.rank}</b> · rank ${r.bootstrap_rank_p10 === r.bootstrap_rank_p90 ? r.bootstrap_rank_p10 : r.bootstrap_rank_p10 + '–' + r.bootstrap_rank_p90} over 200 refits</div>
    <h3>${r.is_watchlist ? '<span class="star">★</span> ' : ''}${esc(r.name)}</h3>
    <div class="slug">${esc(r.slug)} · ${esc(r.category ?? '—')}</div>
    <div class="ev">${money(r.implied_value_usd)} <small>expected value</small></div>
    <div class="meta">${money(r.fitted_fdv_usd)} fitted × ${(r.token_odds * 100).toFixed(0)}% odds · TVL ${money(r.tvl_usd)}</div>
    <div class="bar" title="p10–p90 prediction interval ${money(r.fitted_fdv_usd / iv.factor)} – ${money(r.fitted_fdv_usd * iv.factor)}"><i style="left:${posOf(lo).toFixed(1)}%;width:${(posOf(hi) - posOf(lo)).toFixed(1)}%"></i><b style="left:${posOf(at).toFixed(1)}%"></b></div>
    <div class="barlab">value range ${money(r.fitted_fdv_usd / iv.factor)} – ${money(r.fitted_fdv_usd * iv.factor)}</div>
    <div class="farm">Farm: <b>${money(r.farm.total_cost_usd)}</b> · ${r.farm.hold_days} days · ${r.farm.active_hours}h active · <b>${money(r.farm.ev_per_hour_usd)}/h</b></div>
  </article>`;
}).join('');
document.querySelectorAll('#shortlist .card').forEach((el) => {
  el.addEventListener('click', () => openDetail(el.dataset.slug));
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter') openDetail(el.dataset.slug); });
});

// ---------- hero: the #1 pick's full case, unmissable
const heroLo = Math.log(topRow.fitted_fdv_usd / iv.factor);
const heroHi = Math.log(topRow.fitted_fdv_usd * iv.factor);
const heroAt = Math.log(topRow.fitted_fdv_usd);
const heroLowEv = (topRow.fitted_fdv_usd / iv.factor) * topRow.token_odds;
const heroLowMargin = heroLowEv / topRow.farm.total_cost_usd;
$('hero').innerHTML =
  `<div class="pick"><div class="kicker">#1 PICK — FARM THIS FIRST</div><h3>${topRow.is_watchlist ? '<span class="star">★</span> ' : ''}${esc(topRow.name)}</h3>` +
  `<div class="sub2">${esc(topRow.slug)} · ${esc(topRow.category ?? '—')} · TVL ${money(topRow.tvl_usd)} · 7d ${pct(topRow.change_7d)} · age ${age(topRow.age_days)}</div>` +
  `<div class="why">Why this one: rank ${topRow.bootstrap_rank_p10 === topRow.bootstrap_rank_p90 ? topRow.bootstrap_rank_p10 + ' in every one of 200 refits' : topRow.bootstrap_rank_p10 + '–' + topRow.bootstrap_rank_p90 + ' over 200 refits'}; ` +
  `#${topRow.full_model_rank} under the 20-feature model — the leader under both models.</div></div>` +
  `<div class="nums"><div class="ev">${money(topRow.implied_value_usd)} <small>expected value</small></div>` +
  `<div class="meta">${money(topRow.fitted_fdv_usd)} fitted × ${(topRow.token_odds * 100).toFixed(0)}% odds · ${money(topRow.farm.net_ev_usd)} net</div>` +
  `<div class="bar" title="p10–p90 prediction interval ${money(topRow.fitted_fdv_usd / iv.factor)} – ${money(topRow.fitted_fdv_usd * iv.factor)}"><i style="left:${posOf(heroLo).toFixed(1)}%;width:${(posOf(heroHi) - posOf(heroLo)).toFixed(1)}%"></i><b style="left:${posOf(heroAt).toFixed(1)}%"></b></div>` +
  `<div class="barlab">value range ${money(topRow.fitted_fdv_usd / iv.factor)} – ${money(topRow.fitted_fdv_usd * iv.factor)} (fitted ${money(topRow.fitted_fdv_usd)})</div></div>` +
  `<div class="farmbox">Farm: <b>${money(topRow.farm.total_cost_usd)}</b> · ${topRow.farm.hold_days} days · ${topRow.farm.active_hours}h active<br>` +
  `<b>${money(topRow.farm.ev_per_hour_usd)}/h</b> expected value per hour<br>` +
  `Low-end check: ${heroLowMargin >= 100 ? Math.round(heroLowMargin).toLocaleString('en-US') + '×' : heroLowMargin.toFixed(1) + '×'} at the bottom of the interval<br>` +
  `<span style="color:#5a6478">Break-even launch value ${money(topRow.farm.break_even_fdv_usd)}</span></div>`;
$('hero').addEventListener('click', () => openDetail(topRow.slug));

// ---------- limits: what this board cannot do, stated on the board itself
$('limits').innerHTML =
  `<b class="lab">What this board cannot do</b><ul>` +
  `<li><b>No timing.</b> The board predicts launch <i>value</i>, not <i>when</i> — token odds are a rate, not a date.</li>` +
  `<li><b>Wide value range.</b> Fitted values carry a p10–p90 interval of ÷${iv.factor} to ×${iv.factor}; the median traded token sits ×${Math.exp(m.loo.median_abs_log_error).toFixed(1)} from its fitted value.</li>` +
  `<li><b>Ranks are stabler than values.</b> Median bootstrap rank band ${m.bootstrap.median_band_width} places — but the middle of the board moves ${m.agreement.median_abs_rank_shift} places between the two models.</li>` +
  `<li><b>Small evidence.</b> The fit rests on ${m.comps_used} traded comps; each held-out split tests ${m.held_out.n_test} of them (R² ${m.held_out.r2.toFixed(2)} / ${m.held_out_2.r2.toFixed(2)}).</li>` +
  `<li><b>One day.</b> Snapshot 14 November 2026 — a protocol can launch, be acquired or wind down the next day, and the board does not update.</li>` +
  `</ul>`;

// ---------- where the value sits: expected value by category
const cats6 = D.meta.category_ev.slice(0, 6);
const topShare = cats6[0].share;
$('catstrip').innerHTML = cats6.map((c) => `<div class="cat"><b>${esc(c.category)}</b><span>${money(c.ev_usd)} expected value · ${c.n_ranked} ranked · ${(c.share * 100).toFixed(0)}% of the board</span><div class="track"><i style="width:${(c.share / topShare * 100).toFixed(0)}%"></i></div></div>`).join('') +
  `<div class="cat"><b>${D.meta.category_ev.length - 6} more categories</b><span>${money(D.meta.category_ev.slice(6).reduce((a, c) => a + c.ev_usd, 0))} expected value between them</span><div class="track"><i style="width:8%"></i></div></div>`;

// ---------- KPI strip: the headline numbers, on the board tab
const oh = D.odds_model.held_out;
$('kpi').innerHTML = [
  [`${D.meta.protocols_total}`, 'protocols scanned'],
  [`${D.meta.rankable_total}`, `ranked · ${D.meta.watchlist_ranked}/${D.meta.watchlist_total} watchlist`],
  [`${m.held_out.r2.toFixed(2)} / ${m.held_out_2.r2.toFixed(2)}`, `value-model R² on two independent held-out splits (n=${m.held_out.n_test} comps each)`],
  [m.time_splits.map((t) => t.r2.toFixed(2)).join(' / '), 'walk-forward R² (2023+ / 2024+ / 2025+)'],
  [`${oh.brier.toFixed(3)} vs ${oh.brier_global.toFixed(3)}`, `token odds, held-out Brier vs global rate (n=${oh.n_test})`],
  [`${Math.round(iv.held_out.coverage * iv.held_out.n_test)}/${iv.held_out.n_test} + ${Math.round(iv.held_out_2.coverage * iv.held_out_2.n_test)}/${iv.held_out_2.n_test}`, `held-out tokens inside the p10–p90 value interval, two splits (×${iv.factor})`],
  [`≥${Math.round(D.meta.min_pred_interval_margin).toLocaleString('en-US')}×`, 'lowest low-end EV ÷ farm cost — FARM on every row'],
].map(([b, s]) => `<div><b>${b}</b><span>${esc(s)}</span></div>`).join('');

// ---------- integrity strip: the ten build-time checks, each able to fail the build
$('integrity').innerHTML =
  `<b>Integrity — ${D.checks.filter((c) => c.passed).length} of ${D.checks.length} build checks passed. Any failed check stops the build:</b><ul>` +
  D.checks.map((c) => `<li class="${c.passed ? '' : 'fail'}">${c.passed ? '✓' : '✗'} <b>${esc(c.label)}</b> — ${esc(c.detail)}</li>`).join('') +
  `</ul>`;

// ---------- filter controls
const cats = [...new Set(D.rows.map((r) => r.category).filter(Boolean))].sort();
const chains = [...new Set(D.rows.flatMap((r) => r.chains))].sort();
for (const c of cats) $('category').append(new Option(c, c));
for (const c of chains) $('chain').append(new Option(c, c));

function state() {
  return {
    q: $('q').value.trim().toLowerCase(),
    cat: $('category').value,
    chain: $('chain').value,
    wl: $('watchlist').checked,
    sort: $('sort').value,
  };
}
function filteredRows() {
  const s = state();
  let rows = D.rows.filter((r) =>
    (!s.q || r.name.toLowerCase().includes(s.q) || r.slug.includes(s.q)) &&
    (!s.cat || r.category === s.cat) &&
    (!s.chain || r.chains.includes(s.chain)) &&
    (!s.wl || r.is_watchlist));
  const key = {
    rank: (a, b) => a.rank - b.rank,
    fitted: (a, b) => b.fitted_fdv_usd - a.fitted_fdv_usd,
    odds: (a, b) => b.token_odds - a.token_odds,
    tvl: (a, b) => b.tvl_usd - a.tvl_usd,
    netev: (a, b) => b.farm.net_ev_usd - a.farm.net_ev_usd,
    perhour: (a, b) => b.farm.ev_per_hour_usd - a.farm.ev_per_hour_usd,
  }[s.sort];
  return rows.sort(key);
}
function renderBoard() {
  const rows = filteredRows();
  $('count').textContent = `${rows.length} of ${D.rows.length} protocols shown`;
  $('rows').innerHTML = rows.map((r) => `<tr>
    <td class="num">${r.rank}</td>
    <td class="num">${r.bootstrap_rank_p10 === r.bootstrap_rank_p90 ? r.bootstrap_rank_p10 : r.bootstrap_rank_p10 + '–' + r.bootstrap_rank_p90}</td>
    <td>${r.is_watchlist ? '<span class="star">★</span> ' : ''}${esc(r.name)}<br><span style="color:#5a6478">${esc(r.slug)}</span></td>
    <td>${esc(r.category ?? '—')}</td>
    <td>${esc(r.chains.slice(0, 2).join(', '))}${r.chains.length > 2 ? ' +' + (r.chains.length - 2) : ''}</td>
    <td class="num">${money(r.tvl_usd)}</td>
    <td class="num ${r.change_7d > 0 ? 'pos' : r.change_7d < 0 ? 'neg' : ''}">${pct(r.change_7d)}</td>
    <td class="num">${age(r.age_days)}</td>
    <td class="num">${money(r.fitted_fdv_usd)}</td>
    <td class="num">${(r.token_odds * 100).toFixed(0)}%</td>
    <td class="num"><b>${money(r.implied_value_usd)}</b></td>
    <td class="num">${money(r.farm.total_cost_usd)}</td>
    <td class="num ${r.farm.net_ev_usd >= 0 ? 'pos' : 'neg'}">${money(r.farm.net_ev_usd)}</td>
    <td class="num ${r.farm.ev_per_hour_usd >= 0 ? 'pos' : 'neg'}">${money(r.farm.ev_per_hour_usd)}</td>
    <td><button class="detail" data-slug="${esc(r.slug)}">Detail</button></td>
  </tr>`).join('');
}
document.querySelectorAll('#rows').forEach((el) => el.addEventListener('click', (e) => {
  const b = e.target.closest('button.detail');
  if (b) openDetail(b.dataset.slug);
}));

// ---------- live view
$('liveRows').innerHTML = D.live.map((r, i) => `<tr>
  <td class="num">${i + 1}</td>
  <td>${esc(r.name)}<br><span style="color:#5a6478">${esc(r.slug)}</span></td>
  <td>${esc(r.category ?? '—')}</td>
  <td class="num">${money(r.tvl_usd)}</td>
  <td class="num">${money(r.mcap_usd)}</td>
  <td class="num">${r.fdv_tvl_ratio.toFixed(3)}</td>
  <td class="num">${age(r.age_days)}</td>
</tr>`).join('');

// ---------- census view
const REASON_LABEL = {
  live_token: 'Already has a token (live, shown on the Live tab)',
  excluded_category: 'Category the watchlist excludes (Bridge, Liquid Staking, CEX, …)',
  versioned_name: 'Versioned name (e.g. “V2”) — likely a redeploy, not a new launch',
  wrapped_or_staked_name: 'Wrapped or staked product name',
  exchange_name: 'Named after an exchange',
};
const census = D.meta.census;
$('censusLede').textContent =
  `${D.meta.protocols_total} protocols in the snapshot: ${census.ranked} ranked on the board, ` +
  `${census.live_token} already live with a token, and ${D.unranked.length - census.live_token} pre-token ` +
  `protocols excluded by the watchlist's own rule. Nothing is silently dropped — every protocol is listed below with its reason.`;
const preTokenExcluded = D.unranked.filter((u) => u.reason !== 'live_token');
$('census').innerHTML = `
<table><thead><tr><th>Fate</th><th>Count</th></tr></thead><tbody>
<tr><td>Ranked on the board</td><td class="num">${census.ranked}</td></tr>
<tr><td>Already has a token (live)</td><td class="num">${census.live_token}</td></tr>
<tr><td>Excluded category</td><td class="num">${census.excluded_category ?? 0}</td></tr>
<tr><td>Versioned name</td><td class="num">${census.versioned_name ?? 0}</td></tr>
<tr><td>Wrapped or staked name</td><td class="num">${census.wrapped_or_staked_name ?? 0}</td></tr>
<tr><td>Named after an exchange</td><td class="num">${census.exchange_name ?? 0}</td></tr>
<tr><td><b>Total</b></td><td class="num"><b>${D.meta.protocols_total}</b></td></tr>
</tbody></table>
<h3>Pre-token protocols excluded, with reasons (${preTokenExcluded.length})</h3>
<div class="tablewrap"><table><thead><tr><th>Protocol</th><th>Category</th><th>TVL</th><th>Reason</th></tr></thead><tbody>
${preTokenExcluded.map((u) => `<tr>
  <td>${esc(u.name)}<br><span style="color:#5a6478">${esc(u.slug)}</span></td>
  <td>${esc(u.category ?? '—')}</td>
  <td class="num">${money(u.tvl_usd)}</td>
  <td>${esc(REASON_LABEL[u.reason] ?? u.reason)}</td>
</tr>`).join('')}
</tbody></table></div>
<p class="note">The ${census.live_token} live-token protocols are listed on the Live tab (top 100 by market cap). Excluded pre-token protocols are not ranked because the watchlist's own rule excludes them — a launch from one of them would still be a launch, but the board only ranks what the watchlist would consider.</p>`;

// ---------- model panel
function coefTable() {
  const rows = m.feature_names.map((n) => {
    const v = m.coefficients[n];
    return `<tr><td>${esc(n)}</td><td class="num">${v.toFixed(3)}</td></tr>`;
  }).join('');
  return `<table><thead><tr><th>Feature</th><th>Coefficient</th></tr></thead><tbody>${rows}</tbody></table>`;
}
function timeSplitRows() {
  return m.time_splits.map((t) => `<tr><td>Walk-forward: ${esc(t.label)} (train ${t.n_train}, test ${t.n_test})</td><td class="num">${t.r2.toFixed(3)}</td><td class="num">${t.median_abs_log_error.toFixed(3)} (×${Math.exp(t.median_abs_log_error).toFixed(2)})</td></tr>`).join('');
}
function benchTimeSplitRows() {
  return m.benchmark_full.time_splits.map((t) => `<tr><td>Walk-forward, 20-feature model: ${esc(t.label)}</td><td class="num">${t.r2.toFixed(3)}</td><td class="num">${t.median_abs_log_error.toFixed(3)} (×${Math.exp(t.median_abs_log_error).toFixed(2)})</td></tr>`).join('');
}
const cv = D.odds_model.cross_validation;
$('model').innerHTML = `
<p>The launch value is fitted, not assumed. The target is <b>log(market cap / TVL)</b> over the
${m.comps_used} traded-token protocols in the snapshot with a positive market cap and TVL (of
${m.comps_total} protocols that record a token at all; ${m.comps_total - m.comps_used - m.comps_dedup_dropped.length} record a market cap of zero or less and are excluded by the positivity test, and one ticker was listed twice — beefy and bifi both
record BIFI — so the smaller row, ${esc(m.comps_dedup_dropped.join(', ') || 'none')}, is dropped and the larger is kept).
The target is winsorised to [${m.target_winsor.join(', ')}] so one legacy protocol with a tiny TVL and a huge
market cap cannot drag the fit. The model is a ridge regression (λ = ${m.lambda}) on <b>log TVL alone</b>.
Fitted launch value = TVL × exp(predicted log ratio), then expected value = token odds × fitted launch value.</p>
<h3>Fitted coefficients</h3>${coefTable()}
<p>The size term is the whole model: the coefficient on log<sub>10</sub> TVL is ${m.coefficients.log10_tvl.toFixed(2)},
so market cap grows roughly with TVL<sup>${(1 + m.coefficients.log10_tvl / Math.LN10).toFixed(2)}</sup> — a
protocol ten times larger in TVL is worth only about ${Math.pow(10, 1 + m.coefficients.log10_tvl / Math.LN10).toFixed(1)}× as much, not 10×.</p>
<h3>Validation</h3>
<table><thead><tr><th>Check</th><th>R²</th><th>Median absolute log error</th></tr></thead><tbody>
<tr><td>Leave-one-out, ${m.comps_used} comps</td><td class="num">${m.loo.r2.toFixed(3)}</td><td class="num">${m.loo.median_abs_log_error.toFixed(3)} (×${Math.exp(m.loo.median_abs_log_error).toFixed(2)})</td></tr>
<tr><td>Held-out split A — 20% (${m.held_out.n_test} comps, slug hash 0 mod 5)</td><td class="num">${m.held_out.r2.toFixed(3)}</td><td class="num">${m.held_out.median_abs_log_error.toFixed(3)} (×${Math.exp(m.held_out.median_abs_log_error).toFixed(2)})</td></tr>
<tr><td>Held-out split B — a second, independent 20% (${m.held_out_2.n_test} comps, slug hash 1 mod 5; no comp appears in both splits)</td><td class="num">${m.held_out_2.r2.toFixed(3)}</td><td class="num">${m.held_out_2.median_abs_log_error.toFixed(3)} (×${Math.exp(m.held_out_2.median_abs_log_error).toFixed(2)})</td></tr>
${timeSplitRows()}
<tr><td>20-feature benchmark, leave-one-out (age, growth, chains, categories)</td><td class="num">${m.benchmark_full.loo.r2.toFixed(3)}</td><td class="num">${m.benchmark_full.loo.median_abs_log_error.toFixed(3)} (×${Math.exp(m.benchmark_full.loo.median_abs_log_error).toFixed(2)})</td></tr>
<tr><td>20-feature benchmark, held-out split A</td><td class="num">${m.benchmark_full.held_out.r2.toFixed(3)}</td><td class="num">${m.benchmark_full.held_out.median_abs_log_error.toFixed(3)} (×${Math.exp(m.benchmark_full.held_out.median_abs_log_error).toFixed(2)})</td></tr>
<tr><td>20-feature benchmark, held-out split B</td><td class="num">${m.benchmark_full.held_out_2.r2.toFixed(3)}</td><td class="num">${m.benchmark_full.held_out_2.median_abs_log_error.toFixed(3)} (×${Math.exp(m.benchmark_full.held_out_2.median_abs_log_error).toFixed(2)})</td></tr>
${benchTimeSplitRows()}
</tbody></table>
<h3>Value model, held out twice — and five times over</h3>
<p>One held-out split is a single draw: on n=22 it can flatter the fit or punish it by luck alone. So the
value model is tested on a second, independent 20% that shares no comp with the first — split A scores
R² ${m.held_out.r2.toFixed(3)}, split B scores R² ${m.held_out_2.r2.toFixed(3)}, and both beat the
test-set mean. The 20-feature benchmark passes both splits too (${m.benchmark_full.held_out.r2.toFixed(3)} /
${m.benchmark_full.held_out_2.r2.toFixed(3)}), so the second split does not separate the two models — the
walk-forward splits and leave-one-out do that. And the same test is run five times over, every comp as a
test case exactly once:</p>
<table><thead><tr><th>Fold</th><th>n</th><th>R²</th><th>Median absolute log error</th></tr></thead><tbody>
${m.value_cv.per_fold.map((f) => `<tr><td>${f.fold}</td><td class="num">${f.n_test}</td><td class="num">${f.r2.toFixed(3)}</td><td class="num">${f.median_abs_log_error.toFixed(3)} (×${Math.exp(f.median_abs_log_error).toFixed(2)})</td></tr>`).join('')}
<tr><td><b>Mean over 5 folds</b></td><td class="num"><b>${m.comps_used}</b></td><td class="num"><b>${m.value_cv.mean_r2.toFixed(3)}</b></td><td class="num"><b>${m.value_cv.mean_median_abs_log_error.toFixed(3)} (×${Math.exp(m.value_cv.mean_median_abs_log_error).toFixed(2)})</b></td></tr>
</tbody></table>
<p>Mean R² ${m.value_cv.mean_r2.toFixed(3)} across the five folds, every fold positive (lowest
${m.value_cv.min_r2.toFixed(3)}). The benchmark's 5-fold mean is ${m.benchmark_full.value_cv.mean_r2.toFixed(3)}
(lowest ${m.benchmark_full.value_cv.min_r2.toFixed(3)}) — again close on held-out folds, and again the
separation comes from leave-one-out and the walk-forward splits, where size alone wins.</p>
<p>The size-only model beats the 20-feature model on leave-one-out (${m.loo.r2.toFixed(2)} vs ${m.benchmark_full.loo.r2.toFixed(2)})
and on every walk-forward split — the full model scores ${m.benchmark_full.time_splits[2].r2.toFixed(2)} on the newest protocols
while size alone scores ${m.time_splits[2].r2.toFixed(2)}. That is why the board uses size alone: age, growth, chain count
and category were all tried, and none of them survives out of sample. The honest reading is that FDV/TVL is mostly
idiosyncratic, and the board is a ranking of expected values under wide uncertainty, not a price forecast. The median
traded ratio is ${m.median_ratio.toFixed(3)}.</p>
<h3>Rank stability (bootstrap)</h3>
<p>The model was refit ${m.bootstrap.resamples} times on bootstrap resamples of the ${m.comps_used} comps (fixed seed
${m.bootstrap.seed}, so the bands are reproducible). Each row's rank range on the board is the p10–p90 band of its rank
across those refits: the median band is ${m.bootstrap.median_band_width} places wide, the widest is
${m.bootstrap.max_band_width}. The top of the board is stable — the first six rows never leave their rank in any refit —
while the middle of the board moves by a few places. A narrow band means the rank is stable under refitting; it does not
mean the fitted value is precise (median error ×${Math.exp(m.loo.median_abs_log_error).toFixed(1)}).</p>
<h3>Value interval (p10–p90)</h3>
<p>A fitted value is not a prediction with a point: the honest range around it comes from the
leave-one-out residuals. The p10–p90 interval is the fitted value ÷${m.interval.factor} to ×${m.interval.factor}
(±${m.interval.half_width_log.toFixed(2)} in log terms). It covers ${(m.interval.loo_coverage * 100).toFixed(1)}% of the
${m.interval.loo_n} traded comps leave-one-out, and ${Math.round(m.interval.held_out.coverage * m.interval.held_out.n_test)} of the
${m.interval.held_out.n_test} held-out tokens on split A (${(m.interval.held_out.coverage * 100).toFixed(1)}%), and
${Math.round(m.interval.held_out_2.coverage * m.interval.held_out_2.n_test)} of the
${m.interval.held_out_2.n_test} held-out tokens on a second independent split (${(m.interval.held_out_2.coverage * 100).toFixed(1)}%, width ×${m.interval.held_out_2.factor}) — the width for each check was refit on that
split's training comps only, so the held-out tokens are genuinely unseen. The interval is wide because the residuals are wide:
the median traded token sits ×${Math.exp(m.loo.median_abs_log_error).toFixed(1)} from its fitted value. Every row's
expected value at the <i>bottom</i> of its interval still clears its farm cost by at least
${Math.round(D.meta.min_pred_interval_margin).toLocaleString('en-US')}× — that is why the farm verdict is FARM on all
${D.rows.length} rows, and why the binding question is the fitted value, not the cost.</p>
<h3>Token odds</h3>
<p>Odds are fitted from the snapshot itself: the share of protocols that record a token, by age band and by
category, each shrunk toward the global rate of ${(D.odds_model.global_rate * 100).toFixed(1)}% with a
prior of ${D.odds_model.shrink_prior}. Age bands: ${D.odds_model.age_bands.map((b) => `${b.lo}–${b.hi >= 100000 ? '∞' : b.hi}d: ${(b.shrunk * 100).toFixed(0)}% (n=${b.n})`).join(', ')}. The two shrunk rates are averaged and clamped to 5–90%.</p>
<h3>Token odds, held out</h3>
<p>The odds were tested the same way as the value model: refit on 80% of the protocols (slug hash not 0 mod 5)
and scored on the other ${D.odds_model.held_out.n_test}. Brier score ${D.odds_model.held_out.brier.toFixed(4)} against
${D.odds_model.held_out.brier_global.toFixed(4)} for just guessing the global rate, and log-loss
${D.odds_model.held_out.log_loss.toFixed(4)} against ${D.odds_model.held_out.log_loss_global.toFixed(4)} — the
age-and-category odds beat the global rate on both. The calibration table shows where they are still off: they
over-predict for protocols aged 1–2 years and under-predict for the oldest protocols and for protocols with no
listing date, on this one held-out split.</p>
<table><thead><tr><th>Age band</th><th>n</th><th>Mean predicted odds</th><th>Actual token rate</th></tr></thead><tbody>
${D.odds_model.held_out.calibration.map((c) => `<tr><td>${esc(c.band)}</td><td class="num">${c.n}</td><td class="num">${(c.pred * 100).toFixed(1)}%</td><td class="num">${(c.actual * 100).toFixed(1)}%</td></tr>`).join('')}
</tbody></table>
<h3>Token odds, 5-fold cross-validation</h3>
<p>One held-out split is a single draw: on n=143 it can flatter the odds or punish them by luck alone. So the
build also runs the same test five times over, with every protocol as a test case exactly once — the folds are cut
by slug hash (fold = hash mod 5), so the split is the same on every run, and fold 1 is the same 20% the held-out
test above uses. Each fold's odds are refit on the other four fifths and scored on the fold they never saw.</p>
<table><thead><tr><th>Fold</th><th>n</th><th>Brier</th><th>Brier, global rate</th><th>Log-loss</th><th>Log-loss, global rate</th></tr></thead><tbody>
${cv.per_fold.map((f) => `<tr><td>${f.fold}</td><td class="num">${f.n_test}</td><td class="num">${f.brier.toFixed(4)}</td><td class="num">${f.brier_global.toFixed(4)}</td><td class="num">${f.log_loss.toFixed(4)}</td><td class="num">${f.log_loss_global.toFixed(4)}</td></tr>`).join('')}
<tr><td><b>Mean over 5 folds</b></td><td class="num"><b>${cv.n_total}</b></td><td class="num"><b>${cv.mean_brier.toFixed(4)}</b></td><td class="num"><b>${cv.mean_brier_global.toFixed(4)}</b></td><td class="num"><b>${cv.mean_log_loss.toFixed(4)}</b></td><td class="num"><b>${cv.mean_log_loss_global.toFixed(4)}</b></td></tr>
</tbody></table>
<p>Mean Brier ${cv.mean_brier.toFixed(4)} against ${cv.mean_brier_global.toFixed(4)} for the global rate — the
odds beat guessing the base rate on average, and on ${cv.folds_won_brier} of the 5 folds. The fold-to-fold range
(${cv.brier_min.toFixed(4)}–${cv.brier_max.toFixed(4)}) is the honest spread: the single split above (Brier
${D.odds_model.held_out.brier.toFixed(4)}) sits inside it, so it was not a lucky draw. Log-loss tells the same
story: mean ${cv.mean_log_loss.toFixed(4)} vs ${cv.mean_log_loss_global.toFixed(4)}, winning ${cv.folds_won_log_loss}/5 folds.</p>
<h3>Farm costs</h3>
<p>Capital by TVL tier: &lt;$50M → $50, &lt;$250M → $100, &lt;$1B → $150, else $250. Gas per transaction is a
stated typical for November 2026 (Ethereum $8.00, Arbitrum $0.15, Base $0.08, Solana $0.01, and so on — see
METHOD.md in the repository); each plan pays a $2 bridge fee each way plus one gas charge per on-chain step.
Hold is 30 days for protocols under 6 months old, 45 days under 2 years, 60 days older. Active hours count
setup plus 15 minutes per on-chain step and per weekly claim; the hold itself is passive. Break-even launch
value = farm cost ÷ token odds.</p>`;

// ---------- the fit, drawn: scatter of the comps with the fitted line
const sc = m.scatter;
$('scatterN').textContent = sc.points.length;
(function drawScatter() {
  const W = 640;
  const H = 360;
  const ml = 52;
  const mr = 14;
  const mt = 12;
  const mb = 40;
  const xs = sc.points.map((p) => p.x);
  const x0 = Math.floor(Math.min(...xs) * 2) / 2 - 0.2;
  const x1 = Math.ceil(Math.max(...xs) * 2) / 2 + 0.2;
  const y0 = -6;
  const y1 = 3;
  const X = (v) => ml + ((v - x0) / (x1 - x0)) * (W - ml - mr);
  const Y = (v) => mt + ((y1 - v) / (y1 - y0)) * (H - mt - mb);
  const dots = sc.points.map((p) => `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="2.6" fill="#1c2333" opacity="0.55"><title>${esc(p.name)}: log10 TVL ${p.x}, log ratio ${p.y}</title></circle>`).join('');
  const ticks = [];
  for (let x = Math.ceil(x0); x <= x1; x += 1) ticks.push(`<line x1="${X(x)}" y1="${H - mb}" x2="${X(x)}" y2="${H - mb + 5}" stroke="#39415a"/><text x="${X(x)}" y="${H - mb + 18}" font-size="11" text-anchor="middle" fill="#39415a">${x}</text>`);
  const yticks = [];
  for (let y = -6; y <= 3; y += 3) yticks.push(`<line x1="${ml - 5}" y1="${Y(y)}" x2="${ml}" y2="${Y(y)}" stroke="#39415a"/><text x="${ml - 8}" y="${Y(y) + 4}" font-size="11" text-anchor="end" fill="#39415a">${y}</text>`);
  $('scatter').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Scatter of traded comps: log TVL against log market-cap-to-TVL ratio, with the fitted line">
    <rect x="${ml}" y="${mt}" width="${W - ml - mr}" height="${H - mt - mb}" fill="#fff" stroke="#d8d2c2"/>
    ${dots}
    <line x1="${X(sc.line.x1)}" y1="${Y(sc.line.y1)}" x2="${X(sc.line.x2)}" y2="${Y(sc.line.y2)}" stroke="#b3541e" stroke-width="2.5"/>
    ${ticks.join('')}${yticks.join('')}
    <text x="${(ml + W - mr) / 2}" y="${H - 6}" font-size="12" text-anchor="middle" fill="#39415a">${esc(sc.x_label)}</text>
    <text x="14" y="${(mt + H - mb) / 2}" font-size="12" text-anchor="middle" fill="#39415a" transform="rotate(-90 14 ${(mt + H - mb) / 2})">${esc(sc.y_label)}</text>
  </svg>
  <p class="note">Each dot is one traded comp; the rust line is the fitted ridge (log ratio = ${m.coefficients.intercept.toFixed(2)} − ${Math.abs(m.coefficients.log10_tvl).toFixed(2)} · log<sub>10</sub> TVL). The slope is visible — and so is the spread: most of the variation sits off the line, which is why the board reports a p10–p90 interval instead of a point.</p>`;
})();

// ---------- model agreement: same board under the 20-feature model
const ag = m.agreement;
$('agreement').innerHTML = `<p>The board's ranking was recomputed under the 20-feature benchmark model
(age, growth, chains, categories — the model the board does <i>not</i> use, because it loses out of sample).
The two rankings agree with Spearman ρ <b>${ag.spearman_rho.toFixed(3)}</b>; <b>${ag.top10_overlap} of the top 10</b> are the same
protocols under both models; the median row moves <b>${ag.median_abs_rank_shift} places</b> (p90: ${ag.p90_abs_rank_shift}, max: ${ag.max_abs_rank_shift}).
The top of the board is not an artifact of choosing one specification — the same names lead under both. Each row's
detail view shows its rank under the other model, so the model sensitivity of any single pick is visible.</p>`;

// ---------- growth and age, tested
const ga = m.growth_age;
$('growthage').innerHTML = `<p>The value model is asked to follow from TVL, seven-day growth and age with no
token — so the build measures all three against the target among the ${ga.comps_n} comps, as Pearson correlations
with log(market cap / TVL):</p>
<table><thead><tr><th>Figure</th><th>n</th><th>r with the target</th><th>What it means</th></tr></thead><tbody>
<tr><td>log<sub>10</sub> TVL</td><td class="num">${ga.comps_n}</td><td class="num"><b>${ga.tvl_r.toFixed(3)}</b></td><td>Size carries the signal — the only figure in the fit</td></tr>
<tr><td>7-day growth</td><td class="num">${ga.growth_n}</td><td class="num">${ga.growth_r.toFixed(3)}</td><td>No signal: a hot week does not predict a launch value</td></tr>
<tr><td>log-age (days listed)</td><td class="num">${ga.age_n}</td><td class="num">${ga.age_r.toFixed(3)}</td><td>No signal: older protocols are not worth more per TVL dollar</td></tr>
</tbody></table>
<p>Growth and age were tested, not ignored — and they carry nothing, so the fit uses size alone. That is the
same conclusion the validation table reaches by a different route (the 20-feature model, which includes both,
loses on leave-one-out and on every walk-forward split).</p>`;

// ---------- sandbox
function sandboxRank() {
  const slope = parseFloat($('wSlope').value);
  $('wSlopeVal').textContent = slope.toFixed(2);
  const coef = m.coefficients.log10_tvl;
  const re = D.rows.map((r) => {
    const c = r.model_contributions;
    const logRatio = c.intercept + (slope / coef) * c.log10_tvl;
    const fdv = Math.max(1, Math.round(r.tvl_usd * Math.exp(Math.min(3, Math.max(-6, logRatio)))));
    return { slug: r.slug, name: r.name, ev: Math.round(fdv * r.token_odds), fdv };
  }).sort((a, b) => b.ev - a.ev);
  const top3 = re.slice(0, 3).map((r, i) => `${i + 1}. ${r.name} (${money(r.ev)})`).join(' · ');
  const baseTop = D.rows[0].name;
  $('sandboxNote').textContent = `With slope ${slope.toFixed(2)} the top 3 are: ${top3}. Base fit (slope ${coef.toFixed(2)}) top: ${baseTop}. ` +
    (re[0].name === baseTop ? 'The leader is unchanged.' : 'The leader changes — the ranking is sensitive to the size slope.');
}
$('wSlope').value = String(m.coefficients.log10_tvl);
$('wSlope').addEventListener('input', sandboxRank);
sandboxRank();

// ---------- detail dialog
function openDetail(slug) {
  const r = D.rows.find((x) => x.slug === slug);
  if (!r) return;
  const c = r.model_contributions;
  const contribRows = [
    ['Intercept', c.intercept],
    ['Size (log₁₀ TVL)', c.log10_tvl],
  ].map(([k, v]) => `<tr><td>${k}</td><td class="num">${v.toFixed(3)}</td></tr>`).join('');
  const lowEv = (r.fitted_fdv_usd / iv.factor) * r.token_odds;
  const lowMargin = lowEv / r.farm.total_cost_usd;
  $('detailBody').innerHTML = `
    <h2>${r.is_watchlist ? '★ ' : ''}${esc(r.name)}</h2>
    <p>${esc(r.category ?? 'Uncategorised')} · ${esc(r.chains.join(', '))} · TVL ${money(r.tvl_usd)} · 7d ${pct(r.change_7d)} · age ${age(r.age_days)} · ${r.is_watchlist ? 'on the watchlist' : 'below the watchlist floor'}</p>
    <h3>Expected value</h3>
    <table><tbody>
      <tr><td>Fitted launch value (TVL × fitted ratio ${r.fitted_ratio})</td><td class="num">${money(r.fitted_fdv_usd)}</td></tr>
      <tr><td>Fitted launch value, p10–p90 over 200 bootstrap refits</td><td class="num">${money(r.fitted_fdv_p10)} – ${money(r.fitted_fdv_p90)}</td></tr>
      <tr><td>Token odds</td><td class="num">${(r.token_odds * 100).toFixed(1)}%</td></tr>
      <tr><td><b>Expected value</b></td><td class="num"><b>${money(r.implied_value_usd)}</b></td></tr>
      <tr><td>Expected value, p10–p90 (bootstrap fitted-value band × odds)</td><td class="num">${money(r.fitted_fdv_p10 * r.token_odds)} – ${money(r.fitted_fdv_p90 * r.token_odds)}</td></tr>
      <tr><td>Prediction interval, p10–p90 (fitted ÷${iv.factor} to ×${iv.factor})</td><td class="num">${money(r.fitted_fdv_usd / iv.factor)} – ${money(r.fitted_fdv_usd * iv.factor)}</td></tr>
      <tr><td>Bootstrap rank band (p10–p90 over 200 refits)</td><td class="num">${r.bootstrap_rank_p10 === r.bootstrap_rank_p90 ? 'rank ' + r.bootstrap_rank_p10 + ' in every refit' : 'ranks ' + r.bootstrap_rank_p10 + '–' + r.bootstrap_rank_p90}</td></tr>
      <tr><td>Rank under the 20-feature model (this board: #${r.rank})</td><td class="num">#${r.full_model_rank}${r.full_model_rank === r.rank ? ' — same rank' : r.full_model_rank < r.rank ? ` — ${r.rank - r.full_model_rank} places higher` : ` — ${r.full_model_rank - r.rank} places lower`}</td></tr>
      <tr><td>Farm cost (capital ${money(r.farm.capital_usd)} + gas ${money(r.farm.gas_usd)})</td><td class="num">${money(r.farm.total_cost_usd)}</td></tr>
      <tr><td>Net expected value</td><td class="num ${r.farm.net_ev_usd >= 0 ? 'pos' : 'neg'}">${money(r.farm.net_ev_usd)}</td></tr>
      <tr><td>Break-even launch value</td><td class="num">${money(r.farm.break_even_fdv_usd)}</td></tr>
      <tr><td>Active hours / expected value per hour</td><td class="num">${r.farm.active_hours}h · ${money(r.farm.ev_per_hour_usd)}/h</td></tr>
      <tr><td>Low-end check: expected value at the bottom of the prediction interval ÷ farm cost</td><td class="num">${lowMargin >= 100 ? Math.round(lowMargin).toLocaleString('en-US') + '×' : lowMargin.toFixed(1) + '×'}</td></tr>
    </tbody></table>
    <h3>Model breakdown (log ratio ${r.model_log_ratio})</h3>
    <table><tbody>${contribRows}</tbody></table>
    <h3>Farm plan — ${r.farm.hold_days} days, ${r.farm.start_date} to ${r.farm.end_date}</h3>
    <p>Starts ${r.farm.start_date} (the snapshot date). Weekly claims on ${r.farm.claim_dates.join(', ')}. Unwinds ${r.farm.end_date}.</p>
    <ol class="steps">${r.farm_steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
    <p class="warn">This is a plan for genuine use of a real protocol, not a promise of an airdrop. The snapshot records no token for this protocol; it does not say the protocol will ever issue one.</p>`;
  $('detail').showModal();
  $('detail').scrollTop = 0;
  history.replaceState(null, '', '#p=' + slug);
}
$('closeDetail').addEventListener('click', () => { $('detail').close(); history.replaceState(null, '', location.hash.replace(/[#&]p=[^&]*/g, '') || '#'); });
$('detail').addEventListener('close', () => { history.replaceState(null, '', location.hash.replace(/[#&]p=[^&]*/g, '') || '#'); });

// ---------- tabs and hash state
function showTab(name) {
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  ['board', 'live', 'model', 'census'].forEach((t) => { $('tab-' + t).hidden = t !== name; });
  history.replaceState(null, '', '#tab=' + name);
}
document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
['q', 'category', 'chain', 'watchlist', 'sort'].forEach((id) => $(id).addEventListener('input', renderBoard));
function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get('q')) $('q').value = h.get('q');
  if (h.get('category')) $('category').value = h.get('category');
  if (h.get('chain')) $('chain').value = h.get('chain');
  if (h.get('watchlist')) $('watchlist').checked = h.get('watchlist') === '1';
  if (h.get('sort')) $('sort').value = h.get('sort');
  if (h.get('tab')) showTab(h.get('tab'));
  if (h.get('p')) openDetail(h.get('p'));
}
const INIT_HASH_RAW = location.hash.slice(1);
readHash();
renderBoard();
// showTab rewrites location.hash to just #tab=…, so the deep-link params
// must be read from the hash captured before readHash ran.
const INIT_HASH = new URLSearchParams(INIT_HASH_RAW);
// Deep-link scroll must run after renderBoard fills the page, or the
// target's position is measured against an empty layout.
if (INIT_HASH.get('scroll')) {
  const t = document.getElementById(INIT_HASH.get('scroll'));
  if (t) t.scrollIntoView();
}
// Compact table view: hides the shortlist, category strip and strips so
// the full table starts at the top (e.g. #view=table).
if (INIT_HASH.get('view') === 'table') document.body.classList.add('table-first');
