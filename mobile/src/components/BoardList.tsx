import { StyleSheet, View } from 'react-native';
import { useTranslation } from '../i18n/translate';
import type { BoardRow, BoardView } from '../state/leaderboard';
import { sp } from '../theme/metrics';
import { UI } from '../theme/palette';
import { useColors } from '../theme/useColors';
import { T } from './T';

/** The first rows; the player is always among them. */
function visibleRows({ rows, me }: BoardView, limit: number): BoardRow[] {
  const top = rows.slice(0, limit);
  if (me && !top.some((row) => row.me)) top[Math.min(top.length, limit - 1)] = me;
  return top;
}

export function BoardList({ board, limit }: { board: BoardView; limit: number }) {
  const { t } = useTranslation();
  const { ink } = useColors();
  const rows = visibleRows(board, limit);
  if (!rows.length) return <T dim>{t('board.empty')}</T>;
  return (
    <View>
      {rows.map((row) => {
        const color = row.me ? UI.black : ink;
        return (
          <View
            key={`${row.rank}-${row.nickname}`}
            accessible
            style={[styles.row, row.me && { backgroundColor: ink }]}
          >
            <T color={color}>{row.rank}</T>
            <T color={color} style={styles.name} numberOfLines={1}>
              {row.nickname || t('common.you')}
            </T>
            <T color={color}>{t('unit.metres', row.distance)}</T>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: sp(10), paddingVertical: sp(4), paddingHorizontal: sp(6) },
  name: { flex: 1 },
});
