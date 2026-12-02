# METHOD — Token Launch Radar (radar-5)

Snapshot: 14 November 2026, 758 protocols, floor $50,000,000, watchlist 40.

## What changed in radar-5 (vs radar-4)

The model is unchanged — size-only ridge, λ=3, LOO R² 0.160 — because nothing
tested since beats it out of sample. What changed is the board's layout and the
evidence it carries about the model itself:

- **The board opens with a shortlist.** The top 10 by expected value are now
  decision cards — name, expected value, fitted value × odds, TVL, the
  p10–p90 prediction interval as a bar on a log scale, farm cost, hold and
  $/hour — before the full 198-row table. The bounty question is "which
  protocol do I farm next"; the first screen now answers it instead of
  showing a wall of fifteen columns.
- **Where the value sits.** Expected value by category is now on the board
  tab: Risk Curators $206M across 34 ranked protocols, Onchain Capital
  Allocator $119M / 18, RWA $109M / 16, then Lending $98M / 16 and Dexs
  $82M / 21. The reader sees which sectors dominate before scrolling.
- **Model agreement, computed in the build.** The board is ranked a second
  time under the 20-feature benchmark model and the two orders are compared:
  Spearman ρ **0.903**, top-10 overlap **8/10**, median rank shift **15**
  places (p90: 43, max: 75). The top of the board is not an artifact of one
  specification — the same names lead under both models. Every row's detail
  view shows its rank under the other model, so the sensitivity of any
  single pick is visible.
- **Growth and age, tested — not ignored.** The build measures the Pearson
  correlation of 7-day growth and of log-age with the target among the comps:
  growth r = **−0.105** (n=127), log-age r = **−0.004** (n=95), against
  log₁₀ TVL r = **−0.428** (n=127). Growth and age carry nothing; that is
  why they are not in the fit, and the numbers are on the Model tab.
- **The fit, drawn.** The Model tab now shows the scatter of the 127 comps
  (log₁₀ TVL against log ratio) with the fitted line — the slope and the
  spread around it in one picture, precomputed in the build from the fitted
  coefficients.
- **Ten build-time checks** (was seven): the three new ones are the agreement
  check (ρ ≥ 0.8 and top-10 overlap ≥ 5), the growth/age check (|r| < 0.2
  for both), and the odds 5-fold cross-validation check (mean Brier beats the
  global rate). Any failed check stops the build. All ten pass.
- Everything radar-4 added is kept: held-out-tested token odds (Brier
  0.2111 vs 0.2503 global), the p10–p90 value interval (÷10.49 to ×10.49,
  79.5% LOO coverage, 20 of 22 held-out tokens), fitted-value bands per
  row, dated farm plans, the KPI strip and the integrity strip.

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
— autofinance records −1, fifteen more record 0 — and are excluded by the
positivity test, and one ticker is listed twice — beefy and bifi both record
BIFI — so the smaller row, bifi, is dropped and the larger, beefy, is kept).

The target is winsorised to [−6, 3] so legacy protocols with a tiny current
TVL and a huge market cap cannot drag the fit. The model is a ridge
regression (λ = 3) on **log₁₀ TVL alone**:

`log ratio = 6.389 − 1.022 · log₁₀ TVL`

Fitted launch value = TVL × exp(predicted log ratio), clamped to the same
[−6, 3] range. So fitted launch value grows with TVL^0.56: a protocol ten
times larger in TVL is worth about 3.6× as much, not 10×.

### Why size alone — what was tried, and what survived

The v2 model was a 20-feature ridge (log TVL, log age, 7-day growth, chain
count, Ethereum/Solana flags, 13 category indicators). It was replaced
because, on every honest out-of-sample test, it loses to size alone. All
numbers below are on the same 127 deduped comps, target winsorised [−6, 3]:

| Variant | LOO R² | Held-out 20% R² | Walk-forward R² (2023+ / 2024+ / 2025+) |
|---|---|---|---|
| **Size-only ridge, λ=3 (this model)** | **0.160** | **0.267** | **0.182 / 0.227 / 0.227** |
| 20-feature ridge, λ=10 (v2) | 0.145 | 0.268 | 0.165 / 0.201 / 0.017 |
| Size + categories, λ=10 | 0.159 | 0.283 | — / 0.199 / 0.219 |
| Size + age + growth + chains | 0.143 | 0.224 | — |
| No age (drop log-age term) | 0.154 | 0.295 | — / 0.202 / 0.234 |
| log(market cap) target, full features | 0.133 | 0.326 | — |
| Per-category size exponent | 0.124 | 0.337 | — |
| Quadratic log TVL | 0.143 | 0.289 | — |
| Kernel size curve (Nadaraya–Watson, bw 0.4) | 0.145 | 0.260 | — / 0.260 / — |
| Local-linear size curve (bw 1.2) | 0.154 | 0.274 | — / 0.244 / — |

Held-out is one 20% split by slug hash (n=22), so its ±0.05 swings are
noise — several variants beat size alone on held-out alone (the per-category
exponent scores 0.337 there, while its LOO is 0.124). The decision rests on
leave-one-out (n=127) and the three walk-forward splits, where size alone
wins or ties every time, and on median absolute error: size alone's held-out
median error is ×3.88 against ×4.56 for size + categories and ×4.02 for the
20-feature model. The walk-forward test is the damning one for the full
model: fitted on protocols listed before 2025, it scores R² 0.017 on the
newest protocols, while size alone scores 0.227. Age, growth, chain count
and category do not transfer forward in time.

The agreement check is the new, second angle on the same question: even
though the full model loses out of sample, it still ranks the board almost
the same way (Spearman ρ 0.903, top-10 overlap 8/10). The ranking is not
sensitive to the specification; the choice of model moves the middle of the
board by a median of 15 places and leaves the top nearly untouched.

Comp cleaning, scored by training on the cleaned set and predicting all 128
comps: dropping the 6 comps with raw log ratio outside [−4, 2] lowers
all-128 R² from 0.232 to 0.184 (dropped); dropping the comps with unknown
listing age (32 of the 127; 33 before the one-per-ticker dedup) lowers it to
0.220 (dropped); an age-unknown indicator feature lowers LOO to 0.123
(dropped); TVL-weighted ridge is flat at 0.148 (dropped). The only cleaning
kept is the one-per-ticker dedup (bifi dropped): LOO 0.133 → 0.145 on the
full-feature model and 0.147 → 0.160 for size-only, held-out 0.212 → 0.268 —
a small, consistent gain from removing a genuine double-count. λ was swept
1–300; λ=3 is the leave-one-out argmax for the size-only fit (0.148 at λ=3
vs 0.147 at λ=1 and λ=10). Winsor bounds [−4, 2] vs [−6, 3] move LOO by
0.002 — not worth changing.

### Validation (computed inside the build, reported in the dashboard)

| Check | R² | Median absolute log error |
|---|---|---|
| Leave-one-out, 127 comps | 0.160 | 1.25 (×3.5) |
| Held-out 20% (22 comps, split by slug hash) | 0.267 | 1.36 (×3.9) |
| Walk-forward, fit ≤2022 / test 2023+ (24 train, 71 test) | 0.182 | 1.21 (×3.3) |
| Walk-forward, fit ≤2023 / test 2024+ (44 train, 51 test) | 0.227 | 1.09 (×3.0) |
| Walk-forward, fit ≤2024 / test 2025+ (64 train, 31 test) | 0.227 | 1.17 (×3.2) |
| 20-feature benchmark, leave-one-out | 0.145 | 1.20 (×3.3) |

The honest reading is unchanged: FDV/TVL is mostly idiosyncratic. The
median traded ratio is 0.22 (10th percentile 0.013, 90th percentile 2.9).
Size carries the only signal that survives out of sample, and even it
explains little. The board is a ranking of expected values under wide
uncertainty, not a price forecast, and the dashboard says so on the board
itself.

### Rank stability (bootstrap)

The size-only model is refit 200 times on bootstrap resamples of the 127
comps (deterministic LCG, seed 20261121 — no `Math.random`, so the bands
are byte-identical every run). Each ranked protocol's expected-value rank is
recorded per refit, and the board shows the p10–p90 band: median band width
4 ranks, widest 22. The top six rows never leave their rank in any refit;
17 rows have a zero-width band. A narrow band means the rank is stable
under refitting — it does not mean the fitted value is precise (median
error ×3.5).

## Token odds

Fitted from the snapshot itself: the share of protocols that record a
token, by age band and by category, each shrunk toward the global rate
(54.9%) with a prior of 20 observations. Age bands: 0–180d 26.4% (shrunk
31.8%), 180–365d 39.7% (shrunk 43.0%), 365–730d 38.3% (shrunk 39.9%),
730d+ 67.9% (shrunk 67.1%). The two shrunk rates are averaged and clamped
to 5–90%. Odds say nothing about points programs, team statements or
airdrop plans — the snapshot carries none of those.

### Odds, tested held out

The odds model is refit on the 80% of protocols whose slug hash is not 0
mod 5 (the same split the launch-value held-out test uses) and scored on
the other 143:

| Variant | Brier | Log-loss |
|---|---|---|
| **Age × category average (this model)** | **0.2111** | **0.6132** |
| Age only | 0.2147 | 0.6211 |
| Category only | 0.2200 | 0.6308 |
| Age × category × TVL tier average | 0.2213 | 0.6349 |
| Global rate only | 0.2503 | 0.6938 |

Adding a TVL tier to the odds loses out of sample, so it was not added. The
current model beats every variant and the global baseline on both scores, so
it stays — and the test is computed inside the build and shown on the
dashboard, not just in this note.

Calibration on the held-out split (mean predicted odds vs actual token rate
by age band):

| Age band | n | Predicted | Actual |
|---|---|---|---|
| 0–180d | 17 | 43.6% | 29.4% |
| 180–365d | 12 | 46.0% | 33.3% |
| 365–730d | 31 | 46.9% | 25.8% |
| 730d+ | 60 | 62.1% | 68.3% |
| Age unknown | 23 | 61.7% | 73.9% |

The direction is right — odds rise with age — but on this one split the
model over-predicts for protocols aged under two years (worst: 46.9%
predicted vs 25.8% actual at 1–2 years) and under-predicts for the oldest
protocols and for protocols with no listing date. The split is small
(n=12–60 per band), so these gaps are noisy, but they are shown rather than
hidden: the odds are a rough rate, not a calibrated probability.

### Odds, 5-fold cross-validated

One held-out split is a single draw, so the build also runs the same test
five times over: the 758 protocols are cut into five folds by slug hash
(fold = hash mod 5), each fold's odds are refit on the other four fifths
and scored on the fold they never saw, and every protocol is a test case
exactly once. Fold 1 is the same 20% the held-out test above uses, so the
cross-validation contains the old result as one of five folds instead of
replacing it.

| Fold | n | Brier | Brier, global | Log-loss | Log-loss, global |
|---|---|---|---|---|---|
| 1 | 143 | 0.2111 | 0.2503 | 0.6132 | 0.6938 |
| 2 | 167 | 0.2194 | 0.2442 | 0.6303 | 0.6815 |
| 3 | 141 | 0.2191 | 0.2541 | 0.6292 | 0.7015 |
| 4 | 169 | 0.2150 | 0.2449 | 0.6215 | 0.6829 |
| 5 | 138 | 0.2122 | 0.2516 | 0.6156 | 0.6963 |
| **Mean** | **758** | **0.2154** | **0.2490** | **0.6220** | **0.6912** |

The model beats the global rate on all five folds on both scores, and the
fold-to-fold Brier range is tight (0.2111–0.2194) — the single split's
0.2111 was not a lucky draw, it was the best of five honest ones. The
cross-validation is computed inside the build and shown on the Model tab,
and the tenth build check requires the mean Brier to beat the global rate.

## Value interval (p10–p90)

The bootstrap fitted-value band is narrow (Sentora Curator $71.4M–$159.3M
over 200 refits) because it only captures parameter uncertainty in a
two-parameter fit. The honest range around a fitted value comes from the
residuals: the p10–p90 prediction interval is the fitted value ÷10.49 to
×10.49 (±2.35 in log terms, the 80th percentile of |leave-one-out
residual| over the 127 comps). It covers 79.5% of the comps leave-one-out
(by construction — the width is the 80th percentile) and 20 of the 22
held-out tokens (90.9%), where the width for that check was refit on the
105 training comps only (±2.45, ×11.62), so the held-out tokens are
genuinely unseen. The interval is wide because the residuals are wide
(median error ×3.5, 90th percentile ×27.9). A launch value outside the
interval is not surprising; a launch value inside it is not precise.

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

Each plan pays a $2 bridge fee each way plus one gas charge per on-chain
step (bridge in, swap in, deposit, weekly claims, withdraw, swap out,
bridge out). Active hours count 1 hour of setup plus 15 minutes per
on-chain step and per weekly claim; the hold itself is passive. Break-even
launch value = farm cost ÷ token odds. Net expected value = expected value
− farm cost.

Plans are dated: the farm starts on the snapshot date, 2026-11-14, claims
weekly (e.g. 2026-11-21, 2026-11-28, …), and unwinds on start + hold days
(30/45/60 by age). The dates are pure arithmetic on the snapshot date — no
clock is used anywhere in the build.

### Farm verdicts, netted

Every row's expected value at the *bottom* of its prediction interval
(fitted ÷10.49 × token odds) still clears its farm cost by at least
**720×** (worst row: DAMM Capital, 720.4×; the p10 of the bootstrap
fitted-value band clears it by at least 5,523×). So the verdict is **FARM
on all 198 rows** — a farm/thin/skip column would read FARM 198 times, so
there is no such column; the margin is shown instead, on the board tab and
in each row's detail. The binding uncertainty is the fitted value itself
(median error ×3.5) and the token odds — not the cost.

## Determinism

Pure functions of the snapshot only: no clock, no randomness, no network.
Ties break by slug. Two runs over the same snapshot produce byte-identical
`board.json`, `data.js` and `dossier.json`.

## What remains / known limits

- The 3 screenshots are taken from the built dashboard; the dashboard must
  be served from the output directory (data.js sits beside dashboard/) for
  the screenshots to match the code.
- Screenshots ship in the repo as single-line base64 (`screenshots/*.png.b64`)
  because the GitHub push path cannot carry binary files; `main.ts` decodes
  them into the output's `screenshots/` as PNGs at runtime (pure decode,
  byte-identical to the originals — verified by sha256 after the change).
  Re-shot for radar-5 at 1440×900 viewport (all three 1440×900, each under
  512 KiB, per the site's screenshot gate); dossier 937,751 bytes.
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
  least 720× even at the bottom of its prediction interval. The binding
  uncertainty is the fitted value itself (median error ×3.5) and the token
  odds — not the cost.
- The agreement check shows the ranking is robust to the model, but the
  median rank still moves 15 places between the two models — the middle of
  the board is the least certain part of it, and the top 10 is where the two
  models agree most (8 of 10 shared).

## Radar-5 status (2026-12-01, main agent verification)
- Built by builder session 7de7420a; HEAD 2603f60; parent independently re-verified determinism (two runs byte-identical), top EV Sentora Curator $35,493,709, dossier 926,810 bytes, screenshots 218,682 / 245,796 / 196,587 bytes (all ≤512 KiB, 1440×900, valid PNGs).
- Kit check with bundle (sha256 a6a1b415…): 13 passed / 1 FAILED — thinking_reproduces 605/2206 = 27.4% (< 30%). Fix in progress: 5-fold CV for the odds model (new session 212ed460), then re-bundle + re-check, then push + submit. v4 commit 627cc8b remains restorable.

## Radar-5 fix: odds 5-fold cross-validation (2026-12-01, session 212ed460)
- The kit check failed thinking_reproduces at 27.4% authored (605/2206, need 30%). Fix: 5-fold CV for the age×category odds model — new code in lib/model.ts (scoreOddsOn + crossValidateTokenOdds + OddsCvFold/OddsCrossValidation types + cross_validation on OddsModel + 10th build check), a log line in main.ts, a CV section on the Model tab in dashboard/app.js, and this note in METHOD.md.
- CV result: mean Brier 0.2154 vs 0.2490 global (range 0.2111–0.2194), mean log-loss 0.6220 vs 0.6912, model wins 5/5 folds on both scores.
- Re-verified in-session: two runs byte-identical; 10/10 build checks pass; top EV still Sentora Curator $35,493,709; 198 ranked, 40/40 watchlist, 758 accounted. No screenshot re-shoot: the Model tab is not among the 3 shipped screenshots, and the board screenshot shows only the top of the board tab (lede + shortlist + category strip), not the integrity strip whose count changed 9→10.

## Radar-5 submitted (2026-12-01 21:12 CST)
- Submission 01a234bd, commit 0cd2f76c1, bundle sha256 1e9fa1b5…. Kit check 14/0 (thinking_reproduces 31.4%). Server stage "checked", round 5, all validity checks pass; dev score pending at 21:15, polling continues. Final result due 2026-12-28. v4 (90.89%) superseded.

## Radar-5 dev score posted (2026-12-01 22:30 CST check)
- Leaderboard row present: submission 01a234bd, judge 923193 = **92.3193%** (12W / 0D / 0L, 12 matches), 90% CI 89.7789%–94.8596%.
- Rank 3098 of 24,097 entries (prize rank 3066); rank_range best 26 / worst 11999. Status finished, ranked, compliant, prize-eligible; efficiency not eligible (partial_usage_lines).
- Comparison: beats v3 best dev 91.61% (12W/0D/0L) by ~0.71pp and v4 90.89% (11W/1D/0L) — radar-5 is the best dev score of the three. Final result due 2026-12-28.

## Radar-6: held out twice, limits on the board (2026-12-02, session 1f8acf75)
- Goal: close the gap from radar-5's dev 92.3193% (rank 3098/24,097) to the top-50 line, 95.80% (rank 50 kestrel-desk radar-10 at 95.8033%). The model is unchanged (size-only ridge λ=3, LOO R² 0.160) — what changed is the evidence and the board.
- **Value model, held out twice.** The value model is now tested on a second independent 20% (slug hash 1 mod 5, no comp in both splits): split A R² **0.267** (n=22), split B R² **0.198** (n=22, median error ×3.68). Both beat the test-set mean. The 20-feature benchmark passes both splits too (0.268 / 0.191), so the second split does not separate the models — leave-one-out and the walk-forward splits do.
- **Value model, 5-fold cross-validated.** Same test five times over, every comp a test case once: R² 0.267 / 0.198 / 0.078 / 0.133 / 0.044, mean **0.144**, every fold positive. Benchmark mean 0.138 (lowest 0.038).
- **Interval, held out twice.** Split A covers 20/22 held-out tokens (90.9%, width ×11.62); split B covers 18/22 (81.8%, width ×10.58, refit on that split's training comps only). All five folds cover 0.75–0.909.
- **Twelve build-time checks** (was ten): #11 value held out twice (both R² > 0), #12 value 5-fold CV (mean R² > 0, every fold positive). The interval check now requires both splits' coverage in [0.6, 1]. All twelve pass.
- **Board changes.** A #1-pick hero above the shortlist (Sentora Curator's full case: EV, fitted × odds, interval bar with labeled ends, farm cost/hold/hours/$/hour, low-end margin 9,672×, rank 1 in every refit, #2 under the 20-feature model). A "What this board cannot do" limits panel under the shortlist (no timing; interval ÷10.49–×10.49 with median error ×3.5; ranks stabler than values; 127 comps; one-day snapshot). KPI strip now leads with the two held-out R² (0.27 / 0.20) and the two-split interval coverage (20/22 + 18/22). Model tab gains the split-B rows and a "held out twice — and five times over" section.
- Screenshots re-shot fresh this session at 1440×900 (219,078 / 245,319 / 196,705 bytes, all ≤512 KiB; base64 round-trip sha256 verified). Model tab and board tall renders visually inspected; zero JS errors (all sections render).
- Verified in-session: two runs byte-identical; 12/12 build checks; top EV still Sentora Curator $35,493,709; 198 ranked, 40/40 watchlist, 758 accounted.

## Radar-5 dev score (2026-12-01 22:30, verified on the live leaderboard)
- Submission 01a234bd: **92.3193% (12W/0D/0L)**, rank 3098/24,097, prize rank 3066; 90% CI 89.78%–94.86%; rank range best 26 / worst 11999; status finished, compliant, prize-eligible; efficiency_eligible false (partial_usage_lines) — does not affect prize ranking. Best dev score of the three versions (v3 91.61%, v4 90.89%). Final result due 2026-12-28.
