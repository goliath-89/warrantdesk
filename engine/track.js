#!/usr/bin/env node
/* Rebuild data/trackrecord.json (read by track.html) from data/decisions/*.json and data/history/hsi.json.
   Runs after decide/score in GitHub Actions. Run by hand: node engine/track.js */
'use strict';
const fs = require('fs'), path = require('path');
const T = require('./trackrecord.js');
const ROOT = path.join(__dirname, '..'), DATA = path.join(ROOT, 'data'), DEC = path.join(DATA, 'decisions');
const rd = (p, d) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return d; } };
const files = fs.existsSync(DEC) ? fs.readdirSync(DEC).filter(f => f.endsWith('.json')).sort() : [];
const recs = files.map(f => rd(path.join(DEC, f), null)).filter(Boolean);
const hsi = (rd(path.join(DATA, 'history', 'hsi.json'), { rows: [] }).rows) || [];
const out = T.build(recs, hsi, new Date().toISOString());
fs.writeFileSync(path.join(DATA, 'trackrecord.json'), JSON.stringify(out, null, 1));
const L = out.live, R = out.replay;
console.log('[track] live: ' + L.days + ' days (' + L.coverage.decided + '/' + L.coverage.tradingDays + ' trading days, ' + L.coverage.onTime + ' before the open) · '
  + L.calls + ' calls, ' + L.hits + '/' + L.judged + ' hit · ' + L.trades + ' filled RM' + L.pnlRM + ' · shadow RM' + L.shadow.pnlRM);
console.log('[track] replay: ' + R.days + ' days · ' + R.calls + ' calls, ' + R.hits + '/' + R.judged + ' hit · ' + R.trades + ' trades RM' + R.pnlRM + ' · max DD RM' + R.maxDrawdownRM);
