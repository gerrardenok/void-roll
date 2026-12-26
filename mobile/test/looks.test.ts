import { nicknameKey, nicknameSchema } from '@void-roll/api-contract';
import { Biome, Track } from '@void-roll/level-generator';
import { materialOf, Part } from '@void-roll/game-native';
import { findBestLanguageTag } from 'react-native-localize';
import { describe, expect, it, vi } from 'vitest';
import { planOf, planOfTrail } from '../src/game/trail';
import { deviceLanguage, LANGUAGES } from '../src/i18n/languages';
import ar from '../src/i18n/locales/ar.json';
import be from '../src/i18n/locales/be.json';
import de from '../src/i18n/locales/de.json';
import en from '../src/i18n/locales/en.json';
import it_ from '../src/i18n/locales/it.json';
import ka from '../src/i18n/locales/ka.json';
import pl from '../src/i18n/locales/pl.json';
import ru from '../src/i18n/locales/ru.json';
import uk from '../src/i18n/locales/uk.json';
import { getTranslator } from '../src/i18n/translate';
import { nicknameIdeas, variantsOf } from '../src/screens/nicknames';
import { rankKey } from '../src/screens/ranks';
import {
  areColorsClose,
  BALL_COLORS,
  DANGER_COLORS,
  DEFAULT_SKIN,
  fixSkin,
  FREE_PATTERNS,
  PATTERNS,
  SHOWN_PATTERNS,
  WORLD_COLORS,
  worldColorOf,
} from '../src/theme/palette';
import type { DangerColor, Skin, WorldColor } from '../src/theme/palette';
import { createScenePalette } from '../src/theme/scenePalette';
import { formatTime, isoDay, parseIsoDay } from '../src/utils/format';
import { randomSeed } from '../src/utils/random';

describe('translations', () => {
  const placeholders = (text: string): string[] => (text.match(/\{\d\}/g) ?? []).toSorted();

  const others = { ar, be, de, it: it_, ka, pl, ru, uk };

  it.each(Object.entries(others))('%s has the same keys and placeholders', (_, other) => {
    expect(Object.keys(other).toSorted()).toEqual(Object.keys(en).toSorted());
    for (const [key, text] of Object.entries(en)) {
      expect(placeholders(other[key as keyof typeof en]), key).toEqual(placeholders(text));
    }
  });

  it('tests every language of the game', () => {
    expect(['en', ...Object.keys(others)].toSorted()).toEqual(Object.keys(LANGUAGES).toSorted());
    for (const language of Object.keys(others) as (keyof typeof others)[]) {
      expect(getTranslator(language).t('common.back')).toBe(others[language]['common.back']);
    }
  });

  it('isolates names only inside Arabic', () => {
    expect(getTranslator('en').t('run.passed', 'Neo')).toContain('Neo');
    expect(getTranslator('en').t('run.passed', 'Neo')).not.toContain('\u2068');
    expect(getTranslator('ar').t('run.passed', 'Neo')).toContain('\u2068Neo\u2069');
    expect(getTranslator('ar').t('unit.metres', 5)).not.toContain('\u2068');
  });

  it('writes dates, with the year only when it is another one', () => {
    const year = new Date().getFullYear();
    expect(getTranslator('be').date(new Date(year, 4, 9))).toBe('9 мая');
    expect(getTranslator('be').date(new Date(2020, 0, 2))).toBe('2 студзеня 2020');
    expect(getTranslator('en').date(new Date(2020, 0, 2))).toBe('January 2, 2020');
  });

  it('starts in a language of the phone, or in English', () => {
    expect(deviceLanguage()).toBe('en');
    vi.mocked(findBestLanguageTag).mockReturnValueOnce({ languageTag: 'be', isRTL: false });
    expect(deviceLanguage()).toBe('be');
  });
});

describe('colors', () => {
  it('keeps danger visible in every world', () => {
    for (const world of Object.keys(WORLD_COLORS) as WorldColor[]) {
      for (const danger of Object.keys(DANGER_COLORS) as DangerColor[]) {
        const fixed = fixSkin({ ...DEFAULT_SKIN, theme: 'classic', world, danger });
        expect(areColorsClose(DANGER_COLORS[fixed.danger], WORLD_COLORS[world])).toBe(false);
        expect(fixed.world).toBe(world);
      }
    }
  });

  it('leaves a good choice alone', () => {
    expect(fixSkin(DEFAULT_SKIN)).toBe(DEFAULT_SKIN);
    expect(areColorsClose(BALL_COLORS.white, WORLD_COLORS.white)).toBe(true);
  });
});

describe('themes', () => {
  const colorOf = (skin: Skin, row: number, material: number): number[] => {
    const { pixels, width } = createScenePalette(skin);
    const start = (row * width + material) * 4;
    return [...pixels.slice(start, start + 3)];
  };

  it('have a color for every part of every location', () => {
    const { pixels, width, height } = createScenePalette(DEFAULT_SKIN);
    expect(width).toBe(Object.keys(Biome).length * Object.keys(Part).length);
    expect(pixels).toHaveLength(width * height * 4);
    const lands = Object.values(Biome).map((b) =>
      colorOf(DEFAULT_SKIN, 0, materialOf(b, Part.Land)).join(),
    );
    expect(new Set(lands).size).toBe(lands.length);
  });

  it('classic is one color on black', () => {
    const skin = { ...DEFAULT_SKIN, theme: 'classic', world: 'mint' } as const;
    for (const biome of Object.values(Biome)) {
      for (const part of Object.values(Part)) {
        expect(colorOf(skin, 0, materialOf(biome, part))).toEqual([184, 255, 210]);
        expect(colorOf(skin, 1, materialOf(biome, part))).toEqual([3, 3, 3]);
      }
    }
  });

  it('the world color is only for the classic one', () => {
    expect(worldColorOf({ theme: 'locations', world: 'mint' })).toBe(WORLD_COLORS.white);
    expect(worldColorOf({ theme: 'classic', world: 'mint' })).toBe(WORLD_COLORS.mint);
  });
});

describe('patterns', () => {
  it('are two rows of five, the second one is the rewards', () => {
    expect(SHOWN_PATTERNS).toHaveLength(10);
    expect(SHOWN_PATTERNS.slice(0, 5).every((i) => i < FREE_PATTERNS)).toBe(true);
    expect(SHOWN_PATTERNS.slice(5)).toEqual(PATTERNS.map((_, i) => i).slice(FREE_PATTERNS));
    expect(SHOWN_PATTERNS).toContain(DEFAULT_SKIN.pattern);
  });
});

describe('formats', () => {
  it.each([
    [0, '0:00.00'],
    [5.3, '0:05.30'],
    [59.99, '0:59.99'],
    [59.999, '1:00.00'],
    [60, '1:00.00'],
    [605.5, '10:05.50'],
  ])('%s s is %s', (seconds, text) => expect(formatTime(seconds)).toBe(text));

  it('reads its own days', () => {
    expect(isoDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(isoDay(parseIsoDay('2026-12-31'))).toBe('2026-12-31');
  });

  it('makes seeds of one length', () => {
    expect(randomSeed()).toMatch(/^[\da-z]{8}$/);
  });
});

describe('nicknames', () => {
  it.each(['Neo', '12345', '', 'A very long name', 'Roller_7', 'Ночь 99'])(
    'offers valid variants of "%s"',
    (nickname) => {
      const variants = variantsOf(nickname);
      expect(variants.length).toBeGreaterThan(1);
      for (const variant of [...variants, ...nicknameIdeas()]) {
        expect(nicknameSchema.safeParse(variant).success, variant).toBe(true);
        expect(nicknameKey(variant)).not.toBe(nicknameKey(nickname));
      }
    },
  );

  it.each([
    [0, 'rank.rookie'],
    [9, 'rank.rookie'],
    [10, 'rank.ranger'],
    [50, 'rank.voidMaster'],
    [99, 'rank.voidMaster'],
  ])('level %i is %s', (level, rank) => expect(rankKey(level)).toBe(rank));
});

describe('road plans', () => {
  it('shows gates but not the finish', () => {
    const track = new Track({ mode: 'tutorial', seed: 'plan', speed: 9, biome: Biome.Canyon });
    track.gates.push({ z: 100, kind: 'half' }, { z: 200, kind: 'finish' });
    const plan = planOf(track);
    expect(plan.gates).toContain(100);
    expect(plan.gates).not.toContain(200);
    expect(plan.points.length).toBeLessThanOrEqual(1000);
  });

  it('knows a walked trail', () => {
    expect(planOfTrail([[0, 0]])).toMatchObject({ walked: true, gates: [], crossings: [] });
  });
});
