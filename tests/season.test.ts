import { seasonAt, newYearCountdown, newYearJustBegun } from '../src/season';
// dates are local time, as a visitor's clock gives them
const d = (y: number, m: number, day: number, h = 12, min = 0, s = 0) => new Date(y, m - 1, day, h, min, s);
const checks: [string, boolean][] = [
  ['21 Dec is no season yet', seasonAt(d(2026, 12, 21)) === null],
  ['23 Dec 11:59 pm is no season yet', seasonAt(d(2026, 12, 23, 23, 59, 59)) === null],
  ['24 Dec (Eve) starts Christmas', seasonAt(d(2026, 12, 24, 0, 0, 0)) === 'christmas'],
  ['25 Dec is Christmas', seasonAt(d(2026, 12, 25)) === 'christmas'],
  ['30 Dec 11:59 pm is still Christmas', seasonAt(d(2026, 12, 30, 23, 59, 59)) === 'christmas'],
  ['31 Dec (Eve) starts New Year', seasonAt(d(2026, 12, 31, 0, 0, 0)) === 'newyear'],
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
