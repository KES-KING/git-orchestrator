import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Git, fields, hash, pathInput, oidPattern } from './git';
import { type Repo, type Snapshot, safeFile } from './repository';
interface Saved {
  path: string;
  kind: 'file' | 'link' | 'absent';
  mode: number;
  sum: string;
  index: string;
}
interface Backup {
  version: 1;
  id: string;
  repo: string;
  head: string | null;
  at: number;
  files: Saved[];
}
export class Recovery {
  constructor(
    private dir: string,
    private git: Git,
  ) {}
  async list(repo: Repo) {
    try {
      return (await fs.readdir(path.join(this.dir, repo.id))).filter((x) => /^[a-f0-9-]{36}$/.test(x));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw e;
    }
  }
  private folder(repo: Repo, id: string) {
    if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error('INVALID_BACKUP');
    return path.join(this.dir, repo.id, id);
  }
  async ref(repo: Repo, head: string, id = randomUUID()) {
    if (!oidPattern.test(head)) throw new Error('INVALID_OID');
    const name = 'refs/git-orchestrator/recovery/' + id;
    await this.git.bytes(repo.root, ['update-ref', name, head, '0'.repeat(head.length)]);
    if ((await this.git.text(repo.root, ['rev-parse', '--verify', name])) !== head)
      throw new Error('BACKUP_VERIFY');
    return name;
  }
  async capture(s: Snapshot, paths: Buffer[]) {
    if (paths.length > 2000) throw new Error('BACKUP_LIMIT');
    const id = randomUUID(),
      dir = this.folder(s.repo, id);
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    const meta: Backup = { version: 1, id, repo: s.repo.id, head: s.head, at: Date.now(), files: [] };
    let total = 0;
    const index = fields(await this.git.bytes(s.repo.root, ['ls-files', '--stage', '-z']));
    const byPath = new Map(index.map((b) => [b.subarray(b.indexOf(9) + 1).toString('base64'), b]));
    for (const raw of paths) {
      const name = await safeFile(s.repo, raw),
        key = raw.toString('base64'),
        entry = byPath.get(key);
      if (
        entry &&
        (!/^100(?:644|755) |^120000 /.test(entry.toString('ascii')) ||
          !entry.subarray(0, entry.indexOf(9)).toString().endsWith(' 0'))
      )
        throw new Error('BACKUP_FILE_TYPE');
      const st = await fs.lstat(name).catch((e) => {
        if (e.code !== 'ENOENT') throw e;
      });
      let kind: Saved['kind'] = 'absent',
        data = Buffer.alloc(0);
      if (st) {
        if (st.isFile()) {
          kind = 'file';
          if (st.size + total > 128 * 1024 * 1024) throw new Error('BACKUP_LIMIT');
          data = await fs.readFile(name);
        } else if (st.isSymbolicLink()) {
          kind = 'link';
          data = await fs.readlink(name, { encoding: 'buffer' });
        } else throw new Error('BACKUP_FILE_TYPE');
      }
      total += data.length;
      const dest = path.join(dir, String(meta.files.length));
      await fs.writeFile(dest, data, { mode: 0o600 });
      if (!data.equals(await fs.readFile(dest))) throw new Error('BACKUP_VERIFY');
      meta.files.push({
        path: key,
        index: entry?.toString('base64') ?? '',
        kind,
        mode: st?.mode ?? 0,
        sum: hash(data),
      });
    }
    // Keep every index blob reachable even if a later reset removes its last index reference.
    const tree = await this.git.text(s.repo.root, ['write-tree']);
    await this.git.bytes(s.repo.root, [
      'update-ref',
      'refs/git-orchestrator/recovery-index/' + id,
      tree,
      '0'.repeat(tree.length),
    ]);
    if (s.head) await this.ref(s.repo, s.head, id);
    await fs.writeFile(path.join(dir, 'backup.json'), JSON.stringify(meta), { mode: 0o600 });
    await this.inspect(s.repo, id);
    return id;
  }
  async inspect(repo: Repo, id: string) {
    const dir = this.folder(repo, id),
      m: Backup = JSON.parse(await fs.readFile(path.join(dir, 'backup.json'), 'utf8'));
    if (m.version !== 1 || m.repo !== repo.id || m.id !== id) throw new Error('BACKUP_VERIFY');
    for (const [i, f] of m.files.entries()) {
      await safeFile(repo, Buffer.from(f.path, 'base64'));
      if (hash(await fs.readFile(path.join(dir, String(i)))) !== f.sum) throw new Error('BACKUP_VERIFY');
    }
    return m;
  }
  async restore(repo: Repo, id: string) {
    const m = await this.inspect(repo, id),
      dir = this.folder(repo, id),
      index: Buffer[] = [];
    for (const [i, f] of m.files.entries()) {
      const raw = Buffer.from(f.path, 'base64'),
        name = await safeFile(repo, raw);
      const st = await fs.lstat(name).catch((e) => {
        if (e.code !== 'ENOENT') throw e;
      });
      if (st && !st.isFile() && !st.isSymbolicLink()) throw new Error('BACKUP_FILE_TYPE');
      const data = await fs.readFile(path.join(dir, String(i)));
      if (f.kind === 'absent') {
        if (st) await fs.unlink(name);
      } else {
        await fs.mkdir(path.dirname(name), { recursive: true });
        const temp = path.join(path.dirname(name), '.go-restore-' + randomUUID());
        if (f.kind === 'link') await fs.symlink(data, temp);
        else {
          await fs.writeFile(temp, data, { flag: 'wx', mode: f.mode & 0o777 });
          await fs.chmod(temp, f.mode & 0o777);
        }
        await fs.rename(temp, name);
      }
      index.push(
        Buffer.concat([Buffer.from('0 ' + '0'.repeat(repo.objectFormat === 'sha256' ? 64 : 40) + '\t'), raw]),
      );
      if (f.index) index.push(Buffer.from(f.index, 'base64'));
    }
    await this.git.bytes(repo.root, ['update-index', '-z', '--index-info'], { input: pathInput(index) });
    const realIndex = fields(await this.git.bytes(repo.root, ['ls-files', '--stage', '-z']));
    for (const f of m.files) {
      const raw = Buffer.from(f.path, 'base64'),
        name = await safeFile(repo, raw);
      const current = realIndex.find((b) => b.subarray(b.indexOf(9) + 1).equals(raw));
      if ((current?.toString('base64') ?? '') !== f.index) throw new Error('RESTORE_VERIFY');
      if (f.kind === 'absent') {
        try {
          await fs.lstat(name);
          throw new Error('RESTORE_VERIFY');
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
        }
      } else if (
        hash(
          f.kind === 'link' ? await fs.readlink(name, { encoding: 'buffer' }) : await fs.readFile(name),
        ) !== f.sum
      )
        throw new Error('RESTORE_VERIFY');
    }
  }
  async remove(repo: Repo, id: string) {
    const m = await this.inspect(repo, id);
    for (const prefix of ['recovery-index', ...(m.head ? ['recovery'] : [])])
      await this.git.bytes(repo.root, ['update-ref', '-d', 'refs/git-orchestrator/' + prefix + '/' + id]);
    await fs.rm(this.folder(repo, id), { recursive: true });
  }
}
