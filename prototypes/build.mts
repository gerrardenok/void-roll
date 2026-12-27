// Builds a prototype into one HTML file and opens it: npm run prototype -- decorations
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';

const root = import.meta.dirname;
const names = readdirSync(root, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && existsSync(join(root, entry.name, 'main.ts')))
  .map(({ name }) => name);
const [name = 'decorations', ...flags] = process.argv.slice(2);
if (!names.includes(name))
  throw new Error(`There is no "${name}". Prototypes: ${names.join(', ')}`);

/** The renderer is compiled again only after a change of its code. */
function isEngineOld(): boolean {
  const engine = join(root, 'build/engine.js');
  if (!existsSync(engine)) return true;
  const made = statSync(engine).mtimeMs;
  return [join(root, 'engine'), join(root, '../packages/game-native/cpp')].some((directory) =>
    readdirSync(directory, { recursive: true, withFileTypes: true })
      .filter((file) => /\.(cpp|h|sh)$/.test(file.name))
      .some((file) => statSync(join(file.parentPath, file.name)).mtimeMs > made),
  );
}
if (isEngineOld()) {
  console.log('Compiling the renderer for the browser…');
  // eslint-disable-next-line sonarjs/no-os-command-from-path -- a developer tool, not a service
  execFileSync('sh', [join(root, 'engine/build.sh')], { stdio: 'inherit' });
}

const { outputFiles } = await build({
  entryPoints: [join(root, name, 'main.ts')],
  bundle: true,
  write: false,
  format: 'esm',
  minify: true,
  target: 'es2022',
  alias: { 'void-roll-engine': join(root, 'build/engine.js') },
  loader: { '.ttf': 'dataurl' },
});
const script = outputFiles[0]!.text.replaceAll('</script', String.raw`<\/script`);
const page = readFileSync(join(root, name, 'index.html'), 'utf8').replace(
  '<!-- script -->',
  () => `<script type="module">${script}</script>`,
);
const output = join(root, 'build', `${name}.html`);
writeFileSync(output, page);
console.log(`${output}, ${(page.length / 1e6).toFixed(1)} MB`);
// eslint-disable-next-line sonarjs/no-os-command-from-path -- a developer tool, not a service
if (!flags.includes('--no-open')) execFileSync('open', [output]);
