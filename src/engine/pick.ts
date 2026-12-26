/** Whom a finger on the picture means: the performer it is on, or right beside. */
import * as THREE from 'three';

export interface Someone { top: THREE.Vector3; foot: THREE.Vector3 }

const _a = new THREE.Vector3(), _b = new THREE.Vector3();

/**
 * `x`, `y`: -1..1 on the picture. Each of them is a line from the feet to over the head, as wide as a person and (for a
 * finger) a little wider when they are small, though never wider than they are tall: seen from high up, the stage between
 * them is still there to be touched.
 */
export function nearestTo(x: number, y: number, all: Someone[], camera: THREE.PerspectiveCamera, size: { w: number; h: number }, finger: boolean): number {
  let best = Infinity, who = -1;
  const px = ((x + 1) / 2) * size.w, py = ((1 - y) / 2) * size.h;
  all.forEach((one, i) => {
    const far = _a.copy(one.top).applyMatrix4(camera.matrixWorldInverse).z;
    if (far > -0.4) return;
    const top = _a.copy(one.top).setY(one.top.y + 0.16).project(camera), foot = _b.copy(one.foot).project(camera);
    const ax = ((top.x + 1) / 2) * size.w, ay = ((1 - top.y) / 2) * size.h, bx = ((foot.x + 1) / 2) * size.w, by = ((1 - foot.y) / 2) * size.h;
    const dx = bx - ax, dy = by - ay, len = Math.max(1, Math.hypot(dx, dy)), t = THREE.MathUtils.clamp(((px - ax) * dx + (py - ay) * dy) / (len * len), 0, 1);
    const tall = (camera.projectionMatrix.elements[5] * size.h * 0.5 * 1.8) / -far, wide = Math.max(0.2 * tall, Math.min(finger ? 26 : 12, 0.55 * tall));
    const off = Math.hypot(px - ax - t * dx, py - ay - t * dy);
    if (off > wide) return;
    // right on them: whoever stands in front of the other; beside them: whoever is nearest to the finger
    const score = off < 0.16 * tall ? -1000 - far : off / wide;
    if (score < best) {
      best = score;
      who = i;
    }
  });
  return who;
}
