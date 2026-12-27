import type { SceneWriter } from '../../packages/game-native/src/scene';
import type { Burst } from '../../packages/game-native/src/scene';
import { drawAtlas } from './atlas';
import load from 'void-roll-engine';
import type { EngineModule } from 'void-roll-engine';

/** Characters across the screen, as in mobile/src/render/SceneCanvas.ts. */
const COLUMNS = 124;

/** The renderer of the game behind a canvas of the page. */
export class Engine {
  private scene = 0;
  private capacity = 0;
  private width = 0;
  private height = 0;

  private constructor(
    private readonly native: EngineModule,
    private readonly canvas: HTMLCanvasElement,
  ) {}

  /** The canvas needs an id. */
  static async start(canvas: HTMLCanvasElement): Promise<Engine> {
    const native = await load();
    const engine = new Engine(native, canvas);
    const works = engine.give(new TextEncoder().encode(`#${canvas.id}\0`), (at) =>
      native._engine_start(at),
    );
    if (!works) throw new Error('WebGL 2 is not available');
    return engine;
  }

  /** Follows the size of the canvas on the page. */
  fit(): void {
    const { canvas } = this;
    // The screen of a phone has at least two points in a pixel of the page.
    const ratio = Math.max(2, window.devicePixelRatio);
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (!width || !height || (width === this.width && height === this.height)) return;
    this.width = canvas.width = width;
    this.height = canvas.height = height;
    const atlas = drawAtlas(Math.max(4, Math.round(width / COLUMNS)));
    this.give(atlas.pixels, (pixels) =>
      this.give(atlas.shades, (shades) => {
        this.native._engine_resize(
          width,
          height,
          atlas.cellWidth,
          atlas.cellHeight,
          atlas.width,
          atlas.height,
          pixels,
          shades,
        );
      }),
    );
  }

  setLook(look: Float32Array): void {
    this.give(new Uint8Array(look.buffer), (at) => this.native._engine_look(at, look.length));
  }

  burst(kind: Burst, count: number): void {
    this.native._engine_burst(kind, count);
  }

  reset(): void {
    this.native._engine_reset();
  }

  draw(writer: SceneWriter): void {
    const { native } = this;
    const bytes = writer.length * 8;
    if (bytes > this.capacity) {
      native._free(this.scene);
      this.capacity = bytes * 2;
      this.scene = native._malloc(this.capacity);
    }
    native.HEAPU8.set(new Uint8Array(writer.buffer, 0, bytes), this.scene);
    native._engine_draw(this.scene, writer.length);
  }

  get counts(): { boxes: number; balls: number; things: number } {
    const count = (kind: number): number => this.native._engine_count(kind);
    return { boxes: count(0), balls: count(1), things: count(2) };
  }

  private give<T>(bytes: Uint8Array, use: (pointer: number) => T): T {
    const at = this.native._malloc(bytes.length);
    this.native.HEAPU8.set(bytes, at);
    try {
      return use(at);
    } finally {
      this.native._free(at);
    }
  }
}
