import Clipboard from '@react-native-clipboard/clipboard';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import { sound } from '../../audio/director';
import { Button } from '../../components/Button';
import { RoadMap } from '../../components/RoadMap';
import { Segmented } from '../../components/Segmented';
import { T } from '../../components/T';
import { TextField } from '../../components/TextField';
import { game } from '../../game/engine';
import { planOf } from '../../game/trail';
import { useTranslation } from '../../i18n/translate';
import {
  changedSinceShared,
  createShareLink,
  deletePath,
  deleteReceived,
  hasUpdate,
  nextShare,
  ownCopyOf,
  receiveLink,
  renameDraft,
  restorePath,
  restyleDraft,
  restylePath,
  saveDraft,
  saveReceived,
} from '../../state/paths';
import type { DeletedPath } from '../../state/paths';
import { useProfile } from '../../state/profile';
import { showToast, useSession } from '../../state/session';
import type { PathSource, SavedPath } from '../../state/types';
import { HAIRLINE, sp } from '../../theme/metrics';
import { UI } from '../../theme/palette';
import { formatTime, parseIsoDay } from '../../utils/format';
import { DrawPad } from './DrawPad';
import { PathRow } from './PathRow';
import { StyleEditor } from './StyleEditor';

interface Props {
  onDrawing: (drawing: boolean) => void;
}

export function PathPage({ onDrawing }: Props) {
  const { t } = useTranslation();
  const source = useProfile((s) => s.pathSource);
  const count = useProfile((s) => s.paths.length);
  const update = useProfile((s) => s.update);
  return (
    <View>
      <Segmented<PathSource>
        options={[
          {
            value: 'saved',
            title: count ? t('path.savedCount', count) : t('path.saved'),
            testID: 'paths-saved',
          },
          { value: 'shared', title: t('path.shared'), testID: 'paths-shared' },
          { value: 'draw', title: t('path.create'), testID: 'paths-draw' },
        ]}
        value={source}
        onChange={(value) => {
          update({ pathSource: value });
          game.refreshPage();
        }}
      />
      {source === 'saved' && <SavedPaths />}
      {source === 'shared' && <ReceivedTracks />}
      {source === 'draw' && <NewPath onDrawing={onDrawing} />}
    </View>
  );
}

/** The map and the words about the chosen path. */
function PathPreview({ name, by, recordId }: { name: string; by: string; recordId: string }) {
  const { t } = useTranslation();
  const trackId = useSession((s) => s.trackId);
  const best = useProfile((s) => s.records.paths[recordId]);
  const plan = useMemo(() => {
    const track = trackId ? game.current?.track : undefined;
    return track?.options.mode === 'path' ? planOf(track) : null;
  }, [trackId]);
  return (
    <>
      <T size={13} style={styles.gap}>
        {[by ? t('path.by', name, by) : name + '.', t('path.beatTime')].join(' ')}
      </T>
      {plan && <RoadMap plan={plan} height={150} />}
      {best !== undefined && <T style={styles.gap}>{t('board.yourBest', formatTime(best))}</T>}
    </>
  );
}

type Tool = { kind: 'edit' | 'share'; id: string } | null;
const UNDO_MS = 8000;

function SavedPaths() {
  const { t, comma } = useTranslation();
  const { paths, pathId, records, update } = useProfile();
  const [tool, setTool] = useState<Tool>(null);
  const [deleted, setDeleted] = useState<DeletedPath | null>(null);
  const chosen = paths.find((p) => p.id === pathId);

  useEffect(() => {
    if (!deleted) return undefined;
    const timer = setTimeout(() => setDeleted(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [deleted]);

  const choose = (id: string): void => {
    update({ pathId: id });
    game.refreshPage();
  };
  const toggle = (kind: 'edit' | 'share', id: string): void => {
    choose(id);
    setTool(tool?.kind === kind && tool.id === id ? null : { kind, id });
  };
  const describe = (path: SavedPath): string => {
    const best = records.paths[path.id];
    const parts = [t('path.drawing')];
    if (path.by) parts.push(t('path.author', path.by));
    if (best !== undefined) parts.push(t('path.best', formatTime(best)));
    return parts.join(comma);
  };
  const tagOf = (path: SavedPath): string | undefined => {
    if (!path.shared) return undefined;
    return changedSinceShared(path) ? t('share.changed') : t('share.sent', path.shared.version);
  };

  return (
    <View>
      {paths.map((path) => {
        const { id, name } = path;
        const editing = tool?.kind === 'edit' && tool.id === id;
        const sharing = tool?.kind === 'share' && tool.id === id;
        return (
          <View key={id}>
            <PathRow
              name={name}
              text={describe(path)}
              tag={tagOf(path)}
              selected={id === pathId}
              onPress={() => {
                if (tool?.id !== id) setTool(null);
                choose(id);
              }}
              actions={[
                {
                  sign: '↗',
                  label: t('path.shareLabel', name),
                  selected: sharing,
                  onPress: () => toggle('share', id),
                },
                {
                  sign: '✎',
                  label: t('path.editLabel', name),
                  selected: editing,
                  onPress: () => toggle('edit', id),
                },
                {
                  sign: '×',
                  label: t('path.deleteLabel', name),
                  onPress: () => {
                    setDeleted(deletePath(id));
                    setTool(null);
                    game.refreshPage();
                  },
                },
              ]}
            />
            {sharing && <ShareBox path={path} />}
            {editing && (
              <View style={styles.box}>
                <StyleEditor
                  value={path}
                  onChange={({ scenery, tune }) => restylePath(id, { scenery, tune })}
                />
                <Button
                  title={t('path.done')}
                  onPress={() => {
                    sound.stopTrial();
                    setTool(null);
                  }}
                />
              </View>
            )}
          </View>
        );
      })}
      {deleted && (
        <View style={styles.undo}>
          <T size={13} style={styles.grow} numberOfLines={1}>
            {t('path.deleted', deleted.path.name)}
          </T>
          <Button
            title={t('common.undo')}
            onPress={() => {
              restorePath(deleted);
              setDeleted(null);
              game.refreshPage();
            }}
          />
        </View>
      )}
      {chosen ? (
        <PathPreview name={chosen.name} by={chosen.by} recordId={chosen.id} />
      ) : (
        <T size={13}>{t(paths.length ? 'path.pickSaved' : 'path.noneSaved')}</T>
      )}
    </View>
  );
}

/** The link carries the whole track, so it works without any server. */
function ShareBox({ path }: { path: SavedPath }) {
  const { t, date } = useTranslation();
  const { version, day } = nextShare(path);
  return (
    <View style={styles.box}>
      <T bold size={15}>
        {path.name}
      </T>
      <T size={13} dim>
        {`${t('share.version', version, date(parseIsoDay(day)))} ${t('share.about')}`}
      </T>
      <View style={styles.row}>
        <Button
          title={t('share.send')}
          style={styles.grow}
          onPress={() => {
            const link = createShareLink(path.id);
            // Closing the system sheet is not an error.
            if (link) Share.share({ message: link }).catch(() => undefined);
          }}
        />
        <Button
          title={t('share.copy')}
          style={styles.grow}
          onPress={() => {
            const link = createShareLink(path.id);
            if (!link) return;
            Clipboard.setString(link);
            showToast(t('share.copied'));
          }}
        />
      </View>
    </View>
  );
}

function ReceivedTracks() {
  const { t, date, comma } = useTranslation();
  const { received, receivedKey, records, paths, update } = useProfile();
  const chosen = received.find((r) => r.key === receivedKey);
  const copy = chosen && ownCopyOf(chosen, paths);
  const fresh = chosen !== undefined && hasUpdate(chosen, copy);
  const saveTitle = (version: number): string => {
    if (fresh) return t('share.updateMine', version);
    return t(copy ? 'share.alreadyMine' : 'share.saveToMine');
  };
  return (
    <View>
      {received.map(({ key, name, from, updated, version, shapeId }) => {
        const best = records.paths[shapeId];
        const day = updated ? comma + date(parseIsoDay(updated)) : '';
        const record = best === undefined ? '' : comma + t('path.best', formatTime(best));
        return (
          <PathRow
            key={key}
            name={name}
            text={t('share.from', from || t('common.player')) + day}
            details={t('share.versionShort', version) + record}
            selected={key === receivedKey}
            onPress={() => {
              update({ receivedKey: key });
              game.refreshPage();
            }}
            actions={[
              {
                sign: '×',
                label: t('path.deleteLabel', name),
                onPress: () => {
                  deleteReceived(key);
                  game.refreshPage();
                },
              },
            ]}
          />
        );
      })}
      {chosen && (
        <Button
          title={saveTitle(chosen.version)}
          disabled={copy !== undefined && !fresh}
          onPress={() => {
            showToast(saveReceived(chosen.key));
            game.refreshPage();
          }}
          style={styles.gap}
        />
      )}
      <LinkField />
      {chosen ? (
        <PathPreview name={chosen.name} by={chosen.from} recordId={chosen.shapeId} />
      ) : (
        <T size={13}>{t(received.length ? 'path.pickShared' : 'path.noneShared')}</T>
      )}
    </View>
  );
}

function LinkField() {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const receive = (link: string): void => {
    if (!link.trim()) return;
    showToast(receiveLink(link));
    setText('');
    game.refreshPage();
  };
  return (
    <View style={styles.gap}>
      <T size={13} dim>
        {t('share.gotLink')}
      </T>
      <View style={styles.row}>
        <TextField
          value={text}
          onChangeText={(value) => {
            // A pasted link comes as a whole and needs no extra press.
            if (value.length > text.length + 20) receive(value);
            else setText(value);
          }}
          onSubmitEditing={() => receive(text)}
          accessibilityLabel={t('share.gotLink')}
          placeholder="voidroll://…"
          testID="link"
          style={styles.grow}
        />
        <Button
          title={t('share.paste')}
          testID="paste-link"
          onPress={() => void Clipboard.getString().then(receive)}
        />
      </View>
    </View>
  );
}

const MAX_NAME = 40;

function NewPath({ onDrawing }: Props) {
  const { t } = useTranslation();
  const draft = useProfile((s) => s.draft);
  const nextStyle = useProfile((s) => s.nextStyle);
  const changeStyle = useCallback(
    ({ scenery, tune }: typeof nextStyle) => restyleDraft({ scenery, tune }),
    [],
  );
  const save = (): void => {
    showToast(saveDraft());
    game.refreshPage();
  };
  return (
    <View>
      <DrawPad onDrawing={onDrawing} />
      <T size={13}>{draft ? `${t('path.drawn')} ${t('path.beatTime')}` : t('path.drawHint')}</T>
      <StyleEditor value={draft ?? nextStyle} onChange={changeStyle} />
      {draft && (
        <View style={styles.gap}>
          <T size={13} dim>
            {t('path.name')}
          </T>
          <View style={styles.row}>
            <TextField
              value={draft.name}
              onChangeText={renameDraft}
              onSubmitEditing={save}
              maxLength={MAX_NAME}
              accessibilityLabel={t('path.name')}
              testID="path-name"
              style={styles.grow}
            />
            <Button title={t('path.save')} testID="save-path" onPress={save} />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  gap: { marginBottom: sp(10) },
  row: { flexDirection: 'row', gap: sp(8), marginTop: sp(6) },
  box: {
    borderWidth: HAIRLINE,
    borderColor: UI.line,
    borderRadius: 3,
    padding: sp(12),
    marginBottom: sp(10),
  },
  undo: { flexDirection: 'row', alignItems: 'center', gap: sp(10), marginBottom: sp(10) },
});
