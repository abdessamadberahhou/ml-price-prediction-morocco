import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';

const [buildDirectory, modelFile, workerFile, assessmentFile] = process.argv.slice(2);
if (!buildDirectory || !modelFile || !workerFile) {
  throw new Error('Usage: node build-sites-worker.mjs <web-build> <ridge-model-json> <output-index.js> [assessment-json]');
}

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

async function collectAssets(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  const groups = await Promise.all(entries.map(async (entry) => {
    const file = join(directory, entry.name);
    const path = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) return collectAssets(file, path);
    if (!entry.isFile()) throw new Error(`Unsupported build entry: ${path}`);
    const contentType = contentTypes[extname(entry.name)];
    if (!contentType) throw new Error(`Unsupported asset type: ${path}`);
    return [[path === '/index.html' ? '/' : path, [contentType, await readFile(file, 'base64')]]];
  }));
  return groups.flat();
}

const [source, parameters, collected] = await Promise.all([
  readFile(new URL('./sites-worker.mjs', import.meta.url), 'utf8'),
  readFile(modelFile, 'utf8'),
  collectAssets(buildDirectory),
]);
const model = JSON.parse(parameters);
if (process.env.DARVALUE_PAGES_ORIGIN) {
  model.pagesOrigin = new URL(process.env.DARVALUE_PAGES_ORIGIN).origin;
}
if (assessmentFile) model.assessment = JSON.parse(await readFile(assessmentFile, 'utf8'));
if (process.env.DARVALUE_HGB_MODEL) {
  model.hgb = JSON.parse(await readFile(process.env.DARVALUE_HGB_MODEL, 'utf8'));
}
const assets = Object.fromEntries(collected);
if (!assets['/']) throw new Error('Build directory is missing index.html.');

await mkdir(resolve(workerFile, '..'), { recursive: true });
await writeFile(workerFile, `${source}\nexport default createWorker(${JSON.stringify(model)}, ${JSON.stringify(assets)});\n`);
