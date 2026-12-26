import AsyncStorage from '@react-native-async-storage/async-storage';
import { Biome, encodeTrack } from '@void-roll/level-generator';
import type { PathShape, SharedTrack } from '@void-roll/level-generator';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createShareLink,
  currentPath,
  deletePath,
  deleteReceived,
  receiveLink,
  renameDraft,
  restorePath,
  restylePath,
  saveDraft,
  saveReceived,
  startDraft,
} from '../src/state/paths';
import {
  isPatternOpen,
  MAX_PATHS,
  migrateProfile,
  nextLevel,
  totalStars,
  useProfile,
  withDailyRecord,
  withDefaults,
} from '../src/state/profile';
import { createSafeStorage, savesFinished } from '../src/state/storage';
import { DEFAULT_SKIN } from '../src/theme/palette';

const profile = () => useProfile.getState();
const shape: PathShape = {
  length: 400,
  points: [
    [0, 0, 0],
    [0, 1, 0],
    [1, 2, 0],
    [1, 3, 0],
  ],
};
const otherShape: PathShape = { ...shape, points: [...shape.points, [2, 4, 0]] };

function saveOne(): string {
  startDraft(shape);
  saveDraft();
  return profile().pathId;
}

describe('the saved document', () => {
  it('fills in what an older version did not have', () => {
    const defaults = useProfile.getInitialState();
    const merged = withDefaults(
      { nickname: 'Neo', records: { free: 120 }, skin: { ball: 'red' } },
      defaults,
    );
    expect(merged.nickname).toBe('Neo');
    expect(merged.records).toEqual({ ...defaults.records, free: 120 });
    expect(merged.skin).toEqual({ ...defaults.skin, ball: 'red' });
    expect(withDefaults(undefined, defaults)).toBe(defaults);
  });

  it('survives a new version of the game', async () => {
    const old = { state: { nickname: 'Neo', records: { free: 7 } }, version: 0 };
    await AsyncStorage.setItem('voidroll.profile', JSON.stringify(old));
    await useProfile.persist.rehydrate();
    expect(profile().nickname).toBe('Neo');
    expect(profile().records).toMatchObject({ free: 7, level: 0 });
  });

  it('takes the removed settings away and keeps the progress', () => {
    const old = {
      nickname: 'Neo',
      tilt: false,
      controls: 'buttons',
      firstPerson: true,
      invertThrottle: true,
      sensitivity: 13,
      tune: 3,
      stars: { 1: 3 },
      skin: { ...DEFAULT_SKIN, pattern: 9, ball: 'red' },
      nextStyle: { scenery: [Biome.Forest, Biome.City], tune: null },
    };
    expect(migrateProfile(old, 1)).toEqual({
      nickname: 'Neo',
      languageChosen: true,
      sensitivity: 13,
      tune: 3,
      stars: { 1: 3 },
      skin: { ...DEFAULT_SKIN, ball: 'red' },
      nextStyle: { scenery: [Biome.City], tune: null },
    });
    const onlyHidden = { nextStyle: { scenery: [Biome.Void], tune: 1 } };
    expect(migrateProfile(onlyHidden, 1)).toEqual({
      languageChosen: false,
      nextStyle: { scenery: [Biome.Canyon], tune: 1 },
    });
    const reward = { skin: { ...DEFAULT_SKIN, pattern: 12 } };
    expect(migrateProfile(reward, 1)).toMatchObject(reward);
    expect(migrateProfile(old, 2)).toBe(old);
    expect(migrateProfile(null, 1)).toBeNull();
  });

  it('keeps a copy of a damaged document', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await AsyncStorage.setItem('voidroll.profile', '{"state":');
    await useProfile.persist.rehydrate();
    profile().update({ level: 2 });
    expect(await AsyncStorage.getItem('voidroll.profile.damaged')).toBe('{"state":');
    warn.mockRestore();
  });

  it('knows when the last change is on the disk', async () => {
    const storage = createSafeStorage();
    await storage.getItem('name');
    let write = (): void => undefined;
    vi.mocked(AsyncStorage.setItem).mockReturnValueOnce(new Promise((done) => (write = done)));
    void storage.setItem('name', 'first');
    void storage.setItem('name', 'second');
    let finished = false;
    const waiting = savesFinished().then(() => (finished = true));
    await Promise.resolve();
    expect(finished).toBe(false);
    write();
    await waiting;
    expect(finished).toBe(true);
  });

  it('never writes over a document it could not read', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await AsyncStorage.setItem('name', 'old');
    const storage = createSafeStorage();
    vi.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('busy'));
    expect(await storage.getItem('name')).toBeNull();
    await storage.setItem('name', 'new');
    expect(await AsyncStorage.getItem('name')).toBe('old');
    warn.mockRestore();
  });

  it('saves nothing until the document is loaded', async () => {
    const storage = createSafeStorage();
    await AsyncStorage.setItem('name', 'old');
    const reading = storage.getItem('name');
    await storage.setItem('name', 'defaults');
    await reading;
    expect(await AsyncStorage.getItem('name')).toBe('old');
    await storage.setItem('name', 'new');
    expect(await AsyncStorage.getItem('name')).toBe('new');
  });

  it('goes on when a save fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('full'));
    const storage = createSafeStorage();
    await storage.getItem('name');
    await expect(storage.setItem('name', 'x')).resolves.toBeUndefined();
    warn.mockRestore();
  });
});

describe('progress', () => {
  it('opens a pattern with every finished location', () => {
    const at = (level: number) => ({ ...profile(), records: { ...profile().records, level } });
    expect(isPatternOpen(at(0), 9)).toBe(true);
    expect(isPatternOpen(at(9), 10)).toBe(false);
    expect(isPatternOpen(at(10), 10)).toBe(true);
    expect(isPatternOpen(at(49), 14)).toBe(false);
    expect(isPatternOpen(at(50), 14)).toBe(true);
    expect(nextLevel(at(0))).toBe(1);
    expect(nextLevel(at(50))).toBe(50);
  });

  it('counts stars and forgets old days', () => {
    expect(totalStars({ ...profile(), stars: { 1: 3, 2: 1 } })).toBe(4);
    let daily: Record<string, number> = {};
    for (let i = 1; i <= 31; i++) {
      daily = withDailyRecord(daily, `2026-01-${String(i).padStart(2, '0')}`, i);
    }
    expect(Object.keys(daily)).toHaveLength(30);
    expect(daily).not.toHaveProperty('2026-01-01');
  });
});

describe('own paths', () => {
  it('saves a drawing once', () => {
    const id = saveOne();
    expect(profile().paths).toHaveLength(1);
    expect(profile().draft).toBeNull();
    expect(currentPath()).toMatchObject({ id, recordId: id });
    expect(startDraft(shape)).toMatch(/already/i);
    expect(profile().draft).toBeNull();
  });

  it('names a draft, or picks a name for an empty one', () => {
    startDraft(shape);
    profile().update({ pathSource: 'draw' });
    renameDraft('  ');
    expect(currentPath()?.name).toBe('  ');
    saveDraft();
    expect(profile().paths[0]!.name.trim()).not.toBe('');
    expect(saveDraft()).toBeNull();
  });

  it('takes the name given before the drawing and keeps it for another one', () => {
    renameDraft('Night Road');
    expect(profile().draft).toBeNull();
    startDraft(shape);
    expect(profile().draft?.name).toBe('Night Road');
    startDraft(otherShape);
    expect(profile().draft?.name).toBe('Night Road');
    saveDraft();
    expect(profile().paths[0]!.name).toBe('Night Road');
    startDraft(shape);
    expect(profile().draft?.name).not.toBe('Night Road');
  });

  it('has a limit', () => {
    const path = profile().paths[0] ?? (saveOne(), profile().paths[0]!);
    profile().update({
      paths: Array.from({ length: MAX_PATHS }, (_, i) => ({ ...path, id: `p${i}` })),
    });
    startDraft(otherShape);
    saveDraft();
    expect(profile().paths).toHaveLength(MAX_PATHS);
    expect(profile().draft).not.toBeNull();
  });

  it('puts a deleted path back where it was', () => {
    const id = saveOne();
    startDraft(otherShape);
    saveDraft();
    const before = profile().paths;
    const deleted = deletePath(id)!;
    expect(profile().paths).toHaveLength(1);
    restorePath(deleted);
    expect(profile().paths).toEqual(before);
    expect(deletePath('unknown')).toBeNull();
  });

  it('raises the version of a link only when the style changes', () => {
    const id = saveOne();
    const version = () => profile().paths[0]!.shared!.version;
    createShareLink(id);
    createShareLink(id);
    expect(version()).toBe(1);
    restylePath(id, { scenery: [Biome.City], tune: 2 });
    createShareLink(id);
    expect(version()).toBe(2);
    expect(createShareLink('unknown')).toBeNull();
  });
});

describe('received paths', () => {
  const track: SharedTrack = {
    id: 'abc12345',
    author: 'friend01',
    name: 'Lost River',
    from: 'Neo',
    version: 2,
    created: '2026-01-01',
    updated: '2026-01-02',
    scenery: [Biome.Forest],
    tune: null,
    shape,
  };
  const link = (changes: Partial<SharedTrack> = {}) =>
    `Look! voidroll://open?track=${encodeTrack({ ...track, ...changes })}`;

  beforeEach(() => {
    receiveLink(link());
  });

  it('shows the track of a link', () => {
    expect(profile()).toMatchObject({ pathSource: 'shared' });
    expect(profile().received).toHaveLength(1);
    expect(currentPath()).toMatchObject({ name: 'Lost River', by: 'Neo' });
  });

  it('keeps the newest version', () => {
    receiveLink(link({ version: 3, name: 'New' }));
    expect(profile().received).toMatchObject([{ version: 3, name: 'New' }]);
    receiveLink(link());
    expect(profile().received).toMatchObject([{ version: 3 }]);
  });

  it('refuses nonsense', () => {
    expect(receiveLink('hello')).not.toBe('');
    expect(receiveLink('voidroll://open?track=VR1.broken')).not.toBe('');
    expect(profile().received).toHaveLength(1);
  });

  it('recognizes an own track', () => {
    const id = saveOne();
    receiveLink(createShareLink(id)!);
    expect(profile()).toMatchObject({ pathSource: 'saved', pathId: id });
    expect(profile().received).toHaveLength(1);
  });

  it('saves a copy and updates it later', () => {
    const { key } = profile().received[0]!;
    saveReceived(key);
    expect(profile().paths).toMatchObject([{ name: 'Lost River', by: 'Neo' }]);
    expect(saveReceived(key)).toBeNull();
    receiveLink(link({ version: 3, scenery: [Biome.Ocean] }));
    expect(saveReceived(key)).not.toBeNull();
    expect(profile().paths).toMatchObject([{ scenery: [Biome.Ocean], source: { version: 3 } }]);
    deleteReceived(key);
    expect(profile().received).toHaveLength(0);
    expect(saveReceived(key)).toBeNull();
  });
});
