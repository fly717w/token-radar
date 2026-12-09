# Token Launch Radar — how this board works (model radar-2)

This dashboard ranks protocols whose token does not exist yet by an implied
value computed only from the sealed snapshot's own figures. It is one static
page: no framework, no network, no fetch. Everything on screen is rendered by
app.js from data.js, which the entry's program writes from the same board the
scorer checks, so the screenshots and the code cannot disagree.

## Coverage

- The snapshot holds 758 protocols. The house watchlist (40 protocols at or
  above the $50M TVL floor) is the floor of the board, never the ceiling:
  every watchlist slug is ranked, always.
- Below the floor the radar adds 160 early finds: pre-token protocols chosen
  by the model's own implied value, not by raw TVL, so a fast-growing
  $8M protocol can outrank a stagnant $40M one. Protocols whose token already
  trades are never mixed into the ranking; they sit in the separate Live
  tokens view at the market's own prices.

## The value model

implied = TVL x base x growth x maturity, where

- base = 0.25 (the house anchor) x a sector factor x a breadth factor.
  The sector factor prices one dollar of TVL the way token markets do:
  derivatives and DEX fee streams at 1.20 / 1.15, lending and risk curation
  at 1.05, custody-like TVL (liquid staking, bridges, wrappers) at
  0.90 / 0.85, everything else at 1.00. The breadth factor adds 2% per
  chain beyond the first, capped at +10%, for distribution reach.
- growth = 1 + clamp(7-day TVL change, -60%, +120%) / 100 x 0.5.
- maturity = 0.6 + min(age in days, 1095) / 1095 x 0.4; a protocol with no
  listing date is scored as 365 days old. Time running with no token is
  evidence: it survived, and its launch is closer.

Every board row records its own effective base multiple and both other
multipliers, so any implied value can be recomputed from the row alone; the
detail view shows that arithmetic explicitly. No protocol name is
special-cased anywhere in the code: one function, impliedValue in the
model, scores every row.

## Farm plans

Each protocol carries a plan of 5 to 7 steps generated from its own record:
the core action follows its category (supply, provide liquidity, stake,
bridge, deposit), the capital tier follows its TVL, gas figures follow the
chain's fee class (Ethereum dollars, L2s cents), multi-chain protocols get a
second-chain footprint step, and the holding window follows the protocol's
age. Every step states what it costs and how long it takes.

## Reading the page

Sort by any column, filter by category, chain or segment (watchlist, early
finds, live tokens), search by name, and open any row for its detail view:
the factor-by-factor decomposition of its implied value and its full farm
plan. Signal badges are computed, not assigned: Momentum (7-day growth at
least +20%), Cooling (at most -15%), New (listed within 90 days),
Established (running at least two years), Accumulating (+5% or more).
