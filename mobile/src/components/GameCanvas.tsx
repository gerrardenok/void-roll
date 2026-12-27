import { SkiaPictureView } from '@shopify/react-native-skia';
import { SceneWindow } from '@void-roll/game-native';
import { useCallback, useEffect } from 'react';
import { PixelRatio, Platform, StyleSheet, View } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import { game } from '../game/engine';
import { useTranslation } from '../i18n/translate';
import { GridView } from '../render/GridView';
import { useProfile } from '../state/profile';
import { useFestive } from '../theme/useFestive';

const resize = ({ nativeEvent: { layout } }: LayoutChangeEvent): void =>
  game.view.resize({
    width: layout.width,
    height: layout.height,
    pixelRatio: PixelRatio.get(),
  });

/** The picture of the game. The engine draws into it past React. */
export function GameCanvas() {
  const { t } = useTranslation();
  const skin = useProfile((s) => s.skin);
  const festive = useFestive();
  useEffect(() => game.view.setSkin(skin, festive), [skin, festive]);
  const attach = useCallback((view: SkiaPictureView | null) => {
    if (game.view instanceof GridView) game.view.attach(view?.nativeId ?? null);
  }, []);
  const common = {
    accessible: true,
    accessibilityLabel: t('run.label'),
    style: StyleSheet.absoluteFill,
    onLayout: resize,
  };
  return (
    <>
      {game.view instanceof GridView ? (
        <SkiaPictureView ref={attach} opaque {...common} />
      ) : (
        <SceneWindow {...common} />
      )}
      {Platform.OS === 'android' && <View pointerEvents="none" style={styles.cover} />}
    </>
  );
}

const styles = StyleSheet.create({
  /**
   * The picture lies under the window of the app. Android remembers where the window is
   * transparent and shows nothing of a menu that has grown into that part. This almost
   * invisible color leaves no such part.
   */
  cover: { ...StyleSheet.absoluteFill, backgroundColor: '#00000001' },
});
