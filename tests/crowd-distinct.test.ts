import { assignDistinct } from '../src/engine/RealCrowd.ts';
let s=3; const rnd=()=>((s=(s*16807)%2147483647)/2147483647);
const slots=[] as {x:number,z:number}[]; for(let x=0;x<60;x++)for(let z=0;z<30;z++)slots.push({x:x*0.75,z:z*0.75});
const pick=assignDistinct(slots as any,37,rnd,3.2); let clash=0;
slots.forEach((p,i)=>slots.forEach((q,j)=>{ if(i<j&&pick[i]===pick[j]&&(p.x-q.x)**2+(p.z-q.z)**2<3.2*3.2) clash++; }));
console.log('slots',slots.length,'same-body pairs within 3.2 m:',clash);
