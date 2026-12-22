import { useEffect } from 'react';
import { View } from 'react-native';
import { LEADERBOARD_SIZE } from '@void-roll/api-contract';
import { BoardList } from '../components/BoardList';
import { Segmented } from '../components/Segmented';
import { T } from '../components/T';
import { useTranslation } from '../i18n/translate';
import type { TranslationKey } from '../i18n/translate';
import { syncLeaderboard, useLeaderboard } from '../state/leaderboard';
import { useProfile } from '../state/profile';
import type { BoardKind } from '../state/types';
import { useBoard } from '../state/useBoard';

export function BoardScreen() {
  const { t } = useTranslation();
  const kind = useProfile((s) => s.board);
  const update = useProfile((s) => s.update);
  const online = useLeaderboard((s) => s.online);
  const loading = useLeaderboard((s) => s.loading);
  const board = useBoard(kind);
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
      <T testID="rank">
        {board.me ? t('board.place', board.me.rank, board.total) : t('board.rollOnce')}
      </T>
      <BoardList board={board} limit={LEADERBOARD_SIZE} />
      <T size={13} dim>
        {t(note)}
      </T>
    </View>
  );
}
