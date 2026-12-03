import * as v from 'vscode';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { downloadRelease, latestRelease, newer, packageName } from './releases';

const day = 86400000;
export function registerUpdates(ctx: v.ExtensionContext, t: (key: string) => string) {
  const log = v.window.createOutputChannel('Git Orchestrator · Updates');
  const stop = new AbortController();
  let pending: Promise<void> | undefined,
    installed = '';
  const reload = (version: string) => {
    const action = t('reloadWindow');
    void v.window
      .showInformationMessage(t('updateInstalled').replace('{v}', version), action)
      .then((choice) => {
        if (choice === action) void v.commands.executeCommand('workbench.action.reloadWindow');
      });
  };
  async function check(manual: boolean) {
    const mode = v.workspace.getConfiguration('gitOrchestrator').get<string>('githubUpdates', 'auto');
    const preferences = v.workspace.getConfiguration('extensions');
    if (
      !manual &&
      (ctx.extensionMode !== v.ExtensionMode.Production ||
        !v.workspace.isTrusted ||
        mode === 'off' ||
        !preferences.get('autoCheckUpdates', true) ||
        Date.now() - ctx.globalState.get<number>('githubUpdate.checked', 0) < day)
    )
      return;
    const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(20000)]);
    const release = await latestRelease(fetch, signal);
    if (!release || !newer(release.version, ctx.extension.packageJSON.version)) {
      await ctx.globalState.update('githubUpdate.checked', Date.now());
      if (manual) void v.window.showInformationMessage(t(release ? 'updateCurrent' : 'updateNoRelease'));
      return;
    }
    if (installed === release.version) {
      if (manual) reload(installed);
      return;
    }
    const native = preferences.get<boolean | string>('autoUpdate', true);
    if (
      manual ||
      mode === 'notify' ||
      native === false ||
      native === 'off' ||
      native === 'onlySelectedExtensions'
    ) {
      const install = t('installUpdate');
      const choice = await v.window.showInformationMessage(
        t('updateReady').replace('{v}', release.version),
        install,
      );
      if (choice !== install) {
        await ctx.globalState.update('githubUpdate.checked', Date.now());
        return;
      }
    }
    // The installer accepts a filesystem URI. Desktop profiles can expose globalStorageUri as vscode-userdata.
    const root = v.Uri.file(ctx.globalStorageUri.fsPath),
      lock = v.Uri.joinPath(root, 'github-update.lock');
    await v.workspace.fs.createDirectory(root);
    const acquire = () => fs.open(lock.fsPath, 'wx', 0o600);
    let handle;
    try {
      handle = await acquire();
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      const stat = await fs.stat(lock.fsPath).catch(() => undefined);
      if (stat && Date.now() - stat.mtimeMs > day) {
        await fs.unlink(lock.fsPath);
        handle = await acquire();
      } else {
        if (manual) void v.window.showInformationMessage(t('updateInProgress'));
        return;
      }
    }
    const dir = v.Uri.joinPath(root, 'release-' + randomUUID());
    try {
      await v.window.withProgress(
        { location: v.ProgressLocation.Window, title: t('installUpdate') + ' ' + release.version },
        async () => {
          const data = await downloadRelease(
            release,
            AbortSignal.any([stop.signal, AbortSignal.timeout(120000)]),
          );
          await v.workspace.fs.createDirectory(dir);
          const uri = v.Uri.joinPath(dir, packageName);
          await v.workspace.fs.writeFile(uri, data);
          await v.commands.executeCommand('workbench.extensions.installExtension', uri);
        },
      );
      installed = release.version;
      await ctx.globalState.update('githubUpdate.checked', Date.now());
      log.appendLine(t('updateInstalled').replace('{v}', installed));
      reload(installed);
    } finally {
      await handle.close();
      await fs.unlink(lock.fsPath).catch(() => {});
      await v.workspace.fs.delete(dir, { recursive: true }).then(undefined, () => {});
    }
  }
  const run = (manual: boolean) => {
    if (!pending)
      pending = check(manual)
        .catch((error: unknown) => {
          if (stop.signal.aborted) return;
          const message = error instanceof Error ? error.message : String(error);
          log.appendLine(t('updateError') + ' · ' + message);
          if (manual) void v.window.showErrorMessage(t('updateError') + ' · ' + message);
        })
        .finally(() => {
          pending = undefined;
        });
    return pending;
  };
  const timer = setTimeout(() => void run(false), 15000);
  const hourly = setInterval(() => void run(false), 3600000);
  ctx.subscriptions.push(
    log,
    v.commands.registerCommand('gitOrchestrator.checkUpdates', () => run(true)),
    {
      dispose() {
        clearTimeout(timer);
        clearInterval(hourly);
        stop.abort();
      },
    },
  );
}
