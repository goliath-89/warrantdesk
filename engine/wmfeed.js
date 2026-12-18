/* Wealth Master feed — turns the Portfolio tab into a monthly series Wealth Master can import.

   Wealth Master records every holding as one figure per month (balance, contribution,
   withdrawal, income). It does not want trades; it wants "what was this trading pot worth at
   each month-end, how much money went in, and what did it earn". So the feed is one holding
   with one row per month, from the month of the first trade to the month of the export.

     balance       capital + realised P&L to date. In the export month only, plus unrealised
                   P&L on open positions marked at the live bid (less exit brokerage, the same
                   mark the Portfolio tab shows). Past month-ends hold open positions at cost:
                   there is no historical bid to mark them at, and inventing one is worse.
     contribution  the trading capital (Settings) in the first month; 0 after that.
     withdrawal    0 — Warrant Desk does not record money taken out.
     income        realised P&L of trades closed in that month (can be negative).

   Wealth Master matches the holding by holding.key, so importing a newer export updates the
   same holding month by month instead of adding a second one.

   Pure: no DOM, no Date.now(). Same shape as engine.js so node tests can load it. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WDFeed = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var FORMAT = 'wealth-master-feed';
  var VERSION = 1;
  var KEY = 'warrantdesk:hsi-warrants';

  function r2(n) { return Math.round(n * 100) / 100; }
  function periodOf(d) { return /^\d{4}-\d{2}/.test(d || '') ? String(d).slice(0, 7) : null; }
  function nextPeriod(p) {
    var y = +p.slice(0, 4), m = +p.slice(5, 7) + 1;
    if (m > 12) { m = 1; y++; }
    return y + '-' + (m < 10 ? '0' : '') + m;
  }

  /* portfolio: {open:[], closed:[]} as stored by index.html
     opts: { capital, brokerage, asOf: 'YYYY-MM-DD' (local date), marks: {sym: bid}, generatedAt } */
  function build(portfolio, opts) {
    opts = opts || {};
    var open = (portfolio && portfolio.open) || [], closed = (portfolio && portfolio.closed) || [];
    var capital = +opts.capital || 0, brk = +opts.brokerage || 0, marks = opts.marks || {};
    var asOf = periodOf(opts.asOf);
    if (!asOf) throw new Error('asOf must be a date like 2026-12-17');
    if (!open.length && !closed.length) return null;   // nothing traded: nothing to say

    var first = asOf;
    open.concat(closed).forEach(function (t) {
      var p = periodOf(t.entryDate);
      if (p && p < first) first = p;
      p = periodOf(t.closeDate);
      if (p && p < first) first = p;
    });

    var unrealised = 0, marked = 0;
    open.forEach(function (t) {
      var bid = marks[t.sym];
      var mark = (typeof bid === 'number' && bid > 0) ? bid : t.entry;
      if (mark !== t.entry) marked++;
      unrealised += t.units * (mark - t.entry) - 2 * brk;
    });

    var months = [], realised = 0;
    for (var p = first; p <= asOf; p = nextPeriod(p)) {
      var inMonth = closed.filter(function (t) { return periodOf(t.closeDate) === p; });
      var income = inMonth.reduce(function (a, t) { return a + (+t.pnl || 0); }, 0);
      realised += income;
      var isLast = p === asOf;
      var bal = capital + realised + (isLast ? unrealised : 0);
      var heldAtMonthEnd = open.concat(closed).filter(function (t) {
        var e = periodOf(t.entryDate), c = periodOf(t.closeDate);
        return e && e <= p && (!c || c > p);
      }).length;
      var note = inMonth.length + ' closed trade' + (inMonth.length === 1 ? '' : 's');
      if (isLast && open.length) note += '; ' + open.length + ' open, unrealised ' + r2(unrealised).toFixed(2) + ' at ' + (marked ? 'live bid' : 'cost');
      else if (heldAtMonthEnd) note += '; ' + heldAtMonthEnd + ' open at cost';
      months.push({
        period: p,
        balance: r2(bal),
        contribution: p === first ? r2(capital) : 0,
        withdrawal: 0,
        income: r2(income),
        note: 'Warrant Desk: ' + note
      });
    }

    return {
      format: FORMAT,
      version: VERSION,
      source: 'warrantdesk',
      generatedAt: opts.generatedAt || null,
      asOf: opts.asOf,
      currency: 'MYR',
      holding: {
        key: KEY,
        name: 'HSI warrants',
        instrumentType: 'Other',
        account: { name: 'Warrant Desk trading', class: 'investment', currency: 'MYR', liquid: true },
        institution: { name: 'Warrant Desk', type: 'broker' }
      },
      months: months,
      summary: {
        capital: r2(capital),
        realised: r2(realised),
        unrealised: r2(unrealised),
        openPositions: open.length,
        closedTrades: closed.length
      }
    };
  }

  return { FORMAT: FORMAT, VERSION: VERSION, KEY: KEY, build: build };
});
