import type { Gate } from '@void-roll/level-generator';
import type { BoardRow } from '../state/leaderboard';

const MAX_GATES = 40;
/** Nobody has to be overtaken right after the start. */
const FIRST_GATE = 60;
const MIN_GAP = 12;

/** Records of the others and the own one as gates on the road, nearest first. */
export function rivalGates(
  rivals: readonly Pick<BoardRow, 'distance' | 'nickname'>[],
  best: number | null,
): Gate[] {
  const gates: Gate[] = rivals.map(({ distance, nickname }) => ({
    z: distance,
    kind: 'rival',
    name: nickname,
  }));
  if (best !== null) gates.push({ z: best, kind: 'personalBest' });
  gates.sort((a, b) => a.z - b.z);
  return gates
    .filter((g, i) => g.z > FIRST_GATE && (!i || g.z - gates[i - 1]!.z > MIN_GAP))
    .slice(-MAX_GATES);
}
