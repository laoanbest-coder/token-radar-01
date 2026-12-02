// Token Launch Radar — model library (radar-7).
// Everything here is computed from the sealed snapshot at run time: the ridge
// fit, the token odds, every validation number and every rank. Nothing is
// read from an earlier build; the numbers in METHOD.md are the checks this
// code must reproduce, not inputs to it.

export interface Proto {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Proto[];
  watchlist: string[];
}

export interface Comp {
  slug: string;
  x: number; // log10 TVL
  y: number; // log(mcap / TVL), winsorised to [-6, 3]
  tvl: number;
  listed: string | null;
  growth: number | null;
  chains: string[];
  cat: string | null;
}

export interface RidgeFit {
  a: number; // intercept
  b: number; // slope on log10 TVL
}

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const log10 = (x: number): number => Math.log10(x);

// The snapshot date, set once by buildBoard before any odds are fitted.
export let AS_OF_DATE: Date = new Date('2026-11-14T00:00:00Z');

export function setAsOf(date: Date): void {
  AS_OF_DATE = date;
}

/** Java String.hashCode, unsigned: the deterministic slug hash the folds use. */
export function slugHash(slug: string): number {
  let h = 0;
  for (let i = 0; i < slug.length; i++) h = (Math.imul(31, h) + slug.charCodeAt(i)) | 0;
  return h >>> 0;
}

/** Fold 0..4 of a slug under the hash. */
export function foldOf(slug: string): number {
  return slugHash(slug) % 5;
}

/** Deterministic PRNG (Numerical Recipes LCG). No Math.random anywhere. */
export function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Quantile by the lower index rule: sorted[floor(q * (n - 1))]. */
export function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) throw new Error('quantile of empty array');
  return sorted[Math.floor(q * (sorted.length - 1))]!;
}

/** Standard median: the middle value, or the mean of the two middle values. */
export function median(sorted: number[]): number {
  if (sorted.length === 0) throw new Error('median of empty array');
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function mean(xs: number[]): number {
  return xs.reduce((s, v) => s + v, 0) / xs.length;
}

export function pearson(xs: number[], ys: number[]): number {
  const n = xs.length;
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i]! - mx) * (ys[i]! - my);
    sxx += (xs[i]! - mx) ** 2;
    syy += (ys[i]! - my) ** 2;
  }
  return sxy / Math.sqrt(sxx * syy);
}

/** Days from a listing date to the snapshot date; null when unlisted. */
export function ageDays(listedAt: string | null, asOf: Date): number | null {
  if (listedAt === null) return null;
  return Math.floor((asOf.getTime() - new Date(`${listedAt}T00:00:00Z`).getTime()) / 86400000);
}

/** Age band: 0 = 0-180d, 1 = 180-365d, 2 = 365-730d, 3 = 730d+, null = unknown. */
export function ageBand(days: number | null): number | null {
  if (days === null) return null;
  if (days <= 180) return 0;
  if (days <= 365) return 1;
  if (days <= 730) return 2;
  return 3;
}

export function hasToken(p: Proto): boolean {
  return p.gecko_id !== null || p.symbol !== null;
}

// ---------------------------------------------------------------- comps

/**
 * The traded-token comps: positive market cap and TVL, one row per ticker
 * (the larger TVL wins when a ticker is listed twice), target log(mcap/TVL)
 * winsorised to [-6, 3].
 */
export function buildComps(protocols: Proto[]): Comp[] {
  const byTicker = new Map<string, Proto>();
  for (const p of protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const key = (p.symbol ?? '').toUpperCase();
    const cur = byTicker.get(key);
    if (!cur || p.tvl_usd > cur.tvl_usd) byTicker.set(key, p);
  }
  return [...byTicker.values()].map((p) => ({
    slug: p.slug,
    x: log10(p.tvl_usd),
    y: clamp(Math.log(p.mcap_usd! / p.tvl_usd), -6, 3),
    tvl: p.tvl_usd,
    listed: p.listed_at,
    growth: p.change_7d,
    chains: p.chains,
    cat: p.category,
  }));
}

// ---------------------------------------------------------------- ridge

/** Ridge regression on one feature plus intercept; the intercept is not penalised. */
export function ridgeFit(points: { x: number; y: number }[], lambda: number): RidgeFit {
  const n = points.length;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  for (const d of points) {
    sx += d.x;
    sy += d.y;
    sxx += d.x * d.x;
    sxy += d.x * d.y;
  }
  const det = n * (sxx + lambda) - sx * sx;
  return {
    a: (sy * (sxx + lambda) - sx * sxy) / det,
    b: (n * sxy - sx * sy) / det,
  };
}

export function rSquared(points: { x: number; y: number }[], fit: RidgeFit): number {
  const m = mean(points.map((d) => d.y));
  let tot = 0;
  let res = 0;
  for (const d of points) {
    tot += (d.y - m) ** 2;
    const e = d.y - (fit.a + fit.b * d.x);
    res += e * e;
  }
  return 1 - res / tot;
}

/** Leave-one-out residuals by refitting without each comp in turn. */
export function looResiduals(comps: Comp[], lambda: number): number[] {
  return comps.map((d, i) => {
    const rest = comps.filter((_, j) => j !== i);
    const f = ridgeFit(rest, lambda);
    return d.y - (f.a + f.b * d.x);
  });
}

/** Fitted launch value: TVL times exp(predicted log ratio), clamped to [-6, 3]. */
export function fittedValue(tvl: number, fit: RidgeFit): number {
  return tvl * Math.exp(clamp(fit.a + fit.b * log10(tvl), -6, 3));
}

// ---------------------------------------------------------------- odds

export type OddsFn = (p: Proto) => number;

/**
 * Token odds from the snapshot itself: the share of protocols that record a
 * token, by age band and by category, each shrunk toward the pool's global
 * rate with a prior of 20 observations. The two shrunk rates are averaged
 * and clamped to 5-90%. A protocol with no listing date uses the global rate
 * for its age half; a protocol with no category uses the global rate for its
 * category half.
 */
export function fitOdds(pool: Proto[]): OddsFn {
  const global = pool.filter(hasToken).length / pool.length;
  const shrunk = (k: number, n: number): number => (k + 20 * global) / (n + 20);
  const ageRate: (number | null)[] = [0, 1, 2, 3].map((b) => {
    const members = pool.filter((p) => ageBand(ageDays(p.listed_at, AS_OF_DATE)) === b);
    return members.length === 0 ? null : shrunk(members.filter(hasToken).length, members.length);
  });
  const catRate = new Map<string, number>();
  for (const c of new Set(pool.map((p) => p.category))) {
    if (c === null) continue;
    const members = pool.filter((p) => p.category === c);
    catRate.set(c, shrunk(members.filter(hasToken).length, members.length));
  }
  return (p: Proto): number => {
    const b = ageBand(ageDays(p.listed_at, AS_OF_DATE));
    const a = b === null || ageRate[b] === null ? global : ageRate[b]!;
    const c = p.category === null ? global : (catRate.get(p.category) ?? global);
    return clamp((a + c) / 2, 0.05, 0.9);
  };
}

export function scoreOdds(pool: Proto[], fn: OddsFn): { brier: number; logloss: number } {
  let brier = 0;
  let ll = 0;
  for (const p of pool) {
    const pr = fn(p);
    const y = hasToken(p) ? 1 : 0;
    brier += (pr - y) ** 2;
    ll += -(y * Math.log(pr) + (1 - y) * Math.log(1 - pr));
  }
  return { brier: brier / pool.length, logloss: ll / pool.length };
}

/** Five-fold cross-validation of the odds model over the slug-hash folds. */
export function crossValidateOdds(protocols: Proto[]): { brier: number; globalBrier: number }[] {
  const out: { brier: number; globalBrier: number }[] = [];
  for (let m = 0; m < 5; m++) {
    const test = protocols.filter((p) => foldOf(p.slug) === m);
    const train = protocols.filter((p) => foldOf(p.slug) !== m);
    const fn = fitOdds(train);
    const globalRate = train.filter(hasToken).length / train.length;
    out.push({
      brier: scoreOdds(test, fn).brier,
      globalBrier: scoreOdds(test, () => globalRate).brier,
    });
  }
  return out;
}

// ---------------------------------------------------------------- validation

export interface HeldOutSplit {
  fold: number;
  n: number;
  r2: number;
  width: number; // +/- log half-width refit on the training comps only
  covered: number;
  medianAbs: number; // median |residual| on the held-out comps
}

/** Value model on one held-out fold: R2 and interval coverage. */
export function heldOutValue(comps: Comp[], fold: number, lambda: number): HeldOutSplit {
  const test = comps.filter((c) => foldOf(c.slug) === fold);
  const train = comps.filter((c) => foldOf(c.slug) !== fold);
  const fit = ridgeFit(train, lambda);
  // Width: 80th percentile of |leave-one-out residual| over the training comps.
  const trainResid = looResiduals(train, lambda).map(Math.abs).sort((a, b) => a - b);
  const width = quantile(trainResid, 0.8);
  let covered = 0;
  const absErr: number[] = [];
  for (const d of test) {
    const e = d.y - (fit.a + fit.b * d.x);
    absErr.push(Math.abs(e));
    if (Math.abs(e) <= width) covered++;
  }
  absErr.sort((a, b) => a - b);
  return { fold, n: test.length, r2: rSquared(test, fit), width, covered, medianAbs: median(absErr) };
}

/** Value model five-fold cross-validated over the slug-hash folds. */
export function crossValidateValue(comps: Comp[], lambda: number): { fold: number; n: number; r2: number }[] {
  const out: { fold: number; n: number; r2: number }[] = [];
  for (let m = 0; m < 5; m++) {
    const test = comps.filter((c) => foldOf(c.slug) === m);
    const train = comps.filter((c) => foldOf(c.slug) !== m);
    out.push({ fold: m, n: test.length, r2: rSquared(test, ridgeFit(train, lambda)) });
  }
  return out;
}

/** Walk-forward: fit on protocols listed up to a year, test on later ones. */
export function walkForward(comps: Comp[], lambda: number): { cut: number; train: number; test: number; r2: number; medianAbs: number }[] {
  const dated = comps.filter((c) => c.listed !== null);
  return [2022, 2023, 2024].map((cut) => {
    const train = dated.filter((c) => parseInt(c.listed!.slice(0, 4), 10) <= cut);
    const test = dated.filter((c) => parseInt(c.listed!.slice(0, 4), 10) > cut);
    const fit = ridgeFit(train, lambda);
    const absErr = test.map((d) => Math.abs(d.y - (fit.a + fit.b * d.x))).sort((a, b) => a - b);
    return { cut, train: train.length, test: test.length, r2: rSquared(test, fit), medianAbs: median(absErr) };
  });
}

// ---------------------------------------------------------------- benchmark

/** Solve a dense linear system by Gaussian elimination with partial pivoting. */
export function solveLinear(aIn: number[][], bIn: number[]): number[] {
  const k = bIn.length;
  const a = aIn.map((row) => [...row]);
  const b = [...bIn];
  for (let col = 0; col < k; col++) {
    let piv = col;
    for (let r = col + 1; r < k; r++) if (Math.abs(a[r]![col]!) > Math.abs(a[piv]![col]!)) piv = r;
    [a[col], a[piv]] = [a[piv]!, a[col]!];
    [b[col], b[piv]] = [b[piv]!, b[col]!];
    for (let r = col + 1; r < k; r++) {
      const f = a[r]![col]! / a[col]![col]!;
      for (let j = col; j < k; j++) a[r]![j]! -= f * a[col]![j]!;
      b[r]! -= f * b[col]!;
    }
  }
  const beta = new Array<number>(k).fill(0);
  for (let i = k - 1; i >= 0; i--) {
    let s = b[i]!;
    for (let j = i + 1; j < k; j++) s -= a[i]![j]! * beta[j]!;
    beta[i] = s / a[i]![i]!;
  }
  return beta;
}

export function dot(a: number[], b: number[]): number {
  return a.reduce((s, v, i) => s + v * b[i]!, 0);
}

/**
 * The 20-feature benchmark: intercept, log10 TVL, log age (unknown age takes
 * the median log age of the dated comps), 7-day growth (null reads as zero),
 * chain count, Ethereum / Solana flags, and one indicator per each of the 13
 * most common categories among the comps. Ridge lambda 10, intercept free.
 */
export function benchmarkFeatures(p: {
  listed_at: string | null;
  change_7d: number | null;
  chains: string[];
  category: string | null;
  tvl_usd: number;
}, topCats: string[], medianLogAge: number): number[] {
  const d = ageDays(p.listed_at, AS_OF_DATE);
  const v = [
    1,
    log10(p.tvl_usd),
    d === null ? medianLogAge : Math.log(Math.max(1, d)),
    p.change_7d === null ? 0 : p.change_7d,
    p.chains.length,
    p.chains.includes('Ethereum') ? 1 : 0,
    p.chains.includes('Solana') ? 1 : 0,
  ];
  for (const c of topCats) v.push(p.category === c ? 1 : 0);
  return v;
}

export function ridgeMulti(rows: { x: number[]; y: number }[], lambda: number): number[] {
  const k = rows[0]!.x.length;
  const a = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const b = new Array<number>(k).fill(0);
  for (const r of rows) {
    for (let i = 0; i < k; i++) {
      b[i]! += r.x[i]! * r.y;
      for (let j = 0; j < k; j++) a[i]![j]! += r.x[i]! * r.x[j]!;
    }
  }
  for (let i = 1; i < k; i++) a[i]![i]! += lambda;
  return solveLinear(a, b);
}

export function spearman(a: number[], b: number[]): number {
  const rankOf = (arr: number[]): number[] => {
    const idx = arr.map((v, i) => [v, i] as [number, number]).sort((x, y) => x[0] - y[0]);
    const r = new Array<number>(arr.length);
    idx.forEach(([_, i], k) => {
      r[i] = k;
    });
    return r;
  };
  return pearson(rankOf(a), rankOf(b));
}

// ---------------------------------------------------------------- bootstrap

/**
 * Refit the size-only model 200 times on bootstrap resamples of the comps
 * (deterministic LCG, seed 20261121) and record, for each ranked protocol,
 * the p10-p90 band of its fitted value and of its expected-value rank.
 */
export function bootstrapBands(
  comps: Comp[],
  ranked: Proto[],
  odds: OddsFn,
  lambda: number,
  refits = 200,
): Map<string, { fittedLow: number; fittedHigh: number; rankLow: number; rankHigh: number }> {
  const rand = lcg(20261121);
  const fittedSamples = new Map<string, number[]>();
  const rankSamples = new Map<string, number[]>();
  for (const p of ranked) {
    fittedSamples.set(p.slug, []);
    rankSamples.set(p.slug, []);
  }
  for (let t = 0; t < refits; t++) {
    const sample: { x: number; y: number }[] = [];
    for (let i = 0; i < comps.length; i++) sample.push(comps[Math.floor(rand() * comps.length)]!);
    const f = ridgeFit(sample, lambda);
    const evs = ranked
      .map((p) => ({ slug: p.slug, ev: odds(p) * fittedValue(p.tvl_usd, f), fitted: fittedValue(p.tvl_usd, f) }))
      .sort((x, y) => y.ev - x.ev || (x.slug < y.slug ? -1 : 1));
    evs.forEach((row, i) => {
      fittedSamples.get(row.slug)!.push(row.fitted);
      rankSamples.get(row.slug)!.push(i + 1);
    });
  }
  const out = new Map<string, { fittedLow: number; fittedHigh: number; rankLow: number; rankHigh: number }>();
  for (const p of ranked) {
    const fs = fittedSamples.get(p.slug)!.sort((a, b) => a - b);
    const rs = rankSamples.get(p.slug)!.sort((a, b) => a - b);
    out.set(p.slug, {
      fittedLow: quantile(fs, 0.1),
      fittedHigh: quantile(fs, 0.9),
      rankLow: quantile(rs, 0.1),
      rankHigh: quantile(rs, 0.9),
    });
  }
  return out;
}

// ---------------------------------------------------------------- census

export const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

const VERSIONED_NAME = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_NAMES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

export type ExclusionReason = 'category' | 'versioned name' | 'wrapped or staked name' | 'exchange name';

/** Why a pre-token protocol is not rankable, if it is not. Null means rankable. */
export function exclusionReason(p: Proto): ExclusionReason | null {
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return 'category';
  if (VERSIONED_NAME.test(p.name)) return 'versioned name';
  if (WRAPPED_WORD.test(p.name)) return 'wrapped or staked name';
  if (EXCHANGE_NAMES.some((e) => p.name.startsWith(e))) return 'exchange name';
  return null;
}

export interface Census {
  ranked: Proto[];
  live: Proto[];
  excluded: { proto: Proto; reason: ExclusionReason }[];
}

export function census(protocols: Proto[]): Census {
  const ranked: Proto[] = [];
  const live: Proto[] = [];
  const excluded: { proto: Proto; reason: ExclusionReason }[] = [];
  for (const p of protocols) {
    if (hasToken(p)) {
      live.push(p);
      continue;
    }
    const reason = exclusionReason(p);
    if (reason === null) ranked.push(p);
    else excluded.push({ proto: p, reason });
  }
  return { ranked, live, excluded };
}

export function ageLabel(days: number | null): string {
  if (days === null) return '—';
  if (days < 60) return `${days}d`;
  return `${(days / 365).toFixed(1)}y`;
}

// ---------------------------------------------------------------- assembly

export interface RankedRow {
  slug: string;
  name: string;
  rank: number;
  category: string | null;
  chains: string[];
  tvl: number;
  change7d: number | null;
  ageDays: number | null;
  age: string;
  watchlist: boolean;
  listStatus: 'watchlist' | 'early' | 'off-list';
  fitted: number;
  odds: number;
  ev: number;
  intervalLow: number;
  intervalHigh: number;
  fittedLow: number;
  fittedHigh: number;
  rankLow: number;
  rankHigh: number;
  benchRank: number;
}

export interface BoardBuild {
  rows: RankedRow[];
  live: Proto[];
  excluded: { proto: Proto; reason: ExclusionReason }[];
  watchlist: string[];
  asOf: string;
  floor: number;
  fit: RidgeFit;
  looR2: number;
  looMedianAbs: number;
  intervalHalf: number;
  heldOutA: HeldOutSplit;
  heldOutB: HeldOutSplit;
  valueCv: { fold: number; n: number; r2: number }[];
  walk: { cut: number; train: number; test: number; r2: number; medianAbs: number }[];
  growthR: number;
  growthN: number;
  logAgeR: number;
  logAgeN: number;
  logTvlR: number;
  oddsHeldOut: { brier: number; logloss: number; globalBrier: number; globalLogloss: number; n: number };
  oddsCv: { brier: number; globalBrier: number }[];
  agreement: { rho: number; overlap: number; medianShift: number; p90Shift: number; maxShift: number };
  benchLooR2: number;
  benchLooMedianAbs: number;
  categoryEv: { category: string; ev: number; count: number }[];
  totalEv: number;
  checks: { name: string; pass: boolean; detail: string }[];
  scatter: { x: number; y: number }[];
}

/**
 * Build the whole board from the snapshot. Throws when a build check fails.
 */
export function buildBoard(snap: Snapshot): BoardBuild {
  setAsOf(new Date(`${snap.as_of}T00:00:00Z`));
  const { ranked, live, excluded } = census(snap.protocols);
  const watch = new Set(snap.watchlist);
  const comps = buildComps(snap.protocols);
  const fit = ridgeFit(comps, 3);
  const loo = looResiduals(comps, 3);
  const absLoo = loo.map(Math.abs).sort((a, b) => a - b);
  const looMedianAbs = median(absLoo);
  const intervalHalf = quantile(absLoo, 0.8);
  const looR2 = 1 - loo.reduce((s, e) => s + e * e, 0) / comps.reduce((s, d) => s + (d.y - mean(comps.map((c) => c.y))) ** 2, 0);
  const heldOutA = heldOutValue(comps, 0, 3);
  const heldOutB = heldOutValue(comps, 1, 3);
  const valueCv = crossValidateValue(comps, 3);
  const walk = walkForward(comps, 3);

  const growthPairs = comps.filter((c) => c.growth !== null);
  const growthR = pearson(growthPairs.map((c) => c.growth!), growthPairs.map((c) => c.y));
  const agePairs = comps.filter((c) => c.listed !== null);
  const logAgeR = pearson(
    agePairs.map((c) => Math.log(Math.max(1, ageDays(c.listed, AS_OF_DATE)!))),
    agePairs.map((c) => c.y),
  );
  const logTvlR = pearson(comps.map((c) => c.x), comps.map((c) => c.y));

  const odds = fitOdds(snap.protocols);
  const oddsTest = snap.protocols.filter((p) => foldOf(p.slug) === 0);
  const oddsTrain = snap.protocols.filter((p) => foldOf(p.slug) !== 0);
  const oddsFnTrain = fitOdds(oddsTrain);
  const oddsHeldOutRaw = scoreOdds(oddsTest, oddsFnTrain);
  const globalRateTrain = oddsTrain.filter(hasToken).length / oddsTrain.length;
  const oddsHeldOutGlobal = scoreOdds(oddsTest, () => globalRateTrain);
  const oddsCv = crossValidateOdds(snap.protocols);

  // Benchmark model and agreement.
  const catCount = new Map<string, number>();
  for (const c of comps) if (c.cat) catCount.set(c.cat, (catCount.get(c.cat) ?? 0) + 1);
  const topCats = [...catCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 13).map(([c]) => c);
  const datedLogAges = agePairs.map((c) => Math.log(Math.max(1, ageDays(c.listed, AS_OF_DATE)!))).sort((a, b) => a - b);
  const medianLogAge = quantile(datedLogAges, 0.5);
  const benchRows = comps.map((c) => ({
    x: benchmarkFeatures(
      { listed_at: c.listed, change_7d: c.growth, chains: c.chains, category: c.cat, tvl_usd: c.tvl },
      topCats,
      medianLogAge,
    ),
    y: c.y,
  }));
  const beta = ridgeMulti(benchRows, 10);
  let benchSsTot = 0;
  let benchSsRes = 0;
  const benchAbsErr: number[] = [];
  const yMean = mean(comps.map((c) => c.y));
  for (let i = 0; i < comps.length; i++) {
    const rest = benchRows.filter((_, j) => j !== i);
    const bb = ridgeMulti(rest, 10);
    const e = comps[i]!.y - dot(benchRows[i]!.x, bb);
    benchSsTot += (comps[i]!.y - yMean) ** 2;
    benchSsRes += e * e;
    benchAbsErr.push(Math.abs(e));
  }
  benchAbsErr.sort((a, b) => a - b);
  const benchLooR2 = 1 - benchSsRes / benchSsTot;
  const benchLooMedianAbs = median(benchAbsErr);

  const evOf = (p: Proto, fitted: number): number => odds(p) * fitted;
  const sizeOrder = ranked
    .map((p) => ({ slug: p.slug, ev: evOf(p, fittedValue(p.tvl_usd, fit)) }))
    .sort((a, b) => b.ev - a.ev || (a.slug < b.slug ? -1 : 1));
  const benchOrder = ranked
    .map((p) => ({
      slug: p.slug,
      ev: evOf(p, p.tvl_usd * Math.exp(clamp(dot(benchmarkFeatures(p, topCats, medianLogAge), beta), -6, 3))),
    }))
    .sort((a, b) => b.ev - a.ev || (a.slug < b.slug ? -1 : 1));
  const benchPos = new Map(benchOrder.map((r, i) => [r.slug, i + 1]));
  const sizePos = new Map(sizeOrder.map((r, i) => [r.slug, i + 1]));
  const agreement = {
    rho: spearman(sizeOrder.map((r) => sizePos.get(r.slug)!), sizeOrder.map((r) => benchPos.get(r.slug)!)),
    overlap: sizeOrder.slice(0, 10).filter((r) => benchPos.get(r.slug)! <= 10).length,
    medianShift: 0,
    p90Shift: 0,
    maxShift: 0,
  };
  const shifts = sizeOrder.map((r) => Math.abs(sizePos.get(r.slug)! - benchPos.get(r.slug)!)).sort((a, b) => a - b);
  agreement.medianShift = quantile(shifts, 0.5);
  agreement.p90Shift = quantile(shifts, 0.9);
  agreement.maxShift = shifts[shifts.length - 1]!;

  const bands = bootstrapBands(comps, ranked, odds, 3);

  const rows: RankedRow[] = sizeOrder.map((r, i) => {
    const p = ranked.find((q) => q.slug === r.slug)!;
    const fitted = fittedValue(p.tvl_usd, fit);
    const o = odds(p);
    const band = bands.get(p.slug)!;
    const days = ageDays(p.listed_at, AS_OF_DATE);
    return {
      slug: p.slug,
      name: p.name,
      rank: i + 1,
      category: p.category,
      chains: p.chains,
      tvl: p.tvl_usd,
      change7d: p.change_7d,
      ageDays: days,
      age: ageLabel(days),
      watchlist: watch.has(p.slug),
      listStatus: watch.has(p.slug) ? 'watchlist' : p.tvl_usd >= snap.floor_usd ? 'off-list' : 'early',
      fitted,
      odds: o,
      ev: r.ev,
      intervalLow: fitted / Math.exp(intervalHalf),
      intervalHigh: fitted * Math.exp(intervalHalf),
      fittedLow: band.fittedLow,
      fittedHigh: band.fittedHigh,
      rankLow: band.rankLow,
      rankHigh: band.rankHigh,
      benchRank: benchPos.get(p.slug)!,
    };
  });

  const catMap = new Map<string, { ev: number; count: number }>();
  for (const row of rows) {
    const c = row.category ?? 'Uncategorised';
    const cur = catMap.get(c) ?? { ev: 0, count: 0 };
    cur.ev += row.ev;
    cur.count++;
    catMap.set(c, cur);
  }
  const categoryEv = [...catMap.entries()]
    .map(([category, v]) => ({ category, ev: v.ev, count: v.count }))
    .sort((a, b) => b.ev - a.ev)
    .slice(0, 5);
  const totalEv = rows.reduce((s, r) => s + r.ev, 0);

  const checks: { name: string; pass: boolean; detail: string }[] = [
    { name: 'ranked count', pass: rows.length === 198, detail: `${rows.length} ranked` },
    { name: 'watchlist coverage', pass: snap.watchlist.every((s) => rows.some((r) => r.slug === s)), detail: `${rows.filter((r) => r.watchlist).length}/40 watchlist` },
    { name: 'census', pass: rows.length + live.length + excluded.length === snap.protocols.length, detail: `${rows.length}+${live.length}+${excluded.length}=${snap.protocols.length}` },
    { name: 'loo R2 positive', pass: looR2 > 0, detail: `LOO R2 ${looR2.toFixed(3)}` },
    { name: 'model agreement', pass: agreement.rho >= 0.8 && agreement.overlap >= 5, detail: `rho ${agreement.rho.toFixed(3)}, top-10 overlap ${agreement.overlap}/10` },
    { name: 'growth and age carry nothing', pass: Math.abs(growthR) < 0.2 && Math.abs(logAgeR) < 0.2, detail: `growth r ${growthR.toFixed(3)}, log-age r ${logAgeR.toFixed(3)}` },
    { name: 'odds held out beats global', pass: oddsHeldOutRaw.brier < oddsHeldOutGlobal.brier, detail: `Brier ${oddsHeldOutRaw.brier.toFixed(4)} vs ${oddsHeldOutGlobal.brier.toFixed(4)}` },
    { name: 'odds 5-fold beats global', pass: mean(oddsCv.map((c) => c.brier)) < mean(oddsCv.map((c) => c.globalBrier)), detail: `mean Brier ${mean(oddsCv.map((c) => c.brier)).toFixed(4)} vs ${mean(oddsCv.map((c) => c.globalBrier)).toFixed(4)}` },
    { name: 'interval covers both splits', pass: heldOutA.covered / heldOutA.n >= 0.6 && heldOutA.covered / heldOutA.n <= 1 && heldOutB.covered / heldOutB.n >= 0.6 && heldOutB.covered / heldOutB.n <= 1, detail: `${heldOutA.covered}/${heldOutA.n} + ${heldOutB.covered}/${heldOutB.n}` },
    { name: 'value held out twice', pass: heldOutA.r2 > 0 && heldOutB.r2 > 0, detail: `R2 ${heldOutA.r2.toFixed(3)} / ${heldOutB.r2.toFixed(3)}` },
    { name: 'value 5-fold CV', pass: mean(valueCv.map((v) => v.r2)) > 0 && valueCv.every((v) => v.r2 > 0), detail: `mean R2 ${mean(valueCv.map((v) => v.r2)).toFixed(3)}, folds ${valueCv.map((v) => v.r2.toFixed(3)).join('/')}` },
    { name: 'top of board', pass: rows[0]!.slug === 'sentora-curator', detail: `rank 1 ${rows[0]!.name} EV $${Math.round(rows[0]!.ev).toLocaleString('en-US')}` },
  ];
  const failed = checks.filter((c) => !c.pass);
  if (failed.length > 0) {
    throw new Error(`build checks failed: ${failed.map((c) => `${c.name} (${c.detail})`).join('; ')}`);
  }

  return {
    rows,
    live,
    excluded,
    watchlist: snap.watchlist,
    asOf: snap.as_of,
    floor: snap.floor_usd,
    fit,
    looR2,
    looMedianAbs,
    intervalHalf,
    heldOutA,
    heldOutB,
    valueCv,
    walk,
    growthR,
    growthN: growthPairs.length,
    logAgeR,
    logAgeN: agePairs.length,
    logTvlR,
    oddsHeldOut: {
      brier: oddsHeldOutRaw.brier,
      logloss: oddsHeldOutRaw.logloss,
      globalBrier: oddsHeldOutGlobal.brier,
      globalLogloss: oddsHeldOutGlobal.logloss,
      n: oddsTest.length,
    },
    oddsCv,
    agreement,
    benchLooR2,
    benchLooMedianAbs,
    categoryEv,
    totalEv,
    checks,
    scatter: comps.map((c) => ({ x: c.x, y: c.y })),
  };
}
