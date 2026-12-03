import { StringDecoder } from 'node:string_decoder';
import { AsyncLocalStorage } from 'node:async_hooks';
import { spawn, type ChildProcess } from 'node:child_process';
import { constants, promises as fs } from 'node:fs';
import * as path from 'node:path';
import { createHash } from 'node:crypto';

export const hash = (...values: (string | Buffer)[]) => {
  const digest = createHash('sha256');
  for (const value of values)
    digest
      .update(String(Buffer.byteLength(value)))
      .update(':')
      .update(value);
  return digest.digest('hex');
};
export function fields(buf: Buffer, delimiter = 0): Buffer[] {
  const out: Buffer[] = [];
  let start = 0;
  for (let end = buf.indexOf(delimiter); end >= 0; end = buf.indexOf(delimiter, start)) {
    out.push(buf.subarray(start, end));
    start = end + 1;
  }
  if (start < buf.length) out.push(buf.subarray(start));
  return out;
}
export function lossless(buf: Buffer) {
  const s = buf.toString('utf8');
  if (!Buffer.from(s).equals(buf)) throw new Error('PATH_ENCODING');
  return s;
}
export function display(value: Buffer | string) {
  return value
    .toString()
    .replace(/\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07]*\x07)/g, '')
    .replace(
      /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,
      (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
    );
}
export function redact(s: string) {
  return s
    .replace(/(?:https?|ssh|git|file):\/\/[^\s'"]+/gi, '[endpoint]')
    .replace(
      /(?:authorization|proxy-authorization|password|passwd|secret|token|api[_-]?key)\s*[:=]\s*[^\r\n]+/gi,
      '[private]',
    )
    .replace(/\b(?:gh[pousr]_|github_pat_|glpat-|AKIA)[\w-]+/g, '[credential]')
    .replace(/[\w.-]+@[\w.-]+:[^\s]+/g, '[endpoint]')
    .replace(/(?:[A-Z]:[\\/]|\/)[^\r\n'" ]+/gi, '[path]');
}
export type ExitKind = 'exit' | 'launch' | 'timeout' | 'cancelled' | 'limit' | 'stdin' | 'signal';
export interface RunResult {
  args: string[];
  code: number | null;
  signal: string | null;
  kind: ExitKind;
  out: Buffer;
  err: Buffer;
  ms: number;
}
export class GitError extends Error {
  constructor(public result: RunResult) {
    super(redact(display(result.err)).slice(-1600) || 'GIT_' + result.kind + '_' + result.code);
  }
}
export interface RunOptions {
  input?: Buffer | string;
  network?: boolean;
  signal?: AbortSignal;
  limit?: number;
  timeout?: number;
  env?: NodeJS.ProcessEnv;
  progress?: (message: string) => void;
  /** Consume stdout incrementally instead of retaining a copy in RunResult.out. */
  onStdout?: (chunk: Buffer) => void;
  priority?: number;
}
export async function resolveBinary(explicit = '', workspaceRoots: string[] = []) {
  if (explicit && !path.isAbsolute(explicit)) throw new Error('ABSOLUTE_GIT_REQUIRED');
  const names = process.platform === 'win32' ? ['git.exe'] : ['git'];
  const found = explicit
    ? [explicit]
    : (process.env.PATH || '')
        .split(path.delimiter)
        .filter((p) => path.isAbsolute(p))
        .flatMap((p) => names.map((n) => path.join(p, n)));
  for (const name of found) {
    try {
      await fs.access(name, constants.X_OK);
      if ((await fs.stat(name)).isFile()) {
        const real = await fs.realpath(name);
        if (!explicit && workspaceRoots.some((root) => real === root || real.startsWith(root + path.sep)))
          continue;
        return real;
      }
    } catch {}
  }
  throw new Error('GIT_NOT_FOUND');
}
function terminate(child: ChildProcess, force: boolean) {
  if (!child.pid) return;
  try {
    if (process.platform === 'win32') {
      const systemRoot = process.env.SystemRoot || 'C:\\Windows';
      const killer = spawn(
        path.join(systemRoot, 'System32', 'taskkill.exe'),
        ['/pid', String(child.pid), '/T', ...(force ? ['/F'] : [])],
        { stdio: 'ignore', windowsHide: true },
      );
      killer.on('error', () => child.kill());
    } else process.kill(-child.pid, force ? 'SIGKILL' : 'SIGTERM');
  } catch {
    /* Process already finished. */
  }
}
export class Git {
  private auth = new AsyncLocalStorage<NodeJS.ProcessEnv>();
  private cancellation = new AsyncLocalStorage<AbortSignal>();
  withSignal<T>(signal: AbortSignal, fn: () => Promise<T>) {
    return this.cancellation.run(signal, fn);
  }
  withNetworkEnv<T>(env: NodeJS.ProcessEnv, fn: () => Promise<T>) {
    return this.auth.run(env, fn);
  }
  private active = 0;
  private waiting: { priority: number; start: () => void }[] = [];
  constructor(
    public binary: string,
    private trust: () => boolean,
    private limit = 4,
    private timeout = 120000,
  ) {
    this.limit = Number.isSafeInteger(limit) ? Math.min(12, Math.max(1, limit)) : 4;
    this.timeout = Number.isFinite(timeout) ? Math.min(1800000, Math.max(1000, timeout)) : 120000;
  }
  assertTrusted() {
    if (!this.trust()) throw new Error('WORKSPACE_UNTRUSTED');
  }
  async run(cwd: string, args: string[], options: RunOptions = {}): Promise<RunResult> {
    this.assertTrusted();
    options = { ...options, signal: options.signal ?? this.cancellation.getStore() };
    if (!path.isAbsolute(cwd)) throw new Error('ABSOLUTE_ROOT_REQUIRED');
    await new Promise<void>((resolve) => {
      if (this.active < this.limit) {
        this.active++;
        resolve();
      } else {
        this.waiting.push({ priority: options.priority ?? 1, start: resolve });
        this.waiting.sort((a, b) => b.priority - a.priority);
      }
    });
    try {
      this.assertTrusted();
      if (options.signal?.aborted) throw new Error('CANCELLED');
      const env = { ...process.env };
      for (const key of Object.keys(env))
        if (
          /^(GIT_(?:DIR|COMMON_DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|NAMESPACE|CEILING_DIRECTORIES|CONFIG_PARAMETERS|CONFIG_COUNT|CONFIG_KEY_\d+|CONFIG_VALUE_\d+|PREFIX|SHALLOW_FILE|REPLACE_REF_BASE|GRAFT_FILE|IMPLICIT_WORK_TREE|QUARANTINE_PATH|LITERAL_PATHSPECS|GLOB_PATHSPECS|NOGLOB_PATHSPECS|ICASE_PATHSPECS|EXEC_PATH|EXTERNAL_DIFF|TRACE.*))$/i.test(
            key,
          )
        )
          delete env[key];
      Object.assign(
        env,
        {
          LC_ALL: 'C',
          GIT_TERMINAL_PROMPT: '0',
          GIT_PAGER: 'cat',
          GIT_EDITOR: 'false',
          GIT_SEQUENCE_EDITOR: 'false',
          GIT_MERGE_AUTOEDIT: 'no',
          GIT_NO_LAZY_FETCH: '1',
          GIT_ALLOW_PROTOCOL: options.network ? 'https:http:ssh:git:file' : '',
        },
        options.network ? this.auth.getStore() : undefined,
        options.env,
      );
      return await new Promise<RunResult>((resolve, reject) => {
        const begin = Date.now(),
          out: Buffer[] = [],
          err: Buffer[] = [];
        let size = 0,
          errSize = 0,
          kind: ExitKind = 'exit',
          escalation: NodeJS.Timeout | undefined;
        const literal = [
          'add',
          'rm',
          'restore',
          'diff',
          'log',
          'ls-files',
          'ls-tree',
          'clean',
          'submodule',
        ].includes(args[0]);
        const child = spawn(
          this.binary,
          ['--no-pager', ...(literal ? ['--literal-pathspecs'] : []), ...args],
          {
            cwd,
            env,
            shell: false,
            windowsHide: true,
            detached: process.platform !== 'win32',
            stdio: 'pipe',
          },
        );
        const stop = (why: ExitKind) => {
          if (kind !== 'exit') return;
          kind = why;
          terminate(child, false);
          escalation = setTimeout(() => terminate(child, true), 650);
        };
        const abort = () => stop('cancelled');
        const timeout = setTimeout(() => stop('timeout'), options.timeout ?? this.timeout);
        const cleanup = () => {
          clearTimeout(timeout);
          clearTimeout(escalation);
          options.signal?.removeEventListener('abort', abort);
        };
        options.signal?.addEventListener('abort', abort, { once: true });
        if (options.signal?.aborted) abort();
        let outputError: Error | undefined;
        child.stdout.on('data', (b: Buffer) => {
          if (options.onStdout) {
            if (kind === 'exit') {
              try {
                options.onStdout(b);
              } catch (error) {
                outputError = error instanceof Error ? error : new Error(String(error));
                stop('cancelled');
              }
            }
            return;
          }
          size += b.length;
          if (size > (options.limit ?? 8 * 1024 * 1024)) stop('limit');
          else out.push(b);
        });
        const decoder = new StringDecoder('utf8');
        let line = '';
        const progress = (chunk: string) => {
          if (!options.progress) return;
          const all = (line + chunk).split(/[\r\n]/);
          line = (all.pop() ?? '').slice(-1024);
          for (const part of all) {
            const m =
              /^(?:remote: )?(Enumerating objects|Counting objects|Compressing objects|Receiving objects|Resolving deltas|Writing objects|Updating files):\s*(\d+)(%?)/i.exec(
                part,
              );
            if (m) options.progress(m[1] + ' ' + m[2] + m[3]);
          }
        };
        child.stderr.on('data', (b: Buffer) => {
          progress(decoder.write(b));
          err.push(b);
          errSize += b.length;
          while (err.length > 1 && errSize - err[0].length >= 16384) errSize -= err.shift()!.length;
        });
        child.on('error', (error) => {
          cleanup();
          reject(
            new GitError({
              args,
              kind: 'launch',
              code: null,
              signal: null,
              out: Buffer.alloc(0),
              err: Buffer.from(error.message),
              ms: Date.now() - begin,
            }),
          );
        });
        child.stdin.on('error', (e: NodeJS.ErrnoException) => {
          if (options.input && kind === 'exit') {
            if (e.code === 'EPIPE') kind = 'stdin';
            else stop('stdin');
          }
        });
        child.stdin.end(options.input);
        child.on('close', (code, signal) => {
          cleanup();
          if (outputError) return reject(outputError);
          progress(decoder.end() + '\n');
          resolve({
            args,
            code,
            signal,
            kind: kind === 'exit' && signal ? 'signal' : kind,
            out: Buffer.concat(out),
            err: Buffer.concat(err).subarray(-16384),
            ms: Date.now() - begin,
          });
        });
      });
    } finally {
      const next = this.waiting.shift();
      if (next) next.start();
      else this.active--;
    }
  }
  async bytes(cwd: string, args: string[], opts?: RunOptions) {
    const r = await this.run(cwd, args, opts);
    if (r.code !== 0 || r.kind !== 'exit') throw new GitError(r);
    return r.out;
  }
  async text(cwd: string, args: string[], opts?: RunOptions) {
    return (await this.bytes(cwd, args, opts)).toString().replace(/\r?\n$/, '');
  }
}
export const oidPattern = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
export function token(value: string) {
  if (!value || value.startsWith('-') || /[\x00-\x1f\x7f]/.test(value) || value.length > 2048)
    throw new Error('INVALID_ARGUMENT');
  return value;
}
export function endpoint(value: string) {
  token(value);
  if (
    /^[A-Za-z][\w+-]*::/.test(value) ||
    (/^[a-z][\w+.-]*:\/\//i.test(value) && !/^(?:https?|ssh|git|file):\/\//i.test(value))
  )
    throw new Error('UNSUPPORTED_TRANSPORT');
  if (/^https?:\/\/[^/]*@|:\/\/[^/@]*:[^/@]*@|[?#]/i.test(value)) throw new Error('USE_CREDENTIAL_HELPER');
  return value;
}
export function pathInput(paths: Buffer[]) {
  return Buffer.concat(paths.flatMap((p) => [p, Buffer.from([0])]));
}
export async function resolveCommit(g: Git, root: string, ref: string) {
  const id = await g.text(root, ['rev-parse', '--verify', '--end-of-options', token(ref) + '^{commit}']);
  if (!oidPattern.test(id)) throw new Error('INVALID_OID');
  return id;
}
