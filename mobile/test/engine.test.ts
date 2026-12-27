import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sound } from '../src/audio/director';
import { game } from '../src/game/engine';
import { useProfile } from '../src/state/profile';
import { setSession, useSession } from '../src/state/session';
import { DEFAULT_SKIN, TOY_PATTERN } from '../src/theme/palette';

const { device, views, frames, greetings } = vi.hoisted(() => ({
  device: {
    listener: null as ((event: object) => void) | null,
    startMotion: vi.fn(),
    stopMotion: vi.fn(),
    available: false,
  },
  views: [] as { freeShare: number; ballPattern: number; holiday: boolean }[],
  greetings: vi.fn(),
  frames: [] as (() => void)[],
}));

vi.mock('@void-roll/game-native', () => ({
  asciiRenderer: { reset: vi.fn(), emitBurst: vi.fn(), canDrawScene: () => true },
  Burst: {},
  SceneWriter: class {
    writeGame = (view: (typeof views)[number]) => views.push(view);
    writeGreeting = greetings;
    writeLoading = vi.fn();
    remember = vi.fn();
  },
  gameDevice: {
    createUuid: () => 'id',
    startMotion: () => device.startMotion(),
    stopMotion: () => device.stopMotion(),
    isMotionAvailable: () => device.available,
    haptic: vi.fn(),
    setKeepAwake: vi.fn(),
    onMotion: (listener: (event: object) => void) => {
      device.listener = listener;
      return { remove: () => (device.listener = null) };
    },
  },
}));
vi.mock('../src/render/GridView', () => ({ GridView: vi.fn() }));
vi.mock('../src/render/SceneCanvas', () => ({
  SceneCanvas: class {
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
  useProfile.getState().update({ nickname: 'Neo' });
  device.available = false;
  setSession({ phase: 'menu', tiltWorks: false });
  game.open('home');
  game.startLoop();
});
afterEach(() => {
  game.quit('home');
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
    // The first result is a reason for congratulations.
    expect(session()).toMatchObject({ phase: 'achievement', achievement: { previous: null } });
    game.showResults();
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

  it('goes straight to the results without a record', async () => {
    const { records, update } = useProfile.getState();
    update({ records: { ...records, free: 1e6 } });
    await game.startRun();
    await play(62_000);
    expect(session()).toMatchObject({ phase: 'results', achievement: null });
  });

  it('is lifted by a menu only while the menu is there', async () => {
    setSession({ freeShare: 0.3 });
    await play(100);
    expect(views.at(-1)?.freeShare).toBe(1);
    game.pause();
    await play(100);
    expect(views.at(-1)?.freeShare).toBeCloseTo(0.3);
    // The ball has risen, so nothing is drawn any more.
    await play(2000);
    const drawn = views.length;
    await play(500);
    expect(views).toHaveLength(drawn);
    await game.resume();
    await play(100);
    expect(views.at(-1)?.freeShare).toBe(1);
    game.open('home');
    await play(100);
    expect(views.at(-1)?.freeShare).toBeCloseTo(0.3);
  });

  it('counts when the player leaves from the pause', async () => {
    await play(5000);
    game.pause();
    const metres = Math.floor(game.current!.distance);
    game.quit('home');
    expect(session()).toMatchObject({ phase: 'achievement', result: { crash: null } });
    expect(useProfile.getState().records.free).toBe(metres);
    // The road behind the congratulations stands still.
    await play(30_000);
    expect(Math.floor(game.current!.distance)).toBe(metres);
    expect(session().phase).toBe('achievement');
  });

  it('leaves for the menu at once when there is no record', async () => {
    const { records, update } = useProfile.getState();
    update({ records: { ...records, free: 1e6 } });
    await game.startRun();
    await play(5000);
    game.pause();
    game.quit('home');
    expect(session()).toMatchObject({ phase: 'menu', screen: 'home' });
    expect(useProfile.getState().lastRuns.random).toMatchObject({ crash: 'left' });
  });

  it('is saved when the app goes to the background, and goes on after that', async () => {
    await play(5000);
    const metres = Math.floor(game.current!.distance);
    game.stopLoop();
    expect(session().phase).toBe('pause');
    expect(useProfile.getState().records.free).toBe(metres);
    game.startLoop();
    await game.resume();
    await play(60_000);
    expect(session().achievement).toMatchObject({ kind: 'distance', previous: null });
    expect(useProfile.getState().records.free).toBeGreaterThan(metres);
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
  it('starts with the way to steer on this phone', async () => {
    await game.startTutorial();
    expect(session().countdown?.text).toMatch(/touch/i);
    await play(2100);
    expect(session().tutorial?.highlight).toEqual(['left', 'right']);
    // The message about the fall stands where the areas are named.
    game.current!.track.rails.fill(0);
    game.current!.x = 9;
    await play(300);
    expect(game.current!.crash).toBe('edge');
    expect(session().tutorial?.highlight).toEqual([]);
    await play(1500);
    expect(session().tutorial?.highlight).toEqual(['left', 'right']);
  });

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
    device.available = true;
    setSession({ tiltWorks: true });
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

describe('the holidays', () => {
  const lastView = async () => {
    await play(40);
    return views.at(-1);
  };
  afterEach(() => vi.setSystemTime(new Date(2026, 6, 1)));

  it('dress the game up, unless the player wants the usual look', async () => {
    vi.setSystemTime(new Date(2026, 11, 25));
    game.open('home');
    expect(await lastView()).toMatchObject({ holiday: true, ballPattern: TOY_PATTERN });
    useProfile.getState().update({ events: false });
    const usual = { holiday: false, ballPattern: DEFAULT_SKIN.pattern };
    expect(await lastView()).toMatchObject(usual);
    useProfile.getState().update({ events: true });
    vi.setSystemTime(new Date(2027, 0, 8));
    game.refreshDay();
    expect(await lastView()).toMatchObject(usual);
  });

  it('bring a letter that can be read again and again', async () => {
    vi.setSystemTime(new Date(2026, 11, 25));
    game.open('home');
    for (let i = 0; i < 2; i++) {
      game.openGreeting();
      expect(session().phase).toBe('greeting');
      greetings.mockClear();
      await play(40);
      expect(greetings).toHaveBeenCalled();
      game.open('home');
      expect(session().phase).toBe('menu');
    }
  });

  it('have no letter on other days, other screens and in the usual look', () => {
    vi.setSystemTime(new Date(2026, 6, 1));
    game.open('home');
    game.openGreeting();
    expect(session().phase).toBe('menu');
    vi.setSystemTime(new Date(2026, 11, 25));
    game.open('settings');
    game.openGreeting();
    expect(session().phase).toBe('menu');
    game.open('home');
    useProfile.getState().update({ events: false });
    game.openGreeting();
    expect(session().phase).toBe('menu');
  });
});
