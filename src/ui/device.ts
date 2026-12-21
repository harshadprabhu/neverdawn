/** Phones and small tablets held in the hand: touch-first, small screen. */
export function isPhone(): boolean {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const small = Math.min(window.innerWidth, window.innerHeight) <= 600;
  return (coarse && small) || window.innerWidth <= 520;
}

/** Tablets: touch-first with a mid-size screen. */
export function isTablet(): boolean {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const short = Math.min(window.innerWidth, window.innerHeight);
  return coarse && !isPhone() && short <= 1100;
}
