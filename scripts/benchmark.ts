import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import assert from 'node:assert/strict';
import { Git, resolveBinary } from '../src/git';
import { discover, snapshot } from '../src/repository';
import { History } from '../src/history';
const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1];
async function main() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'git-orchestrator-bench-'));
  process.env.GIT_CONFIG_NOSYSTEM = '1';
  process.env.GIT_CONFIG_GLOBAL = path.join(dir, 'global.gitconfig');
  try {
    const git = new Git(await resolveBinary(), () => true, 4, 120000);
    const root = path.join(dir, 'history');
    for (const name of ['history', ...Array.from({ length: 9 }, (_, i) => 'repo-' + i)])
      await git.bytes(dir, ['init', '-b', 'main', path.join(dir, name)]);
    const count = 100000,
      input: string[] = [];
    for (let i = 0; i < count; i++) {
      const message = 'commit ' + i + '\n';
      input.push(
        'commit refs/heads/main\ncommitter Fixture <fixture@example.invalid> ' +
          (1600000000 + i) +
          ' +0000\ndata ' +
          message.length +
          '\n' +
          message +
          (i === 0 ? 'M 100644 inline tracked.txt\ndata 2\nx\n' : '') +
          '\n',
      );
    }
    await git.bytes(root, ['fast-import', '--quiet'], { input: input.join('') + 'done\n', timeout: 240000 });
    await git.bytes(root, ['reset', '--hard', 'HEAD']);
    assert.equal(await git.text(root, ['rev-list', '--count', 'HEAD']), String(count));
    const begin = performance.now(),
      repos = await discover(git, 'benchmark', [dir], 2, []),
      discoveryMs = performance.now() - begin;
    assert.equal(repos.length, 10);
    const s = await snapshot(
      git,
      repos.find((r) => r.root === root)!,
    );
    const history = new History(git);
    const cold = performance.now();
    assert.equal((await history.page(s)).length, 200);
    const coldMs = performance.now() - cold,
      ms = [];
    const activityStart = performance.now();
    const activity = await history.activity(s);
    const activityMs = performance.now() - activityStart;
    assert.equal(activity.total, count);
    assert.equal(
      activity.days.reduce((sum, [, n]) => sum + n, 0),
      count,
    );
    assert.strictEqual(await history.activity(s), activity);
    for (let i = 0; i < 40; i++) {
      const t = performance.now();
      assert.equal((await history.page(s)).length, 200);
      ms.push(performance.now() - t);
    }
    const result = {
      git: await git.text(root, ['version']),
      node: process.version,
      os: os.platform() + ' ' + os.release(),
      cpu: os.cpus()[0].model,
      logicalCpus: os.availableParallelism(),
      memoryGiB: Math.round(os.totalmem() / 2 ** 30),
      commits: count,
      repositories: 10,
      trackedFiles: 1,
      pageSize: 200,
      repetitions: 40,
      discoveryMs,
      coldPageMs: coldMs,
      calendarMs: activityMs,
      warmPageP95Ms: p95(ms),
      rssMiB: Math.round(process.memoryUsage.rss() / 2 ** 20),
    };
    console.log(JSON.stringify(result, null, 2));
    assert.ok(result.warmPageP95Ms < 2000);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
