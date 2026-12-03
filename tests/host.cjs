const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const vscode = require('vscode');
async function waitForFile(file) {
  const deadline = Date.now() + 75000;
  while (Date.now() < deadline) {
    const failure = await fs.readFile(path.join(path.dirname(file), 'failed'), 'utf8').catch(() => undefined);
    if (failure) throw new Error(failure);
    if (await fs.stat(file).catch(() => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error('Timed out waiting for UI driver: ' + path.basename(file));
}
exports.run = async function () {
  const ext = vscode.extensions.getExtension('local-preview.git-orchestrator');
  assert.ok(ext);
  assert.equal(ext.packageJSON.version, process.env.GO_EXPECT_VERSION);
  assert.ok(ext.extensionPath.startsWith(process.env.GO_EXTENSIONS));
  const api = await ext.activate();
  if (process.env.GO_UPGRADE_STAGE === 'seed') {
    await api.seed();
    return;
  }
  const roots = await api.repositories();
  assert.equal(
    roots.length,
    2,
    JSON.stringify({
      folders: vscode.workspace.workspaceFolders?.map((f) => [f.uri.scheme, f.uri.fsPath]),
      roots,
      trusted: vscode.workspace.isTrusted,
    }),
  );
  const a = roots.find((r) => r.name === 'api'),
    b = roots.find((r) => r.name === 'web');
  assert.ok(a && b);
  assert.notEqual(a.id, b.id);
  if (process.env.GO_UPGRADE_STAGE === 'verify') {
    assert.equal(
      a.group,
      'migration-fixture',
      'repo ' + a.id + ' groups ' + JSON.stringify(roots.map((r) => r.group)),
    );
    assert.equal(a.pin, true);
  }
  assert.equal((await api.status(a.id)).files[0].label, 'readme.txt');
  assert.equal((await api.status(b.id)).files.length, 0);
  const commands = await vscode.commands.getCommands(true);
  for (const c of [
    'open',
    'refresh',
    'clone',
    'init',
    'operation',
    'terminal',
    'export',
    'batchFetch',
    'batchPush',
    'checkUpdates',
  ])
    assert.ok(commands.includes('gitOrchestrator.' + c));
  if (!process.env.GO_UPGRADE_STAGE) {
    const probe = path.join(b.path, 'orchestrator-terminal-probe.txt');
    await vscode.commands.executeCommand('gitOrchestrator.terminal', { repo: { id: b.id } });
    const terminal = vscode.window.terminals.find((item) => item.name === 'Git · web');
    assert.ok(terminal, 'Repository terminal did not open');
    try {
      assert.equal(terminal.creationOptions.cwd.fsPath, vscode.Uri.file(b.path).fsPath);
      terminal.sendText('git ls-files > orchestrator-terminal-probe.txt');
      const end = Date.now() + 20000;
      while (Date.now() < end && (await api.repositories()).find((r) => r.id === b.id).count === 0)
        await new Promise((r) => setTimeout(r, 180));
      assert.equal((await api.repositories()).find((r) => r.id === b.id).count, 1);
      assert.equal((await fs.readFile(probe)).toString().replace(/\0/g, '').includes('readme.txt'), true);
      assert.ok(!(await fs.stat(path.join(a.path, 'orchestrator-terminal-probe.txt')).catch(() => false)));
      console.log('REPO_TERMINAL_CWD_WATCH_OK');
    } finally {
      terminal.dispose();
      await fs.rm(probe, { force: true });
    }
  }
  const gate = process.env.GO_UI_GATE;
  if (gate) {
    // Older Electron versions expose the webview frame to a driver that is already attached.
    await fs.writeFile(path.join(gate, 'ready'), '');
    await waitForFile(path.join(gate, 'connected'));
  }
  const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(path.join(a.path, 'readme.txt')));
  await vscode.window.showTextDocument(doc);
  const tabList = () => vscode.window.tabGroups.all.flatMap((g) => g.tabs);
  const before = tabList().map((t) => t.label);
  await vscode.commands.executeCommand('gitOrchestrator.open');
  const deadline = Date.now() + 15000;
  while (!api.sidebarVisible() && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
  assert.ok(api.sidebarVisible(), 'Activity Bar view did not open');
  assert.deepEqual(
    tabList().map((t) => t.label),
    before,
  );
  await vscode.commands.executeCommand('gitOrchestrator.refresh');
  assert.equal((await api.repositories()).length, 2);
  if (gate) {
    await waitForFile(path.join(gate, 'reviewed'));
    assert.deepEqual(
      tabList().map((t) => t.label),
      before,
    );
    assert.equal(vscode.window.activeTextEditor?.document.uri.toString(), doc.uri.toString());
    await fs.writeFile(path.join(gate, 'tabs-ok'), '');
    for (const [file, left, right] of [
      ['historical', '', 'export const service = true;'],
      ['working', 'base', 'base\nedit'],
    ]) {
      await waitForFile(path.join(gate, file));
      const end = Date.now() + 10000;
      let matches = false;
      while (!matches && Date.now() < end) {
        const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
        if (tab?.input instanceof vscode.TabInputTextDiff) {
          const [oldDoc, newDoc] = await Promise.all(
            [tab.input.original, tab.input.modified].map((uri) => vscode.workspace.openTextDocument(uri)),
          );
          matches =
            oldDoc.getText().trim() === left && newDoc.getText().replace(/\r\n/g, '\n').trim() === right;
        }
        if (!matches) await new Promise((r) => setTimeout(r, 100));
      }
      assert.ok(matches, 'Incorrect native diff for ' + file);
      await fs.writeFile(path.join(gate, file + '-ok'), '');
    }
    await waitForFile(path.join(gate, 'done'));
  }
  console.log('INSTALLED_HOST_OK ' + vscode.version + ' repos=' + roots.length);
};
