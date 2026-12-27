import {
  autopilot,
  Biome,
  BIOME_NAMES,
  clamp,
  Simulation,
  STEP,
  Track,
} from '@void-roll/level-generator';
import { isHoliday } from '../../mobile/src/game/holiday';
import { DEFAULT_SKIN, toRgb, TOY_PATTERN } from '../../mobile/src/theme/palette';
import { createSceneLook } from '../../mobile/src/theme/sceneLook';
import { Burst, SceneWriter } from '../../packages/game-native/src/scene';
import type { SceneView } from '../../packages/game-native/src/scene';
import { loadFont } from '../engine/atlas';
import { Engine } from '../engine/engine';

const PLACES = ['Пустошь', 'Каньон', 'Город', 'Арки', 'Шипы', 'Океан', 'Лес', 'Пустота'];
const PASSAGES = [
  { name: 'Лес → океан', key: 'shore', biomes: [Biome.Forest, Biome.Ocean] },
  { name: 'Каньон → океан', key: 'river', biomes: [Biome.Canyon, Biome.Ocean] },
  { name: 'Лес → пустота', key: 'edge', biomes: [Biome.Forest, Biome.Void] },
  { name: 'Пустошь → пустота', key: 'brink', biomes: [Biome.Wasteland, Biome.Void] },
  { name: 'Океан → пустота', key: 'falls', biomes: [Biome.Ocean, Biome.Void] },
] as const;
const TOYS = [
  { name: 'Красный', glass: '#ff3348', frost: '#fff1c4' },
  { name: 'Золотой', glass: '#ffb52e', frost: '#fffaf0' },
  { name: 'Зелёный', glass: '#25c76a', frost: '#ffe9a8' },
  { name: 'Синий', glass: '#3f86ff', frost: '#ffffff' },
] as const;
const USUAL_PATTERN = 2;
/** Places of the ball and its second color among the colors of Look in Frame.h. */
const BALL_AT = 65 * 4;
const LETTER = {
  title: 'С Рождеством и Новым годом!',
  text: 'Пусть дорога в новом году будет ровной, повороты плавными, а рекорды достигаются один за другим.',
  sign: 'Mikhail Vataleu',
};

const $ = <T extends HTMLElement = HTMLButtonElement>(id: string): T =>
  document.getElementById(id) as T;
const local = (date: Date): string =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-');

const state = {
  /** A number of Biome, or null for all of them one after another. */
  place: Biome.Forest as Biome | null,
  /** A number of PASSAGES when the road goes from one location to another and back. */
  passage: null as number | null,
  holiday: true,
  toy: 0,
  auto: true,
  paused: false,
  greeting: false,
  /** The loading screen, the home screen with the ball rolling behind it, or the road alone. */
  screen: 'boot' as 'boot' | 'home' | 'game',
  progress: 0,
  pace: 1,
  lean: 0,
  steer: 0,
};

const writer = new SceneWriter();
let road = 0;
let sim = newRoad();
let time = 0;
let rest = 0;
let over = 0;

function locations(): Biome[] {
  if (state.passage !== null) {
    const pair = PASSAGES[state.passage]!.biomes;
    return Array.from({ length: 16 }, (_, i) => pair[i % 2]!);
  }
  if (state.place !== null) return [state.place];
  return [
    Biome.Forest,
    Biome.City,
    Biome.Canyon,
    Biome.Ocean,
    Biome.Arches,
    Biome.Spikes,
    Biome.Wasteland,
    Biome.Void,
  ];
}

function newRoad(): Simulation {
  const biomes = locations();
  const shape = {
    points: [
      [0, 0, 0],
      [0.7, 0.5, 0],
      [0.9, 1.3, 0],
      [0.3, 1.9, 0],
      [0.5, 2.7, 0],
      [1.3, 3.1, 0],
    ] as const,
    length: 2400,
  };
  return new Simulation(new Track({ mode: 'path', seed: `demo${road}`, shape, biomes }));
}

function restart(engine: Engine): void {
  sim = newRoad();
  over = 0;
  rest = 0;
  engine.reset();
}

function applyLook(engine: Engine): void {
  const look = createSceneLook(DEFAULT_SKIN, state.holiday || state.greeting);
  if (state.holiday || state.greeting) {
    const { glass, frost } = TOYS[state.toy]!;
    look.set([...toRgb(glass), 1, ...toRgb(frost), 1], BALL_AT);
  }
  engine.setLook(look);
}

function press(id: string, on: boolean): void {
  $(id).setAttribute('aria-pressed', String(on));
}

function show(): void {
  document.querySelectorAll<HTMLElement>('[data-place]').forEach((button) => {
    button.setAttribute(
      'aria-pressed',
      String(state.passage === null && button.dataset.place === String(state.place)),
    );
  });
  document.querySelectorAll<HTMLElement>('[data-passage]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.passage === String(state.passage)));
  });
  document.querySelectorAll<HTMLElement>('[data-toy]').forEach((button) => {
    button.setAttribute('aria-pressed', String(Number(button.dataset.toy) === state.toy));
  });
  press('usual', !state.holiday);
  press('festive', state.holiday);
  press('auto', state.auto);
  press('pause', state.paused);
  $('toys-box').hidden = !state.holiday;
  $('greeting').classList.toggle('shown', state.greeting);
  for (const screen of ['boot', 'home'] as const) {
    const { classList } = $(screen);
    classList.toggle('shown', state.screen === screen && !state.greeting);
    classList.toggle('festive', state.holiday);
  }
  showProgress();
}

function showProgress(): void {
  const ready = state.progress >= 1;
  $('percent').textContent = `${Math.round(state.progress * 100)}%`;
  $('loading').hidden = ready;
  $('enter').hidden = !ready;
}

/** The picture changes behind a dark curtain. */
function behindVeil(change: () => void): void {
  $('veil').classList.add('shown');
  setTimeout(() => {
    change();
    show();
    $('veil').classList.remove('shown');
  }, 350);
}

function step(seconds: number): void {
  rest += seconds;
  while (rest >= STEP) {
    writer.remember(sim);
    sim.step(state.auto || state.screen === 'home' ? autopilot(sim, true) : state.steer);
    rest -= STEP;
  }
}

function connect(engine: Engine): void {
  const change = (): void => {
    applyLook(engine);
    show();
  };
  const places: [string, Biome | null][] = [
    ...PLACES.map((name, i): [string, Biome] => [name, i as Biome]),
    ['Все подряд', null],
  ];
  for (const [name, place] of places) {
    const button = document.createElement('button');
    button.textContent = name;
    button.dataset.place = String(place);
    button.onclick = () => {
      state.place = place;
      state.passage = null;
      state.greeting = false;
      state.screen = 'game';
      restart(engine);
      change();
    };
    $('places').append(button);
  }
  PASSAGES.forEach(({ name }, i) => {
    const button = document.createElement('button');
    button.textContent = name;
    button.dataset.passage = String(i);
    button.onclick = () => {
      state.passage = i;
      state.greeting = false;
      state.screen = 'game';
      restart(engine);
      change();
    };
    $('passages').append(button);
  });
  TOYS.forEach(({ name, glass }, i) => {
    const button = document.createElement('button');
    button.textContent = name;
    button.className = 'toy';
    button.dataset.toy = String(i);
    button.style.setProperty('--c', glass);
    button.onclick = () => {
      state.toy = i;
      change();
    };
    $('toys').append(button);
  });
  const dress = (holiday: boolean) => () => {
    state.holiday = holiday;
    change();
  };
  $('usual').onclick = dress(false);
  $('festive').onclick = dress(true);

  const open = (screen: typeof state.screen) => () => {
    if (screen === 'boot') state.progress = 0;
    state.screen = screen;
    state.greeting = false;
    restart(engine);
    change();
  };
  $('to-boot').onclick = open('boot');
  $('to-home').onclick = $('enter').onclick = open('home');
  document.querySelectorAll<HTMLElement>('[data-play]').forEach((button) => {
    button.onclick = open('game');
  });
  const read = (): void =>
    behindVeil(() => {
      state.greeting = true;
      applyLook(engine);
    });
  $('show').onclick = read;
  document.querySelector<HTMLElement>('.home .mail')!.onclick = read;
  document.querySelector<HTMLElement>('.home .logo')!.onclick = () => {
    if (state.holiday) read();
  };
  // The letter closes to the screen it was opened from.
  $('play').onclick = () =>
    behindVeil(() => {
      state.greeting = false;
      engine.reset();
      applyLook(engine);
    });
  for (const part of ['title', 'text', 'sign'] as const) {
    const field = $<HTMLInputElement>(part);
    field.value = LETTER[part];
    field.oninput = () => ($(`letter-${part}`).textContent = field.value);
    field.oninput(new Event('input') as InputEvent);
  }

  const date = $<HTMLInputElement>('date');
  date.value = local(new Date());
  $('launch').onclick = () => {
    if (!date.value) return;
    const day = new Date(`${date.value}T12:00`);
    const holiday = isHoliday(day);
    $('verdict').textContent = holiday
      ? 'Праздник: логотип новогодний, в главном меню в правом углу письмо.'
      : 'Обычный день: логотип и оформление обычные.';
    behindVeil(() => {
      state.holiday = holiday;
      state.greeting = false;
      state.screen = 'boot';
      state.progress = 0;
      restart(engine);
      applyLook(engine);
    });
  };

  $('auto').onclick = () => {
    state.auto = !state.auto;
    show();
  };
  $('pause').onclick = () => {
    state.paused = !state.paused;
    show();
  };
  $('again').onclick = () => {
    road++;
    restart(engine);
  };
  const panel = (shown: boolean): void => {
    $('panel').classList.toggle('shown', shown);
    $('open').textContent = shown ? 'Закрыть' : 'Настройки';
  };
  $('open').onclick = () => panel(!$('panel').classList.contains('shown'));
  $('phone').addEventListener('pointerdown', () => panel(false));
  for (const id of ['pace', 'lean'] as const) {
    const input = $<HTMLInputElement>(id);
    const update = (): void => {
      state[id] = Number(input.value);
      input.nextElementSibling!.textContent =
        id === 'pace'
          ? `×${state.pace.toFixed(2)}`
          : `${Math.round((state.lean * 180) / Math.PI)}°`;
    };
    input.oninput = update;
    update();
  }
  steering();
}

function steering(): void {
  const keys = new Set<string>();
  const turn = (): void => {
    state.steer = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'));
  };
  addEventListener('keydown', (event) => {
    if (
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement ||
      state.auto ||
      state.screen !== 'game' ||
      state.greeting
    )
      return;
    if (event.code === 'Space') sim.jump();
    else if (event.key.startsWith('Arrow')) keys.add(event.key);
    else return;
    event.preventDefault();
    turn();
  });
  addEventListener('keyup', (event) => {
    keys.delete(event.key);
    turn();
  });
  const canvas = $<HTMLCanvasElement>('view');
  let start = 0;
  canvas.onpointerdown = (event) => {
    start = event.clientY;
    const box = canvas.getBoundingClientRect();
    state.steer = event.clientX - box.left < box.width / 2 ? -1 : 1;
  };
  canvas.onpointermove = (event) => {
    if (event.buttons && start - event.clientY > 40) {
      start = -Infinity;
      if (!state.auto) sim.jump();
    }
  };
  canvas.onpointerup = canvas.onpointercancel = () => {
    state.steer = 0;
  };
}

const innerScreen = (): number => $('phone').clientHeight;

function watch(seconds: number, engine: Engine): void {
  if (!sim.over) return;
  if (!over && sim.crash && !sim.falling) engine.burst(Burst.Debris, 170);
  over += seconds;
  if (over > 1.3) {
    if (sim.finished) road++;
    restart(engine);
  }
}

async function main(): Promise<void> {
  await loadFont();
  const engine = await Engine.start($<HTMLCanvasElement>('view'));
  connect(engine);
  // #city, #forest-usual, #greeting: a view to start from.
  const [first = '', second] = location.hash.slice(1).split('-');
  const known = BIOME_NAMES.findIndex((name) => name.toLowerCase() === first);
  if (known >= 0) state.place = known as Biome;
  if (first === 'all') state.place = null;
  const passage = PASSAGES.findIndex(({ key }) => key === first);
  if (passage >= 0) state.passage = passage;
  if (known >= 0 || first === 'all' || passage >= 0) state.screen = 'game';
  if (first === 'home') state.screen = 'home';
  if (second === 'usual') state.holiday = false;
  restart(engine);
  if (first === 'greeting') $('show').click();
  applyLook(engine);
  show();

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let last = performance.now();
  let frames = 0;
  let since = last;
  let work = 0;
  const loop = (): void => {
    requestAnimationFrame(loop);
    const now = performance.now();
    const real = Math.min(0.05, (now - last) / 1000);
    last = now;
    const seconds = state.paused ? 0 : real * state.pace;
    time += state.greeting || state.screen === 'boot' ? real : seconds;
    if (state.screen === 'boot' && state.progress < 1) {
      state.progress = Math.min(1, state.progress + real / 2);
      showProgress();
    }
    engine.fit();
    const view: SceneView = {
      time,
      deltaTime: seconds,
      firstPerson: false,
      running: true,
      reducedMotion: reduced.matches,
      lean: state.lean,
      freeShare:
        state.screen === 'home' ? 1 - $('home').lastElementChild!.clientHeight / innerScreen() : 1,
      closeUp: false,
      ballPattern: state.holiday ? TOY_PATTERN : USUAL_PATTERN,
      darkSecondColor: false,
      holiday: state.holiday,
    };
    if (state.greeting) writer.writeGreeting(view);
    else if (state.screen === 'boot') {
      writer.writeLoading({ ...view, deltaTime: real }, state.progress);
    } else {
      step(seconds);
      watch(seconds, engine);
      writer.writeGame(view, sim, clamp(rest / STEP, 0, 1));
    }
    engine.draw(writer);
    work += performance.now() - now;
    frames++;
    if (now - since > 1000) {
      const { boxes, things } = engine.counts;
      const rate = Math.round((frames * 1000) / (now - since));
      $('stats').textContent =
        `${rate} кадров в секунду, процессор ${(work / frames).toFixed(1)} мс на кадр, предметов в кадре: ${boxes + things}`;
      frames = work = 0;
      since = now;
    }
  };
  requestAnimationFrame(loop);
}

main().catch((error: unknown) => {
  const note = $('note');
  note.textContent = `Не получилось запустить: ${String(error)}`;
  note.classList.add('shown');
});
