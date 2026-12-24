import {
  cleanScenery,
  decodeTrack,
  encodeTrack,
  findTrackCode,
  shapeId,
  ShareCodeError,
} from '@void-roll/level-generator';
import type { PathShape } from '@void-roll/level-generator';
import { getTranslator } from '../i18n/translate';
import { isoDay } from '../utils/format';
import { randomName } from '../utils/random';
import { MAX_PATHS, useProfile } from './profile';
import { setSession, useSession } from './session';
import type { Draft, PathStyle, ReceivedTrack, SavedPath, ShareRecord } from './types';

const LINK_PREFIX = 'voidroll://open?track=';
const { getState } = useProfile;
const t = (...args: Parameters<ReturnType<typeof getTranslator>['t']>): string =>
  getTranslator().t(...args);

// Every action returns the text of a toast, or null when there is nothing to say.

export function startDraft(shape: PathShape): string | null {
  const { paths, nextStyle, draft, update } = getState();
  const id = shapeId(shape.points);
  if (paths.some((p) => p.id === id)) {
    update({ pathSource: 'saved', pathId: id });
    return t('path.alreadySaved');
  }
  // Another drawing keeps the name.
  const name = draft?.name ?? useSession.getState().newPathName;
  update({ draft: { ...nextStyle, id, name: name.trim() || randomName(), shape } });
  return null;
}

export function saveDraft(): string | null {
  const { draft, paths, nickname, update } = getState();
  if (!draft) return null;
  if (paths.length >= MAX_PATHS) return t('path.full');
  const path: SavedPath = {
    ...draft,
    name: draft.name.trim() || randomName(),
    by: nickname,
    createdAt: Date.now(),
    shared: null,
    source: null,
  };
  update({
    paths: [path, ...paths.filter((p) => p.id !== path.id)],
    draft: null,
    pathSource: 'saved',
    pathId: path.id,
  });
  setSession({ newPathName: '' });
  return t('path.savedToast');
}

export function restylePath(id: string, style: PathStyle): void {
  const { paths, update } = getState();
  update({ paths: paths.map((p) => (p.id === id ? { ...p, ...style } : p)) });
}

export function restyleDraft(style: PathStyle): void {
  const { draft, update } = getState();
  update({ nextStyle: style, draft: draft && { ...draft, ...style } });
}

export function renameDraft(name: string): void {
  const { draft, update } = getState();
  if (draft) update({ draft: { ...draft, name } });
  else setSession({ newPathName: name });
}

export interface DeletedPath {
  path: SavedPath;
  index: number;
}

export function deletePath(id: string): DeletedPath | null {
  const { paths, pathId, update } = getState();
  const index = paths.findIndex((p) => p.id === id);
  const path = paths[index];
  if (!path) return null;
  const left = paths.filter((p) => p.id !== id);
  update({ paths: left, pathId: pathId === id ? (left[0]?.id ?? '') : pathId });
  return { path, index };
}

export function restorePath({ path, index }: DeletedPath): void {
  const { paths, update } = getState();
  update({ paths: [...paths.slice(0, index), path, ...paths.slice(index)], pathId: path.id });
}

// Sharing: the link carries the whole track, no server is needed.

const signatureOf = (style: PathStyle): string =>
  JSON.stringify([cleanScenery(style.scenery), style.tune]);

export const changedSinceShared = (path: SavedPath): boolean =>
  path.shared !== null && path.shared.signature !== signatureOf(path);

/** A new version starts when the scenery or the music changed since the last link. */
export function nextShare(path: SavedPath): ShareRecord {
  const signature = signatureOf(path);
  if (path.shared?.signature === signature) return path.shared;
  return { version: (path.shared?.version ?? 0) + 1, day: isoDay(), signature };
}

export function createShareLink(id: string): string | null {
  const { paths, nickname, authorId, update } = getState();
  const path = paths.find((p) => p.id === id);
  if (!path) return null;
  const share = nextShare(path);
  update({ paths: paths.map((p) => (p.id === id ? { ...p, shared: share } : p)) });
  const code = encodeTrack({
    id: path.id,
    author: authorId,
    name: path.name,
    from: nickname,
    version: share.version,
    created: isoDay(new Date(path.createdAt)),
    updated: share.day,
    scenery: cleanScenery(path.scenery),
    tune: path.tune,
    shape: path.shape,
  });
  return LINK_PREFIX + code;
}

/** Puts a track from a link into the list and says what happened. */
export function receiveLink(message: string): string {
  const { paths, received, authorId, update } = getState();
  const code = findTrackCode(message);
  if (!code) return t('share.notALink');
  let track: ReceivedTrack;
  try {
    const shared = decodeTrack(code);
    const id = shapeId(shared.shape.points);
    track = { ...shared, key: `${shared.id}-${shared.author}`, shapeId: id };
  } catch (error) {
    const newer = error instanceof ShareCodeError && error.code === 'newer';
    return t(newer ? 'share.newer' : 'share.damaged');
  }
  if (track.author === authorId && paths.some((p) => p.id === track.id)) {
    update({ pathSource: 'saved', pathId: track.id });
    return t('share.own');
  }
  update({ pathSource: 'shared', receivedKey: track.key });
  const old = received.find((r) => r.key === track.key);
  if (old && old.version > track.version) return t('share.haveNewer');
  const others = received.filter((r) => r !== old);
  update({ received: [track, ...others].slice(0, MAX_PATHS) });
  if (!old) return t('share.received');
  return old.version === track.version ? t('share.already') : t('share.updated', track.version);
}

export function deleteReceived(key: string): void {
  const { received, receivedKey, update } = getState();
  const left = received.filter((r) => r.key !== key);
  update({
    received: left,
    receivedKey: receivedKey === key ? (left[0]?.key ?? '') : receivedKey,
  });
}

export const ownCopyOf = (
  track: ReceivedTrack,
  paths: readonly SavedPath[],
): SavedPath | undefined =>
  paths.find((p) => p.source?.key === track.key || p.id === track.shapeId);

export const hasUpdate = (track: ReceivedTrack, copy: SavedPath | undefined): boolean =>
  copy?.source?.key === track.key && copy.source.version < track.version;

export function saveReceived(key: string): string | null {
  const { received, paths, update } = getState();
  const track = received.find((r) => r.key === key);
  if (!track) return null;
  const copy = ownCopyOf(track, paths);
  const { name, scenery, tune, shape } = track;
  const source = { key: track.key, version: track.version };
  if (copy) {
    if (!hasUpdate(track, copy)) return null;
    const updated = { ...copy, name, scenery, tune, shape, source };
    update({ paths: paths.map((p) => (p === copy ? updated : p)) });
    return t('path.updated');
  }
  if (paths.length >= MAX_PATHS) return t('path.full');
  const path: SavedPath = {
    id: track.shapeId,
    name: name || randomName(),
    scenery,
    tune,
    shape,
    by: track.from,
    createdAt: Date.now(),
    shared: null,
    source,
  };
  update({ paths: [path, ...paths], pathSource: 'saved', pathId: path.id });
  return t('path.savedToast');
}

export function currentPath(): (Draft & { by?: string; recordId: string }) | null {
  const { pathSource, paths, pathId, received, receivedKey, draft } = getState();
  if (pathSource === 'draw') return draft && { ...draft, recordId: draft.id };
  if (pathSource === 'saved') {
    const path = paths.find((p) => p.id === pathId);
    return path ? { ...path, recordId: path.id } : null;
  }
  const track = received.find((r) => r.key === receivedKey);
  return track ? { ...track, by: track.from, recordId: track.shapeId } : null;
}
