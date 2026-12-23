import type { Simulation } from '@void-roll/level-generator';
import type { Translator } from '../i18n/translate';
import type { Hud } from '../state/session';
import { formatTime } from '../utils/format';
import type { RunSpec } from './spec';

const VISIBLE_SLOPE = 0.06;

function scoreText(spec: RunSpec, sim: Simulation, { t }: Translator): string {
  switch (spec.kind) {
    case 'tutorial':
      return '';
    case 'path':
      return formatTime(sim.time);
    case 'level':
      return `${Math.floor(Math.min(1, sim.distance / sim.track.length) * 100)}%`;
    case 'free':
      return t('unit.metres', Math.floor(sim.distance));
  }
}

/** The two lines above the road during a run. */
export function hudText(spec: RunSpec, sim: Simulation, translator: Translator): Hud {
  const { t, comma } = translator;
  let details = t('unit.speed', Math.round(sim.speed * 3.6));
  if (sim.slope > VISIBLE_SLOPE) details += ' ↗';
  else if (sim.slope < -VISIBLE_SLOPE) details += ' ↘';
  if (spec.kind === 'level') {
    details += comma + t('run.sparks', sim.sparksTaken, spec.level.track.sparkCount);
  }
  return { score: scoreText(spec, sim, translator), details };
}
