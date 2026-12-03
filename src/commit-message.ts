import { Git, GitError, hash } from './git';
import type { FileChange, Snapshot } from './repository';

export function summarizeIndex(files: FileChange[], language: string) {
  const staged = files.filter((f) => f.staged && !f.conflict);
  if (!staged.length) throw new Error('NO_STAGED_CHANGES');
  const tr = language.toLowerCase().startsWith('tr');
  const verbs: Record<string, [string, string]> = {
    A: ['Add', 'ekle'],
    D: ['Delete', 'sil'],
    R: ['Rename', 'yeniden adlandır'],
    C: ['Copy', 'kopyala'],
    T: ['Update', 'güncelle'],
    M: ['Update', 'güncelle'],
  };
  const groups = new Map<string, FileChange[]>();
  for (const file of staged) {
    const key = file.xy[0];
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(file);
  }
  const formatter = new Intl.ListFormat(tr ? 'tr' : 'en', { type: 'conjunction' });
  const clauses = [...groups].map(([status, files]) => {
    const [enVerb, trVerb] = verbs[status] ?? verbs.M;
    const names =
      files.length > 2
        ? tr
          ? files.length + ' dosyayı'
          : files.length + ' files'
        : formatter.format(files.map((f) => f.label)) +
          (tr ? (files.length === 1 ? ' dosyasını' : ' dosyalarını') : '');
    return tr ? names + ' ' + trVerb : enVerb + ' ' + names;
  });
  return clauses.join(', ').slice(0, 300);
}

export async function stagedPatch(g: Git, s: Snapshot, signal: AbortSignal) {
  const result = await g.run(
    s.repo.root,
    [
      'diff',
      '--cached',
      '--no-ext-diff',
      '--no-textconv',
      '--no-color',
      '--no-renames',
      '--submodule=short',
      '--unified=2',
      '--',
    ],
    { signal, limit: 256 * 1024 },
  );
  if (result.code !== 0 && result.kind !== 'limit') throw new GitError(result);
  return result.out.toString('utf8').slice(0, 20000);
}
export async function verifyIndex(g: Git, s: Snapshot, signal: AbortSignal) {
  const [index, head] = await Promise.all([
    g.bytes(s.repo.root, ['ls-files', '--stage', '-z'], { signal }),
    g.run(s.repo.root, ['rev-parse', '--verify', '--quiet', 'HEAD'], { signal }),
  ]);
  if (head.kind !== 'exit' || ![0, 1].includes(head.code ?? -1)) throw new GitError(head);
  if (hash(index) !== s.index || (head.out.toString().trim() || null) !== s.head)
    throw new Error('STALE_DIFF');
}

export async function messageForIndex(
  g: Git,
  s: Snapshot,
  language: string,
  signal: AbortSignal,
  suggest: (patch: string, language: string, signal: AbortSignal) => Promise<string | undefined>,
) {
  const fallback = summarizeIndex(s.files, language);
  const patch = await stagedPatch(g, s, signal);
  await verifyIndex(g, s, signal);
  const proposal = await suggest(patch, language, signal);
  await verifyIndex(g, s, signal);
  return { text: proposal || fallback, local: !proposal };
}
