declare module 'void-roll-engine' {
  export interface EngineModule {
    HEAPU8: Uint8Array;
    _malloc(size: number): number;
    _free(pointer: number): void;
    _engine_start(canvas: number): number;
    _engine_resize(...numbers: number[]): void;
    _engine_look(numbers: number, count: number): number;
    _engine_burst(kind: number, count: number): void;
    _engine_reset(): void;
    _engine_draw(scene: number, length: number): number;
    _engine_count(kind: number): number;
  }
  export default function load(): Promise<EngineModule>;
}
