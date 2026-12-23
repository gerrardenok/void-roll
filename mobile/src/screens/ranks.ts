import { LEVELS_PER_WORLD } from '@void-roll/level-generator';
import type { TranslationKey } from '../i18n/translate';

/** One rank for every finished location. */
const RANKS = [
  'rank.rookie',
  'rank.ranger',
  'rank.climber',
  'rank.racer',
  'rank.daredevil',
  'rank.voidMaster',
] as const satisfies readonly TranslationKey[];

export const rankKey = (finishedLevel: number): TranslationKey =>
  RANKS[Math.min(RANKS.length - 1, Math.floor(finishedLevel / LEVELS_PER_WORLD))]!;
