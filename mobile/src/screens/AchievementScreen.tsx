import { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LEVEL_COUNT } from '@void-roll/level-generator';
import { Button } from '../components/Button';
import { T } from '../components/T';
import type { Achievement } from '../game/achievement';
import { game } from '../game/engine';
import { useTranslation } from '../i18n/translate';
import type { Translator } from '../i18n/translate';
import { boardKey, placeOf, useLeaderboard } from '../state/leaderboard';
import type { Place } from '../state/leaderboard';
import { useProfile } from '../state/profile';
import { useSession } from '../state/session';
import { sp } from '../theme/metrics';
import { useColors } from '../theme/useColors';
import { formatTime } from '../utils/format';

/** A finger that was jumping a moment ago must not close the screen. */
const DEAF_MS = 500;
const COUNT_UP_MS = 800;
const TOP = 10;

/** Goes quickly from zero to the value. */
function useCountUp(value: number): number {
  const [share, setShare] = useState(game.reducedMotion ? 1 : 0);
  useEffect(() => {
    if (game.reducedMotion) return undefined;
    const start = Date.now();
    let request = 0;
    const step = (): void => {
      const passed = Math.min(1, (Date.now() - start) / COUNT_UP_MS);
      setShare(1 - (1 - passed) ** 3);
      if (passed < 1) request = requestAnimationFrame(step);
    };
    request = requestAnimationFrame(step);
    return () => cancelAnimationFrame(request);
  }, []);
  return value * share;
}

function titleOf(achievement: Achievement, { t }: Translator): string {
  switch (achievement.kind) {
    case 'level':
      return t('level.complete', achievement.number);
    case 'path':
      return t('achievement.bestTime');
    case 'distance':
      if (achievement.daily) return t('achievement.dayRecord');
      return t(achievement.previous === null ? 'achievement.firstResult' : 'achievement.record');
  }
}

/** What is better than before. */
function detailsOf(achievement: Achievement, { t }: Translator): string | null {
  switch (achievement.kind) {
    case 'level': {
      const { number, first, moreStars } = achievement;
      return first && number < LEVEL_COUNT
        ? t('achievement.levelOpen', number + 1)
        : t('achievement.moreStars', moreStars);
    }
    case 'path': {
      const { seconds, previous } = achievement;
      return previous === null ? null : t('achievement.faster', (previous - seconds).toFixed(2));
    }
    case 'distance': {
      const { metres, previous } = achievement;
      return previous === null ? null : t('achievement.gain', t('unit.metres', metres - previous));
    }
  }
}

/** The place among all players appears when the server has counted the record. */
function usePlace(achievement: Achievement): Place | null {
  const leaderboard = useLeaderboard();
  const nickname = useProfile((s) => s.nickname);
  if (achievement.kind !== 'distance') return null;
  const { daily, day, metres } = achievement;
  return placeOf(leaderboard, boardKey(daily ? 'daily' : 'free', day), nickname, metres);
}

function praiseOf({ rank, total }: Place, daily: boolean, { t }: Translator): string | null {
  if (rank === 1) return t(daily ? 'achievement.firstToday' : 'achievement.first');
  return rank <= TOP && total > TOP ? t('achievement.topTen') : null;
}

export function AchievementScreen() {
  const achievement = useSession((s) => s.achievement);
  return achievement && <Congratulations achievement={achievement} />;
}

function Congratulations({ achievement }: { achievement: Achievement }) {
  const translator = useTranslation();
  const { t } = translator;
  const { hot } = useColors();
  const { top, bottom } = useSafeAreaInsets();
  const upcomingLevel = useSession((s) => s.upcomingLevel);
  const [deaf, setDeaf] = useState(true);
  const place = usePlace(achievement);
  const daily = achievement.kind === 'distance' && achievement.daily;
  const praise = place && praiseOf(place, daily, translator);
  const placeText =
    place && t(daily ? 'achievement.placeToday' : 'achievement.place', place.rank, place.total);
  const title = titleOf(achievement, translator);
  const details = detailsOf(achievement, translator);

  useEffect(() => {
    const timer = setTimeout(() => setDeaf(false), DEAF_MS);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => AccessibilityInfo.announceForAccessibility(title), [title]);

  return (
    <View
      testID="achievement"
      pointerEvents={deaf ? 'none' : 'auto'}
      style={[styles.screen, { paddingTop: top + sp(24), paddingBottom: bottom + sp(20) }]}
    >
      <View style={styles.middle}>
        <T bold size={30} center color={hot} accessibilityRole="header">
          {title}
        </T>
        <Value achievement={achievement} />
        {details && (
          <T size={16} center>
            {details}
          </T>
        )}
        <View style={styles.place} accessibilityLiveRegion="polite">
          {placeText && (
            <T bold size={20} center testID="world-place">
              {placeText}
            </T>
          )}
          {praise && (
            <T bold size={18} center color={hot}>
              {praise}
            </T>
          )}
        </View>
      </View>
      <Button
        kind="primary"
        size={18}
        title={t('common.continue')}
        testID="achievement-continue"
        onPress={() => game.showResults()}
        style={styles.main}
      />
      <Button
        title={upcomingLevel ? t('unit.level', upcomingLevel) : t('action.tryAgain')}
        testID="achievement-again"
        effect="start"
        onPress={() => void game.startRun()}
      />
    </View>
  );
}

function Value({ achievement }: { achievement: Achievement }) {
  const { t } = useTranslation();
  const metres = useCountUp(achievement.kind === 'distance' ? achievement.metres : 0);
  const texts = {
    distance: () => t('unit.metres', Math.round(metres)),
    path: () => formatTime(achievement.kind === 'path' ? achievement.seconds : 0),
    level: () => '★'.repeat(achievement.kind === 'level' ? achievement.stars : 0).padEnd(3, '☆'),
  };
  return (
    <T
      bold
      size={68}
      center
      ltr={achievement.kind !== 'distance'}
      numberOfLines={1}
      adjustsFontSizeToFit
    >
      {texts[achievement.kind]()}
    </T>
  );
}

const styles = StyleSheet.create({
  screen: {
    ...StyleSheet.absoluteFill,
    paddingHorizontal: sp(24),
    gap: sp(8),
    backgroundColor: '#000000b3',
  },
  middle: { flex: 1, justifyContent: 'center', gap: sp(12) },
  /** Keeps its height, so nothing jumps when the answer comes. */
  place: { minHeight: sp(64), gap: sp(4), marginTop: sp(10) },
  main: { minHeight: sp(64) },
});
