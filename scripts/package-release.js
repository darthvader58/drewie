import { readdir, readFile, mkdir, writeFile, rename, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

// A positive allowlist keeps credentials, captures, model data and dependencies
// out of the judge build even when the developer has never made a git commit.
const roots = ['benchmarks', 'extension', 'server', 'shared', 'web', 'scripts', 'tests', 'docs'];
const files = ['README.md', 'LICENSE', 'package.json', 'package-lock.json', '.env.example', '.gitignore'];
async function collect(directory) {
  for (const item of await readdir(directory, { withFileTypes: true })) {
    if (item.name.startsWith('.') || ['benchmarks/data', 'benchmarks/results'].includes(path.join(directory, item.name))) continue;
    const file = path.join(directory, item.name);
    if (item.isDirectory()) await collect(file);
    else if (item.isFile()) files.push(file);
  }
}
for (const root of roots) await collect(root);
const { version } = JSON.parse(await readFile('package.json', 'utf8'));
await mkdir('artifacts/release', { recursive: true });
const output = path.resolve(`artifacts/release/drewie-${version}.zip`);
await writeFile('artifacts/release/files.json', JSON.stringify(files.sort(), null, 2));
// zip receives individual arguments, never a shell string or wildcard.
const temporary = output.replace(/\.zip$/, '-building.zip');
await rm(temporary, { force: true });
execFileSync('/usr/bin/zip', ['-q', temporary, ...files], { stdio: 'inherit' });
await rename(temporary, output);
console.log(`Packaged ${files.length} source files: ${output}`);
