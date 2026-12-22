import { SkiaPictureView } from '@shopify/react-native-skia';
import { useCallback, useEffect } from 'react';
import { PixelRatio, StyleSheet } from 'react-native';
import { game } from '../game/engine';
import { useTranslation } from '../i18n/translate';
import { useProfile } from '../state/profile';

/** The picture of the game. The engine draws into it past React. */
export function GameCanvas() {
  const { t } = useTranslation();
  const skin = useProfile((s) => s.skin);
  useEffect(() => game.view.setSkin(skin), [skin]);
  const attach = useCallback((view: SkiaPictureView | null) => {
    game.view.attach(view?.nativeId ?? null);
  }, []);
  return (
    <SkiaPictureView
      ref={attach}
      opaque
      accessible
      accessibilityLabel={t('run.label')}
      style={StyleSheet.absoluteFill}
      onLayout={({ nativeEvent: { layout } }) =>
        game.view.resize({
          width: layout.width,
          height: layout.height,
          pixelRatio: PixelRatio.get(),
        })
      }
    />
  );
}
