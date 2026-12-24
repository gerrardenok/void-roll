import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from '../i18n/translate';
import { game } from '../game/engine';
import { setSession, useSession } from '../state/session';
import type { WantMore } from '../state/session';
import { sp } from '../theme/metrics';
import { Button } from './Button';
import { T } from './T';

/** A heading, with something at the far end of the line when needed. */
export function Heading({ children, side }: { children: string; side?: ReactNode }) {
  return (
    <View style={styles.heading}>
      <T bold accessibilityRole="header" style={styles.grow}>
        {children}
      </T>
      {side}
    </View>
  );
}

/** Leads to the ways to get something new into the game, and back. */
export function WantMoreButton({ what }: { what: WantMore }) {
  const { t } = useTranslation();
  return (
    <Button
      kind="accent"
      size={13}
      title={t('common.wantMore')}
      onPress={() => {
        const { screen } = useSession.getState();
        game.open('about');
        setSession({ wantMore: what, returnTo: screen });
      }}
    />
  );
}

const styles = StyleSheet.create({
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: sp(10),
    marginTop: sp(10),
    marginBottom: sp(6),
  },
  grow: { flex: 1 },
});
