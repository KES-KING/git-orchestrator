import { build } from 'esbuild';
import { mkdir, copyFile, chmod } from 'node:fs/promises';
await Promise.all(['artifacts', 'dist'].map((dir) => mkdir(dir, { recursive: true })));
await Promise.all([
  build({
    entryPoints: ['src/extension.ts'],
    bundle: true,
    platform: 'node',
    mainFields: ['module', 'main'],
    target: 'node20',
    format: 'cjs',
    external: ['vscode'],
    outfile: 'dist/extension.cjs',
  }),
  build({
    entryPoints: ['webview/app.tsx'],
    bundle: true,
    platform: 'browser',
    target: 'chrome120',
    define: { 'process.env.NODE_ENV': '"production"' },
    minify: true,
    outfile: 'dist/webview.js',
  }),
  copyFile('src/editor-helper.cjs', 'dist/editor-helper.cjs'),
  copyFile('src/askpass.sh', 'dist/askpass.sh').then(() => chmod('dist/askpass.sh', 0o755)),
  build({
    entryPoints: ['webview/style.css'],
    bundle: true,
    outfile: 'dist/webview.css',
    loader: { '.ttf': 'file' },
    assetNames: '[name]',
  }),
]);
