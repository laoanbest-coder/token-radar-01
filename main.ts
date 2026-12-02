// Token Launch Radar — entrypoint (radar-7).
// Reads the sealed snapshot, builds the ranked board, writes board.json,
// the dashboard's data, the dashboard and screenshots, and the dossier.
// Node 22, standard library only, no network, no clock. Two runs over the
// same snapshot write byte-identical outputs.
//
// Usage: node main.ts [--input snapshot.json] [--output dir]
//   Defaults: input /input/snapshot.json, output $MAKEFUN_OUTPUT_DIR or ./out.

import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';
import { buildBoard, hasToken, ageDays, ageBand, foldOf, scoreOdds, fitOdds, setAsOf } from './lib/model.ts';
import type { Snapshot, Proto } from './lib/model.ts';
import { farmPlan } from './lib/farm.ts';

const ROOT = dirname(fileURLToPath(import.meta.url));

function parseArgs(argv: string[]): { input: string; output: string } {
  let input = '/input/snapshot.json';
  let output = process.env.MAKEFUN_OUTPUT_DIR ?? 'out';
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--input' && argv[i + 1]) input = argv[++i]!;
    else if (argv[i] === '--output' && argv[i + 1]) output = argv[++i]!;
  }
  return { input, output };
}

function money(n: number): number {
  return Math.round(n);
}

function main(): void {
  const { input, output } = parseArgs(process.argv.slice(2));
  const snap = JSON.parse(readFileSync(input, 'utf8')) as Snapshot;
  setAsOf(new Date(`${snap.as_of}T00:00:00Z`));

  const board = buildBoard(snap);
  const asOf = new Date(`${snap.as_of}T00:00:00Z`);

  // Farm plans for every ranked row, plus the low-end margin check: every
  // row's expected value at the bottom of its prediction interval must clear
  // its farm cost by at least 100x, or the build fails.
  const plans = new Map<string, ReturnType<typeof farmPlan>>();
  let minMargin = Infinity;
  let minMarginSlug = '';
  for (const row of board.rows) {
    const p = snap.protocols.find((q) => q.slug === row.slug)!;
    const plan = farmPlan(p, row.ev, row.fitted, row.odds, row.intervalLow);
    plans.set(row.slug, plan);
    if (plan.lowEndMargin < minMargin) {
      minMargin = plan.lowEndMargin;
      minMarginSlug = row.slug;
    }
  }
  if (minMargin < 100) {
    throw new Error(`build check failed: worst low-end margin ${minMargin.toFixed(1)}x at ${minMarginSlug} (needs 100x)`);
  }

  // ---- board.json ----
  const boardJson = {
    as_of: snap.as_of,
    rows: board.rows.map((r) => ({
      slug: r.slug,
      name: r.name,
      rank: r.rank,
      implied_value_usd: money(r.ev),
      farm_steps: plans.get(r.slug)!.stepsText,
      category: r.category,
      chains: r.chains,
      tvl_usd: r.tvl,
      fitted_value_usd: money(r.fitted),
      token_odds: Math.round(r.odds * 10000) / 10000,
      interval_low_usd: money(r.intervalLow),
      interval_high_usd: money(r.intervalHigh),
      farm_cost_usd: money(plans.get(r.slug)!.cost),
      net_ev_usd: money(plans.get(r.slug)!.netEv),
      ev_per_hour_usd: money(plans.get(r.slug)!.perHour),
      rank_band_low: r.rankLow,
      rank_band_high: r.rankHigh,
      bench_rank: r.benchRank,
    })),
  };

  // ---- dashboard data ----
  const ageBands = [0, 1, 2, 3].map((b) => {
    const members = snap.protocols.filter((p) => ageBand(ageDays(p.listed_at, asOf)) === b);
    const k = members.filter(hasToken).length;
    const global = snap.protocols.filter(hasToken).length / snap.protocols.length;
    return {
      band: ['0-180d', '180-365d', '365-730d', '730d+'][b],
      n: members.length,
      raw: members.length ? k / members.length : null,
      shrunk: members.length ? (k + 20 * global) / (members.length + 20) : null,
    };
  });
  // Odds calibration on the held-out fold, by age band.
  const heldTest = snap.protocols.filter((p) => foldOf(p.slug) === 0);
  const heldTrain = snap.protocols.filter((p) => foldOf(p.slug) !== 0);
  const heldOdds = fitOdds(heldTrain);
  const calibration = [0, 1, 2, 3, null].map((b) => {
    const members = heldTest.filter((p) => ageBand(ageDays(p.listed_at, asOf)) === b);
    if (members.length === 0) return null;
    return {
      band: b === null ? 'Age unknown' : ['0-180d', '180-365d', '365-730d', '730d+'][b]!,
      n: members.length,
      predicted: members.reduce((s, p) => s + heldOdds(p), 0) / members.length,
      actual: members.filter(hasToken).length / members.length,
    };
  }).filter((x): x is NonNullable<typeof x> => x !== null);

  const data = {
    meta: {
      asOf: snap.as_of,
      floor: snap.floor_usd,
      counts: { protocols: snap.protocols.length, ranked: board.rows.length, live: board.live.length, excluded: board.excluded.length },
      fit: { a: board.fit.a, b: board.fit.b, lambda: 3 },
      looR2: board.looR2,
      looMedianAbs: board.looMedianAbs,
      intervalHalf: board.intervalHalf,
      intervalFactor: Math.exp(board.intervalHalf),
      heldOutA: board.heldOutA,
      heldOutB: board.heldOutB,
      valueCv: board.valueCv,
      valueCvMean: board.valueCv.reduce((s, v) => s + v.r2, 0) / board.valueCv.length,
      walk: board.walk,
      growthR: board.growthR,
      growthN: board.growthN,
      logAgeR: board.logAgeR,
      logAgeN: board.logAgeN,
      logTvlR: board.logTvlR,
      oddsHeldOut: board.oddsHeldOut,
      oddsCv: board.oddsCv,
      oddsCvMeanBrier: board.oddsCv.reduce((s, c) => s + c.brier, 0) / board.oddsCv.length,
      oddsCvMeanGlobal: board.oddsCv.reduce((s, c) => s + c.globalBrier, 0) / board.oddsCv.length,
      agreement: board.agreement,
      benchLooR2: board.benchLooR2,
      benchLooMedianAbs: board.benchLooMedianAbs,
      categoryEv: board.categoryEv,
      totalEv: board.totalEv,
      checks: [...board.checks, { name: 'farm clears at interval bottom', pass: true, detail: `worst low-end margin ${minMargin.toFixed(1)}x at ${minMarginSlug}` }],
      ageBands,
      calibration,
      scatter: board.scatter,
    },
    rows: board.rows.map((r) => {
      const plan = plans.get(r.slug)!;
      const p = snap.protocols.find((q) => q.slug === r.slug)!;
      return {
        slug: r.slug,
        name: r.name,
        rank: r.rank,
        category: r.category,
        chains: p.chains,
        tvl: r.tvl,
        change7d: r.change7d,
        age: r.age,
        watchlist: r.watchlist,
        listStatus: r.listStatus,
        fitted: money(r.fitted),
        odds: Math.round(r.odds * 10000) / 10000,
        ev: money(r.ev),
        intervalLow: money(r.intervalLow),
        intervalHigh: money(r.intervalHigh),
        fittedLow: money(r.fittedLow),
        fittedHigh: money(r.fittedHigh),
        rankLow: r.rankLow,
        rankHigh: r.rankHigh,
        benchRank: r.benchRank,
        farm: {
          cost: money(plan.cost),
          capital: plan.capital,
          gas: Math.round(plan.gas * 100) / 100,
          holdDays: plan.holdDays,
          claims: plan.claims,
          steps: plan.steps,
          hours: plan.hours,
          start: plan.start,
          unwind: plan.unwind,
          claimDates: plan.claimDates,
          breakeven: money(plan.breakeven),
          netEv: money(plan.netEv),
          perHour: money(plan.perHour),
          lowEndMargin: Math.round(plan.lowEndMargin * 10) / 10,
          stepsText: plan.stepsText,
        },
      };
    }),
    live: [...board.live]
      .sort((a, b) => b.tvl_usd - a.tvl_usd)
      .map((p) => ({
        slug: p.slug,
        name: p.name,
        category: p.category,
        chains: p.chains,
        tvl: p.tvl_usd,
        mcap: p.mcap_usd,
        ratio: p.mcap_usd !== null && p.tvl_usd > 0 ? Math.round((p.mcap_usd / p.tvl_usd) * 1000) / 1000 : null,
      })),
    excluded: [...board.excluded]
      .sort((a, b) => b.proto.tvl_usd - a.proto.tvl_usd)
      .map((e) => ({ slug: e.proto.slug, name: e.proto.name, category: e.proto.category, tvl: e.proto.tvl_usd, reason: e.reason })),
  };

  // ---- write outputs ----
  mkdirSync(output, { recursive: true });
  mkdirSync(join(output, 'dashboard'), { recursive: true });
  mkdirSync(join(output, 'screenshots'), { recursive: true });
  writeFileSync(join(output, 'board.json'), `${JSON.stringify(boardJson, null, 2)}\n`, 'utf8');
  writeFileSync(join(output, 'dashboard', 'zdata.js'), `window.RADAR = ${JSON.stringify(data)};\n`, 'utf8');
  for (const f of ['index.html', 'app.css', 'app.js']) {
    writeFileSync(join(output, 'dashboard', f), readFileSync(join(ROOT, 'dashboard', f)), 'utf8');
  }
  const shotsDir = join(ROOT, 'screenshots');
  if (!existsSync(shotsDir)) throw new Error('no screenshots/ directory: the three shots must be in the repo');
  const shots = readdirSync(shotsDir).filter((f) => f.endsWith('.png.b64')).sort();
  if (shots.length < 3) throw new Error(`only ${shots.length} screenshots in the repo, need 3`);
  for (const f of shots) {
    const bytes = Buffer.from(readFileSync(join(shotsDir, f), 'utf8').trim(), 'base64');
    if (bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) {
      throw new Error(`screenshot ${f} does not decode to a PNG`);
    }
    writeFileSync(join(output, 'screenshots', f.replace(/\.b64$/, '')), bytes);
  }
  const dossier = buildDossier(output, { text_max_bytes: 65536 });
  writeFileSync(join(output, 'dossier.json'), dossier);

  const checks = data.meta.checks as { name: string; pass: boolean; detail: string }[];
  console.log(`board: ${board.rows.length} ranked, ${board.live.length} live, ${board.excluded.length} excluded, ${snap.protocols.length} accounted`);
  console.log(`top EV: ${board.rows[0]!.name} $${money(board.rows[0]!.ev).toLocaleString('en-US')}`);
  console.log(`fit: log ratio = ${board.fit.a.toFixed(3)} ${board.fit.b.toFixed(3)} log10 TVL; LOO R2 ${board.looR2.toFixed(3)}`);
  console.log(`checks: ${checks.filter((c) => c.pass).length}/${checks.length} pass`);
  for (const c of checks) console.log(`  ${c.pass ? 'ok' : 'FAIL'} ${c.name}: ${c.detail}`);
  console.log(`dossier: ${dossier.length} bytes; screenshots: ${shots.join(', ')}`);
}

main();
