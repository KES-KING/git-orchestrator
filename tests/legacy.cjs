// Synthetic pre-versioned storage fixture used only by the isolated upgrade test.
const vscode = require('vscode'),
  os = require('node:os'),
  path = require('node:path');
const fs = require('node:fs/promises'),
  crypto = require('node:crypto');
exports.activate = (ctx) => ({
  seed: async () => {
    const root = vscode.workspace.workspaceFolders[0].uri.fsPath,
      git = await fs.realpath(path.join(root, 'api', '.git'));
    const h = crypto.createHash('sha256');
    for (const value of ['local@' + os.hostname(), git])
      h.update(String(Buffer.byteLength(value)))
        .update(':')
        .update(value);
    const repo = h.digest('hex');
    await ctx.workspaceState.update('prefs', {
      [repo]: { pin: true, group: 'migration-fixture', draft: 'draft before upgrade' },
    });
    await fs.mkdir(ctx.storageUri.fsPath, { recursive: true });
    await fs.writeFile(
      path.join(ctx.storageUri.fsPath, 'prefs-v0.json'),
      JSON.stringify({
        version: 0,
        repositories: { [repo]: { pin: true, group: 'migration-fixture', draft: 'draft before upgrade' } },
      }),
    );
    await fs.writeFile(
      path.join(ctx.storageUri.fsPath, 'journal-v1.json'),
      JSON.stringify({
        version: 0,
        entries: [{ id: crypto.randomUUID(), at: Date.now(), repo, raw: 'fixture private field' }],
      }),
    );
  },
});
