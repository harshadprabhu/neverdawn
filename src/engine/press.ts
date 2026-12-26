/**
 * What a finger (or the mouse) on the stage means: a tap, a hold that builds something up until it's let go,
 * or a swipe that looks round. Only one of them: once it has moved it is a swipe, and a second finger is a pinch.
 */
export interface Pressing {
  tap?: (x: number, y: number, touch: boolean) => void;
  /** still down in the same place: from here on the finger carries what it builds up */
  hold?: (x: number, y: number) => void;
  carry?: (x: number, y: number) => void;
  /** let go; `off`: it became something else (a pinch, a call coming in) */
  let?: (x: number, y: number, off: boolean) => void;
}

/** how far a finger may slip and still be in the same place (px), how long a tap can last and when a hold begins (ms) */
const SLIP = { touch: 14, mouse: 6 }, HOLD = 420;

export class Press {
  private down: { id: number; x: number; y: number; at: number; touch: boolean; held: boolean } | null = null;
  constructor(private readonly on: Pressing) {}

  /** the finger has something in it: it no longer turns the view */
  get holding() {
    return !!this.down?.held;
  }

  /** down, and it may still be a tap or a hold */
  get waiting() {
    return !!this.down;
  }

  start(id: number, x: number, y: number, now: number, touch: boolean) {
    if (this.down) return this.stop();
    this.down = { id, x, y, at: now, touch, held: false };
  }

  move(id: number, x: number, y: number) {
    const d = this.down;
    if (!d || d.id !== id) return;
    if (d.held) {
      d.x = x;
      d.y = y;
      this.on.carry?.(x, y);
    } else if (Math.hypot(x - d.x, y - d.y) > (d.touch ? SLIP.touch : SLIP.mouse)) this.down = null;
  }

  /** (called every frame: a hold begins by itself) */
  tick(now: number) {
    const d = this.down;
    if (!d || d.held || now - d.at < HOLD) return;
    d.held = true;
    this.on.hold?.(d.x, d.y);
  }

  end(id: number, now: number) {
    const d = this.down;
    if (!d || d.id !== id) return;
    this.down = null;
    if (d.held) this.on.let?.(d.x, d.y, false);
    // (a slow frame can come between: it's how long the finger was down that counts)
    else if (now - d.at < HOLD) this.on.tap?.(d.x, d.y, d.touch);
    else {
      this.on.hold?.(d.x, d.y);
      this.on.let?.(d.x, d.y, false);
    }
  }

  stop() {
    const d = this.down;
    this.down = null;
    if (d?.held) this.on.let?.(d.x, d.y, true);
  }
}
