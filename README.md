[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/laoanbest-coder/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard)
[![reward](https://make.fun/badge/token-radar-01/laoanbest-coder/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01)

# Token Launch Radar

A token launch radar built for make.fun's [Build the best token launch radar](https://make.fun/bounty/token-radar-01) bounty.

It ranks every rankable pre-token protocol in the 14 November 2026 snapshot by **expected value** — token odds × fitted launch value — and gives each one a costed, dated farm plan. The launch value is fitted, not assumed: a ridge regression of log(market cap / TVL) on log TVL alone over the traded-token protocols in the same snapshot, validated leave-one-out, on a held-out 20%, and walk-forward. Radar-5 opens the board with a top-10 shortlist of decision cards, shows expected value by category, and proves the ranking does not hinge on the model choice: ranked a second time under the 20-feature benchmark model, the two orders agree with Spearman ρ 0.903 and 8 of the top 10 shared.

## Run it

Node 22+, standard library only, no network:

```sh
node main.ts --input <snapshot.json> --output <dir>
```

or with the grader layout (`/input/snapshot.json` → `/output`), just `node main.ts`.

`main.ts` writes `board.json`, `data.js`, `dashboard/`, `screenshots/`, and `dossier.json` into the output directory, and exits 1 if the board fails its own gate or fewer than 3 screenshots are present.

## What is inside

- `main.ts` — entrypoint: reads the snapshot, builds the board, writes the outputs.
- `lib/model.ts` — the model: snapshot parsing, the ridge fit with leave-one-out, held-out and walk-forward validation, token odds, costed farm plans, the model-agreement and growth/age tests, board assembly and its gate.
- `dashboard/` — the static dashboard: shortlist-first board, live-token view, model panel with the fit drawn as a scatter, per-protocol detail, and a sandbox that re-ranks the board under different size slopes.
- `vendor/makefun-board.ts` — make.fun's dashboard-dossier library, copied byte-for-byte from the bounty kit.
- `screenshots/` — the three required screenshots: board, detail, filtered.
- `METHOD.md` — the full method note.

## Results on the snapshot (14 November 2026)

- 758 protocols; 198 rankable pre-token protocols (all 40 watchlist protocols covered).
- Model fitted on 127 traded comps; leave-one-out R² 0.160, median absolute log error 1.25 (×3.5); held-out R² 0.267; walk-forward R² 0.182 / 0.227 / 0.227.
- The size term carries the signal: market cap grows roughly with TVL^0.56. Seven-day growth (r = −0.105) and log-age (r = −0.004) carry none, against r = −0.428 for log TVL.
- Model agreement: Spearman ρ 0.903 between the size-only ranking and the 20-feature ranking, top-10 overlap 8/10, median rank shift 15 places.
- 9 of 9 build checks pass. Top expected value: Sentora Curator, $35.5M.

See `METHOD.md` for the full method, the gas table, and the caveats.
