// Prepares the speech recognition worker and its WebAssembly runtime in public/build/speech.
// They are separate files, because only their address may have the headers that WebAssembly needs.
import { build } from 'esbuild';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const target = join(here, '../public/build/speech');
const library = createRequire(import.meta.url).resolve('@huggingface/transformers');
const runtime = dirname(createRequire(library).resolve('onnxruntime-web'));
await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });
await build({
  entryPoints: [join(here, 'worker.ts')],
  outfile: join(target, 'worker.js'),
  bundle: true,
  minify: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  legalComments: 'eof',
  logLevel: 'error',
  alias: {
    '@huggingface/transformers': join(dirname(library), 'transformers.web.js'),
    // The plain runtime: half the size, and it behaves the same on every graphics card.
    'onnxruntime-web/webgpu': join(runtime, 'ort.wasm.min.mjs'),
    'onnxruntime-common': createRequire(join(runtime, 'x.js')).resolve('onnxruntime-common'),
  },
});
for (const file of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm'])
  await copyFile(join(runtime, file), join(target, file));
