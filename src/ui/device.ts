/** Phones and small tablets held in the hand: touch-first, small screen. */
export function isPhone(): boolean {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const small = Math.min(window.innerWidth, window.innerHeight) <= 600;
  return (coarse && small) || window.innerWidth <= 520;
}
