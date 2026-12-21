import { seasonAt, newYearCountdown, newYearJustBegun } from '../src/season';
// dates are local time, as a visitor's clock gives them
const d = (y: number, m: number, day: number, h = 12, min = 0, s = 0) => new Date(y, m - 1, day, h, min, s);
const checks: [string, boolean][] = [
  ['19 Dec is no season', seasonAt(d(2026, 12, 19)) === null],
  ['20 Dec is Christmas', seasonAt(d(2026, 12, 20)) === 'christmas'],
  ['24 Dec (Eve) is Christmas', seasonAt(d(2026, 12, 24, 23, 59)) === 'christmas'],
  ['26 Dec is Christmas', seasonAt(d(2026, 12, 26)) === 'christmas'],
  ['28 Dec is no season', seasonAt(d(2026, 12, 28)) === null],
  ['31 Dec is New Year', seasonAt(d(2026, 12, 31)) === 'newyear'],
  ['2 Jan is New Year', seasonAt(d(2027, 1, 2)) === 'newyear'],
  ['3 Jan is no season', seasonAt(d(2027, 1, 3)) === null],
  ['recurs: Christmas 2031', seasonAt(d(2031, 12, 24)) === 'christmas'],
  ['countdown only on the 31st', newYearCountdown(d(2026, 12, 30, 23, 59)) === null],
  ['11:59:50 pm leaves 10 s to 2027', (() => { const c = newYearCountdown(d(2026, 12, 31, 23, 59, 50)); return !!c && c.ms === 10000 && c.year === 2027; })()],
  ['midnight is no longer counting', newYearCountdown(d(2027, 1, 1, 0, 0, 0)) === null],
  ['1 Jan greets the new year', newYearJustBegun(d(2027, 1, 1, 0, 0, 1)) === 2027],
];
const bad = checks.filter(([, ok]) => !ok);
console.log(`season: ${checks.length - bad.length}/${checks.length} date checks ${bad.length ? 'FAIL: ' + bad.map(([n]) => n).join('; ') : 'PASS'}`);
if (bad.length) process.exit(1);
