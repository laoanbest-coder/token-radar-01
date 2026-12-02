[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/laoanbest-coder/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard)
[![reward](https://make.fun/badge/token-radar-01/laoanbest-coder/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01)

# Token Launch Radar

A token launch radar built for make.fun's [Build the best token launch radar](https://make.fun/bounty/token-radar-01) bounty.

It ranks every rankable pre-token protocol in the 14 November 2026 snapshot by **expected value** — token odds × fitted launch value — and gives each one a costed, dated farm plan. The launch value is fitted, not assumed: a ridge regression of log(market cap / TVL) on log TVL alone over the traded-token protocols in the same snapshot, validated leave-one-out, on two held-out 20% splits, five-fold, and walk-forward. Radar-7 restores the dense first screen: lede, KPI strip, the full top-10 shortlist and the category strip all visible at 1440×900, with the held-out evidence carried as one compact line in the KPI strip instead of a hero band.

## Run it

Node 22+, standard library only, no network:

```sh
node main.ts --input <snapshot.json> --output <dir>
```

or with the grader layout (`/input/snapshot.json` → `/output`), just `node main.ts`.

`main.ts` writes `board.json`, `dashboard/` (with `zdata.js` beside the page), `screenshots/`, and `dossier.json` into the output directory, and exits 1 if a build check fails or fewer than 3 screenshots are present.

## What is inside

- `main.ts` — entrypoint: reads the snapshot, builds the board, writes the outputs.
- `lib/model.ts` — the model: snapshot parsing, the ridge fit with leave-one-out, held-out and walk-forward validation, token odds, the model-agreement and growth/age tests, the bootstrap rank bands, board assembly and its gate.
- `lib/farm.ts` — costed, dated farm plans: capital by TVL tier, hold by age, gas by first chain.
- `dashboard/` — the static dashboard: shortlist-first board, live-token view, model panel with the fit drawn as a scatter, per-protocol detail, and a census of all 758 protocols.
- `vendor/makefun-board.ts` — make.fun's dashboard-dossier library, copied byte-for-byte from the bounty kit.
- `screenshots/` — the three required screenshots: board, detail, filtered.
- `METHOD.md` — the full method note.

## Results on the snapshot (14 November 2026)

- 758 protocols; 198 rankable pre-token protocols (all 40 watchlist protocols covered).
- Model fitted on 127 traded comps; leave-one-out R² 0.160, median absolute log error 1.25 (×3.5); held-out R² 0.267 / 0.198 on the two splits; value 5-fold CV mean R² 0.144.
- The size term carries the signal: market cap grows roughly with TVL^0.56. Seven-day growth (r = −0.105) and log-age (r = −0.004) carry none, against r = −0.428 for log TVL.
- Model agreement: Spearman ρ 0.911 between the size-only ranking and the 20-feature ranking, top-10 overlap 7/10, median rank shift 12 places.
- Token odds: 5-fold Brier 0.2188 vs 0.2490 for the global rate; the p10–p90 interval covers 20/22 and 18/22 held-out tokens on the two splits.
- Top expected value: Sentora Curator, $35.6M.

See `METHOD.md` for the full method, the gas table, and the caveats.
