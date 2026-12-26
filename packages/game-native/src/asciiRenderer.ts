import { TurboModuleRegistry } from 'react-native';
import type { TurboModule } from 'react-native';
import type { Burst } from './scene';

/** A C++ module, see cpp/AsciiRendererModule.cpp. */
interface AsciiRendererSpec extends TurboModule {
  resize(
    columns: number,
    rows: number,
    cellWidth: number,
    cellHeight: number,
    brightnessGlyphs: ArrayBuffer,
  ): void;
  reset(): void;
  emitBurst(burst: Burst, count: number): void;
  /** Three bytes per cell: brightness, share of the ball color, 1 inside of the ball. */
  drawBallPreview(pattern: number, darkSecondColor: boolean, cells: ArrayBuffer): void;
  /** The rest is the 3D scene, which has its own thread, see cpp/gpu/SceneHost.h. */
  setGlyphs(
    width: number,
    height: number,
    cellWidth: number,
    cellHeight: number,
    pixels: ArrayBuffer,
    brightnessGlyphs: ArrayBuffer,
  ): void;
  /** Colors from mobile/src/theme/sceneLook.ts. */
  setLook(colors: ArrayBuffer): void;
  /** False on an old phone without OpenGL ES 3, which gets the grid of characters instead. */
  canDrawScene(): boolean;
  drawScene(scene: ArrayBuffer, sceneLength: number): void;
  /** The detail has DETAIL * DETAIL points for every cell of the grid. */
  render(scene: ArrayBuffer, sceneLength: number, grid: ArrayBuffer, detail: ArrayBuffer): boolean;
}

export const asciiRenderer =
  TurboModuleRegistry.getEnforcing<AsciiRendererSpec>('VoidRollAsciiRenderer');
