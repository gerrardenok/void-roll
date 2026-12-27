import {
  autopilot,
  clamp,
  LEVELS_PER_WORLD,
  LEVEL_COUNT,
  Simulation,
  STEP,
  Track,
  WORLDS,
} from '@void-roll/level-generator';
import type { Biome, Gate } from '@void-roll/level-generator';
import { asciiRenderer, Burst, SceneWriter } from '@void-roll/game-native';
import type { SceneView } from '@void-roll/game-native';
import { sound } from '../audio/director';
import { getTranslator } from '../i18n/translate';
import type { TranslationKey } from '../i18n/translate';
import { GridView } from '../render/GridView';
import { SceneCanvas } from '../render/SceneCanvas';
import { rivalsOn, syncLeaderboard } from '../state/leaderboard';
import { isSignedIn, useProfile } from '../state/profile';
import { setSession, showToast, useSession } from '../state/session';
import type { RunResult, Screen } from '../state/session';
import { areColorsClose, BALL_COLORS, TOY_PATTERN, worldColorOf } from '../theme/palette';
import { isFestive } from '../theme/useFestive';
import { now } from '../utils/clock';
import { achievementOf } from './achievement';
import { isTilting, touchInput } from './controls';
import { Haptic, haptic, keepAwake, startTilt, stopTilt, tilt } from './device';
import { isHoliday } from './holiday';
import { hudText } from './hud';
import { rivalGates } from './rivals';
import { bestOf, rate, saveResult } from './runResult';
import {
  BIOME_KEYS,
  buildSpec,
  crashKey,
  forgetLevel,
  freeSpec,
  isOutdated,
  levelNote,
  levelPlace,
  levelSpec,
  renewFreeTrack,
  tutorialSpec,
  WORLD_ABOUT,
} from './spec';
import type { RunSpec } from './spec';
import { Tutorial, TUTORIAL_STEPS } from './tutorial';

const MAX_FRAME = 0.05;
const HUD_INTERVAL = 0.09;
const COUNT_FROM = 3;
const COUNT_MS = 650;
const WELCOME_MS = 2300;
/** Seconds a paused scene is still drawn, for the ball to rise above the panel. */
const PAUSE_DRAWN = 1;
/** Frames in a row slower than 20 per second before characters get larger. */
const SLOW_FRAMES = 90;
const COARSE = 1.2;

const GATE_KEYS: Partial<Record<Gate['kind'], TranslationKey>> = {
  quarter: 'run.quarter',
  half: 'run.half',
  lastQuarter: 'run.lastQuarter',
  finish: 'run.finish',
  personalBest: 'run.personalBest',
};

const t = (key: TranslationKey, ...values: (string | number)[]): string =>
  getTranslator().t(key, ...values);

/**
 * Runs the game: one loop, one simulation, one picture. React only shows what the
 * session says and calls the methods of this class.
 */
class GameEngine {
  readonly view = asciiRenderer.canDrawScene() ? new SceneCanvas() : new GridView();
  reducedMotion = false;
  onTutorialEnd = (completed: boolean): void => this.open(completed ? 'ready' : 'home');

  private readonly scene = new SceneWriter();
  private sim: Simulation | null = null;
  private spec: RunSpec | null = null;
  /** The autopilot rolls behind the menu. */
  private demo = true;
  private tutorial: Tutorial | null = null;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private frameRequest = 0;
  private lastFrame = 0;
  private lastHud = 0;
  private accumulator = 0;
  private lean = 0;
  private slowFrames = 0;
  private location = 0;
  private starting = false;
  /** Grows with every start and exit, so a start that is still waiting for the sensor can notice it. */
  private visit = 0;
  private playedBefore = false;
  private welcomedWorld = -1;
  private pauseDrawn = 0;
  /** The record when the run started. */
  private bestBefore: number | null = null;

  constructor() {
    touchInput.onJump = () => this.jump();
  }

  startLoop(): void {
    if (this.frameRequest) return;
    this.lastFrame = now();
    const loop = (): void => {
      this.frameRequest = requestAnimationFrame(loop);
      this.frame();
    };
    this.frameRequest = requestAnimationFrame(loop);
  }

  /** The app went to the background. */
  stopLoop(): void {
    cancelAnimationFrame(this.frameRequest);
    this.frameRequest = 0;
    if (this.starting) this.leaveRun();
    this.pause();
    // The phone may close the app without a word.
    if (useSession.getState().phase === 'pause') this.saveUnfinished();
    touchInput.clear();
    sound.suspend();
  }

  jump(): void {
    const { phase, countdown } = useSession.getState();
    if (phase === 'run' && !countdown) this.sim?.jump();
  }

  // Menu

  /** Opens a screen of the menu; the scene behind keeps rolling. */
  open(screen: Screen): void {
    const { phase, screen: before, nicknameLost } = useSession.getState();
    const welcome = isSignedIn(useProfile.getState()) && !nicknameLost;
    const target = welcome || screen === 'language' ? screen : 'who';
    const fresh = target === 'home' && (before !== 'home' || phase !== 'menu');
    this.leaveRun();
    sound.stopTrial();
    this.refreshHoliday();
    setSession({ phase: 'menu', screen: target, result: null, achievement: null });
    if (target === 'mode') this.refreshPage();
    else if (fresh || !this.demo || !this.sim) this.playDemo(freeSpec('random'));
  }

  /** Shows the track of the current page behind it. */
  refreshPage(): void {
    const spec = buildSpec(useSession.getState().mode);
    if (spec) this.playDemo(spec);
    else setSession({ spec: null });
  }

  /** The New Year letter, opened from the home screen. */
  openGreeting(): void {
    const { phase, screen } = useSession.getState();
    if (phase === 'menu' && screen === 'home' && isFestive()) setSession({ phase: 'greeting' });
  }

  private refreshHoliday(): void {
    setSession({ holiday: isHoliday(new Date()) });
  }

  /** Midnight may pass while the page with the track of the day is open. */
  refreshDay(): void {
    this.refreshHoliday();
    const { phase, screen, spec } = useSession.getState();
    if (phase === 'menu' && screen === 'mode' && isOutdated(spec)) this.refreshPage();
  }

  /** The demo jumps to the scenery that was just added to a path. */
  showScenery(biome: Biome): void {
    const { sim } = this;
    if (!sim || !this.demo) return;
    const span = sim.track.biomes.find((b) => b.biome === biome);
    if (span && span.from > 0 && span.from + 60 < sim.track.length) sim.distance = span.from + 30;
  }

  private playDemo(spec: RunSpec): void {
    this.spec = spec;
    this.demo = true;
    this.sim = new Simulation(new Track(spec.track));
    asciiRenderer.reset();
    setSession((s) => ({ spec, trackId: s.trackId + 1 }));
  }

  private leaveRun(): void {
    this.visit++;
    this.clearTimers();
    this.tutorial = null;
    touchInput.clear();
    stopTilt();
    keepAwake(false);
    setSession({ countdown: null, tutorial: null });
  }

  // Runs

  async startTutorial(): Promise<void> {
    await this.start(tutorialSpec());
  }

  /** Starts the run of the current page, or the same kind of run again after the results. */
  async startRun(): Promise<void> {
    const { phase, spec, mode } = useSession.getState();
    // The page already shows this very track, unless its day is over.
    const next = phase === 'menu' && !isOutdated(spec) ? spec : buildSpec(mode);
    if (next) await this.start(next);
  }

  /** Straight to the first level of a location that was just opened. */
  async enterWorld(world: number): Promise<void> {
    const level = world * LEVELS_PER_WORLD + 1;
    useProfile.getState().update({ level });
    setSession({ mode: 'level', screen: 'mode' });
    await this.start(levelSpec(level));
  }

  private async start(spec: RunSpec): Promise<void> {
    if (this.starting) return;
    this.starting = true;
    const visit = ++this.visit;
    const wanted = useSession.getState().tiltWorks;
    const works = await startTilt().finally(() => {
      this.starting = false;
    });
    if (visit !== this.visit) return;
    // The tutorial explains the touches itself.
    if (wanted && !works && spec.kind !== 'tutorial') showToast(t('settings.noMotion'));
    this.clearTimers();
    this.spec = spec;
    this.demo = false;
    this.location = 0;
    this.bestBefore = bestOf(spec, useProfile.getState());
    this.accumulator = 0;
    const sim = new Simulation(new Track(spec.track));
    this.sim = sim;
    this.addRivals(spec, sim);
    sim.events = {
      onGate: (gate) => this.passGate(gate),
      onSpark: () => this.takeSpark(sim),
    };
    this.tutorial = spec.kind === 'tutorial' ? new Tutorial(sim, () => sound.newRoad()) : null;
    asciiRenderer.reset();
    this.view.setCoarse(1);
    this.slowFrames = 0;
    sound.newRun();
    keepAwake(true);
    setSession({
      phase: 'run',
      spec,
      result: null,
      achievement: null,
      tutorial: null,
      finishedWorld: 0,
    });
    this.updateHud(sim);
    this.countDown(true);
  }

  pause(): void {
    if (useSession.getState().phase !== 'run') return;
    this.clearTimers();
    touchInput.clear();
    stopTilt();
    keepAwake(false);
    sound.quiet();
    this.pauseDrawn = 0;
    setSession({ phase: 'pause', countdown: null });
  }

  /**
   * Leaves a paused run for the menu. An endless run counts up to this place,
   * and a record is still congratulated.
   */
  quit(screen: Screen): void {
    const result = this.saveUnfinished();
    if (!result?.isRecord) {
      this.open(screen);
      return;
    }
    void syncLeaderboard();
    if (this.spec?.kind === 'free' && this.spec.freeKind === 'random') renewFreeTrack();
    this.leaveRun();
    setSession({ upcomingLevel: 0, finishedWorld: 0 });
    this.showEnd(result);
  }

  /** Only a road without an end has a result before the crash. */
  private saveUnfinished(): RunResult | null {
    const { sim, spec } = this;
    if (this.demo || !sim || spec?.kind !== 'free' || sim.over || sim.distance < 1) return null;
    const result = rate(spec, sim, this.location, this.bestBefore);
    saveResult(result, sim);
    return result;
  }

  async resume(): Promise<void> {
    if (useSession.getState().phase !== 'pause') return;
    const visit = ++this.visit;
    await startTilt();
    if (visit !== this.visit) return;
    keepAwake(true);
    setSession({ phase: 'run' });
    this.countDown(false);
  }

  /** Records of the others stand on the road as gates. */
  private addRivals(spec: RunSpec, { track }: Simulation): void {
    if (spec.kind !== 'free') return;
    const board = spec.freeKind === 'daily' ? 'daily' : 'free';
    const best = bestOf(spec, useProfile.getState());
    track.gates.push(...rivalGates(rivalsOn(board, spec.day), best));
  }

  /** At the end the comfortable pose of the player becomes the center of the tilt. */
  private countDown(greet: boolean): void {
    const { spec, sim } = this;
    if (!spec || !sim) return;
    const fresh = greet && sim.distance < 1;
    const text = this.countdownText(spec, fresh);
    const count = (number: number): void => {
      if (number > 0) {
        sound.play('tick');
        setSession({ countdown: { number, title: '', text } });
        this.after(COUNT_MS, () => count(number - 1));
        return;
      }
      sound.play('go');
      if (isTilting()) {
        tilt.center();
        haptic(Haptic.Tap);
      }
      this.playedBefore = true;
      setSession({ countdown: null });
      this.tutorial?.restart();
    };
    const level = spec.kind === 'level' ? spec.level : null;
    const opensWorld = level !== null && level.number % LEVELS_PER_WORLD === 1;
    if (!fresh || !opensWorld || this.welcomedWorld === level.world) {
      count(COUNT_FROM);
      return;
    }
    this.welcomedWorld = level.world;
    sound.play('gate');
    const range = t('level.welcome', level.number, level.number + LEVELS_PER_WORLD - 1);
    setSession({
      countdown: {
        number: null,
        title: t(BIOME_KEYS[WORLDS[level.world]!]),
        text: `${range} ${t(WORLD_ABOUT[level.world]!)}`,
      },
    });
    this.after(WELCOME_MS, () => count(COUNT_FROM));
  }

  private countdownText(spec: RunSpec, fresh: boolean): string {
    const translator = getTranslator();
    const lines: string[] = [];
    if (spec.kind === 'level' && fresh) {
      lines.push(
        levelPlace(spec.level.number, translator),
        levelNote(spec.level.number, translator),
      );
    }
    if (spec.kind === 'tutorial') lines.push(t(isTilting() ? 'tutorial.tilt' : 'tutorial.touch'));
    if (isTilting()) lines.push(t('run.pose'));
    else if (!this.playedBefore && spec.kind !== 'tutorial') {
      lines.push(t('zone.all'));
    }
    return lines.join(' ');
  }

  // Events of the simulation

  private passGate({ kind, name }: Gate): void {
    if (kind === 'finish') {
      showToast(t('run.finish'));
      return;
    }
    const overtaken = kind === 'rival' || kind === 'personalBest';
    if (overtaken) haptic(Haptic.Tap);
    sound.play(overtaken ? 'rival' : 'gate');
    const key = GATE_KEYS[kind];
    showToast(key ? t(key) : t('run.passed', name ?? t('common.player')));
  }

  private takeSpark(sim: Simulation): void {
    haptic(Haptic.Tick);
    const total = sim.track.sparks.length;
    const taken = sim.sparksTaken;
    sound.play('spark', { value: taken === total ? 3 : 1 + (taken % 2) });
    asciiRenderer.emitBurst(Burst.Spark, 26);
    if (this.spec?.kind !== 'tutorial') showToast(t('run.spark', taken, total));
  }

  private updateLocation(sim: Simulation): void {
    const index = sim.track.biomeIndexAt(sim.distance);
    if (index <= this.location) return;
    this.location = index;
    const span = sim.track.biomes[index];
    if (span) showToast(t('free.location', index + 1, t(BIOME_KEYS[span.biome])));
    sound.play('gate');
  }

  private end(sim: Simulation, spec: RunSpec): void {
    const { crash, finished, falling } = sim;
    if (crash) {
      if (!falling) asciiRenderer.emitBurst(Burst.Debris, 170);
      showToast(t(crashKey(crash)));
    }
    let effect: 'win' | 'fall' | 'beam' | 'boulder' | 'wall' = 'wall';
    if (finished) effect = 'win';
    else if (falling) effect = 'fall';
    else if (crash === 'beam' || crash === 'boulder') effect = crash;
    sound.play(effect);
    haptic(Haptic.Hit);
    if (spec.kind === 'tutorial') {
      // The names of the areas would stand under the message.
      setSession(({ tutorial }) => ({ tutorial: tutorial && { ...tutorial, highlight: [] } }));
      this.after(1100, () => this.tutorial?.restart());
      return;
    }
    setSession({ phase: 'over' });
    const result = rate(spec, sim, this.location, this.bestBefore);
    if (saveResult(result, sim)) void syncLeaderboard();
    let upcomingLevel = 0;
    let finishedWorld = 0;
    if (spec.kind === 'level') {
      const { number } = spec.level;
      forgetLevel(number);
      if (finished && number < LEVEL_COUNT) upcomingLevel = number + 1;
      if (result.isRecord && number % LEVELS_PER_WORLD === 0) {
        finishedWorld = number / LEVELS_PER_WORLD;
      }
    }
    if (spec.kind === 'free' && spec.freeKind === 'random') renewFreeTrack();
    this.after(finished ? 1500 : 1100, () => {
      stopTilt();
      keepAwake(false);
      setSession({ upcomingLevel, finishedWorld });
      this.showEnd(result);
    });
  }

  /** Congratulations first, if there is a reason. A finished location has its own reward. */
  private showEnd(result: RunResult): void {
    const achievement = useSession.getState().finishedWorld ? null : achievementOf(result);
    setSession({ phase: achievement ? 'achievement' : 'results', result, achievement });
    const stars = result.stars?.filter(Boolean).length ?? 0;
    for (let i = 1; i <= stars; i++) this.after(i * 230, () => sound.play('star', { value: i }));
    if (!achievement) return;
    if (!stars) sound.play('record');
    haptic(Haptic.Hit);
    if (!this.reducedMotion) asciiRenderer.emitBurst(Burst.Confetti, 190);
  }

  /** From the congratulations to the details of the run. */
  showResults(): void {
    if (useSession.getState().phase === 'achievement') setSession({ phase: 'results' });
  }

  /** The reward for a finished location. The scene behind is already the next one. */
  celebrate(): void {
    const world = useSession.getState().finishedWorld;
    this.open('unlock');
    if (world < WORLDS.length) this.playDemo(levelSpec(world * LEVELS_PER_WORLD + 1));
    sound.play('record');
    asciiRenderer.emitBurst(Burst.Confetti, 190);
  }

  finishTutorial(completed: boolean): void {
    useProfile.getState().update({ tutorialDone: true });
    if (completed) sound.play('win');
    this.onTutorialEnd(completed);
  }

  // Frames

  private frame(): void {
    const time = now();
    const elapsed = time - this.lastFrame;
    this.lastFrame = time;
    const deltaTime = clamp(elapsed, 0, MAX_FRAME);
    const { phase, loading, countdown } = useSession.getState();
    if (phase === 'boot') {
      this.scene.writeLoading(this.sceneView(time, deltaTime, false), loading.progress);
      this.view.draw(this.scene);
      return;
    }
    const { sim } = this;
    if (!sim) return;
    if (phase === 'greeting') {
      this.scene.writeGreeting(this.sceneView(time, deltaTime, false));
      this.view.draw(this.scene);
      this.listen(sim);
      return;
    }
    if (phase === 'pause') {
      if (this.pauseDrawn >= PAUSE_DRAWN) return;
      this.pauseDrawn += deltaTime;
      this.scene.writeGame(this.sceneView(time, deltaTime, false), sim, this.accumulator / STEP);
      this.view.draw(this.scene);
      return;
    }
    this.watchSpeed(elapsed);
    const running = phase === 'run';
    const tilting = running && isTilting();
    const tiltSteer = tilting ? tilt.steer : 0;
    const tiltThrottle = tilting ? tilt.throttle : 0;
    const steer = running ? touchInput.steer || tiltSteer : 0;
    const throttle = running ? touchInput.throttle || tiltThrottle : 0;
    // A run left from the pause stands still behind its result.
    const moving = this.demo || running || sim.over;
    if (!countdown && moving) this.advance(sim, deltaTime, steer, throttle);
    this.updateLean(deltaTime, running && !this.reducedMotion, tilting, steer);
    // The demo starts over with a new simulation.
    const shown = this.sim ?? sim;
    const share = this.accumulator / STEP;
    this.scene.writeGame(this.sceneView(time, deltaTime, running), shown, share);
    this.view.draw(this.scene);
    this.listen(shown);
    if (running && time - this.lastHud > HUD_INTERVAL) {
      this.lastHud = time;
      this.updateHud(shown);
    }
  }

  private advance(sim: Simulation, deltaTime: number, steer: number, throttle: number): void {
    if (this.demo && this.reducedMotion) {
      sim.distance = Math.max(sim.distance, 6);
      return;
    }
    this.accumulator += deltaTime;
    while (this.accumulator >= STEP) {
      this.accumulator -= STEP;
      if (this.sim) this.scene.remember(this.sim);
      if (this.demo) this.stepDemo();
      else if (!this.stepRun(sim, steer, throttle)) return;
    }
  }

  private stepDemo(): void {
    if (this.sim?.over && this.spec) {
      this.sim = new Simulation(new Track(this.spec.track));
      asciiRenderer.reset();
    }
    this.sim?.step(autopilot(this.sim, false));
  }

  /** Returns false when the run is not on the screen any more. */
  private stepRun(sim: Simulation, steer: number, throttle: number): boolean {
    const { spec } = this;
    if (!spec) return false;
    const wasOver = sim.over;
    sim.step(steer, throttle);
    if (wasOver) return true;
    if (sim.touchingRail && Math.random() < 0.2) asciiRenderer.emitBurst(Burst.RailSparks, 1);
    if (sim.over) {
      this.end(sim, spec);
      return true;
    }
    if (spec.kind === 'free') this.updateLocation(sim);
    return this.tutorial ? this.stepTutorial(this.tutorial) : true;
  }

  private stepTutorial(tutorial: Tutorial): boolean {
    const step = tutorial.step;
    switch (tutorial.update()) {
      case 'missed':
        showToast(t('tutorial.onceMore'));
        return true;
      case 'stepDone':
        haptic(Haptic.Tap);
        sound.play('spark', { value: step === TUTORIAL_STEPS - 1 ? 3 : 1 });
        return true;
      case 'finished':
        this.finishTutorial(true);
        return false;
      case 'going':
        return true;
    }
  }

  /** The horizon stays level while the phone is tilted. */
  private updateLean(deltaTime: number, active: boolean, tilting: boolean, steer: number): void {
    let wanted = 0;
    if (active) wanted = tilting && !touchInput.steer ? tilt.lean * 0.8 : steer * 0.1;
    this.lean += (wanted - this.lean) * Math.min(1, deltaTime * (tilting ? 14 : 7));
  }

  private sceneView(time: number, deltaTime: number, running: boolean): SceneView {
    const { skin } = useProfile.getState();
    const { screen, phase, freeShare } = useSession.getState();
    // The size of the last menu stays in the session, but only a menu on the screen lifts the ball.
    const covered = phase === 'menu' || phase === 'pause' || phase === 'results';
    const festive = this.view instanceof SceneCanvas && isFestive();
    return {
      time,
      deltaTime,
      running,
      firstPerson: false,
      reducedMotion: this.reducedMotion,
      lean: this.lean,
      freeShare: covered ? freeShare : 1,
      closeUp: phase === 'menu' && screen === 'customize',
      ballPattern: festive ? TOY_PATTERN : skin.pattern,
      darkSecondColor: !festive && areColorsClose(BALL_COLORS[skin.ball], worldColorOf(skin)),
      holiday: festive,
    };
  }

  private listen(sim: Simulation): void {
    const { phase, countdown } = useSession.getState();
    let place: 'menu' | 'run' | 'silent' = 'silent';
    if (phase === 'menu' || phase === 'greeting') place = 'menu';
    else if (phase === 'run' && !sim.over) place = 'run';
    sound.update({ sim, place, tune: this.spec?.tune ?? null, countingDown: countdown !== null });
  }

  private watchSpeed(elapsed: number): void {
    this.slowFrames = elapsed >= MAX_FRAME ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 1);
    if (this.slowFrames <= SLOW_FRAMES) return;
    this.slowFrames = 0;
    this.view.setCoarse(COARSE);
  }

  private updateHud(sim: Simulation): void {
    const { spec } = this;
    if (!spec) return;
    setSession({ hud: hudText(spec, sim, getTranslator()) });
  }

  /** For the minimap. */
  get current(): Simulation | null {
    return this.sim;
  }

  private after(ms: number, action: () => void): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      action();
    }, ms);
    this.timers.add(timer);
  }

  private clearTimers(): void {
    this.timers.forEach(clearTimeout);
    this.timers.clear();
  }
}

export const game = new GameEngine();
