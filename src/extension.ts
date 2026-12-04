import * as v from 'vscode';
import * as path from 'node:path';
import * as os from 'node:os';
import { randomUUID, randomBytes } from 'node:crypto';
import { Git, resolveBinary, lossless, redact, display, resolveCommit } from './git';
import { identify, discover, snapshot, selected, type Repo, type Snapshot } from './repository';
import { Journal } from './journal';
import { Recovery } from './recovery';
import { Engine, createRepo } from './engine';
import { prepare, type Plan } from './planner';
import { actions, groups, type Action } from './actions';
import { History } from './history';
import { commitDetail, introducedCommits, historicalFile, compareTrees, fileVersions } from './commit-detail';
import { PullRequests } from './pull-request';
import { WorkspaceTasks } from './task-picker';
import { registerUpdates } from './updater';
import { iconCatalog, loadFileTheme, installedIconRoots } from './icon-theme';
import { branchOptions, deletionNeedsBackup } from './branches';
import { RepositoryDetails } from './repo-info';
import { messageForIndex } from './commit-message';
import { suggestWithModel } from './message-model';
import { deletionSide, rangeIds, type ChangeGroup } from './change-groups';
import { parameters, pick, many, input, destination, Dismissed } from './dialogs';
import { parseRequest, type Request } from './protocol';
import { Documents, inspect } from './inspector';
import { preferences, repositoryList, updateRepositoryList, type Preference } from './storage';
import { translator } from './strings';
import { type TodoRow, editorSession } from './editor';
import { diagnose } from './diagnostics';
const config = () => v.workspace.getConfiguration('gitOrchestrator');
const folderPaths = () =>
  v.workspace.workspaceFolders
    ?.filter((f) => ['file', 'vscode-remote'].includes(f.uri.scheme))
    .map((f) => f.uri.fsPath) ?? [];
const local = (ctx: v.ExtensionContext) => ctx.storageUri?.fsPath ?? ctx.globalStorageUri.fsPath;
type Pref = Preference;
type CommandTarget = { repo?: { id: string } };
const viewId = 'gitOrchestrator.repositories';
class Workbench implements v.WebviewViewProvider, v.Disposable {
  readonly repos = new Map<string, Repo>();
  readonly states = new Map<string, Snapshot>();
  private errors = new Map<string, string>();
  private inFlight = new Map<string, Promise<Snapshot>>();
  private epoch = 0;
  private selectedId = '';
  private view?: v.WebviewView;
  private iconLoad = 0;
  private iconCatalog?: ReturnType<typeof iconCatalog>;
  private iconRevision = 0;
  private icons?: Awaited<ReturnType<typeof loadFileTheme>>;
  private reads = new Map<string, AbortController>();
  private githubToken = async (signIn: boolean) => {
    const session = await v.authentication.getSession(
      'github',
      ['repo'],
      signIn ? { createIfNone: true } : { silent: true },
    );
    return session?.accessToken;
  };
  private readonly details = new RepositoryDetails(this.githubToken);
  private readonly pulls = new PullRequests(() => this.githubToken(false));
  private readonly tasks: WorkspaceTasks;
  private readonly session = randomUUID();
  private revision = 0;
  private discovery = 0;
  private edit?: { id: string; done: (answer: Request | undefined) => void; payload: object };
  private requests = new Set<string>();
  private calls: number[] = [];
  private init?: Promise<void>;
  private bootEntries = new Set<string>();
  private autoFetch?: NodeJS.Timeout;
  private backgroundBusy = false;
  private fetchPaused = new Set<string>();
  private timers = new Map<string, NodeJS.Timeout>();
  private prefs: Record<string, Pref>;
  private list: ReturnType<typeof repositoryList>;
  private listWrite = Promise.resolve();
  private docs: Documents;
  private git!: Git;
  private engine!: Engine;
  private history!: History;
  private journal: Journal;
  private version = '';
  private disposables: v.Disposable[] = [];
  private watchers = new Map<string, v.Disposable>();
  private builtinRoots = new Set<string>();
  private host = (v.env.remoteName ?? 'local') + '@' + os.hostname();
  constructor(private ctx: v.ExtensionContext) {
    this.tasks = new WorkspaceTasks(ctx.workspaceState, this.states, this.t);
    this.list = repositoryList(ctx.workspaceState);
    this.prefs = ctx.workspaceState.get('prefs.v1', {});
    this.journal = new Journal(local(ctx), () => {
      this.sendState();
    });
    this.docs = new Documents(ctx);
  }
  get language() {
    const setting = config().get<string>('language', 'auto');
    return setting === 'auto' ? v.env.language : setting;
  }
  t = (key: string) => translator(this.language)(key);
  private trust() {
    if (!v.workspace.isTrusted) throw new Error('WORKSPACE_UNTRUSTED');
  }
  private guardUrl(uri: v.Uri) {
    if (!['file', 'vscode-remote'].includes(uri.scheme)) throw new Error('WORKSPACE_HOST_REQUIRED');
  }
  private async initialize() {
    this.trust();
    this.prefs = await preferences(this.ctx.workspaceState, local(this.ctx));
    this.selectedId = this.ctx.workspaceState.get('selected.v1', '');
    this.git = new Git(
      await resolveBinary(config().inspect<string>('gitPath')?.globalValue ?? '', [
        ...folderPaths(),
        ...this.list.manual,
      ]),
      () => v.workspace.isTrusted,
      config().get('processLimit', 4),
      config().get('timeout', 120) * 1000,
    );
    this.version = await this.git.text(os.tmpdir(), ['--version']);
    const version = /git version (\d+)\.(\d+)/.exec(this.version);
    if (!version || Number(version[1]) * 100 + Number(version[2]) < 243) throw new Error('GIT_2_43_REQUIRED');
    await this.journal.load();
    this.bootEntries = new Set(this.journal.entries.filter((e) => !e.finished).map((e) => e.repo));
    this.history = new History(this.git);
    this.engine = new Engine(
      this.git,
      this.journal,
      new Recovery(path.join(local(this.ctx), 'recovery'), this.git),
      this.ctx.asAbsolutePath('dist/editor-helper.cjs'),
      {
        todo: async (rows, signal) => {
          const msg = await this.editDialog({ rows }, signal);
          return msg?.rows?.map((r) => ({ ...rows.find((o) => o.oid === r.oid)!, ...r }));
        },
        message: async (text, signal) => (await this.editDialog({ text }, signal))?.text,
        credential: (prompt) =>
          Promise.resolve(
            v.window.showInputBox({
              title: this.t('auth'),
              prompt: redact(display(prompt)).slice(0, 300),
              password: !/username/i.test(prompt),
              ignoreFocusOut: true,
            }),
          ),
      },
    );
    await this.discoverAll();
    this.configureFetch();
    void this.builtin().catch(() => {});
  }
  async ready() {
    this.trust();
    await (this.init ??= this.initialize().catch((e) => {
      this.init = undefined;
      throw e;
    }));
  }
  private configureFetch() {
    clearInterval(this.autoFetch);
    this.fetchPaused.clear();
    const minutes = config().get('autoFetchMinutes', 0),
      remote = config().get('autoFetchRemote', '');
    if (minutes < 1 || !remote || !this.engine) return;
    this.autoFetch = setInterval(() => void this.background(remote), Math.max(1, minutes) * 60000);
  }
  private async background(remote: string) {
    if (this.backgroundBusy || !v.workspace.isTrusted) return;
    this.backgroundBusy = true;
    try {
      for (const r of this.repos.values()) {
        if (this.fetchPaused.has(r.id) || this.journal.entries.some((e) => e.repo === r.id && !e.finished))
          continue;
        try {
          const s = await this.refresh(r);
          const plan = await prepare(this.git, this.engine.recovery, s, 'fetch', {
            remote,
            tags: false,
            prune: false,
          });
          plan.background = true;
          this.engine.register(plan);
          const e = await this.engine.execute(plan.id, plan.token);
          if (!e.verified) this.fetchPaused.add(r.id);
          await this.refresh(r);
        } catch {
          this.fetchPaused.add(r.id);
        }
      }
    } finally {
      this.backgroundBusy = false;
    }
  }
  private async builtin() {
    type BuiltinRepo = { rootUri: v.Uri; state: { onDidChange: v.Event<void> } };
    type Api = {
      repositories: BuiltinRepo[];
      onDidOpenRepository: v.Event<BuiltinRepo>;
      onDidCloseRepository: v.Event<BuiltinRepo>;
    };
    const git = v.extensions.getExtension<{ getAPI: (n: number) => Api }>('vscode.git');
    if (!git) return;
    const api = (await git.activate()).getAPI(1);
    const attached = new Map<string, v.Disposable>();
    const attach = (r: BuiltinRepo) => {
      if (!v.workspace.isTrusted || !['file', 'vscode-remote'].includes(r.rootUri.scheme)) return;
      const root = r.rootUri.fsPath;
      this.builtinRoots.add(root);
      if (!attached.has(root)) {
        const d = r.state.onDidChange(() => this.schedule(root));
        attached.set(root, d);
        this.disposables.push(d);
      }
      if (![...this.repos.values()].some((r) => r.root === root)) void this.addRoot(root).catch(() => {});
    };
    for (const repo of api.repositories) attach(repo);
    this.disposables.push(
      api.onDidOpenRepository(attach),
      api.onDidCloseRepository((r) => {
        attached.get(r.rootUri.fsPath)?.dispose();
        attached.delete(r.rootUri.fsPath);
        this.builtinRoots.delete(r.rootUri.fsPath);
        void this.discoverAll().catch(() => {});
      }),
    );
  }
  private async discoverAll() {
    const run = ++this.discovery;
    this.trust();
    const found = await discover(
      this.git,
      this.host,
      [...this.list.manual, ...folderPaths(), ...this.builtinRoots],
      config().get('discoveryDepth', 3),
      config().get('exclude', ['node_modules', 'dist', 'target', 'vendor', 'build', '.venv']),
    );
    if (run !== this.discovery) return;
    const hidden = new Set(this.list.hidden);
    const repos = found.filter((r) => !hidden.has(r.id));
    const ids = new Set(repos.map((r) => r.id));
    for (const id of this.repos.keys()) if (!ids.has(id)) this.unregister(id);
    for (const repo of repos) this.register(repo);
    await Promise.all(repos.map((r) => this.refresh(r).catch(() => {})));
    await this.selectTaskMember();
    this.sendState();
  }
  private unregister(id: string) {
    this.repos.delete(id);
    this.states.delete(id);
    this.errors.delete(id);
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
    this.watchers.get(id)?.dispose();
    this.watchers.delete(id);
  }
  private setListed(repo: Repo, include: boolean) {
    const write = this.listWrite.then(async () => {
      const next = updateRepositoryList(this.list, repo, include);
      await this.ctx.workspaceState.update('repositoryList.v1', next);
      if (include) await this.tasks.revealRepository(repo.id);
      this.list = next;
      ++this.discovery;
      if (include) {
        const selection = this.selectRepo(repo.id);
        this.register(repo);
        await selection;
      } else this.unregister(repo.id);
    });
    this.listWrite = write.catch(() => {});
    return write;
  }
  private async removeRepo(repo: Repo) {
    await this.setListed(repo, false);
    await this.selectTaskMember();
    this.sendState();
    await this.discoverAll();
  }
  private async selectTaskMember() {
    const task = this.tasks.summary(this.list.hidden).active;
    const ids = task
      ? task.members.map((member) => member.target).filter((id) => this.repos.has(id))
      : [...this.repos.keys()];
    if (ids.includes(this.selectedId) || (!ids.length && !this.selectedId)) return;
    await this.selectRepo(ids[0] ?? '');
  }
  private register(repo: Repo) {
    this.repos.set(repo.id, repo);
    if (!this.selectedId) this.selectedId = repo.id;
    if (this.watchers.has(repo.id)) return;
    const track = (base: string, pattern: string) => {
      const w = v.workspace.createFileSystemWatcher(new v.RelativePattern(v.Uri.file(base), pattern));
      const on = (uri: v.Uri) => {
        if (!/[\\/](objects|node_modules)[\\/]|[\\/]\.git[\\/]index\.lock$/.test(uri.fsPath))
          this.schedule(repo.root);
      };
      return v.Disposable.from(w, w.onDidChange(on), w.onDidCreate(on), w.onDidDelete(on));
    };
    this.watchers.set(
      repo.id,
      v.Disposable.from(
        track(repo.root, '**/*'),
        track(repo.gitDir, '{HEAD,index,MERGE_HEAD,CHERRY_PICK_HEAD,REVERT_HEAD,rebase-merge/*}'),
        track(repo.commonDir, '{packed-refs,refs/**,config,shallow}'),
      ),
    );
  }
  private async addRoot(root: string, persist = false) {
    const repo = await identify(this.git, this.host, root);
    if (persist) {
      await this.setListed(repo, true);
      await this.open();
      await this.discoverAll();
    } else if (!this.list.hidden.includes(repo.id)) {
      this.register(repo);
      await this.refresh(repo);
    }
  }
  private schedule(root: string) {
    const repo = [...this.repos.values()].find((r) => r.root === root);
    if (!repo) return;
    clearTimeout(this.timers.get(repo.id));
    this.timers.set(
      repo.id,
      setTimeout(() => {
        this.timers.delete(repo.id);
        void this.refresh(repo).catch(() => {});
      }, 250),
    );
  }
  async refresh(repo: Repo): Promise<Snapshot> {
    const pending = this.inFlight.get(repo.id);
    if (pending) return pending;
    const promise = (async () => {
      try {
        const s = await snapshot(this.git, repo, ++this.epoch, this.tasks.refsFor(repo.id));
        const old = this.states.get(repo.id);
        if (old?.id === s.id) s.generation = old.generation;
        if (this.repos.has(repo.id)) {
          this.states.set(repo.id, s);
          this.errors.delete(repo.id);
        }
        if (this.bootEntries.delete(repo.id)) await this.journal.reconcile(repo.id, s.head, s.operation);
        return s;
      } catch (e) {
        if (this.repos.has(repo.id)) this.errors.set(repo.id, diagnose(e).code);
        throw e;
      } finally {
        this.inFlight.delete(repo.id);
        this.sendState();
      }
    })();
    this.inFlight.set(repo.id, promise);
    return promise;
  }
  private pref(repo: Repo, data: Pref) {
    this.prefs[repo.id] = { ...this.prefs[repo.id], ...data };
    return this.ctx.workspaceState.update('prefs.v1', this.prefs);
  }
  private summaries() {
    return [...this.repos.values()].map((r) => {
      const s = this.states.get(r.id),
        p = this.prefs[r.id] ?? {},
        last = this.journal.entries.filter((e) => e.repo === r.id).at(-1);
      return {
        id: r.id,
        name: path.basename(r.root),
        path: r.root,
        host: r.host,
        kind: r.kind,
        shallow: s?.repo.shallow ?? r.shallow,
        partial: r.partial,
        branch: s?.branch,
        head: s?.head,
        count: s?.files.length ?? 0,
        counts: ['staged', 'unstaged', 'untracked', 'conflict'].map(
          (k) => s?.files.filter((f) => f[k as 'staged']).length ?? 0,
        ),
        upstream: s?.upstream,
        ahead: s?.ahead,
        push: s?.push,
        behind: s?.behind,
        at: s?.at,
        fetchAt: s?.fetchAt,
        op: s?.operation,
        pin: p.pin,
        group: p.group,
        last: last?.outcome ?? last?.phase,
        error: this.errors.get(r.id),
      };
    });
  }
  private files(s: Snapshot | undefined, offset = 0) {
    const icon = s && this.icons?.resolver(s.repo.root);
    const recreated = new Set(s?.files.filter((f) => f.untracked).map((f) => f.id));
    return (
      s?.files
        .slice(offset, offset + 250)
        .map(({ id, label, xy, sub, staged, unstaged, untracked, conflict }) => ({
          id,
          label,
          xy,
          canRestore: deletionSide({ xy, sub, conflict, untracked }) ? !recreated.has(id) : undefined,
          icon: icon?.(label),
          sub,
          staged,
          unstaged,
          untracked,
          conflict,
        })) ?? []
    );
  }
  private sendState(requestId?: string) {
    if (!this.view) return;
    const s = this.states.get(this.selectedId);
    void this.view.webview.postMessage({
      type: 'state',
      session: this.session,
      requestId,
      revision: ++this.revision,
      language: this.language,
      trusted: v.workspace.isTrusted,
      repo: this.selectedId,
      snapshot: s?.id ?? '',
      historyId: s?.historyId ?? '',
      generation: s?.generation ?? 0,
      repos: this.summaries(),
      tasks: this.tasks.summary(this.list.hidden),
      files: this.files(s),
      iconRevision: this.iconRevision,
      iconFonts: this.icons?.fonts ?? [],
      total: s?.files.length ?? 0,
      fileTotals: {
        staged: s?.files.filter((f) => f.staged && !f.conflict).length ?? 0,
        working: s?.files.filter((f) => !f.conflict && (f.unstaged || f.untracked)).length ?? 0,
        conflict: s?.files.filter((f) => f.conflict).length ?? 0,
      },
      draft: this.prefs[this.selectedId]?.draft ?? '',
      jobs: this.journal.entries.slice(-80).reverse(),
      edit: this.edit?.payload,
    });
  }
  private selectRepo(id: string) {
    if (this.selectedId === id) return;
    this.stopReads();
    this.selectedId = id;
    return this.ctx.workspaceState.update('selected.v1', id);
  }
  async open(repo?: Repo) {
    if (repo && this.repos.has(repo.id)) await this.selectRepo(repo.id);
    await v.commands.executeCommand(viewId + '.focus');
    this.sendState();
  }
  private stopReads() {
    for (const read of this.reads.values()) read.abort();
    this.reads.clear();
  }
  private async refreshIcons() {
    const view = this.view;
    if (!view) return;
    const revision = ++this.iconLoad;
    const catalog = await (this.iconCatalog ??= iconCatalog(this.ctx));
    const theme = await loadFileTheme(view.webview, revision, catalog).catch(() => undefined);
    if (this.view !== view || this.iconLoad !== revision) return;
    this.icons = theme;
    this.iconRevision = revision;
    const allowed = view.webview.options.localResourceRoots ?? [];
    const missing = (theme?.roots ?? []).filter(
      (root) => !allowed.some((uri) => uri.toString() === root.toString()),
    );
    if (missing.length)
      view.webview.options = { enableScripts: true, localResourceRoots: [...allowed, ...missing] };
    this.sendState();
  }
  async resolveWebviewView(view: v.WebviewView) {
    this.view = view;
    const dir = v.Uri.joinPath(this.ctx.extensionUri, 'dist');
    const web = view.webview;
    const catalog = await (this.iconCatalog ??= iconCatalog(this.ctx));
    web.options = { enableScripts: true, localResourceRoots: [dir, ...installedIconRoots(catalog)] };
    const nonce = randomBytes(18).toString('base64');
    const resource = (name: string) => web.asWebviewUri(v.Uri.joinPath(dir, name)).toString();
    web.html =
      '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src ' +
      web.cspSource +
      '; img-src ' +
      web.cspSource +
      '; font-src ' +
      web.cspSource +
      "; script-src 'nonce-" +
      nonce +
      '\';"><link rel="stylesheet" href="' +
      resource('webview.css') +
      '"><title>Git Orchestrator</title></head><body><div id="root"></div><script nonce="' +
      nonce +
      '" src="' +
      resource('webview.js') +
      '"></script></body></html>';
    void this.refreshIcons();
    view.onDidChangeVisibility(() => {
      if (view.visible) this.sendState();
    });
    view.onDidDispose(() => {
      if (this.view !== view) return;
      this.edit?.done(undefined);
      this.edit = undefined;
      this.view = undefined;
      this.stopReads();
      this.requests.clear();
    });
    web.onDidReceiveMessage(
      (x) =>
        void this.handle(x)
          .catch((e) => this.failure(e, x?.id, x?.repo))
          .finally(() => {
            if (x?.type === 'act') void web.postMessage({ type: 'done', requestId: x.id });
          }),
    );
    this.sendState();
  }
  private async editDialog(
    data: { text?: string; rows?: TodoRow[] },
    signal?: AbortSignal,
  ): Promise<Request | undefined> {
    if (this.edit) throw new Error('EDITOR_BUSY');
    await this.open();
    const id = randomUUID(),
      payload = { id, ...data };
    return new Promise((resolve) => {
      const stop = () => {
        if (this.edit?.id === id) this.edit.done(undefined);
      };
      this.edit = {
        id,
        payload,
        done: (value) => {
          signal?.removeEventListener('abort', stop);
          this.edit = undefined;
          this.sendState();
          resolve(value);
        },
      };
      signal?.addEventListener('abort', stop, { once: true });
      if (signal?.aborted) stop();
      else this.sendState();
    });
  }
  private async handle(raw: unknown) {
    const m = parseRequest(raw);
    this.calls = this.calls.filter((t) => t > Date.now() - 1000);
    if (this.calls.length >= 60) throw new Error('REQUEST_RATE');
    this.calls.push(Date.now());
    if (this.requests.has(m.id)) return;
    this.requests.add(m.id);
    if (this.requests.size > 512) this.requests.delete(this.requests.values().next().value!);
    if (m.type === 'ping') {
      await this.view?.webview.postMessage({
        type: 'pong',
        requestId: m.id,
        repo: this.selectedId,
        generation: this.states.get(this.selectedId)?.generation ?? 0,
      });
      return;
    }
    if (m.type === 'ready') {
      this.sendState(m.id);
      if (v.workspace.isTrusted) await this.ready();
      this.sendState(m.id);
      return;
    }
    this.trust();
    await this.ready();
    if (m.type === 'editor') {
      if (this.edit?.id === m.editId) this.edit?.done(m);
      return;
    }
    if (m.type === 'select') {
      if (!this.repos.has(m.repo!)) throw new Error('WRONG_TARGET');
      const changed = this.selectedId !== m.repo;
      void this.selectRepo(m.repo!);
      this.sendState(m.id);
      if (changed) void this.refresh(this.repos.get(m.repo!)!).catch(() => {});
      return;
    }
    if (m.type === 'draft' || m.type === 'view') {
      const target = this.repos.get(m.repo!);
      if (!target) throw new Error('WRONG_TARGET');
      await this.pref(target, m.type === 'draft' ? { draft: m.text } : { tab: m.text });
      return;
    }
    if (m.type === 'act' && m.action === 'refresh') {
      await this.command('refresh');
      return;
    }
    const repo = this.repos.get(m.repo!),
      s = this.states.get(m.repo!);
    const stale =
      m.type === 'activity'
        ? s?.historyId !== m.historyId
        : (s?.id ?? '') !== m.snapshot || (s?.generation ?? 0) !== m.generation;
    if (
      [
        'files',
        'history',
        'activity',
        'commitDetail',
        'combined',
        'merged',
        'branches',
        'repoInfo',
        'pullRequest',
        'comparePair',
        'generateMessage',
      ].includes(m.type) &&
      (m.repo !== this.selectedId || stale)
    ) {
      this.sendState(m.id);
      return;
    }
    if (m.repo !== this.selectedId) throw new Error('WRONG_TARGET');
    if (m.type === 'refreshGraph' && repo) {
      // A watcher may already be reading a snapshot that predates this click.
      await this.inFlight.get(repo.id)?.catch(() => {});
      await this.refresh(repo);
      if (repo.id !== this.selectedId) return;
      this.history.clear(repo.repositoryId);
      await this.view?.webview.postMessage({ type: 'graphRefreshed', repo: repo.id, requestId: m.id });
      return;
    }
    if (m.type === 'act' && m.action === 'removeRepo' && repo) {
      await this.removeRepo(repo);
      return;
    }
    if (m.type === 'cancel') {
      if (repo && this.journal.entries.some((j) => j.repo === repo.id && j.id === m.job && !j.finished))
        this.engine.cancel(m.job!);
      return;
    }
    if (stale) throw new Error('STALE_PLAN');
    if (m.type === 'act' && ['saveTask', 'chooseTask', 'editTask', 'removeTask'].includes(m.action!)) {
      await this.tasks.manage(m.action!);
      for (const member of this.tasks.summary().active?.members ?? []) {
        const r = this.repos.get(member.repo);
        if (r) {
          await this.inFlight.get(r.id)?.catch(() => {});
          await this.refresh(r).catch(() => {});
        }
      }
      await this.selectTaskMember();
      this.sendState();
      return;
    }
    if (
      m.type === 'act' &&
      ['add', 'init', 'clone', 'export', 'clear', 'batchFetch', 'batchPush'].includes(m.action!)
    ) {
      await this.command(m.action!);
      return;
    }
    if (!repo || !s) throw new Error('WRONG_TARGET');
    const reply = (type: string, value: object) =>
      this.view?.webview.postMessage({
        type,
        requestId: m.id,
        repo: repo.id,
        snapshot: s.id,
        generation: s.generation,
        ...(m.type === 'activity' && { historyId: s.historyId }),
        ...value,
      });
    if (m.type === 'branches') {
      await reply('branches', { branches: branchOptions(s) });
      return;
    }
    if (m.type === 'files') {
      await reply('files', {
        files: this.files(s, m.offset),
        offset: m.offset,
        iconRevision: this.iconRevision,
      });
      return;
    }
    if (
      m.type === 'history' ||
      m.type === 'activity' ||
      m.type === 'commitDetail' ||
      m.type === 'combined' ||
      m.type === 'merged' ||
      m.type === 'repoInfo' ||
      m.type === 'pullRequest' ||
      m.type === 'comparePair' ||
      m.type === 'generateMessage'
    ) {
      const channel = m.type;
      this.reads.get(channel)?.abort();
      const ctrl = new AbortController();
      this.reads.set(channel, ctrl);
      try {
        let result: object;
        if (channel === 'activity' || channel === 'history') {
          const range = await this.history.range(s, m.scope ?? 'branch', m.ref);
          result =
            channel === 'activity'
              ? { activity: await this.history.activity(s, ctrl.signal, range) }
              : {
                  rows: await this.history.page(s, { ...m.query, offset: m.offset }, ctrl.signal, range),
                  offset: m.offset,
                };
        } else if (channel === 'pullRequest')
          result = { pull: await this.pulls.read(this.git, s, m.refresh === true, ctrl.signal) };
        else if (channel === 'comparePair')
          result = { comparison: await compareTrees(this.git, s, m.parent!, m.ref!, ctrl.signal) };
        else if (channel === 'repoInfo')
          result = { info: await this.details.read(this.git, s, m.signIn === true, ctrl.signal) };
        else if (channel === 'generateMessage') {
          result = await messageForIndex(this.git, s, this.language, ctrl.signal, suggestWithModel);
        } else
          result =
            channel === 'combined'
              ? {
                  text: await this.git.text(
                    repo.root,
                    [
                      'show',
                      '--cc',
                      '--format=',
                      '--no-color',
                      '--no-notes',
                      '--no-show-signature',
                      '--no-ext-diff',
                      '--no-textconv',
                      '--patch',
                      m.ref!,
                      '--',
                    ],
                    { signal: ctrl.signal, limit: 4 * 1024 * 1024 },
                  ),
                }
              : channel === 'merged'
                ? {
                    rows: await introducedCommits(this.git, s, m.ref!, m.offset ?? 0, ctrl.signal),
                    offset: m.offset,
                  }
                : { detail: await commitDetail(this.git, s, m.ref!, m.parent, ctrl.signal) };
        if (!ctrl.signal.aborted) await reply(channel, result);
      } catch (e) {
        if (!ctrl.signal.aborted) await reply('readError', { message: this.errorText(e) });
      } finally {
        if (this.reads.get(channel) === ctrl) this.reads.delete(channel);
      }
      return;
    }
    await this.act(repo, s, m.action!, m);
  }
  private errorText(e: unknown) {
    const code = diagnose(e).code;
    const key = 'diag_' + code;
    const msg = this.t(key);
    return (
      code +
      ' · ' +
      (msg === key ? this.t('diag_GENERIC') : msg) +
      (code === 'ERROR' && e instanceof Error ? ' · ' + redact(display(e.message)).slice(0, 250) : '')
    );
  }
  failure(e: unknown, requestId?: string, repo?: string) {
    if (e instanceof Dismissed) return;
    const msg = this.errorText(e);
    void v.window.showErrorMessage(msg);
    void this.view?.webview.postMessage({ type: 'error', message: msg, requestId, repo });
  }
  private async managed(
    s: Snapshot,
    a: Action,
    m: Partial<Request> = {},
    group?: string,
    prepareOnly = false,
  ) {
    const p = await parameters(
      this.git,
      this.engine.recovery,
      s,
      a,
      this.t,
      m.text ?? this.prefs[s.repo.id]?.draft ?? '',
      m.ranges ? rangeIds(s.files, m.side as ChangeGroup, m.ranges) : m.selection,
      m.ref,
      m.text !== undefined,
      m.quick,
    );
    const unmerged = a === 'branchDelete' && !!m.ref && (await deletionNeedsBackup(this.git, s, p.name!));
    if (unmerged) a = 'branchForceDelete';
    const build = () => prepare(this.git, this.engine.recovery, s, a, p);
    let plan: Plan;
    if (
      [
        'fetch',
        'pull',
        'push',
        'lease',
        'pushTag',
        'deleteRemoteTag',
        'deleteRemoteBranch',
        'commitPush',
      ].includes(a)
    ) {
      const credential = await editorSession(s.repo, this.ctx.asAbsolutePath('dist/editor-helper.cjs'), {
        message: async () => undefined,
        todo: async () => undefined,
        credential: (prompt) =>
          Promise.resolve(
            v.window.showInputBox({
              title: this.t('auth'),
              password: !/username/i.test(prompt),
              prompt: redact(display(prompt)),
              ignoreFocusOut: true,
            }),
          ),
      });
      try {
        plan = await this.git.withNetworkEnv(credential.env, build);
      } finally {
        credential.close();
      }
    } else plan = await build();
    if (['branchDelete', 'branchForceDelete', 'deleteRemoteBranch'].includes(a)) {
      const remote = a === 'deleteRemoteBranch';
      const title = this.t(remote ? 'deleteRemotePrompt' : 'deleteLocalPrompt').replace('{branch}', () =>
        remote ? p.remote + '/' + p.target : p.name!,
      );
      const detail = [
        path.basename(s.repo.root),
        a === 'branchForceDelete'
          ? this.t(unmerged ? 'deleteUnmergedDetail' : 'deleteBackupDetail')
          : this.t(remote ? 'deleteRemoteDetail' : 'deleteLocalDetail'),
      ].join('\n');
      const confirm = this.t(a === 'branchForceDelete' ? 'backupAndDelete' : 'deleteBranchButton');
      if ((await v.window.showWarningMessage(title, { modal: true, detail }, confirm)) !== confirm)
        throw new Dismissed();
    }
    const touched = new Set(plan.params.ids);
    const selectedPaths = new Set(
      s.files.filter((f) => touched.has(f.id)).map((f) => path.resolve(s.repo.root, f.raw.toString())),
    );
    const editorCheck = async () => {
      const changesWorktree =
        /^(branchSwitch|merge|rebase|interactive|cherryPick|revert|continue|skip|abort|reset|restoreBackup|stash|pull|worktreeRemove|worktreeMove|submodule)/.test(
          a,
        );
      for (const doc of v.workspace.textDocuments.filter((d) => d.isDirty)) {
        const target = doc.uri.fsPath;
        if (
          (changesWorktree &&
            (target.startsWith(s.repo.root + path.sep) ||
              (p.source && path.isAbsolute(p.source) && target.startsWith(p.source + path.sep)))) ||
          selectedPaths.has(target)
        )
          throw new Error('SAVE_EDITOR_FIRST');
      }
    };
    await editorCheck();
    plan.checks.push(editorCheck);
    this.engine.register(plan);
    if (prepareOnly) return plan;
    const e = await this.engine.execute(plan.id, plan.token, group);
    if (
      ['commit', 'commitPush', 'amend'].includes(a) &&
      e.steps.some((step) => step.command === 'commit' && step.kind === 'exit' && step.exit === 0) &&
      this.prefs[s.repo.id]?.draft === p.message
    ) {
      await this.pref(s.repo, { draft: '' });
      await this.view?.webview.postMessage({ type: 'draftCleared', repo: s.repo.id, previous: p.message });
    }
    await this.inFlight.get(s.repo.id)?.catch(() => {});
    await this.refresh(s.repo);
    if (a === 'fetch' && e.verified) this.fetchPaused.delete(s.repo.id);
    if (e.outcome !== 'succeeded' || e.note)
      void v.window.showWarningMessage(
        this.t(a) + ' · ' + this.t(e.outcome ?? 'unknown') + (e.note ? ' · ' + this.t(e.note) : ''),
      );
    return plan;
  }
  private async act(r: Repo, s: Snapshot, a: string, m: Partial<Request> = {}) {
    if (a === 'action') {
      const group = await pick(
        this.t('action'),
        Object.keys(groups).map((k) => ({ label: this.t(k), k })),
      );
      a = (
        await pick(
          this.t(group.k),
          groups[group.k as keyof typeof groups].map((k) => ({ label: this.t(k), k })),
        )
      ).k;
    }
    if (actions.includes(a as Action)) {
      await this.managed(s, a as Action, m);
      return;
    }
    if (a === 'retry') {
      const last = this.journal.entries.find((e) => e.id === m.job && e.repo === r.id);
      if (!last || !['push', 'commitPush', 'fetch', 'lease', 'pushTag'].includes(last.action))
        throw new Error('INVALID_ACTION');
      await this.managed(s, last.action === 'commitPush' ? 'push' : (last.action as Action));
      return;
    }
    if (a === 'pin' || a === 'group') {
      await this.pref(
        r,
        a === 'pin'
          ? { pin: !this.prefs[r.id]?.pin }
          : { group: await input(this.t('group'), this.prefs[r.id]?.group ?? '', true) },
      );
      this.sendState();
      return;
    }
    if (a === 'terminal') {
      v.window.createTerminal({ name: 'Git · ' + path.basename(r.root), cwd: v.Uri.file(r.root) }).show();
      return;
    }
    if (a === 'timeline') {
      const parts = await Promise.all(
        [...this.states.values()].map(async (state) => {
          const rows = await this.history.page(state);
          return rows.slice(0, 12).map((c) => ({
            time: c.time,
            line: c.time + ' · ' + state.repo.root + ' · ' + c.oid.slice(0, 12) + ' ' + c.subject,
          }));
        }),
      );
      await this.docs.show(
        this.t('timeline') + '.txt',
        parts
          .flat()
          .sort((a, b) => Date.parse(b.time) - Date.parse(a.time))
          .slice(0, 500)
          .map((c) => c.line)
          .join('\n') || this.t('noItems'),
      );
      return;
    }
    if (a === 'detail' || a === 'allRefs') {
      const ref =
        a === 'allRefs'
          ? (
              await pick(
                this.t('refs'),
                s.refs.map((f) => ({ label: f.name, description: f.type, detail: f.oid })),
              )
            ).label
          : (m.ref ?? 'HEAD');
      const oid = await resolveCommit(this.git, r.root, ref);
      await this.view?.webview.postMessage({ type: 'inspectCommit', repo: r.id, snapshot: s.id, oid });
      return;
    }
    if (a === 'copyOid') {
      await v.env.clipboard.writeText(await resolveCommit(this.git, r.root, m.ref!));
      return;
    }
    if (a === 'historyDiff' || a === 'pairDiff') {
      const { file, versions, parent } =
        a === 'pairDiff'
          ? await fileVersions(this.git, s, m.ref!, m.parent!, m.selection![0])
          : await historicalFile(this.git, s, m.ref!, m.parent, m.selection![0]);
      await this.docs.diff(
        versions,
        file.label,
        (parent?.slice(0, 9) ?? '∅') + ' → ' + m.ref!.slice(0, 9),
        this.t('binary'),
      );
      return;
    }
    if (a === 'fileHistory') {
      const [f] = selected(s, m.selection ?? []);
      await this.view?.webview.postMessage({
        type: 'fileHistory',
        repo: r.id,
        snapshot: s.id,
        path: lossless(f.raw),
      });
      return;
    }
    await v.window.withProgress(
      { location: v.ProgressLocation.Notification, title: this.t(a), cancellable: true },
      async (_progress, cancel) => {
        const controller = new AbortController(),
          listener = cancel.onCancellationRequested(() => controller.abort());
        try {
          await this.git.withSignal(controller.signal, () =>
            inspect(this.git, s, this.docs, a, this.t, {
              version: this.version,
              ids: m.selection,
              side: m.side,
              ref: m.ref,
            }),
          );
        } finally {
          listener.dispose();
        }
      },
    );
  }
  private async target(n?: CommandTarget) {
    if (n?.repo && this.repos.has(n.repo.id)) return this.repos.get(n.repo.id)!;
    const repos = [...this.repos.values()];
    if (!repos.length) throw new Error('NO_REPOSITORY');
    if (repos.length === 1) return repos[0];
    return (
      await pick(
        this.t('selectRepo'),
        repos.map((repo) => ({ label: path.basename(repo.root), description: repo.root, repo })),
      )
    ).repo;
  }
  async command(a: string, node?: CommandTarget) {
    if (a === 'open') {
      if (v.workspace.isTrusted) await this.ready();
      await this.open(node?.repo ? this.repos.get(node.repo.id) : undefined);
      return;
    }
    await this.ready();
    if (a === 'refresh') {
      this.history.clear();
      await this.discoverAll();
      return;
    }
    if (a === 'removeRepo') {
      await this.removeRepo(await this.target(node));
      return;
    }
    if (a === 'add') {
      const [uri] =
        (await v.window.showOpenDialog({
          canSelectFolders: true,
          canSelectFiles: false,
          canSelectMany: false,
        })) ?? [];
      if (uri) {
        this.guardUrl(uri);
        await this.addRoot(uri.fsPath, true);
      }
      return;
    }
    if (a === 'init' || a === 'clone') {
      const [uri] =
        (await v.window.showOpenDialog({
          title: this.t('folder'),
          canSelectFolders: true,
          canSelectFiles: false,
          canSelectMany: false,
        })) ?? [];
      if (!uri) return;
      this.guardUrl(uri);
      const target = await destination(this.t, uri.fsPath),
        url = a === 'clone' ? await input(this.t('url')) : undefined,
        branch = await input(this.t('branch'), url ? '' : 'main', !!url);
      const cred = url
        ? await editorSession(
            { gitDir: '', root: target } as Repo,
            this.ctx.asAbsolutePath('dist/editor-helper.cjs'),
            {
              message: async () => undefined,
              todo: async () => undefined,
              credential: (p) =>
                Promise.resolve(
                  v.window.showInputBox({
                    title: this.t('auth'),
                    password: true,
                    prompt: redact(p),
                    ignoreFocusOut: true,
                  }),
                ),
            },
          )
        : undefined;
      try {
        const r = await createRepo(
          this.git,
          this.journal,
          this.host,
          target,
          url,
          branch,
          undefined,
          cred?.env,
        );
        if (r) await this.addRoot(r.root, true);
      } finally {
        cred?.close();
      }
      return;
    }
    if (a === 'export') {
      const text = this.journal.report(v.env.remoteName ?? 'desktop', this.version);
      await this.docs.show('diagnostics.json', text);
      const choice = this.t('writeReport');
      if ((await v.window.showInformationMessage(this.t('export'), choice)) === choice) {
        const uri = await v.window.showSaveDialog({ filters: { JSON: ['json'] } });
        if (uri) await v.workspace.fs.writeFile(uri, Buffer.from(text));
      }
      return;
    }
    if (a === 'clear') {
      if (
        (await v.window.showWarningMessage(this.t('clear'), { modal: true }, this.t('confirm'))) ===
        this.t('confirm')
      ) {
        this.journal.entries = this.journal.entries.filter((e) => !e.finished);
        await this.journal.save();
      }
      return;
    }
    if (a === 'batchFetch' || a === 'batchPush') {
      const list = await many(
        this.t(a),
        [...this.repos.values()].map((r) => ({ label: path.basename(r.root), description: r.root, r })),
      );
      const group = randomUUID(),
        plans: Plan[] = [];
      for (const item of list)
        plans.push(
          await this.managed(
            await this.refresh(item.r),
            a === 'batchFetch' ? 'fetch' : 'push',
            {},
            group,
            true,
          ),
        );
      await Promise.all(
        plans.map(async (p) => {
          await this.engine.execute(p.id, p.token, group);
          await this.refresh(p.s.repo);
        }),
      );
      await this.open();
      return;
    }
    const repo = await this.target(node);
    await this.act(repo, await this.refresh(repo), a === 'operation' ? 'action' : a);
  }
  setup() {
    registerUpdates(this.ctx, this.t);
    this.disposables.push(
      v.window.registerWebviewViewProvider(viewId, this, {
        webviewOptions: { retainContextWhenHidden: true },
      }),
      v.workspace.onDidGrantWorkspaceTrust(() => void this.ready().catch((e) => this.failure(e))),
      v.workspace.onDidChangeWorkspaceFolders(() => {
        if (v.workspace.isTrusted) void this.command('refresh').catch((e) => this.failure(e));
      }),
      v.window.onDidCloseTerminal(() => {
        for (const r of this.repos.values()) this.schedule(r.root);
      }),
      v.window.onDidChangeWindowState((w) => {
        if (w.focused) {
          const r = this.repos.get(this.selectedId);
          if (r) this.schedule(r.root);
        }
      }),
      v.window.onDidChangeActiveColorTheme(() => void this.refreshIcons()),
      v.extensions.onDidChange(() => {
        this.iconCatalog = undefined;
        void this.refreshIcons();
      }),
      v.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration('workbench.iconTheme') || e.affectsConfiguration('files.associations'))
          void this.refreshIcons();
        if (e.affectsConfiguration('gitOrchestrator')) {
          if (
            e.affectsConfiguration('gitOrchestrator.autoFetchMinutes') ||
            e.affectsConfiguration('gitOrchestrator.autoFetchRemote')
          )
            this.configureFetch();
          this.sendState();
          if (this.init && v.workspace.isTrusted)
            void this.command('refresh').catch((err) => this.failure(err));
        }
      }),
    );
    for (const a of [
      'open',
      'refresh',
      'add',
      'removeRepo',
      'init',
      'clone',
      'operation',
      'terminal',
      'batchFetch',
      'batchPush',
      'export',
      'clear',
    ])
      this.disposables.push(
        v.commands.registerCommand('gitOrchestrator.' + a, (n?: CommandTarget) =>
          this.command(a, n).catch((e) => this.failure(e)),
        ),
      );
    if (v.workspace.isTrusted) void this.ready().catch((e) => this.failure(e));
    return {
      sidebarVisible: () => this.view?.visible === true,
      repositories: async () => {
        await this.ready();
        return this.summaries();
      },
      status: async (id: string) => {
        await this.ready();
        const r = this.repos.get(id);
        if (!r) throw new Error('WRONG_TARGET');
        const s = await this.refresh(r);
        return { head: s.head, id: s.id, operation: s.operation, files: this.files(s) };
      },
    };
  }
  dispose() {
    clearInterval(this.autoFetch);
    this.engine?.dispose();
    this.stopReads();
    for (const d of this.disposables) d.dispose();
    for (const w of this.watchers.values()) w.dispose();
    for (const t of this.timers.values()) clearTimeout(t);
  }
}
export function activate(ctx: v.ExtensionContext) {
  const work = new Workbench(ctx);
  ctx.subscriptions.push(work);
  return work.setup();
}
