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
  render(scene: ArrayBuffer, sceneLength: number, grid: ArrayBuffer): boolean;
}

export const asciiRenderer =
  TurboModuleRegistry.getEnforcing<AsciiRendererSpec>('VoidRollAsciiRenderer');
