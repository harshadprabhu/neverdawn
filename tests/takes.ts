import fs from 'node:fs';
import { Take } from '../src/engine/mover';

const DIR = 'assets-src/models/takes/';
let read: Map<string, Take> | undefined;
/** the long recordings, as the show loads them */
export const allTakes = () => (read ??= new Map(fs.readdirSync(DIR).map((n) => [n.replace('.json', ''), new Take(JSON.parse(fs.readFileSync(DIR + n, 'utf8')))] as const)));
