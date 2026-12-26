/**
 * An old copy of the page: a tab left open, or a phone's kept copy, may be older than the site, and the older
 * show's code is gone from the server. Such a page loads itself afresh, once per build, and the act that was
 * tapped goes with it: the new page goes straight on into that show.
 */
const RELOADED = 'neverdawn-reloaded-for', WANTED = 'neverdawn-enter';
let leaving = false;
/** the fresh page is on its way */
export const renewing = () => leaving;

/** hand an act on to the fresh page */
export function keepAct(name: string) {
  try { sessionStorage.setItem(WANTED, name); } catch { /* no storage: it will have to be tapped again */ }
}
/** the act that was tapped on the older copy, if any (once) */
export function keptAct(): string | null {
  try {
    const name = sessionStorage.getItem(WANTED);
    sessionStorage.removeItem(WANTED);
    return name;
  } catch {
    return null;
  }
}
/** load the page afresh if the site has a newer build than `mine`; `may` is asked once that's known, `act` goes along */
export async function renew(mine: string, may: () => boolean, act?: string): Promise<boolean> {
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    const build = r.ok ? ((await r.json()) as { build?: string }).build : undefined;
    if (!build || build === mine || sessionStorage.getItem(RELOADED) === build || !may()) return false;
    sessionStorage.setItem(RELOADED, build);
    if (act) keepAct(act);
    leaving = true;
    location.reload();
    return true;
  } catch {
    return false;
  }
}
