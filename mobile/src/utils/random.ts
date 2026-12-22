export const pickOne = <T>(items: readonly T[]): T =>
  items[Math.floor(Math.random() * items.length)]!;

export const randomSeed = (): string => Math.random().toString(36).slice(2, 10).padEnd(8, '0');

/** A random UUID for the player number. It is not a secret, only has to be unique. */
export function randomUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const value = Math.floor(Math.random() * 16);
    return (c === 'x' ? value : (value % 4) + 8).toString(16);
  });
}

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
