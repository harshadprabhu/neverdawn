/*
 * Diagnostics overlay, opened with ?perf on the address (neverdawn.live/?perf). It shows the frame
 * rate, the graphics chip, and every frame that took too long, with what the show was doing at that
 * moment (camera, shot, loading step, music), so a hang on a real phone can be pinned down from a
 * screenshot.
 */
import type { FestivalEngine } from '../engine/FestivalEngine';

export function wantsPerfHud() {
  return new URLSearchParams(location.search).has('perf');
}

export function mountPerfHud(root: HTMLElement, engine: FestivalEngine, music: () => boolean) {
  const box = document.createElement('div');
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText =
    'position:fixed;left:6px;top:6px;z-index:99999;max-width:96vw;padding:6px 8px;border-radius:8px;' +
    'background:rgba(0,0,0,.78);color:#9dff9d;font:10px/1.3 ui-monospace,Menlo,Consolas,monospace;pointer-events:none;white-space:pre-wrap;';
  root.append(box);

  const gl = engine.renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)).slice(0, 60);
  const t0 = performance.now();
  const quality = () => (engine as unknown as { qualityLevel: string }).qualityLevel;
  let frames = 0, fps = 0, fpsT = performance.now();
  const rig = engine.rig as unknown as { mode: string; shot: number };
  const doing = () => `${rig.mode}${rig.mode === 'cinematic' ? ' shot ' + rig.shot : ''} | ${engine.loadPhase} | ${music() ? 'music on' : 'no music'}`;
  // the worst frames so far (a hang is the one to explain), each with what was going on
  const slow: { ms: number; line: string }[] = [];
  let worst = 0;
  let last = performance.now();
  let raf = 0;
  let paint = 0;
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    const gap = now - last;
    last = now;
    frames++;
    if (now - fpsT >= 1000) {
      fps = Math.round((frames * 1000) / (now - fpsT));
      frames = 0;
      fpsT = now;
    }
    if (gap > 80 && !document.hidden) {
      worst = Math.max(worst, gap);
      slow.push({ ms: gap, line: `${Math.round(gap)} ms at ${((now - t0) / 1000).toFixed(1)}s: ${doing()}` });
      slow.sort((a, b) => b.ms - a.ms);
      if (slow.length > 8) slow.pop();
    }
    if (now - paint > 250) {
      paint = now;
      box.textContent =
        `${fps} fps  ${quality()}  worst frame ${Math.round(worst)} ms\n${gpu}\nnow: ${doing()}\n` +
        (slow.length ? `worst frames:\n${slow.map((x) => x.line).join('\n')}` : 'no slow frames yet');
    }
  };
  raf = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(raf);
    box.remove();
  };
}
