import { promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { TestContext } from 'node:test';
import { Git, resolveBinary } from '../src/git';
import { Journal } from '../src/journal';
import { Recovery } from '../src/recovery';
import { Engine } from '../src/engine';
import { identify, snapshot } from '../src/repository';
import { prepare } from '../src/planner';
import type { Action, Params } from '../src/actions';
import type { EditorUI } from '../src/editor';
export async function fixture(t: TestContext, ui?: Partial<EditorUI>) {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'orchestrator test ')));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  process.env.GIT_CONFIG_NOSYSTEM = '1';
  process.env.GIT_CONFIG_GLOBAL = path.join(dir, 'empty-config');
  process.env.GIT_ATTR_NOSYSTEM = '1';
  const g = new Git(await resolveBinary(), () => true),
    root = path.join(dir, 'work'),
    run = (...args: string[]) => g.text(root, args),
    write = (file: string, data: string | Buffer) => fs.writeFile(path.join(root, file), data);
  await g.bytes(dir, ['init', '-b', 'main', root]);
  await run('config', 'user.name', 'Fixture');
  await run('config', 'user.email', 'fixture@example.invalid');
  const repo = await identify(g, 'test-host', root),
    journal = new Journal(path.join(dir, 'journal')),
    recovery = new Recovery(path.join(dir, 'backups'), g);
  const helper = path.join(dir, 'editor helper.cjs');
  await fs.copyFile(path.resolve('src/editor-helper.cjs'), helper);
  await fs.copyFile(path.resolve('src/askpass.sh'), path.join(dir, 'askpass.sh'));
  await fs.chmod(path.join(dir, 'askpass.sh'), 0o755);
  const engine = new Engine(g, journal, recovery, helper, {
    message: async (m) => m,
    todo: async (r) => r,
    credential: async () => undefined,
    ...ui,
  });
  t.after(() => engine.dispose());
  const state = () => snapshot(g, repo),
    plan = async (a: Action, p: Params = {}) =>
      engine.register(await prepare(g, recovery, await state(), a, p));
  const act = async (a: Action, p: Params = {}) => {
    const op = await plan(a, p);
    return engine.execute(op.id, op.token);
  };
  const commit = async (file: string, data: string, msg: string) => {
    await write(file, data);
    await run('add', '--', file);
    await run('commit', '-m', msg);
    return run('rev-parse', 'HEAD');
  };
  const bare = async (n: string) => {
    const remote = path.join(dir, n);
    await g.bytes(dir, ['init', '--bare', '-b', 'main', remote]);
    return remote;
  };
  return {
    dir,
    g,
    root,
    run,
    write,
    repo,
    journal,
    recovery,
    engine,
    state,
    plan,
    act,
    commit,
    bare,
    helper,
  };
}
