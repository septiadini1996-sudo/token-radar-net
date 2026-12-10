# Token Radar: 758-Protocol Ledger, Token-Odds Brier 0.205, LOO 0.58 — Farm Verdicts Priced Net, Every Row Recomputed on the Page

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/septiadini1996-sudo/token-radar-net/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/septiadini1996-sudo/token-radar-net/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

**Every protocol in the sealed DefiLlama snapshot, accounted for and ranked — and this edition prices
each farm verdict from the plan itself.** The snapshot holds 758 protocols. 416 already record a token.
144 are excluded by class: centralized-exchange products, liquid staking, bridges, restaked and wrapped
products — tokens of tokens, not launches. That leaves **198 pre-token protocols** to rank, and the
ledger is printed in the dossier so the accounting can be checked line by line.

## The value model

The 416 that already trade are the evidence. The **128** of them with both a TVL and a market cap train
the model: log₁₀ market cap = **3.0247 + 0.5223 × log₁₀ TVL** plus a per-category offset — the category's
mean residual, shrunk toward zero by n/(n+4). Graded honestly, out of sample:

- **Leave-one-out median |log₁₀ error| 0.5806**, over all 128 refits.
- Walk-forward: fit on small TVL, test on large — **0.6362**; fit on large, test on small — **0.5957**.
- β on TVL does the heavy lifting (LOO 0.5804 → 0.5313 on its own). Category offsets cost a little LOO
  (0.5806) and buy a lot of extrapolation in the direction a radar predicts (small→large 0.7161 →
  0.6362). A class penalty was tested and **rejected**: it worsens LOO to 0.5952 and splits both ways.
- Clipped 7-day growth and log age were tested the same way and **rejected**: LOO worsens 0.5806 →
  0.5826 and large→small worsens 0.5957 → 0.6014, even though small→large improves 0.6362 → 0.6272.
  A term that only helps one split is not evidence. **7d growth and age enter through the token odds
  and the verdict, not the price.**
- Only **18 of the 198 board rows (9.1%)** are priced by the pooled line alone; the rest carry a
  category multiple the market itself demonstrated.

## The token-odds model

Ranking value is not the same as ever launching. A logistic regression over all **758** protocols —
log TVL, age, chain count, 7-day change, the category's own token rate (re-fit inside every fold), and
a penalty flag for the wrapped / staked / exchange classes — grades at **leave-one-out Brier 0.2050**
against the base rate's 0.2483, a 17.4% improvement earned almost entirely by the category token rate;
the class penalty adds nearly nothing on top of it, and the evidence frame says so. Each board row's
odds are this model, fit on the whole universe, read off its own record.

## The verdicts — priced net, from the plan

Exp editions before this one priced a verdict from the implied value alone, so the verdict mostly
repeated the ranking. This edition computes each verdict from the row's own farm plan:

- **Expected** = token odds × **0.001%** of implied value — the share of a launch one small plan is
  priced against, printed as a parameter, the same for every row.
- **Gas** is priced by the plan chain's class: **Ethereum dearest** (fund $6, weekly action $12, $4 a
  week, claim $3), **Solana cheapest** ($1 / $2 / $1 / $1), every other chain on the standard schedule
  ($3 / $6–$8 / $2 / $1). The plan's five steps print their own gas, minutes and capital.
- **Fees** = a **0.5% round-trip fee** on the plan's capital ($50–$250 by TVL tier).
- **Net per hour** = (expected − gas − fees) over the plan's active minutes — setup, weekly actions
  and reviews, and the claim.

**Farm ≥ $25/h, Thin ≥ $5/h, else Skip.** The result: **Farm 22 · Thin 60 · Skip 116**. The verdicts no
longer repeat the value ranking: 29 of the 50 highest-valued rows are not Farm — their odds or their
chain's gas eat the plan — while a row at rank #53 (Figure Markets Prime, 66.5% token odds) Farms at
$28.68/h on $100 of capital. Every row's detail view prints the whole computation: odds, gross, gas,
fees, active minutes, net.

## Recomputed on the page

The dashboard is a second implementation of both models. `data.js` carries the fitted coefficients
at full precision — the value line and its category offsets, the odds weights with the feature
scaling and category token rates they were fit under, the verdict's priced constants — and the page
recomputes every row's implied value, token odds, net per hour and verdict from those coefficients
and the row's own record, then compares against the board. The strip on frame 1 prints the result:
**✓ 198 of 198 rows recomputed on this page**, agreeing to the dollar, the cent and the verdict; a
row that disagreed would be named. Each detail view shows the odds logit term by term — intercept,
log TVL, age, chain count, 7d change, category token rate — summing to the odds in the open. The
board sorts by rank, TVL, 7d change, implied value, token odds and net $/h from its column headers.

## The dossier

Frame 1 carries four strips before the board: the **ledger** (758 = 198 + 416 + 144, with every
excluded class counted), the **integrity strip** (the entry rebuilds board and dossier twice in-process
from the sealed snapshot and prints their sha256 checksums — byte-identical, or the build fails), the
**recomputed strip** (198 of 198 rows rebuilt in the browser from the exported coefficients), and
the **evidence strip** (β 0.5223, LOO 0.5806, Brier 0.2050, the verdict counts). Behind the board: a
detail view per protocol with the value decomposition and the odds logit term by term and the verdict
arithmetic line by line, the two ablation tables, the ledger frame, and the model printed against the
market on the 24 largest traded comps — errors included.

## Run it

```bash
node main.ts --input <path-to-snapshot.json>
```

Node 22, no dependencies, no network. It writes `board.json`, `data.js`, the dashboard and the
screenshots to the output directory (`MAKEFUN_OUTPUT_DIR` or `./out`), and refuses to print a board
that fails its own gate.
