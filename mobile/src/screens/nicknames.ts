import { MAX_NICKNAME_LENGTH, nicknameKey } from '@void-roll/api-contract';
import { randomName } from '../utils/random';

const cut = (text: string): string => text.slice(0, MAX_NICKNAME_LENGTH);
const number = (): number => Math.floor(Math.random() * 90 + 10);

/** A few free-looking nicknames close to the taken one. */
export function variantsOf(nickname: string): string[] {
  const base =
    nickname
      .trim()
      .replace(/\d{1,9}$/, '')
      .replace(/[\s_]$/, '')
      .slice(0, 12) || 'Roller';
  const variants = [base + number(), `${base}_${number()}`, `Neo${base}`, `${base}Roll`];
  const unique = new Map(variants.map((v) => [nicknameKey(cut(v)), cut(v)]));
  unique.delete(nicknameKey(nickname));
  return [...unique.values()];
}

export const nicknameIdeas = (): string[] => [cut(randomName()), cut(randomName())];
