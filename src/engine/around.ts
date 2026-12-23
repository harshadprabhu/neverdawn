/** The way round a grand piano: singers walk past its front, never through it. */
export interface Spot { x: number; z: number }

/** half the width of the piano with elbow room, and where it begins and ends in front of the bench (m) */
const HALF = 1.05, NEAR = 0.1, FAR = 2.9;

/** does the straight line from a to b (seen from the bench) go through the piano? */
function blocked(a: Spot, b: Spot) {
  let t0 = 0, t1 = 1;
  for (const [p, d, lo, hi] of [[a.x, b.x - a.x, -HALF, HALF], [a.z, b.z - a.z, NEAR, FAR]]) {
    if (Math.abs(d) < 1e-9) {
      if (p <= lo || p >= hi) return false;
    } else {
      const u = (lo - p) / d, v = (hi - p) / d;
      t0 = Math.max(t0, Math.min(u, v));
      t1 = Math.min(t1, Math.max(u, v));
    }
  }
  return t1 - t0 > 1e-6;
}

/** where to head now on the way from `from` to `to`, with a piano played from `seat` looking along `facing` */
export function around(from: Spot, to: Spot, seat: Spot, facing: number): Spot {
  const c = Math.cos(facing), s = Math.sin(facing);
  const inside = (p: Spot) => ({ x: (p.x - seat.x) * c - (p.z - seat.z) * s, z: (p.x - seat.x) * s + (p.z - seat.z) * c });
  const a = inside(from), b = inside(to);
  if (!blocked(a, b)) return to;
  // the side nearer to the crowd
  const side = s < 0 ? 1 : -1, far = { x: side * (HALF + 0.1), z: FAR + 0.1 }, near = { x: side * (HALF + 0.1), z: NEAR - 0.1 };
  let best = Infinity, next: Spot | null = null;
  for (const way of [[far], [near], [far, near], [near, far]]) {
    const all = [a, ...way, b];
    let length = 0, free = true;
    for (let i = 1; i < all.length; i++) {
      length += Math.hypot(all[i].x - all[i - 1].x, all[i].z - all[i - 1].z);
      free &&= !blocked(all[i - 1], all[i]);
    }
    if (free && length < best - 1e-6) {
      best = length;
      // (already standing on a corner: on to the one after it)
      next = way.length > 1 && Math.hypot(way[0].x - a.x, way[0].z - a.z) < 0.03 ? way[1] : way[0];
    }
  }
  return next ? { x: seat.x + next.x * c + next.z * s, z: seat.z - next.x * s + next.z * c } : to;
}
