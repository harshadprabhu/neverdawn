// an old copy of the page loads itself afresh once, and takes the act that was tapped along
let bad = 0;
const check = (what: string, ok: boolean) => { console.log(`fresh: ${what} ${ok ? 'PASS' : 'FAIL'}`); if (!ok) bad++; };
let site: string | null = 'b1', reloads = 0, broken = false;
const kept = new Map<string, string>();
Object.assign(globalThis, {
  fetch: async () => { if (site === null) throw new Error('offline'); return { ok: true, json: async () => ({ build: site }) }; },
  sessionStorage: { getItem: (k: string) => { if (broken) throw new Error('no storage'); return kept.get(k) ?? null; }, setItem: (k: string, v: string) => { if (broken) throw new Error('no storage'); kept.set(k, v); }, removeItem: (k: string) => { if (broken) throw new Error('no storage'); kept.delete(k); } },
  location: { reload: () => void reloads++ },
});
const { keepAct, keptAct, renew, renewing } = await import('../src/ui/fresh.ts');
const yes = () => true;
check('the newest copy stays', !(await renew('b1', yes, 'Eminem')) && reloads === 0 && keptAct() === null);
site = null;
check('offline: it stays', !(await renew('b1', yes)) && reloads === 0);
site = 'b2';
check("someone on their way in isn't disturbed", !(await renew('b1', () => false)) && reloads === 0 && !renewing());
check('an old copy is loaded afresh', (await renew('b1', yes)) && reloads === 1 && renewing());
keepAct('Eminem');
check('a name tapped meanwhile goes along, once', keptAct() === 'Eminem' && keptAct() === null);
check('never twice for the same build', !(await renew('b1', yes, 'Nas')) && reloads === 1 && keptAct() === null);
site = 'b3';
check("the show's code is gone: afresh, with its act", (await renew('b1', yes, 'Queen')) && reloads === 2 && keptAct() === 'Queen');
broken = true; site = 'b4';
keepAct('Drake');
check('no storage: no reload that could go round', !(await renew('b1', yes, 'Drake')) && reloads === 2 && keptAct() === null);
if (bad) process.exit(1);
