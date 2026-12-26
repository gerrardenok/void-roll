import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');

/** Builds the renderer for this computer and returns the path of the program. */
export function buildRenderer(name: string, flags: readonly string[]): string {
  const directory = join(root, 'build', 'host');
  mkdirSync(directory, { recursive: true });
  const output = join(directory, name);
  // The module needs a JavaScript engine, everything else runs without one.
  const sources = readdirSync(join(root, 'cpp'))
    .filter((file) => file.endsWith('.cpp') && file !== 'AsciiRendererModule.cpp')
    .map((file) => `cpp/${file}`);
  const common = ['-std=c++20', '-Wall', '-Wextra', '-Werror', '-o', output];
  // eslint-disable-next-line sonarjs/no-os-command-from-path -- a developer tool, not a service
  execFileSync('c++', [...common, ...flags, ...sources, 'tools/render_cli.cpp'], {
    cwd: root,
    stdio: 'inherit',
  });
  return output;
}

export interface GridSize {
  columns: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
}

export interface Frames {
  size: GridSize;
  shades: Uint8Array;
  chunks: readonly Float64Array[];
}

/** Runs the program over the scenes and returns the grid of the last one. */
export function renderFrames(program: string, { size, shades, chunks }: Frames) {
  const head = new Float64Array([size.columns, size.rows, size.cellWidth, size.cellHeight]);
  const bytes = (a: Float64Array): Uint8Array =>
    new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  const input = Buffer.concat([bytes(head), shades, ...chunks.map(bytes)]);
  const result = spawnSync(program, { input, maxBuffer: 1e8 });
  const output = new Uint8Array(result.stdout);
  const cells = size.columns * size.rows * 4;
  return {
    status: result.status,
    grid: output.subarray(0, cells),
    detail: output.subarray(cells),
    errors: result.stderr.toString(),
  };
}

export const sceneChunk = (buffer: ArrayBuffer, length: number): Float64Array =>
  Float64Array.from([length, ...new Float64Array(buffer, 0, length)]);
export const burstChunk = (burst: number, count: number): Float64Array =>
  Float64Array.from([-(1 + burst), count]);
