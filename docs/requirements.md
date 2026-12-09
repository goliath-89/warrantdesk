# Warrant Desk — Requirements

Version 1.0 · 9 December 2026 · written after the fact from v3.0.0 (README, `engine/`, `index.html`, workflows)

This is the living spec. Add a row when you plan something, and change its **Status** as you build it.
The Active projects dashboard reads the Status column to work out how far along the app is, so keep to
these five words:

| Status | Meaning |
|---|---|
| Done | Built and in the app or pipeline today |
| Partial | Some of it exists; the note says what is missing |
| To build | Planned, not started |
| Needs you | Blocked on a decision or input only you can give |
| Dropped | Decided against; kept so the reason is not lost |

Progress = Done ÷ (all rows − Dropped). Partial counts as not done.

## 1. Purpose

A personal desk for trading Macquarie HSI warrants on Bursa Malaysia. Once each trading day, before the
Hong Kong open, it makes **one decision** (long, short or stand aside), picks the warrant to use, and sets
entry, stop and target. After the close it scores that decision against what HSI actually did. The scorecard
is the honest record of whether the engine has an edge, and the only number that matters.

## 2. Goals and non-goals

Goals
- G1. One clear decision per trading day, published before 08:45 MYT, with no screen-watching needed.
- G2. Every decision scored, including the days it stood aside, so the record cannot flatter itself.
- G3. Direction comes only from signals that held up in **both halves** of the 2-year research.
- G4. Size, stop, target and vehicle are rules, not judgement.
- G5. The app works on a phone, offline, from files the pipeline commits.

Non-goals
- NG1. Placing orders. The desk advises; you execute at your broker.
- NG2. Intraday trading or more than one position at a time.
- NG3. Products other than HSI warrants (no single-stock warrants, no futures).

## 3. Functional requirements

### FR-1 Daily decision pipeline

| ID | Requirement | Priority | Status | Note |
|---|---|---|---|---|
| FR-1.1 | Decide at 08:45 MYT on weekdays via GitHub Actions and commit `data/decisions/<date>.json` and `data/latest.json` | Must | Done | `decide.yml`, `engine/decide.js` |
| FR-1.2 | Score at 16:35 MYT against the actual OHLC and update `data/scorecard.json` | Must | Done | `engine/score.js` |
| FR-1.3 | Unit tests run before every pipeline run; a failing test stops the decision | Must | Done | |
| FR-1.4 | Every missing input is recorded in the decision file, never silently skipped | Must | Done | `engine/data.js` collects `errors` |
| FR-1.5 | Hong Kong holidays and early closes respected; extra holidays editable | Must | Done | `calendar.json` + Settings |
| FR-1.6 | Manual run from the Actions tab (decide, score or both) | Should | Done | `workflow_dispatch` |
| FR-1.7 | Alert you when a run fails or a data source is down | Should | To build | Today a failure is only visible in Actions |

### FR-2 Decision engine

| ID | Requirement | Priority | Status | Note |
|---|---|---|---|---|
| FR-2.1 | Direction only from HSI-native contrarian signals: >2 ATR stretch from 10-day mean, prior-day move >1 ATR, opening gap >0.5 ATR, VIX >25 | Must | Done | `engine/engine.js` |
| FR-2.2 | S&P, China ETF and 20-day momentum shown as context with weight 0 | Must | Done | No edge in either half |
| FR-2.3 | Event risk (rollover, holiday) sets size 1 / 0.5 / 0, never direction | Must | Done | |
| FR-2.4 | Conviction band (one, two, three+ signals) recorded with each call | Should | Done | Scored by band |
| FR-2.5 | Mirror-symmetry test: mirrored prices give mirrored calls | Must | Done | `engine/test.js` |
| FR-2.6 | Backtest gate: CI fails if v3 does not beat the v2.4.0 baseline | Must | Done | `ci.yml` |
| FR-2.7 | Walk-forward test on data the thresholds were not chosen on | Should | To build | Thresholds are in-sample today |
| FR-2.8 | Retire or re-tune a signal when its live hit rate falls below a set floor | Could | Needs you | Q2: what floor, over how many calls |

### FR-3 Trade plan and vehicle

| ID | Requirement | Priority | Status | Note |
|---|---|---|---|---|
| FR-3.1 | Entry at the pre-open futures level | Must | Partial | Backtest approximates it with the cash open |
| FR-3.2 | Stop at the nearer of 1×ATR(10) or −15% of premium; target 1.5×ATR | Must | Done | |
| FR-3.3 | Flat at the 3rd close at the latest; one position at a time | Must | Done | |
| FR-3.4 | Vehicle: same direction, ≥4 weeks to expiry, sensitivity ≤40, spread ≤1.5%, gearing 8–14×, locked for the week | Must | Done | |
| FR-3.5 | Live warrant universe from Macquarie, with a "why the top pick" explanation | Should | Done | |
| FR-3.6 | Backtest with real warrant prices instead of a synthetic 11× vehicle | Should | To build | Needs a stored history of warrant quotes |
| FR-3.7 | When stop and target are both touched in one session, decide the order from intraday data | Could | To build | Stop is assumed first today |

### FR-4 Scorecard

| ID | Requirement | Priority | Status | Note |
|---|---|---|---|---|
| FR-4.1 | Stand-aside days recorded, never scored as wins | Must | Done | |
| FR-4.2 | Direction judged from the decision price, so an overnight gap cannot count as a hit | Must | Done | |
| FR-4.3 | Paper P&L, payoff, max drawdown, results by band and direction | Must | Done | |
| FR-4.4 | Backfilled days flagged and shown apart from live days | Must | Done | `backfill: true` |
| FR-4.5 | Scorecard CSV export | Should | Done | |
| FR-4.6 | A go-live rule: the number of live called days and the hit rate needed before real money | Must | Needs you | Q1. 1 live day so far |

### FR-5 App: desk and market view

| ID | Requirement | Priority | Status | Note |
|---|---|---|---|---|
| FR-5.1 | Today's decision and plan as the first thing on the Desk tab | Must | Done | |
| FR-5.2 | HSI daily candles with support and resistance, 2W / 1M / 3M | Must | Done | |
| FR-5.3 | Decision history | Should | Done | |
| FR-5.4 | Morning briefing and "Ask the Desk" chat | Could | Done | Optional; needs your own AI API key |
| FR-5.5 | Level alert that fires once when HSI crosses a set level | Should | Done | In-app only |
| FR-5.6 | Push notification on the phone when the day's decision is published | Should | To build | |
| FR-5.7 | Stale-data warning after 10 minutes without fresh quotes | Should | Done | |
| FR-5.8 | Your notes per day | Could | Done | |

### FR-6 Simulator, portfolio and watchlist

| ID | Requirement | Priority | Status | Note |
|---|---|---|---|---|
| FR-6.1 | Position sizer and trade simulator with P&L vs exit level and a scenario table | Must | Done | |
| FR-6.2 | Suggest an ideal entry and exit for a chosen warrant | Could | Done | |
| FR-6.3 | Record, edit, close and delete trades; open positions and trade history | Must | Done | |
| FR-6.4 | Portfolio CSV export | Should | Done | |
| FR-6.5 | Watchlist with quote refresh | Should | Done | |
| FR-6.6 | Compare your real trades with the desk's calls for the same days | Should | To build | Shows whether you follow the desk and what it costs when you don't |

### FR-7 Data, sync and settings

| ID | Requirement | Priority | Status | Note |
|---|---|---|---|---|
| FR-7.1 | Installable PWA that opens offline | Must | Done | `sw.js`, `manifest.json` |
| FR-7.2 | Local storage with versioned schema; JSON export and import; wipe with confirmation | Must | Done | |
| FR-7.3 | Device sync through your own Cloudflare Worker | Could | Done | Optional |
| FR-7.4 | Feed health and API usage visible in Settings | Should | Done | |
| FR-7.5 | Manual OHLC entry as a fallback for support and resistance | Could | Done | |
| FR-7.6 | Rollback to v2.4.0 kept available | Should | Done | Tag `v2.4.0`, `index_v2.html` |
| FR-7.7 | Monthly position value available to Wealth Master | Could | Needs you | Wealth Master FR-8.5 / Q3: automatic pull, or one typed line a month |

## 4. Acceptance criteria

- AC-1. A decision file exists for every trading day, published before 09:15 HKT. Status: met since v3.0.0.
- AC-2. The live scorecard, not the backtest, beats the v2.4.0 baseline on hit rate and paper P&L over the
  go-live sample set by FR-4.6. Status: not yet measurable (1 live day).
- AC-3. No real-money trade before AC-2 holds.

## 5. Open questions

| ID | Question | Blocks |
|---|---|---|
| Q1 | How many live called days, at what hit rate and payoff, before trading real money? The backtest had 63 calls in 2 years, so 30 calls is about a year. | FR-4.6, AC-2 |
| Q2 | When should a signal be retired: below what live hit rate, over how many calls? | FR-2.8 |
| Q3 | Should Wealth Master pull positions automatically, or is one typed figure a month enough? | FR-7.7 |

## 6. Changelog

- 1.0 · 9 Dec 2026 · First version, written from v3.0.0 as built. 49 requirements: 39 Done, 1 Partial, 6 To build, 3 Needs you (80%).
