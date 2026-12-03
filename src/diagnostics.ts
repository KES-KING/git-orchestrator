import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { Git, GitError } from './git';
import type { Repo, Snapshot } from './repository';
export function diagnose(error: unknown, s?: Snapshot) {
  const r = error instanceof GitError ? error.result : undefined,
    t = r ? r.err.toString() + ' ' + r.out.toString() : String(error);
  const rules: [RegExp, string][] = [
    [/STALE_|stale info/, 'STALE_PLAN'],
    [
      /Authentication failed|terminal prompts disabled|could not read (Username|Password)|Permission denied \(publickey/,
      'AUTH',
    ],
    [
      /403|write access|write permission|not permitted to push|pre-receive hook declined/,
      'PERMISSION_REMOTE',
    ],
    [/non-fast-forward|fetch first|rejected.*behind/, 'NON_FAST_FORWARD'],
    [/diverg|fast-forward is not possible/i, 'DIVERGED'],
    [/Host key verification|certificate|SSL|TLS/, 'TRUST_TRANSPORT'],
    [/Could not resolve|timed out|Connection|unable to access|early EOF|hung up/i, 'NETWORK'],
    [/index\.lock|cannot lock ref|another git process/i, 'LOCK'],
    [/signing failed|gpg failed|pinentry|sign the data/i, 'SIGNING'],
    [/git-lfs|git lfs|smudge filter|LFS_/i, 'LFS'],
    [/bad object|missing blob|invalid object|promisor|not a valid object/i, 'OBJECT_UNAVAILABLE'],
    [/no upstream|UPSTREAM/i, 'UPSTREAM'],
    [/hook|pre-commit|commit-msg/i, 'HOOK'],
    [/No space left|Permission denied|read-only file/i, 'FILESYSTEM'],
    [/WORKSPACE_UNTRUSTED|WRONG_TARGET|IDENTITY_CHANGED/, 'CONTEXT'],
    [/conflict|unmerged/i, 'CONFLICT'],
  ];
  const code =
    rules.find(([re]) => re.test(t))?.[1] ??
    (s?.files.some((f) => f.conflict)
      ? 'CONFLICT'
      : r
        ? 'GIT_ERROR'
        : /^[A-Z_0-9]+$/.test((error as Error)?.message ?? '')
          ? (error as Error).message
          : 'ERROR');
  return {
    code,
    evidence: [] as string[],
    exit: r?.code ?? null,
    kind: r?.kind ?? 'precondition',
    operation: s?.operation ?? 'none',
    partialClone: s?.repo.partial ?? false,
    shallow: s?.repo.shallow ?? false,
  };
}

export async function diagnosticFacts(
  g: Git,
  repo: Repo,
  error: unknown,
  s: Snapshot | undefined,
  action: string,
) {
  const d = diagnose(error, s);
  const exists = async (filename: string) => !!(await fs.stat(filename).catch(() => false));
  if (await exists(path.join(repo.gitDir, 'index.lock'))) d.evidence.push('index.lock');
  if (s?.files.some((f) => f.conflict)) d.evidence.push('unmerged index');
  if (s?.operation !== 'none' && s?.operation) d.evidence.push(s.operation);
  if (s?.repo.partial) d.evidence.push('partial clone');
  if (s?.repo.shallow) d.evidence.push('shallow clone');
  if (['commit', 'amend', 'commitPush'].includes(action)) {
    try {
      for (const hook of ['pre-commit', 'commit-msg']) {
        const location = await g.text(repo.root, [
          'rev-parse',
          '--path-format=absolute',
          '--git-path',
          'hooks/' + hook,
        ]);
        if (await exists(location)) d.evidence.push(hook);
      }
      if (d.code === 'GIT_ERROR' && d.evidence.some((k) => k === 'pre-commit' || k === 'commit-msg'))
        d.code = 'HOOK';
      if ((await g.run(repo.root, ['config', '--bool', 'commit.gpgsign'])).out.toString().trim() === 'true')
        d.evidence.push('commit.gpgsign');
    } catch {
      /* Local capabilities can be unavailable after disconnect. */
    }
  }
  if (['AUTH', 'PERMISSION_REMOTE', 'NETWORK', 'TRUST_TRANSPORT'].includes(d.code)) {
    if (process.env.SSH_AUTH_SOCK) d.evidence.push('SSH agent');
    if ((await g.run(repo.root, ['config', '--get', 'credential.helper']).catch(() => undefined))?.code === 0)
      d.evidence.push('credential helper');
  }
  return d;
}
