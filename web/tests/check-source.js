import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('..', import.meta.url));
const errors = [];

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}

function localReferences(path, contents) {
  if (path.endsWith('.html')) return [...contents.matchAll(/\b(?:href|src)="(\.\/[^"]+)"/g)];
  if (path.endsWith('.css')) return [...contents.matchAll(/url\(['"](\.\/[^'"]+)['"]\)/g)];
  if (path.endsWith('.js')) return [...contents.matchAll(/(?:from\s+|import\()['"](\.\/[^'"]+)['"]/g)];
  return [];
}

const publicFiles = walk(join(project, 'public'));
const testFiles = walk(join(project, 'tests'));
const js = [...publicFiles, ...testFiles, join(project, 'playwright.config.js')].filter((path) => path.endsWith('.js'));
for (const file of js) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) errors.push(result.stderr || `Could not parse ${file}`);
}
for (const file of publicFiles) {
  const content = readFileSync(file, 'utf8');
  for (const [, ref] of localReferences(file, content)) {
    if (!existsSync(resolve(dirname(file), ref))) errors.push(`${file}: missing ${ref}`);
  }
  if (/\b(?:src|href)="(?:https?:)?\/\/|url\(['"]?(?:https?:)?\/\//i.test(content)) {
    errors.push(`${file}: external asset or link found in frontend source`);
  }
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`Checked ${js.length} JavaScript modules and local references in ${publicFiles.length} public files.`);
}
