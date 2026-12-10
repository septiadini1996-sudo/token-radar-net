# Token Radar: Every Value Term Earned by One Rule — 758-Protocol Ledger, Brier 0.205, Verdicts Priced Net, Every Row Recomputed on the Page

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
the model: log₁₀ market cap = **3.3427 + 0.5266 × log₁₀ TVL − 1.6376 × clipped 7-day change
− 0.0740 × log1p(age in days)** plus a per-category offset — the category's mean residual, shrunk
toward zero by n/(n+4). Graded honestly, out of sample:

- **Leave-one-out median |log₁₀ error| 0.5826**, over all 128 refits.
- Walk-forward: fit on small TVL, test on large — **0.6272**; fit on large, test on small — **0.6014**.
- **One acceptance rule judges every term**: a term is accepted when it improves the small→large
  walk-forward split — the direction a radar actually predicts, from small protocols toward launch
  values — and does not worsen leave-one-out by more than **0.05 log₁₀**.
- β on TVL does the heavy lifting (LOO 0.5804 → 0.5313 on its own). **Category offsets pass the
  rule**: small→large improves 0.7161 → 0.6362 (−0.0799) while LOO worsens +0.0493, inside the
  tolerance. **Clipped 7-day growth and log age pass the same rule**: small→large improves
  0.6362 → 0.6272 (−0.0090) while LOO worsens only +0.0020 — so growth and age are in the price,
  with the coefficients the comps fit (growth negative: on the traded comps, a hot week prices a
  launch lower, not higher). **A class penalty fails the same rule** — small→large worsens
  0.6362 → 0.6519 — and stays out.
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

**Farm ≥ $25/h, Thin ≥ $5/h, else Skip.** The result: **Farm 24 · Thin 50 · Skip 124**. The verdicts do
not repeat the value ranking: 27 of the 50 highest-valued rows are not Farm — their odds or their
chain's gas eat the plan — while a row at rank #66 (Loopscale Lending, 79.2% token odds) Farms at $31.74/h on $50 of capital. Every row's detail view prints the whole computation: odds, gross, gas,
fees, active minutes, net.

## Recomputed on the page

The dashboard is a second implementation of both models. `data.js` carries the fitted coefficients
at full precision — the value line and its category offsets, the odds weights with the feature
scaling and category token rates they were fit under, the verdict's priced constants — and the page
recomputes every row's implied value, token odds, net per hour and verdict from those coefficients
and the row's own record, then compares against the board. A KPI chip on frame 1 prints the result:
**✓ 198/198 recomputed**, agreeing to the dollar, the cent and the verdict; a row that disagreed
would be named. Each detail view shows the value formula with every term's number and the odds
logit term by term. The board sorts from its column headers, filters by verdict, category and
**chain**, can show the traded comps labelled TRADED and never ranked, pins up to three rows into
a **compare panel**, exports the filtered rows as **CSV**, and the evidence tab carries a **model
sandbox** — priced share, Farm/Thin lines and a gas multiplier repricing all 198 verdicts live
through the same recompute functions.

## The dossier

Frame 1 carries one KPI chip row before the board — **758 accounted**, **✓ 198/198 recomputed**,
**Brier 0.2050 vs 0.2483**, the verdict counts, **integrity rebuilt twice** — each chip opening its
detail on click, so the board itself starts high on the frame with 25+ rows visible. Behind the
board: a detail view per protocol with the value formula term by term, the odds logit and the
verdict arithmetic; the sandbox and the two ablation tables under the printed acceptance rule; the
ledger frame; and the model printed against the market on the 24 largest traded comps — errors
included.

## Run it

```bash
node main.ts --input <path-to-snapshot.json>
```

Node 22, no dependencies, no network. It writes `board.json`, `data.js`, the dashboard and the
screenshots to the output directory (`MAKEFUN_OUTPUT_DIR` or `./out`), and refuses to print a board
that fails its own gate.
