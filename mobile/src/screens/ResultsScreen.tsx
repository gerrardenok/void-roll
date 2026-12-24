import { StyleSheet, View } from 'react-native';
import { BoardList } from '../components/BoardList';
import { T } from '../components/T';
import { crashKey, taskTexts } from '../game/spec';
import { useTranslation } from '../i18n/translate';
import type { Translator } from '../i18n/translate';
import type { RunResult } from '../state/session';
import { useBoard } from '../state/useBoard';
import { sp } from '../theme/metrics';
import { UI } from '../theme/palette';
import { useColors } from '../theme/useColors';
import { formatTime } from '../utils/format';

const TOP_ROWS = 5;

function headline(result: RunResult, { t }: Translator): string {
  const { spec, finished, stars, progress, value } = result;
  if (spec.kind === 'free') return t('unit.metres', value);
  if (!finished) return t('result.partOfWay', progress);
  if (spec.kind === 'path') return formatTime(value);
  const earned = stars?.filter(Boolean).length ?? 0;
  return '★'.repeat(earned).padEnd(3, '☆');
}

function subtitle(result: RunResult, { t, comma }: Translator): string {
  const { spec, finished, crash, isRecord, previousBest } = result;
  const reason = finished ? t('result.arrived') : t(crashKey(crash ?? 'left'));
  if (spec.kind === 'level') {
    const { number } = spec.level;
    return finished ? t('level.complete', number) : reason + comma + t('unit.level', number);
  }
  if (isRecord) return reason + comma + t('result.newRecord');
  if (previousBest === null) return reason;
  const best = spec.kind === 'path' ? formatTime(previousBest) : t('unit.metres', previousBest);
  return reason + comma + t('result.best', best);
}

export function ResultsScreen({ result }: { result: RunResult }) {
  const translator = useTranslation();
  const { spec, finished } = result;
  // Stars and times never turn around, a sentence does.
  const symbols = finished && spec.kind !== 'free';
  return (
    <View>
      <T bold size={50} ltr={symbols} testID="result" numberOfLines={1} adjustsFontSizeToFit>
        {headline(result, translator)}
      </T>
      <T dim>{subtitle(result, translator)}</T>
      {spec.kind === 'level' && result.stars && (
        <View style={styles.tasks}>
          {taskTexts(spec.level, translator).map((text, i) => (
            <TaskLine key={text} text={text} done={result.stars![i]!} />
          ))}
        </View>
      )}
      <Summary result={result} />
      {spec.kind === 'free' && <RunBoard daily={spec.freeKind === 'daily'} />}
    </View>
  );
}

function TaskLine({ text, done }: { text: string; done: boolean }) {
  const { hot, ink } = useColors();
  return (
    <View style={styles.task}>
      <T color={done ? hot : UI.dim}>{done ? '★' : '☆'}</T>
      <T color={done ? ink : UI.dim} style={styles.grow}>
        {text}
      </T>
    </View>
  );
}

function RunBoard({ daily }: { daily: boolean }) {
  return <BoardList board={useBoard(daily ? 'daily' : 'free')} limit={TOP_ROWS} />;
}

function Summary({ result }: { result: RunResult }) {
  const { t } = useTranslation();
  const { averageSpeed, topSpeed, descent, climb, obstacles, locations, distance, time } = result;
  const free = result.spec.kind === 'free';
  const byTime = result.spec.kind === 'path' && result.finished;
  const facts: [string, string | number][] = [
    [t('stat.averageSpeed'), t('unit.speed', averageSpeed)],
    [t('stat.topSpeed'), t('unit.speed', topSpeed)],
    [t('stat.descent'), t('unit.metres', descent)],
    free ? [t('stat.locations'), locations] : [t('stat.climbs'), t('unit.metres', climb)],
    [t('stat.obstacles'), obstacles],
    free || !byTime
      ? [t('stat.time'), formatTime(time)]
      : [t('stat.distance'), t('unit.metres', distance)],
  ];
  return (
    <View style={styles.summary}>
      {facts.map(([name, value]) => (
        <View key={name} accessible style={styles.fact}>
          <T size={12.5} dim style={styles.grow}>
            {name}
          </T>
          <T size={12.5} bold>
            {value}
          </T>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  tasks: { marginTop: sp(8) },
  task: { flexDirection: 'row', gap: sp(8) },
  summary: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: sp(14),
    rowGap: sp(5),
    marginVertical: sp(10),
    paddingVertical: sp(9),
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: UI.line,
  },
  fact: { width: '47.5%', flexDirection: 'row', alignItems: 'center', gap: sp(6) },
});
