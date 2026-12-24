import { createObstacle, ObstacleType, STEP } from '@void-roll/level-generator';
import type { Simulation } from '@void-roll/level-generator';
import { getTranslator } from '../i18n/translate';
import { setSession } from '../state/session';
import type { ControlName } from '../state/session';
import { moveHint } from './controls';
import type { Move } from './controls';

type Progress = 'going' | 'done' | 'missed';

interface Lesson {
  /** Says what to do, in words for the tilt or for the areas on the screen. */
  move: Move;
  highlight: readonly ControlName[];
  /** Puts the exercise on the road and returns its check. */
  start: (sim: Simulation) => () => Progress;
}

const addWall = (sim: Simulation, left: number, right: number, ahead: number): void => {
  const z = sim.distance + ahead;
  sim.track.obstacles.push(createObstacle({ type: ObstacleType.Wall, left, right, z }));
};
const reach = (sim: Simulation, ahead: number): (() => Progress) => {
  const end = sim.distance + ahead;
  return () => (sim.distance > end ? 'done' : 'going');
};

const LESSONS: readonly Lesson[] = [
  {
    move: 'steer',
    highlight: ['left', 'right'],
    start(sim) {
      let left = false;
      let right = false;
      return () => {
        left ||= sim.x < -1;
        right ||= sim.x > 1;
        return left && right ? 'done' : 'going';
      };
    },
  },
  {
    move: 'speed',
    highlight: ['up', 'down'],
    // Counts the time the player really pushes, so a hill cannot spoil it.
    start(sim) {
      let fast = 0;
      let slow = 0;
      return () => {
        if (sim.throttle > 0.3) fast += STEP;
        if (sim.throttle < -0.3 && fast > 0.7) slow += STEP;
        return slow > 0.6 ? 'done' : 'going';
      };
    },
  },
  {
    move: 'walls',
    highlight: ['left', 'right'],
    start(sim) {
      addWall(sim, -4, 0.4, 38);
      addWall(sim, -0.4, 4, 60);
      return reach(sim, 64);
    },
  },
  {
    move: 'wall',
    highlight: ['jump'],
    start(sim) {
      addWall(sim, -4, 4, 38);
      const pit = { type: ObstacleType.Pit, left: -4, right: 4, z: sim.distance + 64, length: 3 };
      sim.track.obstacles.push(createObstacle(pit));
      return reach(sim, 70);
    },
  },
  {
    move: 'edges',
    highlight: ['left', 'right'],
    start(sim) {
      const from = Math.floor(sim.distance) + 24;
      sim.track.rails.fill(0, from, from + 46);
      return reach(sim, 72);
    },
  },
  {
    move: 'spark',
    highlight: ['left', 'right'],
    start(sim) {
      const taken = sim.sparksTaken;
      const end = sim.distance + 42;
      sim.track.sparks.push({ z: sim.distance + 38, x: sim.x > 0 ? -1.7 : 1.7, taken: false });
      return () => {
        if (sim.sparksTaken > taken) return 'done';
        return sim.distance > end ? 'missed' : 'going';
      };
    },
  },
];
export const TUTORIAL_STEPS = LESSONS.length;
export const LESSON_MOVES = LESSONS.map((lesson) => lesson.move);

/** Every move is tried for real; a crash only starts the exercise again. */
export class Tutorial {
  private index = 0;
  private check: () => Progress = () => 'going';
  /** Seconds left to praise the player before the next step. */
  private praise = 0;

  constructor(
    private readonly sim: Simulation,
    private readonly onNewRoad: () => void,
  ) {}

  get step(): number {
    return this.index;
  }

  /** After the countdown and after a crash. A finished exercise is not repeated. */
  restart(): void {
    const { sim } = this;
    if (sim.over) {
      sim.recover(5);
      this.clearRoad();
    }
    if (this.praise <= 0) this.begin();
  }

  private clearRoad(): void {
    const { track } = this.sim;
    track.obstacles.length = 0;
    track.sparks.length = 0;
    track.rails.fill(1);
    this.sim.resetObstacles();
    this.onNewRoad();
  }

  /** Clears what is left of the last exercise and builds the current one. */
  private begin(): void {
    const { sim } = this;
    const lesson = LESSONS[this.index]!;
    sim.track.ensure(sim.distance + 500);
    this.clearRoad();
    this.praise = 0;
    this.check = lesson.start(sim);
    const text = getTranslator().t(moveHint(lesson.move));
    setSession({
      tutorial: {
        step: this.index,
        text,
        done: false,
        highlight: lesson.highlight,
      },
    });
  }

  /** Called on every physics step. */
  update(): 'going' | 'stepDone' | 'missed' | 'finished' {
    if (this.praise > 0) {
      this.praise -= STEP;
      if (this.praise > 0) return 'going';
      if (++this.index === LESSONS.length) return 'finished';
      this.begin();
      return 'going';
    }
    const progress = this.check();
    if (progress === 'going') return 'going';
    if (progress === 'missed') {
      this.begin();
      return 'missed';
    }
    this.praise = 1;
    const text = getTranslator().t('tutorial.wellDone');
    setSession({
      tutorial: { step: this.index + 1, text, done: true, highlight: [] },
    });
    return 'stepDone';
  }
}
