#!/usr/bin/env node
/* Which job should a GitHub Actions run do right now?

   Scheduled runs on GitHub arrive anywhere from minutes to many hours after their cron time, so the
   mode is chosen from STATE (has today's decision been written? has the scorecard been rebuilt since
   the last close?) and the HK clock, never from which cron fired.

     06:00–09:30 HKT  decide window. Decide if today's decision file is missing; otherwise nothing.
                      06:00 is after the US close (so the externals are the prior US session) and
                      09:30 is the HK cash open: a decision made after it would see the open it is
                      supposed to predict.
     09:30–16:30 HKT  HK session (+ settle time). Nothing: a decide is too late, and a score would
                      read Yahoo's half-built intraday bar as if it were the day's OHLC.
     16:30–06:00 HKT  score window. Score once per close (skip if the scorecard is already newer
                      than the most recent weekday 16:30 HKT).

   Usage (prints `mode=<decide|score|skip>` and `reason=...` lines for $GITHUB_OUTPUT):
     node engine/schedule.js                  # now
     node engine/schedule.js --now 2026-12-17T01:45:00Z */
'use strict';
const fs = require('fs'), path = require('path');

const HKT_MS = 8 * 3600e3;                       // HKT = MYT = UTC+8, no DST
const DECIDE_FROM = 6 * 60, CASH_OPEN = 9 * 60 + 30, SCORE_FROM = 16 * 60 + 30;   // minutes after HKT midnight

/* HKT calendar date and minutes-after-midnight for an epoch ms */
function hkt(nowMs) {
  const s = new Date(nowMs + HKT_MS).toISOString();
  return { date: s.slice(0, 10), mins: +s.slice(11, 13) * 60 + +s.slice(14, 16), dow: new Date(nowMs + HKT_MS).getUTCDay() };
}
/* epoch ms of hh:mm HKT on an HKT date */
const atHKT = (date, mins) => Date.parse(date + 'T00:00:00Z') - HKT_MS + mins * 60e3;

/* true inside the decide window: after the US close, before the HK cash open */
function decideAllowed(nowMs) { const m = hkt(nowMs).mins; return m >= DECIDE_FROM && m < CASH_OPEN; }

/* { mode: 'decide'|'score'|'skip', date, reason } */
function pickMode({ nowMs, hasDecisionToday, lastScoredMs, tradingDay = true }) {
  const { date, mins } = hkt(nowMs);
  const clock = String(Math.floor(mins / 60)).padStart(2, '0') + ':' + String(mins % 60).padStart(2, '0') + ' HKT';
  if (mins >= DECIDE_FROM && mins < CASH_OPEN && !tradingDay) return { mode: 'skip', date, reason: date + ' is not an HK trading day (' + clock + ')' };
  if (mins >= DECIDE_FROM && mins < CASH_OPEN)
    return hasDecisionToday ? { mode: 'skip', date, reason: date + ' already decided (' + clock + ')' } : { mode: 'decide', date, reason: 'no decision for ' + date + ' yet, ' + clock + ' is before the 09:30 open' };
  if (mins >= CASH_OPEN && mins < SCORE_FROM && !tradingDay) return { mode: 'skip', date, reason: date + ' is not an HK trading day (' + clock + ')' };
  if (mins >= CASH_OPEN && mins < SCORE_FROM)
    return { mode: 'skip', date, missed: tradingDay && !hasDecisionToday, reason: 'HK session in progress (' + clock + ')' + (hasDecisionToday || !tradingDay ? '' : ' — no decision was made for ' + date + ' before the open') };
  // score window: once since the most recent weekday 16:30 HKT (so a weekend run finds Friday's close already scored)
  let closeMs = atHKT(date, SCORE_FROM); if (mins < SCORE_FROM) closeMs -= 24 * 3600e3;
  while ([0, 6].includes(new Date(closeMs + HKT_MS).getUTCDay())) closeMs -= 24 * 3600e3;
  if (lastScoredMs && lastScoredMs >= closeMs) return { mode: 'skip', date, reason: 'already scored since the ' + new Date(closeMs + HKT_MS).toISOString().slice(0, 10) + ' close (' + clock + ')' };
  return { mode: 'score', date, reason: 'scoring after the close (' + clock + ')' };
}

module.exports = { hkt, atHKT, decideAllowed, pickMode, DECIDE_FROM, CASH_OPEN, SCORE_FROM };

if (require.main === module) {
  const args = process.argv.slice(2), i = args.indexOf('--now');
  const nowMs = i >= 0 ? Date.parse(args[i + 1]) : Date.now();
  const DATA = path.join(__dirname, '..', 'data');
  const { date, dow } = hkt(nowMs);
  let calendar = [];
  try { calendar = JSON.parse(fs.readFileSync(path.join(DATA, 'history', 'calendar.json'), 'utf8')); } catch (e) { /* no calendar: weekends only */ }
  const tradingDay = dow !== 0 && dow !== 6 && !calendar.some(e => e.type === 'holiday' && e.date === date);
  let lastScoredMs = null;
  try { lastScoredMs = Date.parse(JSON.parse(fs.readFileSync(path.join(DATA, 'scorecard.json'), 'utf8')).updatedAt) || null; } catch (e) { /* no scorecard yet */ }
  const r = pickMode({ nowMs, hasDecisionToday: fs.existsSync(path.join(DATA, 'decisions', date + '.json')), lastScoredMs, tradingDay });
  console.log('mode=' + r.mode);
  console.log('reason=' + r.reason);
  if (r.missed) console.log('missed=true');
}
