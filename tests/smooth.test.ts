// rounder people: no gaps, nothing lost on the way
import * as THREE from 'three';
import { smoothed } from '../src/engine/smooth';
const check = (name: string, ok: boolean, info = '') => { console.log(`smooth: ${name} ${ok ? 'PASS' : 'FAIL'} ${info}`); if (!ok) process.exitCode = 1; };
const g = new THREE.SphereGeometry(1, 8, 6), n = g.getAttribute('position').count;
g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : (i >> 2) % 5)), 4));
g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4));
g.setAttribute('color', new THREE.Uint8BufferAttribute(Array.from({ length: n * 4 }, () => 255), 4, true));
const r = smoothed(g), p = r.getAttribute('position'), v = new THREE.Vector3();
check('four triangles for one', r.index!.count === g.index!.count * 4);
let off = 0, light = 1, weight = 0;
for (let i = 0; i < p.count; i++) { off = Math.max(off, Math.abs(v.fromBufferAttribute(p, i).length() - 1)); light = Math.min(light, r.getAttribute('color').getX(i)); const w = r.getAttribute('skinWeight'); weight = Math.max(weight, Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1)); }
const flat = 1 - Math.cos(Math.PI / 8);
check('new points lie on the curve, not on the flat', off < flat / 3, `${off.toFixed(4)} against ${flat.toFixed(4)}`);
check('painted colours stay', light > 0.99 && Object.keys(g.attributes).every((k) => r.getAttribute(k)), String(light));
check('bones still add up to one', weight < 1e-4);
const at = new Map<string, number>();
for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((x) => (x + 0).toFixed(4).replace('-0.0000', '0.0000')).join(); at.set(k, (at.get(k) ?? 0) + 1); }
check('no gap opens at a seam', at.size === new Set([...at.keys()]).size && [...at.values()].filter((c) => c > 1).length >= 11, `${[...at.values()].filter((c) => c > 1).length} shared points`);
