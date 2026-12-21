import { assignDistinct } from '../src/engine/RealCrowd.ts';
let s=3; const rnd=()=>((s=(s*16807)%2147483647)/2147483647);
const slots=[] as {x:number,z:number}[]; for(let x=0;x<60;x++)for(let z=0;z<30;z++)slots.push({x:x*0.75,z:z*0.75});
const pick=assignDistinct(slots as any,37,rnd,3.2); let clash=0;
slots.forEach((p,i)=>slots.forEach((q,j)=>{ if(i<j&&pick[i]===pick[j]&&(p.x-q.x)**2+(p.z-q.z)**2<3.2*3.2) clash++; }));
console.log('slots',slots.length,'same-body pairs within 3.2 m:',clash);
// restyled copies share a face with their original: keep those apart too
const { CROWD_BASE, CROWD_FILES } = await import('../src/engine/characters.ts');
const groups = CROWD_BASE.slice(0, 48); s = 3;
const pick2 = assignDistinct(slots as any, groups.length, rnd, 3.2, groups); let clash2 = 0;
slots.forEach((p,i)=>slots.forEach((q,j)=>{ if(i<j&&groups[pick2[i]]===groups[pick2[j]]&&(p.x-q.x)**2+(p.z-q.z)**2<3.2*3.2) clash2++; }));
const restyles = new Set(pick2.filter((k) => CROWD_FILES[k].includes('/studio/'))).size;
console.log('48 models (', restyles, 'restyles used): same-face pairs within 3.2 m:', clash2, clash2 === 0 && restyles >= 14 ? 'PASS' : 'FAIL');
if (clash2 || restyles < 14) process.exit(1);
