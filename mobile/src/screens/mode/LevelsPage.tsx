import {
  LEVEL_COUNT,
  levelFall,
  levelObstacles,
  LEVELS_PER_WORLD,
  WORLDS,
} from '@void-roll/level-generator';
import type { Level } from '@void-roll/level-generator';
import { Pressable, StyleSheet, View } from 'react-native';
import { RoadMap } from '../../components/RoadMap';
import { T } from '../../components/T';
import { sound } from '../../audio/director';
import { game } from '../../game/engine';
import { BIOME_KEYS, levelNote, levelPlace } from '../../game/spec';
import { planOf } from '../../game/trail';
import { useTranslation } from '../../i18n/translate';
import type { Translator } from '../../i18n/translate';
import { nextLevel, useProfile } from '../../state/profile';
import { useSession } from '../../state/session';
import { HAIRLINE, sp } from '../../theme/metrics';
import { UI } from '../../theme/palette';
import { useColors } from '../../theme/useColors';

export function LevelsPage() {
  const translator = useTranslation();
  const spec = useSession((s) => s.spec);
  const level = spec?.kind === 'level' ? spec.level : null;
  return (
    <View>
      {WORLDS.map((_, world) => (
        <WorldLevels key={world} world={world} />
      ))}
      {level && (
        <>
          <Tasks level={level} />
          <LevelStats level={level} />
          <T size={13} style={styles.about}>
            {[
              levelPlace(level.number, translator),
              levelNote(level.number, translator),
              translator.t('level.newMap'),
            ].join(' ')}
          </T>
          <LevelMap />
        </>
      )}
    </View>
  );
}

function LevelMap() {
  // The demo behind the page rolls on this very track.
  useSession((s) => s.trackId);
  const track = game.current?.track;
  return track && Number.isFinite(track.length) ? (
    <RoadMap plan={planOf(track)} height={56} />
  ) : null;
}

function WorldLevels({ world }: { world: number }) {
  const { t } = useTranslation();
  const finished = useProfile((s) => s.records.level);
  const open = useProfile((s) => nextLevel(s));
  const first = world * LEVELS_PER_WORLD + 1;
  const done = Math.min(LEVELS_PER_WORLD, Math.max(0, finished - first + 1));
  const progress =
    first <= open ? t('unit.count', done, LEVELS_PER_WORLD) : t('level.opensAfter', first - 1);
  return (
    <View>
      <View style={styles.world}>
        <T bold size={13}>
          {t(BIOME_KEYS[WORLDS[world]!])}
        </T>
        <T size={13} dim>
          {progress}
        </T>
      </View>
      <View style={styles.levels}>
        {Array.from({ length: LEVELS_PER_WORLD }, (_, i) => (
          <LevelButton key={i} number={first + i} world={world} open={first + i <= open} />
        ))}
      </View>
    </View>
  );
}

interface LevelButtonProps {
  number: number;
  world: number;
  open: boolean;
}

function LevelButton({ number, world, open }: LevelButtonProps) {
  const { t, comma } = useTranslation();
  const { ink, hot } = useColors();
  const stars = useProfile((s) => s.stars[number] ?? 0);
  const selected = useProfile((s) => Math.min(s.level, nextLevel(s)) === number);
  const update = useProfile((s) => s.update);
  const label = t('level.label', number, t(BIOME_KEYS[WORLDS[world]!]));
  const earned = stars ? `${comma}★ ${stars}` : '';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label + (open ? earned : comma + t('level.locked'))}
      accessibilityState={{ selected, disabled: !open }}
      testID={`level-${number}`}
      disabled={!open}
      onPress={() => {
        sound.play('tap');
        update({ level: number });
        game.refreshPage();
      }}
      style={[
        styles.level,
        selected && { backgroundColor: ink, borderColor: ink },
        !open && styles.locked,
      ]}
    >
      <T bold center size={15} color={selected ? UI.black : ink} maxFontSizeMultiplier={1}>
        {number}
      </T>
      <T ltr center size={9} color={hot} maxFontSizeMultiplier={1} style={styles.stars}>
        {'★'.repeat(stars)}
      </T>
    </Pressable>
  );
}

/** What each of the three stars is given for. */
export function taskTexts({ track, task, speedGoal }: Level, { t }: Translator): string[] {
  const goal = t('unit.speed', speedGoal);
  let third = t('task.both', goal);
  if (task === 'rail') third = t('task.rail');
  if (task === 'speed') third = t('task.speed', goal);
  return [t('task.finish'), t('task.sparks', track.sparkCount), third];
}

function Tasks({ level }: { level: Level }) {
  const translator = useTranslation();
  const { hot } = useColors();
  return (
    <View style={styles.tasks}>
      {taskTexts(level, translator).map((text) => (
        <View key={text} style={styles.task}>
          <T size={13} color={hot}>
            ☆
          </T>
          <T size={13} style={styles.grow}>
            {text}
          </T>
        </View>
      ))}
    </View>
  );
}

const BAR = 12;
/** Values of the hardest level, against which the bars are drawn. */
const MAX_SPEED = 105;
const MAX_CLIMB = 110;

function LevelStats({ level }: { level: Level }) {
  const { t } = useTranslation();
  const { averageSpeed, climb, track } = level;
  const rows: [string, number, string | number][] = [
    [t('stat.averageSpeed'), averageSpeed / MAX_SPEED, t('unit.speed', averageSpeed)],
    [t('stat.downhill'), track.fall / levelFall(LEVEL_COUNT), `${Math.round(track.fall * 100)}%`],
    [t('stat.climbs'), climb / MAX_CLIMB, t('unit.metres', climb)],
    [t('stat.obstacles'), track.obstacleCount / levelObstacles(LEVEL_COUNT), track.obstacleCount],
  ];
  return (
    <View style={styles.stats}>
      {rows.map(([name, share, value]) => (
        <View key={name} style={styles.stat}>
          <T size={13} style={styles.statName} numberOfLines={1}>
            {name}
          </T>
          <T size={13} ltr accessible={false}>
            {'#'.repeat(Math.max(1, Math.round(Math.min(1, share) * BAR))).padEnd(BAR, '-')}
          </T>
          <T size={13} bold end style={styles.grow}>
            {value}
          </T>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  world: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: sp(2) },
  levels: { flexDirection: 'row', gap: sp(3), marginBottom: sp(6) },
  level: {
    flex: 1,
    height: Math.max(40, sp(38)),
    paddingTop: sp(3),
    borderWidth: HAIRLINE,
    borderRadius: 3,
    borderColor: UI.line,
    backgroundColor: UI.black,
  },
  locked: { opacity: 0.38 },
  stars: { letterSpacing: -0.5 },
  tasks: { marginTop: sp(2), marginBottom: sp(8) },
  task: { flexDirection: 'row', gap: sp(8) },
  stats: { marginBottom: sp(6) },
  stat: { flexDirection: 'row', gap: sp(10) },
  statName: { width: '36%' },
  about: { marginBottom: sp(8) },
});
