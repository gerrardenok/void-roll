import { afterEach, beforeEach, vi } from 'vitest';

const { disk } = vi.hoisted(() => ({ disk: new Map<string, string>() }));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn((name: string) => Promise.resolve(disk.get(name) ?? null)),
    setItem: vi.fn((name: string, value: string) => Promise.resolve(void disk.set(name, value))),
    removeItem: vi.fn((name: string) => Promise.resolve(void disk.delete(name))),
  },
}));
vi.mock('@void-roll/game-native', () => ({
  gameDevice: { createUuid: () => '3f2b8c1e-5d47-4a90-8e6b-1c2d3e4f5a6b' },
}));
vi.mock('react-native-localize', () => ({ findBestLanguageTag: vi.fn() }));
vi.mock('../src/config/env.generated', () => ({
  env: { version: '1.2.3', apiUrl: 'https://server.test', apiKey: 'key', boostyUrl: '' },
}));

beforeEach(async () => {
  disk.clear();
  const { useProfile } = await import('../src/state/profile');
  const { useSession } = await import('../src/state/session');
  useProfile.setState(useProfile.getInitialState(), true);
  useProfile.setState({ language: 'en' });
  useSession.setState(useSession.getInitialState(), true);
});
afterEach(() => {
  vi.useRealTimers();
});
