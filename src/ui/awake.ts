/**
 * Keeps the display on while music plays. A phone switches its display off after a minute or so without a touch, and
 * nobody touches it at a concert: the screen went black in the middle of a song (and the song stopped with it).
 * Browsers take the hold away whenever the page is hidden, so it's asked for again when it's back.
 */
type Hold = { released: boolean; release(): Promise<void>; addEventListener(type: 'release', f: () => void): void };
type Awake = Navigator & { wakeLock?: { request(kind: 'screen'): Promise<Hold> } };

export function keepAwake(nav: Awake = navigator, doc: Document = document) {
  let want = false, hold: Hold | null = null, asking = false;
  const see = async () => {
    if (!nav.wakeLock || asking || doc.visibilityState !== 'visible' || want === !!hold) return;
    asking = true;
    try {
      if (want) {
        const h = await nav.wakeLock.request('screen');
        hold = h;
        h.addEventListener('release', () => { if (hold === h) hold = null; });
      } else {
        const h = hold;
        hold = null;
        await h?.release();
      }
    } catch { /* low battery, or not allowed: the phone decides */ } finally { asking = false; }
    if (want !== !!hold && (want === false || hold)) void see(); // (it changed while asking)
  };
  doc.addEventListener('visibilitychange', see);
  return {
    /** music is playing, or not */
    set(on: boolean) { want = on; void see(); },
    stop() { doc.removeEventListener('visibilitychange', see); want = false; void hold?.release().catch(() => undefined); hold = null; },
  };
}
