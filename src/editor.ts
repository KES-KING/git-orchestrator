import { createServer, type Socket, type AddressInfo } from 'node:net';
import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import type { Repo } from './repository';
import { oidPattern } from './git';
export const verbs = ['pick', 'reword', 'edit', 'squash', 'fixup', 'drop'] as const;
export interface TodoRow {
  verb: string;
  oid: string;
  subject: string;
  block: number;
}
export interface EditorUI {
  todo: (rows: TodoRow[], signal?: AbortSignal) => Promise<TodoRow[] | undefined>;
  message: (original: string, signal?: AbortSignal) => Promise<string | undefined>;
  credential: (prompt: string, signal?: AbortSignal) => Promise<string | undefined>;
}
export function todoPlan(text: string) {
  const lines = text.split('\n'),
    rows: TodoRow[] = [];
  let block = 0;
  const slots = new Map<number, number>();
  lines.forEach((line, i) => {
    if (!line.trim() || line.startsWith('#')) return;
    if (/^(?:label|reset|merge|noop|update-ref)\b/.test(line)) {
      if (line.startsWith('update-ref')) throw new Error('UNSUPPORTED_TODO');
      block++;
      return;
    }
    const m = /^(pick|reword|edit|squash|fixup|drop) ([a-f0-9]+)(?: (.*))?$/.exec(line);
    if (!m || !oidPattern.test(m[2])) throw new Error('UNSUPPORTED_TODO');
    slots.set(i, rows.length);
    rows.push({ verb: m[1], oid: m[2], subject: m[3] || '', block });
  });
  return {
    rows,
    render: (edits: TodoRow[]) => {
      if (edits.length !== rows.length) throw new Error('INVALID_TODO');
      const allowed = new Map(rows.map((r) => [r.oid, r])),
        seen = new Set<string>();
      let hasPrevious = false,
        lastBlock = -1;
      for (const [i, row] of edits.entries()) {
        const source = allowed.get(row.oid);
        if (
          !source ||
          seen.has(row.oid) ||
          source.block !== rows[i].block ||
          !verbs.some((v) => v === row.verb)
        )
          throw new Error('INVALID_TODO');
        if (lastBlock !== source.block) {
          hasPrevious = false;
          lastBlock = source.block;
        }
        if (!hasPrevious && ['squash', 'fixup'].includes(row.verb)) throw new Error('INVALID_FIRST_SQUASH');
        if (row.verb !== 'drop') hasPrevious = true;
        seen.add(row.oid);
      }
      return lines
        .map((line, i) => {
          const slot = slots.get(i);
          return slot === undefined ? line : edits[slot].verb + ' ' + edits[slot].oid;
        })
        .join('\n');
    },
  };
}
const quote = (s: string) => "'" + s.replace(/'/g, "'\\''") + "'";
export async function editorSession(repo: Repo, helper: string, ui: EditorUI, signal?: AbortSignal) {
  const token = randomBytes(32).toString('hex'),
    sockets = new Set<Socket>();
  let closed = false,
    declined = false;
  const command = [process.execPath, helper]
    .map((s) => quote(process.platform === 'win32' ? s.replace(/\\/g, '/') : s))
    .join(' ');
  const server = createServer((socket) => {
    const controller = new AbortController();
    sockets.add(socket);
    socket.on('close', () => {
      sockets.delete(socket);
      controller.abort();
    });
    socket.on('error', () => {});
    socket.setTimeout(600000, () => socket.destroy());
    let data = '',
      received = false;
    socket.on('data', async (chunk) => {
      if (received || data.length + chunk.length > 65536) {
        socket.destroy();
        return;
      }
      data += chunk.toString();
      if (!data.includes('\n')) return;
      received = true;
      try {
        const req = JSON.parse(data);
        if (
          closed ||
          req.token !== token ||
          typeof req.value !== 'string' ||
          !['ask', 'sequence', 'message'].includes(req.mode)
        )
          throw new Error('EDITOR_REQUEST');
        if (req.mode === 'ask') {
          const answer = await ui.credential(req.value, controller.signal);
          if (answer === undefined) declined = true;
          if (answer === undefined || closed) throw new Error('CANCELLED');
          socket.end(JSON.stringify({ ok: true, answer: Buffer.from(answer + '\n').toString('base64') }));
          return;
        }
        const filename = path.resolve(req.cwd, req.value),
          relative = path.relative(repo.gitDir, filename).split(path.sep).join('/');
        const allowed =
          req.mode === 'sequence'
            ? ['rebase-merge/git-rebase-todo']
            : [
                'COMMIT_EDITMSG',
                'MERGE_MSG',
                'SQUASH_MSG',
                'rebase-merge/message-squash',
                'rebase-merge/message',
              ];
        if (!allowed.includes(relative) || (await fs.realpath(filename)) !== filename)
          throw new Error('EDITOR_TARGET');
        const info = await fs.lstat(filename);
        if (!info.isFile() || info.size > 262144) throw new Error('EDITOR_TARGET');
        const original = await fs.readFile(filename, 'utf8');
        let next: string | undefined;
        if (req.mode === 'sequence') {
          const plan = todoPlan(original);
          const rows = await ui.todo(plan.rows, controller.signal);
          if (rows) next = plan.render(rows);
        } else next = await ui.message(original, controller.signal);
        if (next === undefined) declined = true;
        if (
          next === undefined ||
          closed ||
          socket.destroyed ||
          Buffer.byteLength(next) > 262144 ||
          next.includes('\0')
        )
          throw new Error('CANCELLED');
        if ((await fs.realpath(filename)) !== filename || (await fs.readFile(filename, 'utf8')) !== original)
          throw new Error('EDITOR_TARGET');
        await fs.writeFile(filename, next);
        socket.end('{"ok":true}');
      } catch {
        socket.end('{"ok":false}');
      }
    });
  });
  await new Promise<void>((res, rej) => {
    server.once('error', rej);
    server.listen(0, '127.0.0.1', res);
  });
  server.unref();
  const close = () => {
    closed = true;
    server.close();
    for (const s of sockets) s.destroy();
    signal?.removeEventListener('abort', close);
  };
  signal?.addEventListener('abort', close, { once: true });
  return {
    get cancelled() {
      return declined;
    },
    env: {
      ELECTRON_RUN_AS_NODE: '1',
      GO_EDITOR_PORT: String((server.address() as AddressInfo).port),
      GO_EDITOR_TOKEN: token,
      GIT_SEQUENCE_EDITOR: command + ' sequence',
      GIT_EDITOR: command + ' message',
      GIT_ASKPASS: path.join(path.dirname(helper), 'askpass.sh'),
      GO_EDITOR_RUNTIME: process.execPath,
      GO_EDITOR_HELPER: helper,
    },
    close,
  };
}
