import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { RoadMap } from '../../components/RoadMap';
import { SameHeight } from '../../components/SameHeight';
import { Segmented } from '../../components/Segmented';
import { T } from '../../components/T';
import { game } from '../../game/engine';
import { crashKey } from '../../game/spec';
import { planOfTrail } from '../../game/trail';
import { useTranslation } from '../../i18n/translate';
import { useProfile } from '../../state/profile';
import type { FreeKind, LastRun } from '../../state/types';
import { useBoard } from '../../state/useBoard';
import { sp } from '../../theme/metrics';
import { UI } from '../../theme/palette';
import { formatTime, isoDay } from '../../utils/format';

/** Free Roll has no map ahead, so its page shows the last run or invites to the first one. */
export function FreePage() {
  const { t } = useTranslation();
  const kind = useProfile((s) => s.freeKind);
  const update = useProfile((s) => s.update);
  return (
    <View>
      <Segmented<FreeKind>
        options={[
          { value: 'random', title: t('free.newTrack') },
          { value: 'daily', title: t('free.dailyTrack'), testID: 'daily' },
        ]}
        value={kind}
        onChange={(value) => {
          update({ freeKind: value });
          game.refreshPage();
        }}
      />
      <SameHeight others={[<FreeTab key="other" kind={kind === 'daily' ? 'random' : 'daily'} />]}>
        <FreeTab kind={kind} />
      </SameHeight>
    </View>
  );
}

function FreeTab({ kind }: { kind: FreeKind }) {
  const { t, date } = useTranslation();
  const saved = useProfile((s) => s.lastRuns[kind]);
  const board = useBoard(kind === 'daily' ? 'daily' : 'free');
  const daily = kind === 'daily';
  const last = daily && saved?.day !== isoDay() ? null : saved;
  const goal = daily ? t('free.dailyAbout', date(new Date())) : t('free.goal');
  return (
    <View>
      <T size={13}>{`${t('free.about')} ${goal}`}</T>
      {last ? <LastRunCard run={last} /> : <Invitation daily={daily} />}
      {board.me && (
        <T style={styles.best}>
          {`${t('board.yourBest', t('unit.metres', board.me.distance))}. ${t('board.place', board.me.rank, board.total)}`}
        </T>
      )}
    </View>
  );
}

function Invitation({ daily }: { daily: boolean }) {
  const { t } = useTranslation();
  return (
    <View style={styles.card}>
      <T bold size={26}>
        {t('free.start')}
      </T>
      <T dim>{t(daily ? 'free.noDailyRun' : 'free.noMap')}</T>
    </View>
  );
}

function LastRunCard({ run }: { run: LastRun }) {
  const { t, date } = useTranslation();
  const plan = useMemo(() => planOfTrail(run.trail), [run]);
  const summary = t('free.lastSummary', run.locations, formatTime(run.time));
  return (
    <>
      <View style={styles.card}>
        <View style={styles.head}>
          <T bold size={16}>
            {t('free.lastRun')}
          </T>
          <T bold size={22}>
            {t('unit.metres', run.distance)}
          </T>
        </View>
        <T size={13} dim>
          {`${date(new Date(run.at))}. ${summary} ${t(crashKey(run.crash))}.`}
        </T>
      </View>
      <RoadMap plan={plan} height={92} />
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    borderTopWidth: 1,
    borderColor: UI.line,
    paddingTop: sp(12),
    marginTop: sp(10),
    marginBottom: sp(10),
  },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  best: { marginBottom: sp(10) },
});
