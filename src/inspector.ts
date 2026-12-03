import * as vscode from 'vscode';
import { randomUUID } from 'node:crypto';
import { Git, GitError, fields, lossless, resolveCommit, display, redact } from './git';
import { type Snapshot, selected, safeFile } from './repository';
import { compare } from './history';
import { readVersion } from './changes';
import { choose, input, pick, stashRows } from './dialogs';
import { worktrees } from './planner';
export class Documents {
  private versions = new Map<string, string>();
  constructor(ctx: vscode.ExtensionContext) {
    ctx.subscriptions.push(
      vscode.workspace.registerTextDocumentContentProvider('git-orchestrator', {
        provideTextDocumentContent: (uri) => this.versions.get(uri.path) ?? '',
      }),
    );
  }
  uri(content: string, name: string) {
    const uri = vscode.Uri.from({
      scheme: 'git-orchestrator',
      path: '/' + randomUUID() + '/' + (name.split(/[\\/]/).pop() || 'revision'),
    });
    this.versions.set(uri.path, content);
    if (this.versions.size > 160) {
      const open = new Set(vscode.workspace.textDocuments.map((d) => d.uri.path));
      for (const key of this.versions.keys())
        if (!open.has(key)) {
          this.versions.delete(key);
          break;
        }
    }
    return uri;
  }
  async show(name: string, content: string) {
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(this.uri(content, name)), {
      preview: true,
    });
  }
}
type T = (k: string) => string;
export async function inspect(
  g: Git,
  s: Snapshot,
  docs: Documents,
  action: string,
  t: T,
  info: { version: string; ids?: string[]; side?: string; ref?: string },
) {
  const root = s.repo.root;
  if (action === 'check')
    action = (
      await pick(
        t('check'),
        [
          'identity',
          'reflog',
          'fsck',
          'worktreeList',
          'worktreeOpen',
          'subInfo',
          'lfsInfo',
          'stashList',
          'compare',
        ].map((key) => ({ key, label: t(key) })),
      )
    ).key;
  if (action === 'diff' || action === 'editFile') {
    const [f] = selected(s, info.ids ?? []),
      name = lossless(f.raw),
      file = await safeFile(s.repo, f.raw);
    if (action === 'editFile') {
      await vscode.window.showTextDocument(vscode.Uri.file(file));
      return;
    }
    let left = info.side === 'staged' ? (s.head ?? 'empty') : 'index',
      right = info.side === 'staged' ? 'index' : 'work';
    if (f.untracked || (info.side === 'staged' && f.xy[0] === 'A')) left = 'empty';
    if ((info.side === 'staged' && f.xy[0] === 'D') || (info.side !== 'staged' && f.xy[1] === 'D'))
      right = 'empty';
    if (f.conflict) {
      const stages = fields(await g.bytes(root, ['ls-files', '-u', '-z', '--', name])).map((b) =>
        b.subarray(0, b.indexOf(9)).toString().split(' '),
      );
      const labels = stages.map(([, oid, stage]) => ({ label: '#' + stage + ' · ' + oid, stage }));
      left = (await pick(t('source') + ' · ' + s.operation, labels)).stage;
      right = (await pick(t('target'), [...labels, { label: t('editFile'), stage: 'work' }])).stage;
    }
    const data = await Promise.all([
      readVersion(g, s, info.side === 'staged' && f.original ? f.original : f.raw, left),
      readVersion(g, s, f.raw, right),
    ]);
    if (
      data.some(
        (b) =>
          b.includes(0) ||
          !Buffer.from(b.toString()).equals(b) ||
          b.toString('utf8', 0, 50).startsWith('version https://git-lfs.github.com/spec/v1'),
      )
    ) {
      await docs.show(
        name + '.txt',
        t('binary') + '\n' + left + ' → ' + right + '\n' + data.map((b) => b.length + ' B').join(' → '),
      );
      return;
    }
    await vscode.commands.executeCommand(
      'vscode.diff',
      docs.uri(data[0].toString(), name),
      docs.uri(data[1].toString(), name),
      f.label + ' · ' + left + ' → ' + right,
    );
    return;
  }
  if (action === 'compare') {
    const left = await input(t('source') + ' · ref / :index / :worktree', info.ref ?? 'HEAD'),
      right = await input(t('target') + ' · ref / :index / :worktree', 'HEAD');
    const mode = (await choose(t('strategyHint'), ['trees', 'base', 'commits'])) as
      'trees' | 'base' | 'commits';
    const result = await compare(g, s, left, right, mode, (bases) => choose(t('base'), bases));
    if (
      !result.diffArgs ||
      result.from === result.to ||
      (await choose(t('scope'), [t('detail'), t('rows')])) === t('detail')
    ) {
      await docs.show(
        'comparison.diff',
        [result.from + ' → ' + result.to, result.base, result.text].filter(Boolean).join('\n'),
      );
      return;
    }
    const records = fields(
      await g.bytes(root, [
        'diff',
        '--no-ext-diff',
        '--no-textconv',
        '--find-renames',
        '--name-status',
        '-z',
        ...result.diffArgs,
        '--',
      ]),
    );
    const files = [];
    for (let i = 0; i < records.length;) {
      const status = records[i++].toString(),
        before = records[i++],
        after = /^[RC]/.test(status) ? records[i++] : before;
      if (!before || !after) throw new Error('DIFF_FORMAT');
      files.push({ label: display(after), description: status, before, after, status });
    }
    const file = await pick(t('rows'), files);
    const version = (where: string) =>
      where === ':index' ? 'index' : where === ':worktree' ? 'work' : where;
    const data = await Promise.all([
      readVersion(g, s, file.before, file.status === 'A' ? 'empty' : version(result.base ?? result.from)),
      readVersion(g, s, file.after, file.status === 'D' ? 'empty' : version(result.to)),
    ]);
    if (data.some((b) => b.includes(0) || !Buffer.from(b.toString()).equals(b))) {
      await docs.show('binary.txt', t('binary') + ' · ' + data.map((b) => b.length + ' B').join(' → '));
      return;
    }
    await vscode.commands.executeCommand(
      'vscode.diff',
      docs.uri(data[0].toString(), file.label),
      docs.uri(data[1].toString(), file.label),
      file.label + ' · ' + (result.base ?? result.from) + ' → ' + result.to,
    );
    return;
  }
  if (action === 'detail') {
    const oid = await resolveCommit(g, root, info.ref ?? 'HEAD');
    const parents = (await g.text(root, ['show', '-s', '--format=%P', oid])).split(' ').filter(Boolean);
    const parent =
      parents.length > 1 ? await choose(t('parentsChoose'), [...parents, 'combined']) : parents[0];
    const meta = await g.text(root, ['show', '-s', '--format=fuller', oid]);
    const args =
      parent && parent !== 'combined'
        ? ['diff', parent, oid]
        : ['show', ...(parent === 'combined' ? ['--cc'] : ['--root']), '--format=', oid];
    const patch = await g.text(
      root,
      [...args, '--no-color', '--no-ext-diff', '--no-textconv', '--stat', '--patch', '--'],
      { limit: 4 * 1024 * 1024 },
    );
    await docs.show(oid.slice(0, 12) + '.diff', meta + '\n\n' + (parent ?? '∅') + ' → ' + oid + '\n' + patch);
    return;
  }
  if (action === 'worktreeOpen') {
    const value = await choose(
      t('worktreeOpen'),
      (await worktrees(g, root)).map((w) => w.path),
    );
    await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(value), true);
    return;
  }
  let report = '';
  if (action === 'identity')
    report = [
      s.repo.host,
      root,
      g.binary,
      info.version,
      'HEAD ' + (s.head ?? '∅'),
      s.repo.kind,
      s.repo.objectFormat,
      'SSH_AUTH_SOCK ' + !!process.env.SSH_AUTH_SOCK,
      'GIT_ASKPASS ' + !!process.env.GIT_ASKPASS,
      'credential.helper ' + ((await g.run(root, ['config', '--get', 'credential.helper'])).code === 0),
    ].join('\n');
  else if (action === 'worktreeList')
    report = (await worktrees(g, root))
      .map((w) => [w.path, w.branch, w.head, w.locked, w.prunable].filter(Boolean).join(' · '))
      .join('\n');
  else if (action === 'stashList') {
    const item = await pick(t(action), await stashRows(g, root));
    report = await g.text(root, [
      'stash',
      'show',
      '--include-untracked',
      '--no-ext-diff',
      '--no-textconv',
      '--stat',
      '--patch',
      item.label,
    ]);
  } else if (action === 'reflog')
    report = await g.text(root, ['reflog', '--all', '--date=iso', '--max-count=200']);
  else if (action === 'fsck') {
    const r = await g.run(root, ['fsck', '--connectivity-only', '--no-dangling']);
    report = 'exit ' + r.code + ' · ' + r.kind + '\n' + r.out.toString() + redact(r.err.toString());
  } else if (action === 'subInfo') {
    const status = await g.run(root, ['submodule', 'status', '--recursive']);
    if (status.code !== 0) throw new GitError(status);
    const links = fields(await g.bytes(root, ['ls-files', '--stage', '-z'])).filter((b) =>
      b.toString().startsWith('160000 '),
    );
    report =
      links.map((b) => display(b)).join('\n') +
      '\n' +
      status.out.toString() +
      '\n' +
      s.files
        .filter((f) => f.sub.startsWith('S'))
        .map((f) => f.sub + ' ' + f.label)
        .join('\n');
  } else if (action === 'lfsInfo') {
    const ver = await g.run(root, ['lfs', 'version']),
      attr = await g.run(root, ['ls-files', '-z', '--', '.gitattributes']);
    report =
      (ver.code === 0 ? ver.out.toString() : 'LFS_UNAVAILABLE') +
      '\n.gitattributes ' +
      Boolean(attr.out.length);
    if (ver.code === 0)
      report +=
        '\n' +
        (await g.text(root, ['lfs', 'ls-files', '--long'])) +
        '\n' +
        (await g.text(root, ['lfs', 'status']));
  } else throw new Error('INVALID_ACTION');
  await docs.show(t(action) + '.txt', report || t('empty'));
}
