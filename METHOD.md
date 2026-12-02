# METHOD — Token Launch Radar (radar-7)

Snapshot: 14 November 2026, 758 protocols, floor $50,000,000, watchlist 40.

## What changed in radar-7 (vs radar-6)

The model is unchanged — size-only ridge, λ=3, LOO R² 0.160 — because
nothing tested since beats it out of sample. What changed is the board's
first screen, and only that:

- **No hero band.** Radar-6's #1-pick hero cost the first screen its
  density: only 5 of the 10 shortlist cards showed fully and the category
  strip fell off it. Radar-7 restores radar-5's first screen: lede, KPI
  strip, the full 10-card shortlist and the category strip, all visible at
  1440×900. Nothing above the shortlist displaces a card; nothing under it
  pushes the strip off the screen.
- **The held-out evidence stays, as one line.** Radar-6's strongest
  evidence — the value model held out twice (R² 0.267 / 0.198) and the
  interval covering 20/22 + 18/22 held-out tokens — is now one compact line
  in the KPI strip, not a band and not a panel. The full held-out-twice /
  5-fold CV / limits detail stays on the Model tab, and the limits panel is
  a one-line footer note under the table.
- **The #1 pick is a KPI box**, not a case block: "#1 Sentora Curator —
  EV $35.6M".
- **Borrowed from the top of the leaderboard, not copied:** the leading
  boards all open with a compact KPI strip of big numbers, a one-line
  protocol accounting, and a dense table whose farm plan reads in one
  phrase. Radar-7 keeps its own layout and wording and takes only that
  shape: six KPI boxes, the category strip as the accounting, and the farm
  cost / hold / hours / $/hour on every card and row.

## What the board ranks

Every **rankable** pre-token protocol: the snapshot records no token for it
(market cap, gecko id and symbol all null), and it passes the watchlist's
own exclusion rule without the TVL floor — not a versioned name, not a
wrapped/staked product, not named after an exchange, and not in the Bridge /
Canonical Bridge / Liquid Staking / Liquid Restaking / Restaked BTC / CEX
categories. That leaves **198 protocols**, including all 40 watchlist
protocols. The board ranks them by **expected value = token odds × fitted
launch value**. Live (traded) protocols are shown separately and are never
ranked for a launch. Every protocol in the snapshot is accounted for: 198
ranked + 416 live + 144 pre-token but excluded (128 excluded category, 11
versioned name, 5 wrapped/staked name) = 758; the Census tab lists the 144
excluded pre-token protocols with their reason.

## The launch-value model

Target: `log(market cap / TVL)` over the traded-token comps — protocols with
a positive market cap and positive TVL. That is **127 comps** (of 144
protocols that record a token at all; 16 record a market cap of zero or less
and are excluded by the positivity test, and one ticker is listed twice —
beefy and bifi both record BIFI — so the smaller row, bifi, is dropped and
the larger, beefy, is kept).

The target is winsorised to [−6, 3] so legacy protocols with a tiny current
TVL and a huge market cap cannot drag the fit. The model is a ridge
regression (λ = 3) on **log₁₀ TVL alone**:

`log ratio = 6.389 − 1.022 · log₁₀ TVL`

Fitted launch value = TVL × exp(predicted log ratio), clamped to the same
[−6, 3] range. So fitted launch value grows with TVL^0.56: a protocol ten
times larger in TVL is worth about 3.6× as much, not 10×.

### Splits: the slug hash

Every split in this build — the two held-out 20% splits, the five folds,
the odds held-out test — cuts by the same deterministic slug hash: Java's
`String.hashCode` (`h = 31·h + char`, unsigned), fold = hash mod 5. Split A
is fold 0, split B is fold 1. No randomness anywhere; the same snapshot
always gives the same folds.

### Validation (computed inside the build, reported in the dashboard)

| Check | R² | Median absolute log error |
|---|---|---|
| Leave-one-out, 127 comps | 0.160 | 1.25 (×3.5) |
| Held-out 20% split A (22 comps) | 0.267 | 1.19 (×3.3) |
| Held-out 20% split B (22 comps) | 0.198 | 1.30 (×3.7) |
| Walk-forward, fit ≤2022 / test 2023+ (24 train, 71 test) | 0.182 | 1.21 (×3.3) |
| Walk-forward, fit ≤2023 / test 2024+ (44 train, 51 test) | 0.227 | 1.09 (×3.0) |
| Walk-forward, fit ≤2024 / test 2025+ (64 train, 31 test) | 0.227 | 1.17 (×3.2) |
| Value 5-fold CV, mean (folds 0.267 / 0.198 / 0.078 / 0.133 / 0.044) | 0.144 | — |
| 20-feature benchmark, leave-one-out | 0.122 | 1.28 (×3.6) |

The honest reading is unchanged: FDV/TVL is mostly idiosyncratic. The
median traded ratio is 0.22 (10th percentile 0.013, 90th percentile 2.9).
Size carries the only signal that survives out of sample, and even it
explains little. The board is a ranking of expected values under wide
uncertainty, not a price forecast, and the dashboard says so on the board
itself.

### Model agreement

The board is ranked a second time under the 20-feature benchmark model
(log TVL, log age, 7-day growth, chain count, Ethereum/Solana flags, 13
category indicators — the 13 most common categories among the comps; an
unknown listing age takes the median log age of the dated comps, a missing
7-day growth reads as zero) and the two orders are compared: Spearman ρ
**0.911**, top-10 overlap **7/10**, median rank shift **12** places (p90:
36, max: 127). The top of the board is not an artifact of one
specification. Every row's detail view shows its rank under the other
model.

### Growth and age, tested — not ignored

Pearson correlation of 7-day growth and of log-age with the target among
the comps: growth r = **−0.105** (n=127), log-age r = **−0.004** (n=95),
against log₁₀ TVL r = **−0.428** (n=127). Growth and age carry nothing;
that is why they are not in the fit, and the numbers are on the Model tab.

### Rank stability (bootstrap)

The size-only model is refit 200 times on bootstrap resamples of the 127
comps (deterministic LCG, seed 20261121 — no `Math.random`, so the bands
are byte-identical every run). Each ranked protocol's expected-value rank is
recorded per refit, and the board shows the p10–p90 band: median band width
4 ranks, widest 23. The top six rows never leave their rank in any refit;
18 rows have a zero-width band. A narrow band means the rank is stable
under refitting — it does not mean the fitted value is precise (median
error ×3.5).

## Token odds

Fitted from the snapshot itself: the share of protocols that record a
token, by age band and by category, each shrunk toward the global rate
(54.9%) with a prior of 20 observations. Age bands: 0–180d 26.1% (shrunk
31.5%), 180–365d 39.7% (shrunk 43.0%), 365–730d 38.6% (shrunk 40.2%),
730d+ 68.0% (shrunk 67.2%). The two shrunk rates are averaged and clamped
to 5–90%. A protocol with no listing date uses the global rate for its age
half; a protocol with no category uses the global rate for its category
half. Odds say nothing about points programs, team statements or
airdrop plans — the snapshot carries none of those.

### Odds, tested held out and five-fold

The odds model is refit on the 80% of protocols whose slug hash is not 0
mod 5 and scored on the other 143: Brier **0.2145** vs 0.2503 global,
log-loss 0.6203 vs 0.6938. Five-fold, every protocol a test case once:
mean Brier **0.2188** vs 0.2490 global (folds 0.2145 / 0.2231 / 0.2214 /
0.2197 / 0.2151). The model beats the global rate on all five folds.

## Value interval (p10–p90)

The p10–p90 prediction interval is the fitted value ÷10.49 to ×10.49
(±2.35 in log terms, the 80th percentile of |leave-one-out residual| over
the 127 comps, lower-index rule). It covers 79.5% of the comps leave-one-out
and 20 of the 22 split-A held-out tokens (90.9%) and 18 of the 22 split-B
tokens (81.8%), where the width for each check was refit on that split's
training comps only, so the held-out tokens are genuinely unseen. The
interval is wide because the residuals are wide (median error ×3.5, 90th
percentile ×27.9). A launch value outside the interval is not surprising;
a launch value inside it is not precise.

## Farm plans

Capital by TVL tier: <$50M → $50, <$250M → $100, <$1B → $150, else $250.
Hold is 30 days for protocols under 6 months old, 45 days under 2 years,
60 days older, with one weekly claim/compound. Gas per transaction is a
stated typical for November 2026, not a quote:

| Chain | USD/tx |
|---|---|
| Ethereum | 8.00 |
| Bitcoin | 2.00 |
| Arbitrum | 0.15 |
| Binance | 0.15 |
| Linea / Scroll | 0.15 |
| Optimism | 0.12 |
| Fantom | 0.10 |
| Blast | 0.10 |
| Base / Mantle / Mode | 0.08 |
| Polygon / Gnosis | 0.05 |
| Avalanche | 0.30 |
| zkSync Era | 0.20 |
| Solana / Hyperliquid L1 | 0.01 |
| any other chain | 0.50 |

Gas is charged at the protocol's first listed chain. Each plan pays a $2
bridge fee each way plus one gas charge per on-chain step (bridge in, swap
in, deposit, weekly claims, withdraw, swap out, bridge out). Active hours
count 1 hour of setup plus 15 minutes per on-chain step and per weekly
claim; the hold itself is passive. Break-even launch value = farm cost ÷
token odds. Net expected value = expected value − farm cost.

Plans are dated: the farm starts on the snapshot date, 2026-11-14, claims
weekly, and unwinds on start + hold days (30/45/60 by age). The dates are
pure arithmetic on the snapshot date — no clock is used anywhere in the
build.

### Farm verdicts, netted

Every row's expected value at the *bottom* of its prediction interval
(fitted ÷10.49 × token odds) still clears its farm cost by at least
**717.2×** (worst row: DAMM Capital, 717.2×). So the verdict is **FARM
on all 198 rows** — a farm/thin/skip column would read FARM 198 times, so
there is no such column; the margin is shown instead, on the board tab and
in each row's detail. The binding uncertainty is the fitted value itself
(median error ×3.5) and the token odds — not the cost.

## Determinism

Pure functions of the snapshot only: no clock, no randomness, no network.
Ties break by slug. Two runs over the same snapshot produce byte-identical
`board.json`, `zdata.js` and `dossier.json`.

## What remains / known limits

- The 3 screenshots are taken from the built dashboard; the dashboard must
  be served from the output directory (zdata.js sits beside dashboard/) for
  the screenshots to match the code.
- Screenshots ship in the repo as single-line base64 (`screenshots/*.png.b64`)
  because the GitHub push path cannot carry binary files; `main.ts` decodes
  them into the output's `screenshots/` as PNGs at runtime (pure decode,
  byte-identical to the originals — verified by sha256 after the change).
  Re-shot for radar-7 at 1440×900 viewport (all three 1440×900, each under
  512 KiB, per the site's screenshot gate).
- The model is deliberately simple — one feature — because that is what
  survives out of sample; the experiment table above is the evidence. The
  remaining error is large (median ×3.5), so the board should be read as a
  ranking under wide uncertainty, with the bootstrap rank band as the
  stability check and the p10–p90 interval (±×10.49) as the value range.
- The snapshot is one day. A protocol can launch, be acquired or wind down
  the next day; the board does not update itself.
- Farm costs are small next to the expected values: capital is $50–$250
  plus a few dollars of gas, while every row's fitted launch value is in the
  millions, so every row clears its own farm cost by a wide margin — at
  least 717× even at the bottom of its prediction interval. The binding
  uncertainty is the fitted value itself (median error ×3.5) and the token
  odds — not the cost.
- The agreement check shows the ranking is robust to the model, but the
  median rank still moves 12 places between the two models — the middle of
  the board is the least certain part of it, and the top 10 is where the two
  models agree most (7 of 10 shared).

## Build checks (13, all must pass)

1. 198 ranked rows. 2. Watchlist 40/40. 3. Census sums to 758.
4. Leave-one-out R² > 0. 5. Agreement ρ ≥ 0.8 and top-10 overlap ≥ 5.
6. |growth r| < 0.2 and |log-age r| < 0.2. 7. Odds held-out Brier beats the
global rate. 8. Odds 5-fold mean Brier beats the global rate.
9. Interval coverage on both held-out splits in [0.6, 1]. 10. Value held
out twice: both R² > 0. 11. Value 5-fold CV: mean R² > 0 and every fold
positive. 12. Rank 1 is Sentora Curator. 13. Every row's bottom-of-interval
expected value clears its farm cost by at least 100×.
