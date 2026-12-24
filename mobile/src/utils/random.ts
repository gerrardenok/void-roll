export const pickOne = <T>(items: readonly T[]): T =>
  items[Math.floor(Math.random() * items.length)]!;

export const randomSeed = (): string => Math.random().toString(36).slice(2, 10).padEnd(8, '0');

const FIRST = [
  'Silent',
  'Lost',
  'Neon',
  'Frozen',
  'Crooked',
  'Midnight',
  'Electric',
  'Hollow',
  'Golden',
  'Wild',
  'Distant',
  'Broken',
];
const SECOND = [
  'Comet',
  'River',
  'Serpent',
  'Orbit',
  'Ridge',
  'Echo',
  'Thunder',
  'Mirage',
  'Spiral',
  'Harbor',
  'Signal',
  'Canyon',
];
export const randomName = (): string => `${pickOne(FIRST)} ${pickOne(SECOND)}`;

export function randomNames(count: number): string[] {
  const names = new Set<string>();
  while (names.size < count) names.add(randomName());
  return [...names];
}
