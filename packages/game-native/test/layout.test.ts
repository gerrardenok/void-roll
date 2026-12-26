import { Biome, ObstacleType } from '@void-roll/level-generator';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SKIN } from '../../../mobile/src/theme/palette';
import { createSceneLook } from '../../../mobile/src/theme/sceneLook';
import { BALL_PREVIEW, DETAIL, GLYPHS } from '../src/glyphs';
import { Burst, Part, SceneHeader } from '../src/scene';

const read = (file: string): string =>
  readFileSync(join(import.meta.dirname, '../cpp', file), 'utf8');

/** Names and numbers of a C++ enum. */
function enumOf(file: string, name: string): Record<string, number> {
  const body = new RegExp(`enum (?:class )?${name}\\b[^{]*\\{([^}]*)\\}`).exec(read(file))![1]!;
  const values: Record<string, number> = {};
  let next = 0;
  for (const item of body.split(',').map((text) => text.trim())) {
    if (!item) continue;
    const [key, value] = item.split('=').map((text) => text.trim());
    // Either a number, or an earlier name plus a number.
    const [base, plus] = value?.split('+').map((text) => text.trim()) ?? [];
    if (base) next = (values[base] ?? Number(base)) + Number(plus ?? 0);
    values[key!] = next++;
  }
  return values;
}

// A difference here is not an error for either compiler, only a wrong picture.
describe('TypeScript and C++ agree on', () => {
  it('the header of the scene', () => {
    const { HeaderSize, ...fields } = enumOf('SceneLayout.h', 'Header');
    expect({ ...fields, Size: HeaderSize }).toEqual(SceneHeader);
  });

  it('locations, obstacles and bursts', () => {
    expect(enumOf('SceneLayout.h', 'Biome')).toEqual(Biome);
    expect(enumOf('SceneLayout.h', 'ObstacleType')).toEqual(ObstacleType);
    expect(enumOf('AsciiRenderer.h', 'Burst')).toEqual(Burst);
  });

  it('the parts of the picture', () => {
    expect(enumOf('AsciiRenderer.h', 'Part')).toEqual(Part);
    expect(read('AsciiRenderer.h')).toContain(`kParts = ${Object.keys(Part).length};`);
  });

  it('the characters', () => {
    const literal = /kGlyphs =\s*("(?:\\.|[^"\\])*")/.exec(read('Glyphs.h'))![1]!;
    expect(JSON.parse(literal)).toBe(GLYPHS);
  });

  it('the numbers of the 3D scene', () => {
    const frame = read('gpu/Frame.h');
    const shader = read('gpu/scene.glsl');
    for (const [constant, name] of [
      ['kTrack', 'TRACK'],
      ['kColors', 'COLORS'],
      ['kBlockers', 'BLOCKERS'],
    ]) {
      const number = new RegExp(`${constant} = (\\d+);`).exec(frame)![1];
      expect(shader).toContain(`#define ${name} ${number}\n`);
    }
    // 64 colors of the locations and 6 more, four numbers each.
    expect(createSceneLook(DEFAULT_SKIN)).toHaveLength((64 + 6) * 4);
  });

  it('the points of the detailed picture', () => {
    expect(read('AsciiRenderer.h')).toContain(`kDetail = ${DETAIL};`);
  });

  it('the size of the ball in the menu', () => {
    const header = read('BallPattern.h');
    expect(header).toContain(`kPreviewColumns = ${BALL_PREVIEW.columns};`);
    expect(header).toContain(`kPreviewRows = ${BALL_PREVIEW.rows};`);
  });
});
