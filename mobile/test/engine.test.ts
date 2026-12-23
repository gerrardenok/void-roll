import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sound } from '../src/audio/director';
import { game } from '../src/game/engine';
import { useProfile } from '../src/state/profile';
import { setSession, useSession } from '../src/state/session';

const { device, frames } = vi.hoisted(() => ({
  device: {
    listener: null as ((event: object) => void) | null,
    startMotion: vi.fn(),
    stopMotion: vi.fn(),
  },
  frames: [] as (() => void)[],
}));

vi.mock('@void-roll/game-native', () => ({
  asciiRenderer: { reset: vi.fn(), emitBurst: vi.fn() },
  Burst: {},
  SceneWriter: class {
    writeGame = vi.fn();
    writeLoading = vi.fn();
  },
  gameDevice: {
    createUuid: () => 'id',
    startMotion: () => device.startMotion(),
    stopMotion: () => device.stopMotion(),
    isMotionAvailable: () => true,
    haptic: vi.fn(),
    setKeepAwake: vi.fn(),
    onMotion: (listener: (event: object) => void) => {
      device.listener = listener;
      return { remove: () => (device.listener = null) };
    },
  },
}));
vi.mock('../src/render/GridView', () => ({
  GridView: class {
    draw = vi.fn();
    setCoarse = vi.fn();
  },
}));
vi.mock('../src/audio/director', () => {
  const names = ['play', 'newRun', 'newRoad', 'quiet', 'suspend', 'stopTrial', 'update'];
  return { sound: Object.fromEntries(names.map((name) => [name, vi.fn()])) };
});
vi.mock('../src/state/leaderboard', () => ({ rivalsOn: () => [], syncLeaderboard: vi.fn() }));

const session = () => useSession.getState();
const sendMotion = () => device.listener?.({ x: 0, y: 0, z: 1, lift: 0, time: 1 });
/** Lets the frames and the timers of the game run. */
async function play(ms: number): Promise<void> {
  for (let i = 0; i < ms; i += 20) {
    await vi.advanceTimersByTimeAsync(20);
    frames.splice(0).forEach((frame) => frame());
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  frames.length = 0;
  vi.stubGlobal('requestAnimationFrame', (frame: () => void) => frames.push(frame));
  vi.stubGlobal('cancelAnimationFrame', () => (frames.length = 0));
  useProfile.getState().update({ nickname: 'Neo', tilt: false });
  setSession({ phase: 'menu', tiltWorks: true });
  game.open('home');
  game.startLoop();
});
afterEach(() => {
  game.exitToStart();
  game.stopLoop();
});

describe('a run', () => {
  beforeEach(async () => {
    game.open('mode');
    await game.startRun();
  });

  it('starts after the countdown and ends with a result', async () => {
    expect(session()).toMatchObject({ phase: 'run', countdown: { number: 3 } });
    await play(2100);
    expect(session().countdown).toBeNull();
    // Nobody steers, so the end is only a question of time.
    await play(60_000);
    expect(session().phase).toBe('results');
    expect(session().result?.crash).not.toBeNull();
    expect(useProfile.getState().lastRuns.random).not.toBeNull();
  });

  it('is silent and still during a pause', async () => {
    await play(2500);
    game.pause();
    const distance = game.current!.distance;
    expect(sound.quiet).toHaveBeenCalled();
    await play(1000);
    expect(game.current!.distance).toBe(distance);
    await game.resume();
    expect(session()).toMatchObject({ phase: 'run', countdown: { number: 3 } });
  });

  it('counts down once after a double tap on resume', async () => {
    await play(2500);
    game.pause();
    await Promise.all([game.resume(), game.resume()]);
    vi.mocked(sound.play).mockClear();
    await play(2100);
    expect(vi.mocked(sound.play).mock.calls.filter(([name]) => name === 'go')).toHaveLength(1);
  });

  it('gives way to the demo when the nickname is lost', async () => {
    await play(2500);
    const run = game.current;
    game.pause();
    setSession({ nicknameLost: true });
    game.open('home');
    expect(session()).toMatchObject({ phase: 'menu', screen: 'who' });
    expect(game.current).not.toBe(run);
    await play(20_000);
    expect(session().phase).toBe('menu');
  });
});

describe('the tutorial', () => {
  it('goes on after a pause right after a crash', async () => {
    await game.startTutorial();
    await play(2100);
    game.current!.crash = 'wall';
    await play(100);
    game.pause();
    await game.resume();
    await play(2100);
    expect(game.current!.over).toBe(false);
    const { distance } = game.current!;
    await play(500);
    expect(game.current!.distance).toBeGreaterThan(distance);
  });
});

describe('tilt', () => {
  beforeEach(() => {
    useProfile.getState().update({ tilt: true });
    game.open('mode');
  });

  // The first event ever decides whether to wait, so this test goes first.
  it('does not start a run the player has left', async () => {
    const start = game.startRun();
    game.open('home');
    await start;
    expect(session()).toMatchObject({ phase: 'menu', screen: 'home', tiltWorks: true });
    expect(device.listener).toBeNull();
  });

  it('does not start a run in the background', async () => {
    const start = game.startRun();
    game.stopLoop();
    await start;
    expect(session().phase).toBe('menu');
  });

  it('starts without tilt when the sensor is silent', async () => {
    const start = game.startRun();
    await play(1300);
    await start;
    expect(session()).toMatchObject({ phase: 'run', tiltWorks: false });
    expect(session().toast).not.toBeNull();
  });

  it('listens to the sensor only while rolling', async () => {
    await play(100);
    const start = game.startRun();
    sendMotion();
    await start;
    expect(session()).toMatchObject({ phase: 'run', tiltWorks: true });
    game.pause();
    expect(device.listener).toBeNull();
    await game.resume();
    expect(device.listener).not.toBeNull();
  });
});
