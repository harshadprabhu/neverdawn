/** Procedural textures drawn on canvases at start-up (no external image files). */
import * as THREE from 'three';

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!] as const;
}

export function softSprite(size = 128) {
  const [c, g] = canvas(size, size);
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Perforated steel speaker grille. */
export function grilleTexture() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#16161c';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#050507';
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      g.beginPath();
      g.arc(x * 8 + (y % 2 ? 4 : 0) + 2, y * 8 + 4, 2.4, 0, Math.PI * 2);
      g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Brushed / scuffed metal roughness variation for trusses and decks. */
export function brushedTexture() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#808080';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    const v = 100 + Math.random() * 80;
    g.strokeStyle = `rgba(${v},${v},${v},0.25)`;
    const y = Math.random() * 256;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(256, y + (Math.random() - 0.5) * 2);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** White text on black, used as a mask on LED surfaces. */
/** the letters of a name, white on black: big enough to stay sharp on a screen 26 m wide (one channel, so that costs little) */
export function textMask(text: string, w = 2048, h = 512, font = '900 340px "Big Shoulders Display", "Arial Black", sans-serif') {
  const [c, g] = canvas(w, h);
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff';
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  (g as any).letterSpacing = '24px';
  const tw = g.measureText(text).width;
  if (tw > w * 0.92) g.setTransform((w * 0.92) / tw, 0, 0, 1, (w / 2) * (1 - (w * 0.92) / tw), 0);
  g.fillText(text, w / 2, h / 2 + h / 43);
  g.setTransform(1, 0, 0, 1, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.format = THREE.RedFormat;
  t.anisotropy = 8;
  return t;
}

/** a message for the screens, on two lines so every word reads from the back of the field */
export function messageMask(text: string) {
  const words = text.split(' '), cut = Math.max(1, words.length - 1);
  const lines = [words.slice(0, cut).join(' '), words.slice(cut).join(' ')];
  const [c, g] = canvas(2048, 1024);
  g.fillStyle = '#000';
  g.fillRect(0, 0, 2048, 1024);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((l, i) => {
    g.font = '900 460px "Big Shoulders Display", "Arial Black", sans-serif';
    const k = Math.min(1, 1880 / g.measureText(l).width);
    g.save();
    g.translate(1024, 276 + i * 480);
    g.scale(k, 1);
    g.fillText(l, 0, 0);
    g.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.format = THREE.RedFormat;
  t.anisotropy = 8;
  return t;
}

/** Floor: dark tiles with subtle wear. Used as roughness/albedo detail. */
export function floorTexture() {
  const [c, g] = canvas(512, 512);
  g.fillStyle = '#0b0b10';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4000; i++) {
    const v = 10 + Math.random() * 18;
    g.fillStyle = `rgba(${v},${v},${v + 4},0.5)`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  g.strokeStyle = 'rgba(40,40,55,0.6)';
  g.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    g.beginPath();
    g.moveTo(i * 128, 0);
    g.lineTo(i * 128, 512);
    g.stroke();
    g.beginPath();
    g.moveTo(0, i * 128);
    g.lineTo(512, i * 128);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
