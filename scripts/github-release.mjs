import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repo = 'KES-KING/git-orchestrator';
const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' }).trim();
const file = (name) => path.join('artifacts', name);
const pkg = JSON.parse(await fs.readFile('package.json', 'utf8'));
const record = JSON.parse(await fs.readFile(file('build-record.json'), 'utf8'));
const tag = 'v' + pkg.version,
  run = process.env.VERIFIED_RUN;
const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
assert.match(tag, /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
assert.match(run ?? '', /^[1-9]\d*$/);
assert.equal(record.sourceHead, head);
assert.equal(record.workingTreeChanged, false);
assert.equal(record.version, pkg.version);
assert.equal(record.extension, 'local-preview.git-orchestrator');
const names = ['git-orchestrator.vsix', 'SHA256SUMS', 'build-record.json'];
const sums = new Map();
for (const name of names)
  sums.set(
    name,
    createHash('sha256')
      .update(await fs.readFile(file(name)))
      .digest('hex'),
  );
assert.equal(record.sha256, sums.get(names[0]));
assert.equal((await fs.readFile(file('SHA256SUMS'), 'utf8')).trim(), record.sha256 + '  ' + names[0]);
const sections = (await fs.readFile('CHANGELOG.md', 'utf8')).split(/^## /m);
const section = sections.find((s) => s.split(/\s/, 1)[0] === pkg.version);
assert.ok(section, 'Missing release notes');
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'git-orchestrator-notes-'));
const notes = path.join(temp, 'notes.md');
try {
  await fs.writeFile(
    notes,
    section.slice(section.indexOf('\n') + 1).trim() +
      '\n\n[Doğrulama ve platform testleri](https://github.com/' +
      repo +
      '/actions/runs/' +
      run +
      ')\n',
  );
  const result = spawnSync(
    'gh',
    ['release', 'view', tag, '--repo', repo, '--json', 'isDraft,targetCommitish'],
    { encoding: 'utf8' },
  );
  if (result.status !== 0) {
    if (!/release not found|HTTP 404/i.test(result.stderr)) throw new Error(result.stderr);
    gh(
      'release',
      'create',
      tag,
      '--repo',
      repo,
      '--draft',
      '--target',
      head,
      '--title',
      'Git Orchestrator ' + pkg.version,
      '--notes-file',
      notes,
    );
  } else {
    const existing = JSON.parse(result.stdout);
    assert.equal(existing.targetCommitish, head, 'The existing tag targets a different commit');
    if (!existing.isDraft) {
      verifyAssets();
      console.log('Verified existing release ' + tag);
      process.exitCode = 0;
    }
  }
  if (result.status !== 0 || JSON.parse(result.stdout).isDraft) {
    gh('release', 'upload', tag, '--repo', repo, ...names.map(file), '--clobber');
    verifyAssets();
    gh('release', 'edit', tag, '--repo', repo, '--draft=false', '--latest', '--notes-file', notes);
  }
  console.log('https://github.com/' + repo + '/releases/tag/' + tag);
} finally {
  await fs.rm(temp, { force: true, recursive: true });
}
function verifyAssets() {
  const id = gh(
    'release',
    'view',
    tag,
    '--repo',
    repo,
    '--json',
    'apiUrl',
    '--jq',
    '.apiUrl | split("/") | last',
  );
  assert.match(id, /^\d+$/);
  const release = JSON.parse(gh('api', 'repos/' + repo + '/releases/' + id));
  assert.equal(release.target_commitish, head);
  assert.equal(release.prerelease, false);
  for (const name of names) {
    const asset = release.assets.find((a) => a.name === name);
    assert.equal(asset?.state, 'uploaded');
    assert.equal(asset.digest, 'sha256:' + sums.get(name));
  }
}
