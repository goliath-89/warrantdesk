/* Track record — pure. Splits every scored decision into LIVE (made by the scheduled job, committed to git)
   and REPLAY (backfill:true, replayed offline after the fact), and never mixes the two in one number.

   Per segment: calls, direction hit rate, paper P&L of filled trades, equity curve, max drawdown.
   Live only: how many trading days actually got a decision, how many of those were made before the
   09:30 HKT open, and a SHADOW P&L — what a call the engine wanted to trade but could not fill
   (no warrant passed the rules) would have made on the same synthetic 11× warrant the replay uses.
   Shadow is an estimate and is always reported apart from filled P&L. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.WDTrack = factory(root.WDEngine);
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';
  const OPEN_UTC = '01:30';                  // HK cash open 09:30 HKT = 01:30 UTC (HK has no DST)
  const sum = a => a.reduce((x, y) => x + y, 0);
  const pct = (a, b) => (b ? Math.round(a / b * 1000) / 10 : null);

  function curve(trades) {                    // trades sorted by date, each {date, pnlRM}
    let eq = 0, peak = 0, mdd = 0;
    const pts = trades.map(t => { eq += t.pnlRM; peak = Math.max(peak, eq); mdd = Math.min(mdd, eq - peak); return { date: t.date, exitDate: t.exitDate || null, pnlRM: t.pnlRM, equityRM: eq }; });
    return { points: pts, pnlRM: eq, maxDrawdownRM: Math.round(mdd) };
  }

  function timing(rec) {
    if (rec.backfill || !rec.generatedAt) return null;
    const open = Date.parse(rec.date + 'T' + OPEN_UTC + ':00Z'), at = Date.parse(rec.generatedAt);
    if (!isFinite(at)) return null;
    const mins = Math.round((at - open) / 60000);
    const src = (rec.sources && rec.sources.preOpen) || '';
    return { decidedAt: rec.generatedAt, minutesVsOpen: mins, onTime: mins < 0, preOpenFallback: /^last close/.test(src) };
  }

  /* what the synthetic 11× warrant would have made on a live call that was meant to trade but had no vehicle */
  function shadow(rec, hsiRows) {
    const d = rec.decision;
    if (rec.backfill || rec.stance === 'HOLD' || !d || !d.dir || rec.plan && rec.plan.units) return null;
    if (!(d.size && d.size.multiplier > 0)) return null;               // engine itself said no entry → nothing to shadow
    const days = hsiRows.filter(r => r.d >= rec.date).slice(0, E.RISK.holdDays);
    if (!days.length || days[0].d !== rec.date) return null;
    const veh = E.syntheticVehicle(d.dir, d.preOpen || d.lastClose);
    const p = E.plan(d, veh);
    if (!p || !p.units) return null;
    const r = E.score(d, p, veh, days, null);
    return { outcome: r.outcome, exitDate: r.exitDate, pnlRM: r.pnlRM, dirCorrect: r.dirCorrect, open: r.outcome === 'OPEN' };
  }

  function row(rec, hsiRows) {
    const res = rec.result || null, d = rec.decision;
    const called = !!(res && res.kind === 'called' && rec.stance !== 'HOLD');
    const filled = called && res.outcome && res.outcome !== 'not sized' && res.outcome !== 'OPEN';
    return {
      date: rec.date, segment: rec.backfill ? 'replay' : 'live', label: d.label, dir: d.dir, conviction: d.conviction,
      stance: rec.stance || null, vehicle: rec.vehicle ? rec.vehicle.sym : null,
      scored: !!res, kind: res ? (rec.stance === 'HOLD' ? 'hold' : res.kind) : 'pending',
      outcome: res ? (res.outcome || res.kind) : 'pending', called, filled,
      dirCorrect: called && res.outcome !== 'OPEN' ? (res.dirCorrect ?? null) : null,
      pnlRM: filled ? res.pnlRM : null, exitDate: filled ? (res.exitDate || null) : null, estimated: filled ? (res.exitEstimated ?? null) : null,
      hsiOpenClosePct: res ? res.hsiChgOpenClosePct ?? null : null,
      timing: timing(rec), shadow: shadow(rec, hsiRows),
      noTradeWhy: !called && d.size && d.size.reasons ? d.size.reasons : (called && !filled && rec.vehicleSelection ? rec.vehicleSelection.reasons : null)
    };
  }

  function stats(rows) {
    const scored = rows.filter(r => r.scored), calls = rows.filter(r => r.called);
    const judged = calls.filter(r => r.dirCorrect !== null), hits = judged.filter(r => r.dirCorrect).length;
    const trades = rows.filter(r => r.filled).sort((a, b) => a.date < b.date ? -1 : 1);
    const c = curve(trades.map(r => ({ date: r.date, exitDate: r.exitDate, pnlRM: r.pnlRM })));
    const wins = trades.filter(r => r.pnlRM > 0), losses = trades.filter(r => r.pnlRM <= 0);
    return {
      days: rows.length, scoredDays: scored.length, calls: calls.length, judged: judged.length, hits, hitRatePct: pct(hits, judged.length),
      stoodAside: scored.filter(r => r.kind === 'stood-aside').length, holdDays: scored.filter(r => r.kind === 'hold').length,
      trades: trades.length, winners: wins.length, pnlRM: c.pnlRM, maxDrawdownRM: c.maxDrawdownRM, equity: c.points,
      payoff: wins.length && losses.length ? Math.round((sum(wins.map(r => r.pnlRM)) / wins.length) / (-sum(losses.map(r => r.pnlRM)) / losses.length) * 100) / 100 : null,
      from: rows.length ? rows[0].date : null, to: rows.length ? rows[rows.length - 1].date : null
    };
  }

  /* records: full decision files; hsiRows: [{d,o,h,l,c}] sorted; now: ISO string (for the stamp only) */
  function build(records, hsiRows, now) {
    const recs = records.filter(r => r && r.decision && r.date).sort((a, b) => a.date < b.date ? -1 : 1);
    const rows = recs.map(r => row(r, hsiRows || []));
    const live = rows.filter(r => r.segment === 'live'), replay = rows.filter(r => r.segment === 'replay');
    const L = stats(live), R = stats(replay);
    // coverage: every HK trading day (an HSI bar exists) from the first live decision on
    const haveLive = new Set(live.map(r => r.date));
    const tradingDays = live.length ? (hsiRows || []).map(r => r.d).filter(d => d >= live[0].date) : [];
    L.coverage = { tradingDays: tradingDays.length, decided: tradingDays.filter(d => haveLive.has(d)).length,
      missed: tradingDays.filter(d => !haveLive.has(d)), onTime: live.filter(r => r.timing && r.timing.onTime).length,
      late: live.filter(r => r.timing && !r.timing.onTime).length, preOpenFallback: live.filter(r => r.timing && r.timing.preOpenFallback).length };
    // shadow: filled trades plus estimated fills for calls that could not be filled
    const sh = live.filter(r => r.filled || (r.shadow && !r.shadow.open)).map(r => r.filled ? { date: r.date, exitDate: r.exitDate, pnlRM: r.pnlRM } : { date: r.date, exitDate: r.shadow.exitDate, pnlRM: r.shadow.pnlRM });
    const sc = curve(sh);
    L.shadow = { trades: sh.length, estimatedFills: live.filter(r => r.shadow && !r.shadow.open).length, pending: live.filter(r => r.shadow && r.shadow.open).length,
      pnlRM: sc.pnlRM, maxDrawdownRM: sc.maxDrawdownRM, equity: sc.points };
    return { version: 1, engine: E.VERSION, generatedAt: now || null, openUTC: OPEN_UTC, capitalRM: E.RISK.capital,
      live: L, replay: R, rows: rows.slice().reverse() };
  }

  return { build, stats, curve, timing, shadow, OPEN_UTC };
});
