import { readdir, readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
for (const folder of ['server', 'shared', 'extension', 'web', 'scripts', 'tests']) {
  for (const file of await readdir(folder)) if (file.endsWith('.js')) execFileSync(process.execPath, ['--check', `${folder}/${file}`], { stdio: 'inherit' });
}
JSON.parse(await readFile('extension/manifest.json', 'utf8'));
console.log('JavaScript syntax and extension manifest passed.');
