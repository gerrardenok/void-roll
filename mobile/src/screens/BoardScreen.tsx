import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { LEADERBOARD_SIZE } from '@void-roll/api-contract';
import { BoardList } from '../components/BoardList';
import { Button } from '../components/Button';
import { SameHeight } from '../components/SameHeight';
import { Segmented } from '../components/Segmented';
import { T } from '../components/T';
import { openMode } from '../game/flow';
import { useTranslation } from '../i18n/translate';
import type { TranslationKey } from '../i18n/translate';
import { syncLeaderboard, useLeaderboard } from '../state/leaderboard';
import { useProfile } from '../state/profile';
import type { BoardKind } from '../state/types';
import { useBoard } from '../state/useBoard';
import { sp } from '../theme/metrics';

export function BoardScreen() {
  const { t } = useTranslation();
  const kind = useProfile((s) => s.board);
  const update = useProfile((s) => s.update);
  const online = useLeaderboard((s) => s.online);
  const loading = useLeaderboard((s) => s.loading);
  useEffect(() => void syncLeaderboard(), []);
  let note: TranslationKey = online ? 'board.online' : 'board.offline';
  if (loading) note = 'board.updating';
  return (
    <View>
      <Segmented<BoardKind>
        options={[
          { value: 'free', title: t('board.allTime') },
          { value: 'daily', title: t('free.dailyTrack') },
        ]}
        value={kind}
        onChange={(value) => update({ board: value })}
      />
      <SameHeight
        others={[
          <Board key="other" kind={kind === 'daily' ? 'free' : 'daily'} limit={ROWS_IN_SIGHT} />,
        ]}
      >
        <Board kind={kind} limit={LEADERBOARD_SIZE} />
      </SameHeight>
      <T size={13} dim>
        {t(note)}
      </T>
    </View>
  );
}

/** More rows than fit on any phone: enough to know the height of the other tab. */
const ROWS_IN_SIGHT = 30;

function Board({ kind, limit }: { kind: BoardKind; limit: number }) {
  const { t } = useTranslation();
  const board = useBoard(kind);
  return (
    <View>
      {board.me ? (
        <T testID="rank">{t('board.place', board.me.rank, board.total)}</T>
      ) : (
        <NoResult kind={kind} />
      )}
      <BoardList board={board} limit={limit} />
    </View>
  );
}

/** Says what counts here, and where the result is if it is on the other tab. */
function NoResult({ kind }: { kind: BoardKind }) {
  const { t } = useTranslation();
  const update = useProfile((s) => s.update);
  const daily = kind === 'daily';
  const other = useBoard(daily ? 'free' : 'daily');
  return (
    <View style={styles.empty}>
      <T>{t(daily ? 'board.rollDaily' : 'board.rollOnce')}</T>
      {other.me && (
        <T size={13} dim>
          {t('board.seeOther', t(daily ? 'board.allTime' : 'free.dailyTrack'))}
        </T>
      )}
      <Button
        kind="primary"
        title={t('action.roll')}
        testID="board-roll"
        onPress={() => {
          update({ freeKind: daily ? 'daily' : 'random' });
          openMode('free');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({ empty: { gap: sp(8), marginBottom: sp(10) } });
