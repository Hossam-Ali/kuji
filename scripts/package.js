// Build the ZIP to upload to the Chrome Web Store: dist/kuji-<version>.zip
//
//   npm run package
//
// Only what the extension needs goes in (no tests, test pages or build scripts),
// and the localhost matches used for local testing are taken out of the manifest.

import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

const INCLUDE = ['manifest.json', 'icons', 'models', 'src', 'vendor', 'LICENSE', 'THIRD-PARTY-NOTICES.md'];
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)\//;

const manifest = JSON.parse(readFileSync('manifest.json', 'utf8'));
const out = 'dist';
const stage = join(out, 'kuji');
const zip = join(out, `kuji-${manifest.version}.zip`);

rmSync(stage, { recursive: true, force: true });
rmSync(zip, { force: true });
mkdirSync(stage, { recursive: true });
for (const p of INCLUDE) {
  if (!existsSync(p)) throw new Error(`missing ${p}`);
  cpSync(p, join(stage, p), { recursive: true, filter: (f) => !f.endsWith('.DS_Store') });
}

// store build: no localhost access
for (const e of [...manifest.content_scripts, ...manifest.web_accessible_resources]) e.matches = e.matches.filter((m) => !LOCAL.test(m));
writeFileSync(join(stage, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

execFileSync('zip', ['-qr', '-X', join('..', `kuji-${manifest.version}.zip`), '.'], { cwd: stage, stdio: 'inherit' });
rmSync(stage, { recursive: true, force: true });
console.log(`${zip} (${(statSync(zip).size / 1024 / 1024).toFixed(1)} MB)`);
