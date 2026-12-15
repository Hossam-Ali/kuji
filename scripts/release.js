// Publish a new version: bumps the version, commits, tags, pushes and creates a
// GitHub release. Installed copies of Kuji see the release within a day and
// show an "update available" notice; people watching the repo's releases get an email.
//
//   npm run release -- 0.3.0
//   npm run release -- 0.3.0 --notes "Short summary of what changed"
//
// Needs a clean main branch and the GitHub CLI (gh), signed in.

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const run = (cmd, args, opts = {}) => String(execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], ...opts }) ?? '').trim();
const die = (msg) => { console.error(`release: ${msg}`); process.exit(1); };

const [version, ...rest] = process.argv.slice(2);
if (!/^\d+\.\d+\.\d+$/.test(version || '')) die('give the new version, e.g. npm run release -- 0.3.0');
const ni = rest.indexOf('--notes');
const notes = ni >= 0 ? rest[ni + 1] : '';

const manifest = JSON.parse(readFileSync('manifest.json', 'utf8'));
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

if (run('git', ['branch', '--show-current']) !== 'main') die('switch to the main branch first');
if (run('git', ['status', '--porcelain'])) die('commit or stash your changes first');
run('git', ['fetch', '-q', 'origin']);
if (run('git', ['rev-list', '--count', 'HEAD..origin/main']) !== '0') die('pull first: origin/main has commits you do not');
if (run('git', ['tag', '-l', `v${version}`])) die(`tag v${version} already exists`);
try { run('gh', ['auth', 'status'], { stdio: 'ignore' }); } catch { die('install the GitHub CLI and run: gh auth login'); }

if (manifest.version !== version) {
  if (!newer(version, manifest.version)) die(`${version} is not newer than ${manifest.version}`);
  const bump = (file, from) => writeFileSync(file, readFileSync(file, 'utf8').replace(`"version": "${from}"`, `"version": "${version}"`));
  bump('manifest.json', manifest.version);
  bump('package.json', pkg.version);
  run('git', ['commit', '-qam', `Release v${version}`]);
}

run('node', ['--test', 'tests/'], { stdio: 'inherit' });
run('git', ['tag', '-a', `v${version}`, '-m', `Kuji ${version}`]);
run('git', ['push', '-q', 'origin', 'main', `v${version}`], { stdio: 'inherit' });

const howTo = '**How to update:** run `git pull` in your kuji folder, then click ↻ on Kuji in `chrome://extensions`.';
// with no --notes, GitHub lists the commits since the last release after the how-to
const args = ['release', 'create', `v${version}`, '--title', `Kuji ${version}`, '--verify-tag', '--notes', notes ? `${notes}\n\n${howTo}` : howTo];
if (!notes) args.push('--generate-notes');
console.log(run('gh', args));
