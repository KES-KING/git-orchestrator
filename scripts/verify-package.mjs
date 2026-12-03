import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { buffer } from 'node:stream/consumers';
import assert from 'node:assert/strict';
import yauzl from 'yauzl';
const require = createRequire(import.meta.url),
  pkg = JSON.parse(await fs.readFile('package.json', 'utf8'));
const file = path.resolve(process.argv[2] || 'artifacts/git-orchestrator.vsix'),
  sha = (data) => createHash('sha256').update(data).digest('hex');
const expected = new Set([
  '[Content_Types].xml',
  'extension.vsixmanifest',
  ...[
    'LICENSE.txt',
    'THIRD_PARTY_NOTICES.md',
    'changelog.md',
    'package.json',
    'package.nls.json',
    'package.nls.tr.json',
    'readme.md',
    'docs/user-guide.md',
    'docs/images/sidebar-narrow.png',
    'docs/images/commit-calendar.png',
    'media/activity.svg',
    'media/icon.png',
    'dist/extension.cjs',
    'dist/editor-helper.cjs',
    'dist/askpass.sh',
    'dist/webview.css',
    'dist/codicon.ttf',
    'dist/webview.js',
  ].map((p) => 'extension/' + p),
]);
for (const entry of await fs.readdir('media/builtin-icons', { recursive: true, withFileTypes: true })) {
  if (entry.isFile()) {
    const name = path.relative('media/builtin-icons', path.join(entry.parentPath, entry.name));
    expected.add('extension/media/builtin-icons/' + name.split(path.sep).join('/'));
  }
}
const archive = await new Promise((resolve, reject) =>
  yauzl.open(file, { lazyEntries: true }, (err, zip) => (err ? reject(err) : resolve(zip))),
);
const files = [];
await new Promise((resolve, reject) => {
  archive.on('error', reject);
  archive.on('end', resolve);
  archive.on('entry', async (entry) => {
    try {
      assert.ok(expected.delete(entry.fileName), 'Unexpected or duplicate VSIX entry ' + entry.fileName);
      const stream = await new Promise((res, rej) =>
        archive.openReadStream(entry, (err, stream) => (err ? rej(err) : res(stream))),
      );
      const data = await buffer(stream);
      files.push({ name: entry.fileName, bytes: data.length, sha256: sha(data) });
      if (entry.fileName === 'extension/package.json') {
        const manifest = JSON.parse(data);
        assert.equal(manifest.publisher, pkg.publisher);
        assert.equal(manifest.version, pkg.version);
        assert.equal(manifest.main, './dist/extension.cjs');
      }
      if (/^extension\/(?:dist|media|docs\/images)\//.test(entry.fileName))
        assert.ok(data.equals(await fs.readFile(entry.fileName.slice(10))), 'Build content mismatch');
      if (entry.fileName === 'extension/dist/askpass.sh' && process.platform !== 'win32')
        assert.ok((entry.externalFileAttributes >>> 16) & 0o100, 'askpass must be executable');
      archive.readEntry();
    } catch (e) {
      archive.close();
      reject(e);
    }
  });
  archive.readEntry();
});
assert.equal(expected.size, 0, 'Missing VSIX entries: ' + [...expected].join(', '));
const digest = sha(await fs.readFile(file));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trimEnd();
const inputs = git('ls-files', '--cached', '--others', '--exclude-standard', '-z')
  .split('\0')
  .filter((f) =>
    /^(src\/|webview\/|media\/|scripts\/build\.mjs$|package(?:-lock|\.nls(?:\.tr)?)?\.json$|README\.md$|CHANGELOG\.md$|LICENSE$|THIRD_PARTY_NOTICES\.md$|docs\/(?:user-guide\.md|images\/(?:sidebar-narrow|commit-calendar)\.png)$|\.vscodeignore$)/.test(
      f,
    ),
  )
  .sort();
const sourceHash = createHash('sha256');
for (const name of inputs) sourceHash.update(name + '\0' + sha(await fs.readFile(name)) + '\0');
const record = {
  extension: pkg.publisher + '.' + pkg.name,
  version: pkg.version,
  sourceHead: git('rev-parse', 'HEAD'),
  workingTreeChanged: !!git('status', '--porcelain'),
  buildInputsSHA256: sourceHash.digest('hex'),
  node: process.version,
  git: git('--version'),
  vsce: require('@vscode/vsce/package.json').version,
  esbuild: require('esbuild/package.json').version,
  artifact: path.basename(file),
  sha256: digest,
  files,
};
await fs.writeFile(path.join(path.dirname(file), 'SHA256SUMS'), digest + '  ' + path.basename(file) + '\n');
await fs.writeFile(
  path.join(path.dirname(file), 'build-record.json'),
  JSON.stringify(record, null, 2) + '\n',
);
console.log('VSIX verified: ' + files.length + ' entries · SHA-256 ' + digest);
