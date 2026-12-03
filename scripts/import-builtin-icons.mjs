// Update the offline icon assets from an unpacked VS Code desktop distribution.
import { promises as fs } from 'node:fs';
import path from 'node:path';

const app = process.argv[2];
if (!app) throw Error('Pass the VS Code resources/app directory');
const extensions = path.join(app, 'extensions');
const output = 'media/builtin-icons';
const json = async (file) => JSON.parse(await fs.readFile(file, 'utf8'));
const { commit } = await json(path.join(app, 'product.json'));
const themes = new Set(['vs-seti', 'vs-minimal', 'vscode-modern-icons']);
const iconThemes = [],
  languages = [];
await fs.mkdir(output, { recursive: true });
for (const name of (await fs.readdir(extensions)).sort()) {
  const base = path.join(extensions, name);
  const pkg = await json(path.join(base, 'package.json')).catch(() => undefined);
  if (pkg?.publisher !== 'vscode') continue;
  for (const { id, filenames, extensions, filenamePatterns } of pkg.contributes?.languages ?? []) {
    if (filenames || extensions || filenamePatterns)
      languages.push({ id, filenames, extensions, filenamePatterns });
  }
  for (const { id, path: manifest } of pkg.contributes?.iconThemes ?? []) {
    if (!themes.has(id)) continue;
    const filename = path.join(base, manifest);
    const data = await json(filename);
    const assets = new Set(
      Object.values(data.iconDefinitions)
        .map((d) => d.iconPath ?? d.iconMaskPath)
        .filter(Boolean),
    );
    for (const font of data.fonts ?? []) for (const src of font.src) assets.add(src.path);
    for (const asset of [...assets, path.basename(filename)]) {
      const dest = path.join(output, id, asset);
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.copyFile(path.join(path.dirname(filename), asset), dest);
    }
    iconThemes.push({ id, path: id + '/' + path.basename(filename) });
  }
}
if (iconThemes.length !== themes.size) throw Error('Expected all three built-in themes');
await fs.writeFile(
  path.join(output, 'contributions.json'),
  JSON.stringify({ commit, iconThemes, languages }, null, 2) + '\n',
);
