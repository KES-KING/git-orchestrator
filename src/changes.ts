import { promises as fs } from 'node:fs';
import { Git, GitError, hash, lossless, display } from './git';
import { type FileChange, type Snapshot, fileProof, safeFile } from './repository';
export interface Hunk {
  header: string;
  lines: string[];
  start: number;
  hash: string;
}
export interface PatchView {
  id: string;
  prefix: string;
  hunks: Hunk[];
  kind: 'text' | 'binary' | 'metadata' | 'lfs';
  raw: string;
}
export const diffOptions = [
  '--no-ext-diff',
  '--no-textconv',
  '--no-color',
  '--src-prefix=a/',
  '--dst-prefix=b/',
];
export async function filePatch(
  g: Git,
  s: Snapshot,
  f: FileChange,
  staged: boolean,
  signal?: AbortSignal,
): Promise<PatchView> {
  const name = lossless(f.raw),
    opts = { signal, limit: 4 * 1024 * 1024 };
  const proof = await fileProof(s.repo, f.raw);
  let bytes: Buffer;
  if (f.untracked) {
    const r = await g.run(s.repo.root, ['diff', '--no-index', ...diffOptions, '--', '/dev/null', name], opts);
    if (r.kind !== 'exit' || (r.code !== 0 && r.code !== 1)) throw new GitError(r);
    bytes = r.out;
  } else
    bytes = await g.bytes(
      s.repo.root,
      [
        'diff',
        ...diffOptions,
        ...(staged ? ['--cached', '-R'] : []),
        '--',
        ...(f.original ? [lossless(f.original)] : []),
        name,
      ],
      opts,
    );
  const raw = bytes.toString('latin1'),
    hunks: Hunk[] = [],
    prefix: string[] = [];
  for (const line of raw.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    const match = /^@@ -(\d+)(?:,\d+)? \+\d+(?:,\d+)? @@/.exec(line);
    if (match) {
      hunks.push({ header: line, lines: [], start: Number(match[1]), hash: '' });
    } else if (hunks.length) hunks[hunks.length - 1].lines.push(line);
    else prefix.push(line);
  }
  for (const h of hunks) h.hash = hash(Buffer.from(h.header + h.lines.join(''), 'latin1'));
  const metadata =
    !!f.original ||
    f.conflict ||
    f.sub.startsWith('S') ||
    f.modes.some((m) => m === '120000' || m === '160000') ||
    /^(?:old mode |new mode |new file mode 120000|deleted file mode 120000)/m.test(raw);
  const kind = /^Binary files |^GIT binary patch/m.test(raw)
    ? 'binary'
    : /^[+-]version https:\/\/git-lfs.github.com\/spec\/v1\r?$/m.test(raw)
      ? 'lfs'
      : metadata || !hunks.length
        ? 'metadata'
        : 'text';
  return {
    id: hash(s.repo.id, s.head ?? '', s.index, f.raw, proof, bytes),
    prefix: prefix.join(''),
    hunks,
    raw,
    kind,
  };
}
// Source lines are represented with latin1 for a one-to-one mapping to bytes, including CRLF.
export function selectedPatch(view: PatchView, chosen: string[]): Buffer {
  if (view.kind !== 'text' || !chosen.length) throw new Error('SELECT_TEXT_LINES');
  const wanted = new Set(chosen),
    body: string[] = [];
  let delta = 0,
    omitted = false;
  for (const h of view.hunks) {
    const lines: string[] = [];
    let changed = false,
      oldCount = 0,
      newCount = 0,
      includeMarker = false;
    for (const [i, line] of h.lines.entries()) {
      const c = line[0],
        key = h.hash + '.' + i;
      if (c === '\\') {
        if (includeMarker) lines.push(line);
        continue;
      }
      includeMarker = true;
      if (c === ' ') {
        lines.push(line);
        oldCount++;
        newCount++;
        continue;
      }
      if (c !== '+' && c !== '-') throw new Error('PATCH_FORMAT');
      if (wanted.delete(key)) {
        lines.push(line);
        changed = true;
        if (c === '+') newCount++;
        else oldCount++;
      } else {
        omitted = true;
        if (c === '-') {
          lines.push(' ' + line.slice(1));
          oldCount++;
          newCount++;
        } else includeMarker = false;
      }
    }
    if (!changed) continue;
    const newStart = Math.max(0, h.start + delta + (oldCount === 0 ? 1 : 0) - (newCount === 0 ? 1 : 0));
    body.push('@@ -' + h.start + ',' + oldCount + ' +' + newStart + ',' + newCount + ' @@\n', ...lines);
    delta += newCount - oldCount;
  }
  if (wanted.size || !body.length) throw new Error('STALE_DIFF');
  let prefix = view.prefix;
  if (omitted && /^deleted file mode /m.test(prefix)) {
    const before = prefix.match(/^--- (.+)\n/m)?.[1];
    if (!before) throw new Error('PATCH_FORMAT');
    prefix = prefix
      .replace(/^deleted file mode .*\n/gm, '')
      .replace(/^index .*\n/gm, '')
      .replace('+++ /dev/null', '+++ ' + before.replace(/^("?)[ab]\//, '$1b/'));
  }
  return Buffer.from(prefix + body.join(''), 'latin1');
}
export function choices(p: PatchView) {
  return p.hunks.flatMap((h, hi) =>
    h.lines.flatMap((line, i) =>
      /^[+-]/.test(line)
        ? [
            {
              id: h.hash + '.' + i,
              hunk: hi + 1,
              label: display(Buffer.from(line.replace(/\r?\n$/, ''), 'latin1')).slice(0, 500),
            },
          ]
        : [],
    ),
  );
}
export async function readVersion(g: Git, s: Snapshot, raw: Buffer, where: string) {
  const name = lossless(raw);
  if (where === 'empty') return Buffer.alloc(0);
  if (where === 'work') {
    const target = await safeFile(s.repo, raw);
    const stat = await fs.lstat(target);
    if (stat.isSymbolicLink()) return fs.readlink(target, { encoding: 'buffer' });
    if (!stat.isFile() || stat.size > 4 * 1024 * 1024) throw new Error('CONTENT_LIMIT');
    return fs.readFile(target);
  }
  const spec =
    where === 'index' ? ':0:' + name : /^[123]$/.test(where) ? ':' + where + ':' + name : where + ':' + name;
  return g.bytes(s.repo.root, ['cat-file', 'blob', spec], { limit: 4 * 1024 * 1024 });
}
