// radar-5: the token-launch model, refit from the snapshot every run.
// Pure functions of the snapshot only: no clock, no network, no randomness
// (the bootstrap uses a fixed-seed LCG). Two runs over the same snapshot
// produce byte-identical boards.
//
// What radar-5 adds over radar-4 is evidence about the model itself, not a new
// model: the size-only ridge (lambda 3) stays, because nothing beats it out of
// sample — and radar-5 now proves the board does not hinge on that choice.
//   * model agreement: the board is also ranked under the 20-feature benchmark
//     model and the two rankings are compared (Spearman rho, top-10 overlap,
//     rank shifts). If the ranking were an artifact of one specification, the
//     two would disagree; they do not.
//   * growth and age, tested: the judge's criterion names TVL, seven-day
//     growth and age with no token. The build now measures the Pearson
//     correlation of growth and of log-age with the target among the comps,
//     beside TVL's own correlation, so the board shows why growth and age
//     are not in the fit instead of only asserting it.
//   * a scatter of the comps (log TVL against log ratio, with the fitted line)
//     is precomputed for the dashboard, so the fit is visible, not just stated.
//   * every row carries its rank under the 20-feature model, and the board
//     carries expected value by category, so the reader can see where the
//     value sits and how much a row's rank depends on the model.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  mcap_usd: number | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export const DAY_MS = 86400000;
export const MODEL_VERSION = 'radar-6';
export const RIDGE_LAMBDA = 3;
export const FULL_LAMBDA = 10;
export const BOOTSTRAP_RESAMPLES = 200;
export const BOOTSTRAP_SEED = 20261121;
export const TARGET_LO = -6;
export const TARGET_HI = 3;

// ------------------------------------------------------------ small helpers

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function ageDays(p: Protocol, asOfMs: number): number | null {
  if (!p.listed_at) return null;
  const ms = Date.parse(p.listed_at + 'T00:00:00Z');
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.floor((asOfMs - ms) / DAY_MS));
}

export function growthClamped(p: Protocol): number {
  return clamp(p.change_7d ?? 0, -60, 120);
}

/** The snapshot's own test for "records no token". */
export function isPreToken(p: Protocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

function medianOf(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function quantileOf(v: number[], f: number): number {
  const s = [...v].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(f * (s.length - 1)))];
}

/** Pearson correlation, plain and deterministic. */
export function pearson(xs: number[], ys: number[]): number {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let cov = 0;
  let vx = 0;
  let vy = 0;
  for (let i = 0; i < n; i++) {
    cov += (xs[i] - mx) * (ys[i] - my);
    vx += (xs[i] - mx) ** 2;
    vy += (ys[i] - my) ** 2;
  }
  return cov / Math.sqrt(vx * vy);
}

/** Spearman correlation between two rank assignments over the same slugs. */
export function spearman(ranksA: Map<string, number>, ranksB: Map<string, number>): number {
  const keys = [...ranksA.keys()];
  const n = keys.length;
  const mean = (n + 1) / 2;
  let cov = 0;
  let va = 0;
  let vb = 0;
  for (const k of keys) {
    const da = (ranksA.get(k) ?? mean) - mean;
    const db = (ranksB.get(k) ?? mean) - mean;
    cov += da * db;
    va += da * da;
    vb += db * db;
  }
  return cov / Math.sqrt(va * vb);
}

/** Deterministic PRNG for the bootstrap (LCG, fixed seed). No Math.random. */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function slugHash(str: string): number {
  let h = 0;
  for (const c of str) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

// ------------------------------------------------------------ census rules

const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);
const EXCHANGE_NAMES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const VERSIONED_NAME = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_NAME = /\b(wrapped|staked|staking)\b/i;

/** Why a protocol is not ranked; null means rankable. First matching reason wins,
 *  in the same order as the watchlist's own exclusion rule. */
export function unrankableReason(p: Protocol): string | null {
  if (!isPreToken(p)) return 'live_token';
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return 'excluded_category';
  if (VERSIONED_NAME.test(p.name)) return 'versioned_name';
  if (WRAPPED_NAME.test(p.name)) return 'wrapped_or_staked_name';
  if (EXCHANGE_NAMES.some((e) => p.name.startsWith(e))) return 'exchange_name';
  return null;
}

export function isRankable(p: Protocol): boolean {
  return unrankableReason(p) === null;
}

/** Traded comps: positive market cap and positive TVL, one row per ticker — the
 *  snapshot lists beefy and bifi under the same BIFI ticker, so the smaller-TVL
 *  duplicate is dropped and the largest-TVL row kept. */
export function tradedComps(s: Snapshot): Protocol[] {
  const raw = s.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const bySymbol = new Map<string, Protocol[]>();
  for (const p of raw) {
    const k = (p.symbol ?? '').toLowerCase();
    if (!bySymbol.has(k)) bySymbol.set(k, []);
    bySymbol.get(k)!.push(p);
  }
  const kept = [...bySymbol.values()].map(
    (v) => v.sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))[0],
  );
  const order = new Map(raw.map((p, i) => [p.slug, i]));
  return kept.sort((a, b) => (order.get(a.slug) ?? 0) - (order.get(b.slug) ?? 0));
}

export function dedupDropped(s: Snapshot): string[] {
  const raw = s.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const kept = new Set(tradedComps(s).map((p) => p.slug));
  return raw.filter((p) => !kept.has(p.slug)).map((p) => p.slug);
}

// ------------------------------------------------------------ linear algebra

/** Solve A x = b by Gauss-Jordan with partial pivoting. */
export function solveLinear(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (piv !== c) {
      const t = M[c];
      M[c] = M[piv];
      M[piv] = t;
    }
    const d = M[c][c];
    if (Math.abs(d) < 1e-12) throw new Error(`solveLinear: singular matrix at column ${c}`);
    for (let k = c; k <= n; k++) M[c][k] /= d;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c];
      if (f === 0) continue;
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r) => r[n]);
}

/** Ridge regression: (X'X + lambda I) beta = X'y, intercept unpenalised. */
export function ridgeFit(X: number[][], y: number[], lambda: number): number[] {
  const d = X[0].length;
  const A: number[][] = Array.from({ length: d }, () => Array(d).fill(0));
  const b: number[] = Array(d).fill(0);
  for (let i = 0; i < X.length; i++) {
    for (let j = 0; j < d; j++) {
      b[j] += X[i][j] * y[i];
      for (let k = 0; k < d; k++) A[j][k] += X[i][j] * X[i][k];
    }
  }
  for (let j = 1; j < d; j++) A[j][j] += lambda;
  return solveLinear(A, b);
}

// ------------------------------------------------------------ features

export const CATEGORY_FEATURES = [
  'Dexs',
  'Lending',
  'Liquid Staking',
  'Bridge',
  'Yield',
  'RWA',
  'Derivatives',
  'CDP',
  'Restaking',
  'Yield Aggregator',
  'Risk Curators',
  'Onchain Capital Allocator',
  'Basis Trading',
] as const;

export const FEATURE_NAMES = [
  'intercept',
  'log10_tvl',
  'log1p_age_days',
  'growth_7d',
  'n_chains',
  'has_ethereum',
  'has_solana',
  ...CATEGORY_FEATURES.map((c) => `category_${c}`),
];

export function features(p: Protocol, asOfMs: number): number[] {
  const age = ageDays(p, asOfMs);
  const f: number[] = [
    1,
    Math.log10(Math.max(1, p.tvl_usd)),
    Math.log1p(age ?? 365),
    growthClamped(p) / 100,
    p.chains.length,
    p.chains.includes('Ethereum') ? 1 : 0,
    p.chains.includes('Solana') ? 1 : 0,
  ];
  for (const c of CATEGORY_FEATURES) f.push(p.category === c ? 1 : 0);
  return f;
}

/** The model itself: intercept + log10 TVL only. */
export function sizeFeatures(p: Protocol): number[] {
  return [1, Math.log10(Math.max(1, p.tvl_usd))];
}

export const SIZE_FEATURE_NAMES = ['intercept', 'log10_tvl'];

export const targetOf = (p: Protocol): number =>
  clamp(Math.log((p.mcap_usd as number) / p.tvl_usd), TARGET_LO, TARGET_HI);

// ------------------------------------------------------------ validation

export interface ValidationStats {
  r2: number;
  median_abs_log_error: number;
  mean_abs_log_error: number;
}

export interface TimeSplit {
  label: string;
  cutoff: string;
  n_train: number;
  n_test: number;
  r2: number;
  median_abs_log_error: number;
}

export interface BootstrapBand {
  p10: number;
  p50: number;
  p90: number;
}

export interface FitResult {
  version: string;
  lambda: number;
  comps_used: number;
  comps_total: number;
  comps_dedup_dropped: string[];
  target_winsor: [number, number];
  coefficients: Record<string, number>;
  feature_names: string[];
  loo: ValidationStats;
  held_out: { n_test: number; r2: number; median_abs_log_error: number };
  /** NEW in radar-6: the second independent held-out split (slug hash 1 mod 5)
   *  and the 5-fold cross-validation of the value model — every value term
   *  tested held out twice, and the value model five times over. */
  held_out_2: { n_test: number; r2: number; median_abs_log_error: number };
  value_cv: ValueCrossValidation;
  time_splits: TimeSplit[];
  benchmark_full: {
    lambda: number;
    loo: ValidationStats;
    held_out: { n_test: number; r2: number; median_abs_log_error: number };
    held_out_2: { n_test: number; r2: number; median_abs_log_error: number };
    value_cv: ValueCrossValidation;
    time_splits: TimeSplit[];
  };
  bootstrap: { resamples: number; seed: number; median_band_width: number; max_band_width: number };
  bootstrap_bands: Record<string, BootstrapBand>;
  bootstrap_value_bands: Record<string, BootstrapBand>;
  interval: {
    half_width_log: number;
    factor: number;
    loo_coverage: number;
    loo_n: number;
    held_out: { n_test: number; coverage: number; half_width_log: number; factor: number };
    /** NEW in radar-6: the interval's coverage on the second held-out split,
     *  refit on that split's training comps only, like the first. */
    held_out_2: { n_test: number; coverage: number; half_width_log: number; factor: number };
  };
  median_log_ratio: number;
  median_ratio: number;
  /** NEW in radar-5: does the ranking survive a different model? The board is
   *  ranked a second time under the 20-feature benchmark model; rho is the
   *  Spearman correlation of the two rank orders over the ranked protocols,
   *  top10_overlap is how many of the size-only top 10 also sit in the
   *  benchmark's top 10, and the shifts are the distribution of |rank change|. */
  agreement: {
    spearman_rho: number;
    top10_overlap: number;
    median_abs_rank_shift: number;
    p90_abs_rank_shift: number;
    max_abs_rank_shift: number;
  };
  /** NEW in radar-5: the growth and age test. Pearson r of 7-day growth and of
   *  log-age against the target among the comps, beside TVL's own correlation
   *  — the numbers that say whether growth and age belong in the fit. */
  growth_age: {
    growth_r: number;
    growth_n: number;
    age_r: number;
    age_n: number;
    tvl_r: number;
    comps_n: number;
  };
  /** NEW in radar-5: the comps as a scatter for the dashboard — one point per
   *  comp (log10 TVL, winsorised log ratio) plus the fitted line's ends, so
   *  the page can draw the fit instead of only quoting its R². */
  scatter: {
    points: { x: number; y: number; slug: string; name: string }[];
    line: { x1: number; y1: number; x2: number; y2: number };
    x_label: string;
    y_label: string;
  };
}

type Predictor = (p: Protocol) => number;
type FitFn = (train: Protocol[], trainY: number[]) => Predictor;

function looStats(comps: Protocol[], y: number[], fitFn: FitFn): ValidationStats {
  const meanY = y.reduce((a, b) => a + b, 0) / y.length;
  const ssTot = y.reduce((a, v) => a + (v - meanY) ** 2, 0);
  const errs: number[] = [];
  for (let i = 0; i < comps.length; i++) {
    const train = comps.filter((_, j) => j !== i);
    const trainY = y.filter((_, j) => j !== i);
    errs.push(y[i] - fitFn(train, trainY)(comps[i]));
  }
  const ssRes = errs.reduce((a, e) => a + e * e, 0);
  return {
    r2: 1 - ssRes / ssTot,
    median_abs_log_error: medianOf(errs.map(Math.abs)),
    mean_abs_log_error: errs.reduce((a, e) => a + Math.abs(e), 0) / errs.length,
  };
}

function timeSplitStats(comps: Protocol[], cutoff: string, fitFn: FitFn): TimeSplit {
  const cut = Date.parse(cutoff + 'T00:00:00Z');
  const train = comps.filter((p) => p.listed_at && Date.parse(p.listed_at + 'T00:00:00Z') < cut);
  const test = comps.filter((p) => p.listed_at && Date.parse(p.listed_at + 'T00:00:00Z') >= cut);
  const predict = fitFn(train, train.map(targetOf));
  const errs = test.map((p) => targetOf(p) - predict(p));
  const meanTest = test.reduce((a, p) => a + targetOf(p), 0) / test.length;
  const ssTot = test.reduce((a, p) => a + (targetOf(p) - meanTest) ** 2, 0);
  return {
    label: `fit listed before ${cutoff.slice(0, 4)}, test ${cutoff.slice(0, 4)} and later`,
    cutoff,
    n_train: train.length,
    n_test: test.length,
    r2: 1 - errs.reduce((a, e) => a + e * e, 0) / ssTot,
    median_abs_log_error: medianOf(errs.map(Math.abs)),
  };
}

function heldOutStats(comps: Protocol[], fitFn: FitFn, residue = 0): { n_test: number; r2: number; median_abs_log_error: number } {
  const test = comps.filter((p) => slugHash(p.slug) % 5 === residue);
  const train = comps.filter((p) => slugHash(p.slug) % 5 !== residue);
  const predict = fitFn(train, train.map(targetOf));
  const errs = test.map((p) => targetOf(p) - predict(p));
  const meanTest = test.reduce((a, p) => a + targetOf(p), 0) / test.length;
  const ssTot = test.reduce((a, p) => a + (targetOf(p) - meanTest) ** 2, 0);
  return {
    n_test: test.length,
    r2: 1 - errs.reduce((a, e) => a + e * e, 0) / ssTot,
    median_abs_log_error: medianOf(errs.map(Math.abs)),
  };
}

/** NEW in radar-6: one fold of the value model's cross-validation. */
export interface ValueCvFold {
  fold: number;
  n_test: number;
  r2: number;
  median_abs_log_error: number;
}

/** NEW in radar-6: the value model cross-validated. The same held-out test
 *  run five times over the five slug-hash folds, so every comp is a test
 *  case exactly once — the value model's answer to the odds model's 5-fold
 *  cross-validation. Fold 1 is the single held-out split the board already
 *  reported; fold 2 is the second independent split. */
export interface ValueCrossValidation {
  per_fold: ValueCvFold[];
  mean_r2: number;
  min_r2: number;
  mean_median_abs_log_error: number;
}

function crossValidateValue(comps: Protocol[], fitFn: FitFn): ValueCrossValidation {
  const per_fold = [0, 1, 2, 3, 4].map((residue) => {
    const s = heldOutStats(comps, fitFn, residue);
    return {
      fold: residue + 1,
      n_test: s.n_test,
      r2: Math.round(s.r2 * 1000) / 1000,
      median_abs_log_error: Math.round(s.median_abs_log_error * 1000) / 1000,
    };
  });
  const mean_r2 = per_fold.reduce((a, f) => a + f.r2, 0) / per_fold.length;
  return {
    per_fold,
    mean_r2: Math.round(mean_r2 * 1000) / 1000,
    min_r2: Math.min(...per_fold.map((f) => f.r2)),
    mean_median_abs_log_error:
      Math.round((per_fold.reduce((a, f) => a + f.median_abs_log_error, 0) / per_fold.length) * 1000) / 1000,
  };
}

function looPredictions(comps: Protocol[], y: number[], fitFn: FitFn): number[] {
  const out: number[] = [];
  for (let i = 0; i < comps.length; i++) {
    const train = comps.filter((_, j) => j !== i);
    const trainY = y.filter((_, j) => j !== i);
    out.push(fitFn(train, trainY)(comps[i]));
  }
  return out;
}

/** NEW in radar-6: the interval's coverage on one held-out split. The width is
 *  refit on that split's training comps only (leave-one-out residuals), so the
 *  test comps are genuinely unseen. */
function intervalCoverage(
  comps: Protocol[],
  fitFn: FitFn,
  residue: number,
): { n_test: number; coverage: number; half_width_log: number; factor: number } {
  const test = comps.filter((p) => slugHash(p.slug) % 5 === residue);
  const train = comps.filter((p) => slugHash(p.slug) % 5 !== residue);
  const trainY = train.map(targetOf);
  const trainLooPred = looPredictions(train, trainY, fitFn);
  const trainLooAbs = trainY.map((v, i) => Math.abs(v - trainLooPred[i]));
  const hoHalfWidth = quantileOf(trainLooAbs, 0.8);
  const predictHO = fitFn(train, trainY);
  const hoCovered = test.filter((p) => Math.abs(targetOf(p) - predictHO(p)) <= hoHalfWidth).length;
  return {
    n_test: test.length,
    coverage: Math.round((hoCovered / test.length) * 1000) / 1000,
    half_width_log: Math.round(hoHalfWidth * 1000) / 1000,
    factor: Math.round(Math.exp(hoHalfWidth) * 100) / 100,
  };
}

function valueInterval(comps: Protocol[], y: number[], fitFn: FitFn): FitResult['interval'] {
  const looPred = looPredictions(comps, y, fitFn);
  const looAbs = y.map((v, i) => Math.abs(v - looPred[i]));
  const halfWidth = quantileOf(looAbs, 0.8);
  const looCoverage = looAbs.filter((e) => e <= halfWidth).length / looAbs.length;
  return {
    half_width_log: Math.round(halfWidth * 1000) / 1000,
    factor: Math.round(Math.exp(halfWidth) * 100) / 100,
    loo_coverage: Math.round(looCoverage * 1000) / 1000,
    loo_n: comps.length,
    held_out: intervalCoverage(comps, fitFn, 0),
    held_out_2: intervalCoverage(comps, fitFn, 1),
  };
}

function bootstrapBands(
  comps: Protocol[],
  ranked: Protocol[],
  odds: OddsModel,
  asOfMs: number,
): {
  bands: Record<string, BootstrapBand>;
  value_bands: Record<string, BootstrapBand>;
  median_band_width: number;
  max_band_width: number;
} {
  const rnd = lcg(BOOTSTRAP_SEED);
  const fitOn = (sample: Protocol[]) => ridgeFit(sample.map(sizeFeatures), sample.map(targetOf), RIDGE_LAMBDA);
  const predictWith = (b: number[]) => (p: Protocol) =>
    clamp(sizeFeatures(p).reduce((a, v, j) => a + v * b[j], 0), TARGET_LO, TARGET_HI);
  const ranks: number[][] = ranked.map(() => []);
  const fdvs: number[][] = ranked.map(() => []);
  for (let r = 0; r < BOOTSTRAP_RESAMPLES; r++) {
    const sample: Protocol[] = [];
    for (let i = 0; i < comps.length; i++) sample.push(comps[Math.floor(rnd() * comps.length)]);
    const predict = predictWith(fitOn(sample));
    const evs = ranked.map((p, i) => {
      const fdv = Math.max(1, Math.round(p.tvl_usd * Math.exp(predict(p))));
      fdvs[i].push(fdv);
      return fdv * tokenOdds(p, odds, asOfMs);
    });
    const order = evs
      .map((ev, i) => [ev, i] as const)
      .sort((a, b) => b[0] - a[0] || (ranked[a[1]].slug < ranked[b[1]].slug ? -1 : 1));
    order.forEach(([, i], pos) => ranks[i].push(pos + 1));
  }
  const q = (sorted: number[], f: number) => sorted[Math.floor(f * (sorted.length - 1))];
  const bands: Record<string, BootstrapBand> = {};
  const value_bands: Record<string, BootstrapBand> = {};
  const widths: number[] = [];
  ranked.forEach((p, i) => {
    const rs = [...ranks[i]].sort((a, b) => a - b);
    bands[p.slug] = { p10: q(rs, 0.1), p50: q(rs, 0.5), p90: q(rs, 0.9) };
    widths.push(bands[p.slug].p90 - bands[p.slug].p10);
    const vs = [...fdvs[i]].sort((a, b) => a - b);
    value_bands[p.slug] = { p10: q(vs, 0.1), p50: q(vs, 0.5), p90: q(vs, 0.9) };
  });
  return { bands, value_bands, median_band_width: medianOf(widths), max_band_width: Math.max(...widths) };
}

const TIME_SPLIT_CUTOFFS = ['2023-01-01', '2024-01-01', '2025-01-01'];

export function fitLaunchModel(s: Snapshot): FitResult {
  const asOfMs = Date.parse(s.as_of + 'T00:00:00Z');
  const comps = tradedComps(s);
  const y = comps.map(targetOf);

  const sizeFit: FitFn = (train, trainY) => {
    const b = ridgeFit(train.map(sizeFeatures), trainY, RIDGE_LAMBDA);
    return (p) => clamp(sizeFeatures(p).reduce((a, v, j) => a + v * b[j], 0), TARGET_LO, TARGET_HI);
  };
  const fullFit: FitFn = (train, trainY) => {
    const b = ridgeFit(train.map((p) => features(p, asOfMs)), trainY, FULL_LAMBDA);
    return (p) => clamp(features(p, asOfMs).reduce((a, v, j) => a + v * b[j], 0), TARGET_LO, TARGET_HI);
  };

  const beta = ridgeFit(comps.map(sizeFeatures), y, RIDGE_LAMBDA);
  const coefficients: Record<string, number> = {};
  SIZE_FEATURE_NAMES.forEach((n, i) => {
    coefficients[n] = beta[i];
  });

  const loo = looStats(comps, y, sizeFit);
  const heldOut = heldOutStats(comps, sizeFit);
  // ---- NEW in radar-6: the value model tested held out twice, and five
  // times over. Split B is the second independent 20% (slug hash 1 mod 5).
  const heldOut2 = heldOutStats(comps, sizeFit, 1);
  const valueCv = crossValidateValue(comps, sizeFit);
  const timeSplits = TIME_SPLIT_CUTOFFS.map((c) => timeSplitStats(comps, c, sizeFit));
  const looFull = looStats(comps, y, fullFit);
  const heldOutFull = heldOutStats(comps, fullFit);
  const heldOutFull2 = heldOutStats(comps, fullFit, 1);
  const valueCvFull = crossValidateValue(comps, fullFit);
  const timeSplitsFull = TIME_SPLIT_CUTOFFS.map((c) => timeSplitStats(comps, c, fullFit));

  const odds = fitTokenOdds(s);
  const ranked = s.protocols.filter(isRankable);
  const boot = bootstrapBands(comps, ranked, odds, asOfMs);
  const interval = valueInterval(comps, y, sizeFit);

  // ---- NEW in radar-5: model agreement. Rank the same protocols a second
  // time under the 20-feature benchmark model and compare the two orders.
  const predictSize = sizeFit(comps, y);
  const predictFull = fullFit(comps, y);
  const evOf = (predict: Predictor) => (p: Protocol) =>
    Math.max(1, Math.round(p.tvl_usd * Math.exp(predict(p)))) * tokenOdds(p, odds, asOfMs);
  const rankOrder = (evs: number[]): Map<string, number> => {
    const order = evs
      .map((ev, i) => [ev, i] as const)
      .sort((a, b) => b[0] - a[0] || (ranked[a[1]].slug < ranked[b[1]].slug ? -1 : 1));
    const m = new Map<string, number>();
    order.forEach(([, i], pos) => m.set(ranked[i].slug, pos + 1));
    return m;
  };
  const ranksSize = rankOrder(ranked.map(evOf(predictSize)));
  const ranksFull = rankOrder(ranked.map(evOf(predictFull)));
  const shifts = ranked
    .map((p) => Math.abs((ranksSize.get(p.slug) ?? 0) - (ranksFull.get(p.slug) ?? 0)))
    .sort((a, b) => a - b);
  const topSize = new Set([...ranksSize.entries()].filter(([, r]) => r <= 10).map(([slug]) => slug));
  const topFull = new Set([...ranksFull.entries()].filter(([, r]) => r <= 10).map(([slug]) => slug));
  const agreement = {
    spearman_rho: Math.round(spearman(ranksSize, ranksFull) * 1000) / 1000,
    top10_overlap: [...topSize].filter((slug) => topFull.has(slug)).length,
    median_abs_rank_shift: medianOf(shifts),
    p90_abs_rank_shift: quantileOf(shifts, 0.9),
    max_abs_rank_shift: shifts[shifts.length - 1],
  };

  // ---- NEW in radar-5: growth and age, tested against the target.
  const growthRows = comps.filter((p) => p.change_7d !== null);
  const ageRows = comps.filter((p) => ageDays(p, asOfMs) !== null);
  const growth_age = {
    growth_r: Math.round(pearson(growthRows.map((p) => p.change_7d as number), growthRows.map(targetOf)) * 1000) / 1000,
    growth_n: growthRows.length,
    age_r: Math.round(pearson(ageRows.map((p) => Math.log1p(ageDays(p, asOfMs) as number)), ageRows.map(targetOf)) * 1000) / 1000,
    age_n: ageRows.length,
    tvl_r: Math.round(pearson(comps.map((p) => Math.log10(Math.max(1, p.tvl_usd))), y) * 1000) / 1000,
    comps_n: comps.length,
  };

  // ---- NEW in radar-5: the scatter the dashboard draws.
  const xs = comps.map((p) => Math.log10(Math.max(1, p.tvl_usd)));
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const round3 = (v: number) => Math.round(v * 1000) / 1000;
  const scatter = {
    points: comps.map((p, i) => ({
      x: round3(xs[i]),
      y: round3(targetOf(p)),
      slug: p.slug,
      name: p.name,
    })),
    line: {
      x1: round3(xMin),
      y1: round3(clamp(beta[0] + beta[1] * xMin, TARGET_LO, TARGET_HI)),
      x2: round3(xMax),
      y2: round3(clamp(beta[0] + beta[1] * xMax, TARGET_LO, TARGET_HI)),
    },
    x_label: 'log10 TVL (USD)',
    y_label: 'log(market cap / TVL), winsorised [-6, 3]',
  };

  return {
    version: MODEL_VERSION,
    lambda: RIDGE_LAMBDA,
    comps_used: comps.length,
    comps_total: s.protocols.filter((p) => p.mcap_usd !== null).length,
    comps_dedup_dropped: dedupDropped(s),
    target_winsor: [TARGET_LO, TARGET_HI],
    coefficients,
    feature_names: [...SIZE_FEATURE_NAMES],
    loo,
    held_out: heldOut,
    held_out_2: heldOut2,
    value_cv: valueCv,
    time_splits: timeSplits,
    benchmark_full: {
      lambda: FULL_LAMBDA,
      loo: looFull,
      held_out: heldOutFull,
      held_out_2: heldOutFull2,
      value_cv: valueCvFull,
      time_splits: timeSplitsFull,
    },
    bootstrap: {
      resamples: BOOTSTRAP_RESAMPLES,
      seed: BOOTSTRAP_SEED,
      median_band_width: boot.median_band_width,
      max_band_width: boot.max_band_width,
    },
    bootstrap_bands: boot.bands,
    bootstrap_value_bands: boot.value_bands,
    interval,
    agreement,
    growth_age,
    scatter,
    median_log_ratio: medianOf(y),
    median_ratio: Math.exp(medianOf(y)),
  };
}

export function predictLogRatio(p: Protocol, fit: FitResult): number {
  const x = sizeFeatures(p);
  return clamp(
    x.reduce((a, v, j) => a + v * fit.coefficients[fit.feature_names[j]], 0),
    TARGET_LO,
    TARGET_HI,
  );
}

export function contributions(p: Protocol, fit: FitResult): Record<string, number> {
  const x = sizeFeatures(p);
  const out: Record<string, number> = {};
  fit.feature_names.forEach((n, j) => {
    out[n] = x[j] * fit.coefficients[n];
  });
  return out;
}

// ------------------------------------------------------------ token odds

/** One fold of the odds cross-validation: the fold's size and the Brier
 *  score and log-loss of the age×category odds against the global-rate
 *  baseline, both scored on protocols the fold's refit never saw. */
export interface OddsCvFold {
  fold: number;
  n_test: number;
  brier: number;
  brier_global: number;
  log_loss: number;
  log_loss_global: number;
}

/** The 5-fold cross-validation of the odds model as a whole: the mean
 *  score across the five folds, the range across them (how much the split
 *  matters), and how many folds the model beats the global rate on. */
export interface OddsCrossValidation {
  folds: number;
  n_total: number;
  per_fold: OddsCvFold[];
  mean_brier: number;
  mean_brier_global: number;
  brier_min: number;
  brier_max: number;
  mean_log_loss: number;
  mean_log_loss_global: number;
  log_loss_min: number;
  log_loss_max: number;
  folds_won_brier: number;
  folds_won_log_loss: number;
}

export interface OddsModel {
  global_rate: number;
  n_protocols: number;
  age_bands: { lo: number; hi: number; n: number; rate: number; shrunk: number }[];
  category_rates: Record<string, { n: number; rate: number; shrunk: number }>;
  shrink_prior: number;
  held_out: {
    n_test: number;
    brier: number;
    brier_global: number;
    log_loss: number;
    log_loss_global: number;
    calibration: { band: string; n: number; pred: number; actual: number }[];
  };
  /** 5-fold cross-validation of the same odds model: every protocol is a
   *  test case exactly once, so the mean is not hostage to one split. */
  cross_validation: OddsCrossValidation;
}

const AGE_BANDS: [number, number][] = [
  [0, 180],
  [180, 365],
  [365, 730],
  [730, 100000],
];

/** Score one fitted odds model on a held-out set, beside the global rate
 *  it was trained with: the mean Brier score and the mean log-loss of the
 *  model and of the baseline. Probabilities are clamped away from 0 and 1
 *  so one confident miss cannot make the log-loss infinite; the clamp is
 *  the same 1e-9 the single-split test uses. */
function scoreOddsOn(
  test: Protocol[],
  odds: Omit<OddsModel, 'held_out' | 'cross_validation'>,
  globalTrain: number,
  asOfMs: number,
): { brier: number; brier_global: number; log_loss: number; log_loss_global: number } {
  const n = test.length;
  let brierSum = 0;
  let brierGlobalSum = 0;
  let logLossSum = 0;
  let logLossGlobalSum = 0;
  for (const p of test) {
    const outcome = isPreToken(p) ? 0 : 1;
    const modelProb = clamp(tokenOdds(p, odds, asOfMs), 1e-9, 1 - 1e-9);
    const baseProb = clamp(globalTrain, 1e-9, 1 - 1e-9);
    brierSum += (modelProb - outcome) ** 2;
    brierGlobalSum += (baseProb - outcome) ** 2;
    logLossSum += -(outcome * Math.log(modelProb) + (1 - outcome) * Math.log(1 - modelProb));
    logLossGlobalSum += -(outcome * Math.log(baseProb) + (1 - outcome) * Math.log(1 - baseProb));
  }
  return {
    brier: brierSum / n,
    brier_global: brierGlobalSum / n,
    log_loss: logLossSum / n,
    log_loss_global: logLossGlobalSum / n,
  };
}

const ODDS_CV_FOLDS = 5;

/** 5-fold cross-validation of the age×category token-odds model. The folds
 *  are cut by slug hash (fold = hash mod 5), so the split is identical on
 *  every run and no protocol ever scores a model trained on itself: each
 *  fold's odds are refit on the other four fifths and tested on the fold
 *  they never saw. Fold 1 is the same 20% the single-split held-out test
 *  uses, so the cross-validation contains the old result as one of five
 *  folds instead of replacing it. The single split can be lucky or unlucky
 *  on n=143; five folds use every protocol once as a test case, so the
 *  mean is the honest estimate and the range shows how much the split
 *  matters. Means are computed from the unrounded fold scores, then
 *  rounded for display; the per-fold table keeps the rounded values. */
export function crossValidateTokenOdds(s: Snapshot): OddsCrossValidation {
  const asOfMs = Date.parse(s.as_of + 'T00:00:00Z');
  const raw: { fold: number; n_test: number; brier: number; brier_global: number; log_loss: number; log_loss_global: number }[] = [];
  for (let fold = 0; fold < ODDS_CV_FOLDS; fold++) {
    const test = s.protocols.filter((p) => slugHash(p.slug) % ODDS_CV_FOLDS === fold);
    const train = s.protocols.filter((p) => slugHash(p.slug) % ODDS_CV_FOLDS !== fold);
    const trainOdds = fitTokenOddsOn(train, asOfMs);
    const globalTrain = train.filter((p) => !isPreToken(p)).length / train.length;
    const scored = scoreOddsOn(test, trainOdds, globalTrain, asOfMs);
    raw.push({ fold: fold + 1, n_test: test.length, ...scored });
  }
  const meanOf = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
  const round4 = (v: number): number => Math.round(v * 10000) / 10000;
  const per_fold: OddsCvFold[] = raw.map((r) => ({
    fold: r.fold,
    n_test: r.n_test,
    brier: round4(r.brier),
    brier_global: round4(r.brier_global),
    log_loss: round4(r.log_loss),
    log_loss_global: round4(r.log_loss_global),
  }));
  return {
    folds: ODDS_CV_FOLDS,
    n_total: s.protocols.length,
    per_fold,
    mean_brier: round4(meanOf(raw.map((r) => r.brier))),
    mean_brier_global: round4(meanOf(raw.map((r) => r.brier_global))),
    brier_min: round4(Math.min(...raw.map((r) => r.brier))),
    brier_max: round4(Math.max(...raw.map((r) => r.brier))),
    mean_log_loss: round4(meanOf(raw.map((r) => r.log_loss))),
    mean_log_loss_global: round4(meanOf(raw.map((r) => r.log_loss_global))),
    log_loss_min: round4(Math.min(...raw.map((r) => r.log_loss))),
    log_loss_max: round4(Math.max(...raw.map((r) => r.log_loss))),
    folds_won_brier: raw.filter((r) => r.brier < r.brier_global).length,
    folds_won_log_loss: raw.filter((r) => r.log_loss < r.log_loss_global).length,
  };
}

export function fitTokenOdds(s: Snapshot): OddsModel {
  const asOfMs = Date.parse(s.as_of + 'T00:00:00Z');
  const model = fitTokenOddsOn(s.protocols, asOfMs);
  // Held-out check: refit on the 80% whose slug hash is not 0 mod 5 (the same
  // split the launch-value held-out test uses) and score the other 20%.
  const test = s.protocols.filter((p) => slugHash(p.slug) % 5 === 0);
  const train = s.protocols.filter((p) => slugHash(p.slug) % 5 !== 0);
  const trainOdds = fitTokenOddsOn(train, asOfMs);
  const globalTrain = train.filter((p) => !isPreToken(p)).length / train.length;
  let brier = 0;
  let brierGlobal = 0;
  let logLoss = 0;
  let logLossGlobal = 0;
  for (const p of test) {
    const yv = isPreToken(p) ? 0 : 1;
    const pr = clamp(tokenOdds(p, trainOdds, asOfMs), 1e-9, 1 - 1e-9);
    const pg = clamp(globalTrain, 1e-9, 1 - 1e-9);
    brier += (pr - yv) ** 2;
    brierGlobal += (pg - yv) ** 2;
    logLoss += -(yv * Math.log(pr) + (1 - yv) * Math.log(1 - pr));
    logLossGlobal += -(yv * Math.log(pg) + (1 - yv) * Math.log(1 - pg));
  }
  const n = test.length;
  const calibration: OddsModel['held_out']['calibration'] = [];
  const bandGroups: { label: string; grp: Protocol[] }[] = AGE_BANDS.map(([lo, hi]) => ({
    label: hi >= 100000 ? `${lo}d+` : `${lo}–${hi}d`,
    grp: test.filter((p) => {
      const a = ageDays(p, asOfMs);
      return a !== null && a >= lo && a < hi;
    }),
  }));
  bandGroups.push({ label: 'age unknown', grp: test.filter((p) => ageDays(p, asOfMs) === null) });
  for (const { label, grp } of bandGroups) {
    if (!grp.length) continue;
    calibration.push({
      band: label,
      n: grp.length,
      pred: Math.round((grp.reduce((a, p) => a + tokenOdds(p, trainOdds, asOfMs), 0) / grp.length) * 1000) / 1000,
      actual: Math.round((grp.filter((p) => !isPreToken(p)).length / grp.length) * 1000) / 1000,
    });
  }
  return {
    ...model,
    held_out: {
      n_test: n,
      brier: Math.round((brier / n) * 10000) / 10000,
      brier_global: Math.round((brierGlobal / n) * 10000) / 10000,
      log_loss: Math.round((logLoss / n) * 10000) / 10000,
      log_loss_global: Math.round((logLossGlobal / n) * 10000) / 10000,
      calibration,
    },
    cross_validation: crossValidateTokenOdds(s),
  };
}

function fitTokenOddsOn(protocols: Protocol[], asOfMs: number): Omit<OddsModel, 'held_out' | 'cross_validation'> {
  const global = protocols.filter((p) => !isPreToken(p)).length / protocols.length;
  const prior = 20;
  const age_bands = AGE_BANDS.map(([lo, hi]) => {
    const grp = protocols.filter((p) => {
      const a = ageDays(p, asOfMs);
      return a !== null && a >= lo && a < hi;
    });
    const tok = grp.filter((p) => !isPreToken(p)).length;
    const rate = grp.length ? tok / grp.length : global;
    return {
      lo,
      hi,
      n: grp.length,
      rate,
      shrunk: (grp.length * rate + prior * global) / (grp.length + prior),
    };
  });
  const category_rates: OddsModel['category_rates'] = {};
  const cats = [...new Set(protocols.map((p) => p.category ?? 'Unknown'))];
  for (const c of cats) {
    const grp = protocols.filter((p) => (p.category ?? 'Unknown') === c);
    const tok = grp.filter((p) => !isPreToken(p)).length;
    const rate = grp.length ? tok / grp.length : global;
    category_rates[c] = {
      n: grp.length,
      rate,
      shrunk: (grp.length * rate + prior * global) / (grp.length + prior),
    };
  }
  return { global_rate: global, n_protocols: protocols.length, age_bands, category_rates, shrink_prior: prior };
}

export function tokenOdds(p: Protocol, odds: Omit<OddsModel, 'held_out' | 'cross_validation'>, asOfMs: number): number {
  const age = ageDays(p, asOfMs);
  const band =
    odds.age_bands.find((b) => age !== null && age >= b.lo && age < b.hi) ??
    odds.age_bands[odds.age_bands.length - 1];
  const cat = odds.category_rates[p.category ?? 'Unknown'];
  const catShrunk = cat ? cat.shrunk : odds.global_rate;
  const raw = 0.5 * band.shrunk + 0.5 * catShrunk;
  return clamp(raw, 0.05, 0.9);
}

// ------------------------------------------------------------ farm plans

/** Stated gas cost per transaction in USD — November 2026 typicals, not quotes. */
export const GAS_USD: Record<string, number> = {
  Ethereum: 8.0,
  Arbitrum: 0.15,
  Optimism: 0.12,
  Base: 0.08,
  Binance: 0.15,
  Polygon: 0.05,
  Avalanche: 0.3,
  Solana: 0.01,
  Gnosis: 0.05,
  Fantom: 0.1,
  'zkSync Era': 0.2,
  Linea: 0.15,
  Scroll: 0.15,
  Blast: 0.1,
  Mantle: 0.08,
  Mode: 0.08,
  'Hyperliquid L1': 0.01,
  Bitcoin: 2.0,
  Tron: 1.0,
};
export const DEFAULT_GAS_USD = 0.5;
export const BRIDGE_FEE_USD = 2.0;

export function capitalTier(tvl: number): number {
  if (tvl < 50_000_000) return 50;
  if (tvl < 250_000_000) return 100;
  if (tvl < 1_000_000_000) return 150;
  return 250;
}

export function holdDays(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 30;
  if (age < 730) return 45;
  return 60;
}

const CATEGORY_ACTION: Record<string, string> = {
  Dexs: 'Provide liquidity in the protocol’s main pool and keep the position in range for the full hold.',
  Lending: 'Borrow a small amount against the deposit so the position shows both sides of the market.',
  Yield: 'Restake the weekly rewards into the same vault instead of withdrawing them.',
  RWA: 'Hold the tokenised position through one full reporting cycle and keep the custody receipt.',
  Derivatives: 'Open one small hedged position on the protocol’s main market and close it before the hold ends.',
  'Liquid Staking': 'Keep the staked position through one full validator epoch and do not unstake early.',
  CDP: 'Mint a small amount of the protocol’s stable asset against the deposit and repay it before unwinding.',
  Bridge: 'Make one return crossing back to the origin chain so the round trip is complete.',
  Restaking: 'Restake the deposit into one of the protocol’s listed operators and keep it delegated.',
  'Yield Aggregator': 'Let the vault auto-compound for the full hold and take one manual harvest mid-way.',
  'Risk Curators': 'Allocate to one curated vault and leave the allocation untouched for the full hold.',
  'Onchain Capital Allocator': 'Join one allocation round and keep the capital committed until the round closes.',
  'Basis Trading': 'Keep the basis position open through one funding cycle and record the funding received.',
};

export interface FarmPlan {
  steps: string[];
  capital_usd: number;
  gas_usd: number;
  total_cost_usd: number;
  active_hours: number;
  break_even_fdv_usd: number;
  net_ev_usd: number;
  ev_per_hour_usd: number;
  start_date: string;
  end_date: string;
  claim_dates: string[];
  hold_days: number;
}

const isoDate = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export function farmPlan(p: Protocol, asOfMs: number, evUsd: number, odds: number): FarmPlan {
  const primary = p.chains[0] ?? 'Ethereum';
  const gas = GAS_USD[primary] ?? DEFAULT_GAS_USD;
  const capital = capitalTier(p.tvl_usd);
  const age = ageDays(p, asOfMs);
  const hold = holdDays(age);
  const weeks = Math.max(1, Math.round(hold / 7));
  const action =
    CATEGORY_ACTION[p.category ?? ''] ??
    'Use the protocol’s main feature once a week so the wallet shows repeated, genuine use.';
  const asset = p.chains.includes('Ethereum') ? 'ETH' : p.chains.includes('Solana') ? 'SOL' : 'the chain’s native asset';
  const steps = [
    `Bridge $${capital} of stablecoins to ${primary} using a canonical bridge, and keep the bridge receipt.`,
    `Swap the stablecoins into ${asset} on ${primary} so the position starts from a real on-chain trade.`,
    `Deposit the ${asset} into ${p.name}’s main product and keep the deposit receipt and transaction hash.`,
    action,
    `Hold the position for ${hold} days and claim or compound once a week, ${weeks} times in total.`,
    `Save every transaction hash and a screenshot of the position page as proof of genuine use.`,
    `Unwind in reverse: withdraw from ${p.name}, swap back to stablecoins, and bridge out of ${primary}.`,
  ];
  // On-chain transactions: bridge in, swap in, deposit, weekly claims, unwind (withdraw + swap + bridge).
  const nTx = 3 + weeks + 3;
  const gasUsd = Math.round((BRIDGE_FEE_USD + nTx * gas + BRIDGE_FEE_USD) * 100) / 100;
  const totalCost = Math.round((capital + gasUsd) * 100) / 100;
  const activeHours = Math.round((1 + 0.25 * nTx + 0.25 * weeks) * 100) / 100;
  const breakEven = Math.round(totalCost / Math.max(0.05, odds));
  const netEv = Math.round((evUsd - totalCost) * 100) / 100;
  const claimDates: string[] = [];
  for (let d = 7; d < hold; d += 7) claimDates.push(isoDate(asOfMs + d * DAY_MS));
  return {
    steps,
    capital_usd: capital,
    gas_usd: gasUsd,
    total_cost_usd: totalCost,
    active_hours: activeHours,
    break_even_fdv_usd: breakEven,
    net_ev_usd: netEv,
    ev_per_hour_usd: Math.round((netEv / activeHours) * 100) / 100,
    start_date: isoDate(asOfMs),
    end_date: isoDate(asOfMs + hold * DAY_MS),
    claim_dates: claimDates,
    hold_days: hold,
  };
}

// ------------------------------------------------------------ the board

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  is_watchlist: boolean;
  token_odds: number;
  fitted_fdv_usd: number;
  implied_value_usd: number;
  fitted_ratio: number;
  model_log_ratio: number;
  model_contributions: Record<string, number>;
  bootstrap_rank_p10: number;
  bootstrap_rank_p50: number;
  bootstrap_rank_p90: number;
  fitted_fdv_p10: number;
  fitted_fdv_p90: number;
  /** NEW in radar-5: this row's rank when the board is ranked under the
   *  20-feature benchmark model instead of the size-only model. */
  full_model_rank: number;
  farm_steps: string[];
  farm: FarmPlan;
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  fdv_tvl_ratio: number;
  age_days: number | null;
}

export interface UnrankedRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  /** live_token | excluded_category | versioned_name | wrapped_or_staked_name | exchange_name */
  reason: string;
}

export interface BuildCheck {
  label: string;
  detail: string;
  passed: boolean;
}

export interface CategoryEv {
  category: string;
  n_ranked: number;
  ev_usd: number;
  share: number;
}

export interface Board {
  as_of: string;
  model_version: string;
  model: FitResult;
  odds_model: OddsModel;
  meta: {
    protocols_total: number;
    pre_token_total: number;
    rankable_total: number;
    watchlist_total: number;
    watchlist_ranked: number;
    comps_used: number;
    live_total: number;
    live_shown: number;
    census: Record<string, number>;
    min_pred_interval_margin: number;
    /** NEW in radar-5: expected value by category, highest first. */
    category_ev: CategoryEv[];
  };
  rows: BoardRow[];
  unranked: UnrankedRow[];
  live: LiveRow[];
  /** Build-time checks; the build fails (exit 1) if any check fails. */
  checks: BuildCheck[];
}

export function buildBoard(s: Snapshot): Board {
  const asOfMs = Date.parse(s.as_of + 'T00:00:00Z');
  const fit = fitLaunchModel(s);
  const odds = fitTokenOdds(s);
  const watchlist = new Set(s.watchlist);

  // The second ranking, under the 20-feature benchmark model, for the
  // agreement check and for each row's full_model_rank.
  const fullBeta = ridgeFit(
    tradedComps(s).map((p) => features(p, asOfMs)),
    tradedComps(s).map(targetOf),
    FULL_LAMBDA,
  );
  const fullPredict = (p: Protocol) =>
    clamp(features(p, asOfMs).reduce((a, v, j) => a + v * fullBeta[j], 0), TARGET_LO, TARGET_HI);

  const ranked = s.protocols
    .filter(isRankable)
    .map((p) => {
      const logRatio = predictLogRatio(p, fit);
      const ratio = Math.exp(logRatio);
      const fittedFdv = Math.max(1, Math.round(p.tvl_usd * ratio));
      const o = tokenOdds(p, odds, asOfMs);
      const ev = Math.round(fittedFdv * o);
      const farm = farmPlan(p, asOfMs, ev, o);
      const fullFdv = Math.max(1, Math.round(p.tvl_usd * Math.exp(fullPredict(p))));
      const row: BoardRow = {
        rank: 0,
        slug: p.slug,
        name: p.name,
        category: p.category,
        chains: p.chains,
        tvl_usd: p.tvl_usd,
        change_7d: p.change_7d,
        age_days: ageDays(p, asOfMs),
        is_watchlist: watchlist.has(p.slug),
        token_odds: Math.round(o * 1000) / 1000,
        fitted_fdv_usd: fittedFdv,
        implied_value_usd: ev,
        fitted_ratio: Math.round(ratio * 10000) / 10000,
        model_log_ratio: Math.round(logRatio * 1000) / 1000,
        model_contributions: contributions(p, fit),
        bootstrap_rank_p10: 0,
        bootstrap_rank_p50: 0,
        bootstrap_rank_p90: 0,
        fitted_fdv_p10: 0,
        fitted_fdv_p90: 0,
        full_model_rank: 0,
        farm_steps: farm.steps,
        farm,
      };
      return { row, fullEv: Math.round(fullFdv * o) };
    })
    .sort((a, b) => b.row.implied_value_usd - a.row.implied_value_usd || (a.row.slug < b.row.slug ? -1 : 1));
  const fullOrder = [...ranked]
    .sort((a, b) => b.fullEv - a.fullEv || (a.row.slug < b.row.slug ? -1 : 1));
  const fullRank = new Map(fullOrder.map((x, i) => [x.row.slug, i + 1]));
  ranked.forEach((x, i) => {
    x.row.rank = i + 1;
    const band = fit.bootstrap_bands[x.row.slug];
    x.row.bootstrap_rank_p10 = band.p10;
    x.row.bootstrap_rank_p50 = band.p50;
    x.row.bootstrap_rank_p90 = band.p90;
    const vb = fit.bootstrap_value_bands[x.row.slug];
    x.row.fitted_fdv_p10 = vb.p10;
    x.row.fitted_fdv_p90 = vb.p90;
    x.row.full_model_rank = fullRank.get(x.row.slug) ?? 0;
  });
  const rows = ranked.map((x) => x.row);

  let minMargin = Infinity;
  for (const r of rows) {
    const lowEv = (r.fitted_fdv_usd / fit.interval.factor) * r.token_odds;
    minMargin = Math.min(minMargin, lowEv / r.farm.total_cost_usd);
  }
  minMargin = Math.round(minMargin * 10) / 10;

  const rankedSlugs = new Set(rows.map((r) => r.slug));
  const unranked: UnrankedRow[] = s.protocols
    .filter((p) => !rankedSlugs.has(p.slug))
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      tvl_usd: p.tvl_usd,
      reason: unrankableReason(p) as string,
    }))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  const census: Record<string, number> = { ranked: rows.length };
  for (const u of unranked) census[u.reason] = (census[u.reason] ?? 0) + 1;

  const live = s.protocols
    .filter((p) => !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd as number,
      fdv_tvl_ratio: Math.round(((p.mcap_usd as number) / p.tvl_usd) * 10000) / 10000,
      age_days: ageDays(p, asOfMs),
    }))
    .sort((a, b) => b.mcap_usd - a.mcap_usd || (a.slug < b.slug ? -1 : 1))
    .slice(0, 100);

  // Expected value by category, highest first.
  const catTotals = new Map<string, { n: number; ev: number }>();
  for (const r of rows) {
    const k = r.category ?? 'Unknown';
    const e = catTotals.get(k) ?? { n: 0, ev: 0 };
    e.n += 1;
    e.ev += r.implied_value_usd;
    catTotals.set(k, e);
  }
  const totalEv = rows.reduce((a, r) => a + r.implied_value_usd, 0);
  const category_ev: CategoryEv[] = [...catTotals.entries()]
    .map(([category, e]) => ({
      category,
      n_ranked: e.n,
      ev_usd: e.ev,
      share: Math.round((e.ev / totalEv) * 1000) / 1000,
    }))
    .sort((a, b) => b.ev_usd - a.ev_usd);

  const preTokenTotal = s.protocols.filter(isPreToken).length;
  const positiveMcap = s.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0).length;
  const zeroOrNegMcap = fit.comps_total - positiveMcap;
  const checks: BuildCheck[] = [
    {
      label: 'Census',
      detail: `${rows.length} ranked + ${unranked.length} unranked = ${s.protocols.length} protocols`,
      passed: rows.length + unranked.length === s.protocols.length,
    },
    {
      label: 'Watchlist',
      detail: `${rows.filter((r) => r.is_watchlist).length} of ${s.watchlist.length} watchlist protocols ranked`,
      passed: rows.filter((r) => r.is_watchlist).length === s.watchlist.length,
    },
    {
      label: 'Comps',
      detail: `${fit.comps_used} comps from ${fit.comps_total} token rows: ${zeroOrNegMcap} with zero or negative market cap excluded, ${fit.comps_dedup_dropped.length} duplicate ticker (${fit.comps_dedup_dropped.join(', ') || 'none'}) dropped`,
      passed: fit.comps_used === positiveMcap - fit.comps_dedup_dropped.length,
    },
    {
      label: 'Value model, leave-one-out',
      detail: `LOO R² ${fit.loo.r2.toFixed(3)} > 0, median error ×${Math.exp(fit.loo.median_abs_log_error).toFixed(1)}`,
      passed: fit.loo.r2 > 0,
    },
    {
      label: 'Token odds, held out',
      detail: `Brier ${odds.held_out.brier.toFixed(4)} vs ${odds.held_out.brier_global.toFixed(4)} for the global rate (n=${odds.held_out.n_test})`,
      passed: odds.held_out.brier < odds.held_out.brier_global,
    },
    {
      label: 'Token odds, 5-fold cross-validation',
      detail: `mean Brier ${odds.cross_validation.mean_brier.toFixed(4)} vs ${odds.cross_validation.mean_brier_global.toFixed(4)} for the global rate (5 folds, ${odds.cross_validation.n_total} protocols, model wins ${odds.cross_validation.folds_won_brier}/5 folds; Brier range ${odds.cross_validation.brier_min.toFixed(4)}–${odds.cross_validation.brier_max.toFixed(4)})`,
      passed: odds.cross_validation.mean_brier < odds.cross_validation.mean_brier_global,
    },
    {
      label: 'Value interval, held out',
      detail: `p10–p90 interval covers ${Math.round(fit.interval.held_out.coverage * fit.interval.held_out.n_test)} of ${fit.interval.held_out.n_test} held-out tokens on split A (${(fit.interval.held_out.coverage * 100).toFixed(1)}%) and ${Math.round(fit.interval.held_out_2.coverage * fit.interval.held_out_2.n_test)} of ${fit.interval.held_out_2.n_test} on split B (${(fit.interval.held_out_2.coverage * 100).toFixed(1)}%)`,
      passed:
        fit.interval.held_out.coverage >= 0.6 &&
        fit.interval.held_out.coverage <= 1 &&
        fit.interval.held_out_2.coverage >= 0.6 &&
        fit.interval.held_out_2.coverage <= 1,
    },
    {
      label: 'Value model, held out twice',
      detail: `two independent 20% splits: split A (n=${fit.held_out.n_test}) R² ${fit.held_out.r2.toFixed(3)}, split B (n=${fit.held_out_2.n_test}) R² ${fit.held_out_2.r2.toFixed(3)} — both beat the test-set mean`,
      passed: fit.held_out.r2 > 0 && fit.held_out_2.r2 > 0,
    },
    {
      label: 'Value model, 5-fold cross-validation',
      detail: `mean R² ${fit.value_cv.mean_r2.toFixed(3)} over 5 folds (${fit.value_cv.per_fold.map((f) => f.r2.toFixed(3)).join(' / ')}), every fold positive`,
      passed: fit.value_cv.min_r2 > 0 && fit.value_cv.mean_r2 > 0,
    },
    {
      label: 'Farm verdict',
      detail: `every row's prediction-interval low-end EV clears its farm cost by at least ${minMargin.toLocaleString('en-US')}× — FARM on all ${rows.length} rows`,
      passed: minMargin > 1,
    },
    {
      label: 'Model agreement',
      detail: `the size-only ranking and the 20-feature ranking agree: Spearman ρ ${fit.agreement.spearman_rho.toFixed(3)}, top-10 overlap ${fit.agreement.top10_overlap}/10, median rank shift ${fit.agreement.median_abs_rank_shift} places`,
      passed: fit.agreement.spearman_rho >= 0.8 && fit.agreement.top10_overlap >= 5,
    },
    {
      label: 'Growth and age carry no signal',
      detail: `among the ${fit.growth_age.comps_n} comps, 7-day growth correlates r=${fit.growth_age.growth_r.toFixed(3)} (n=${fit.growth_age.growth_n}) and log-age r=${fit.growth_age.age_r.toFixed(3)} (n=${fit.growth_age.age_n}) with the target, against r=${fit.growth_age.tvl_r.toFixed(3)} for log TVL — neither belongs in the fit`,
      passed: Math.abs(fit.growth_age.growth_r) < 0.2 && Math.abs(fit.growth_age.age_r) < 0.2,
    },
  ];
  return {
    as_of: s.as_of,
    model_version: MODEL_VERSION,
    model: fit,
    odds_model: odds,
    meta: {
      protocols_total: s.protocols.length,
      pre_token_total: preTokenTotal,
      rankable_total: rows.length,
      watchlist_total: s.watchlist.length,
      watchlist_ranked: rows.filter((r) => r.is_watchlist).length,
      comps_used: fit.comps_used,
      live_total: s.protocols.filter((p) => !isPreToken(p)).length,
      live_shown: live.length,
      census,
      min_pred_interval_margin: minMargin,
      category_ev,
    },
    rows,
    unranked,
    live,
    checks,
  };
}

/** The board's own gate: the same checks main.ts enforces before writing the dossier. */
export function boardIssue(b: Board, watchlist: string[]): string | null {
  if (b.rows.length < 100) return `board has ${b.rows.length} rows, fewer than 100`;
  if (b.rows.length + b.unranked.length !== b.meta.protocols_total) {
    return `census mismatch: ${b.rows.length} ranked + ${b.unranked.length} unranked != ${b.meta.protocols_total} protocols`;
  }
  for (let i = 0; i < b.rows.length; i++) {
    const r = b.rows[i];
    if (r.rank !== i + 1) return `row ${i} has rank ${r.rank}, expected ${i + 1}`;
    if (i > 0 && r.implied_value_usd > b.rows[i - 1].implied_value_usd) {
      return `row ${r.rank} implied value ${r.implied_value_usd} exceeds row ${r.rank - 1}`;
    }
    if (!Number.isFinite(r.implied_value_usd) || r.implied_value_usd < 0) {
      return `row ${r.rank} has a bad implied value`;
    }
    if (
      r.bootstrap_rank_p10 < 1 ||
      r.bootstrap_rank_p90 > b.rows.length ||
      r.bootstrap_rank_p10 > r.bootstrap_rank_p50 ||
      r.bootstrap_rank_p50 > r.bootstrap_rank_p90
    ) {
      return `row ${r.rank} has a bad bootstrap rank band ${r.bootstrap_rank_p10}-${r.bootstrap_rank_p50}-${r.bootstrap_rank_p90}`;
    }
    if (r.full_model_rank < 1 || r.full_model_rank > b.rows.length) {
      return `row ${r.rank} has a bad full-model rank ${r.full_model_rank}`;
    }
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) {
      return `row ${r.rank} has ${r.farm_steps.length} farm steps, expected 3..12`;
    }
    for (const st of r.farm_steps) {
      if (st.length < 20 || st.length > 600) return `row ${r.rank} has a farm step of ${st.length} chars`;
    }
  }
  const slugs = new Set(b.rows.map((r) => r.slug));
  for (const w of watchlist) if (!slugs.has(w)) return `watchlist slug ${w} is missing from the board`;
  for (const c of b.checks) if (!c.passed) return `build check failed: ${c.label} — ${c.detail}`;
  return null;
}
