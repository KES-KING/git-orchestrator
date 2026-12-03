import * as v from 'vscode';
import path from 'node:path';
import { parse, type ParseError } from 'jsonc-parser';
import picomatch from 'picomatch';
import { iconAssociations, fontGlyph, type FileMark, type IconFont, type ThemeData } from './file-icons';

type Language = {
  id: string;
  filenames?: string[];
  extensions?: string[];
  filenamePatterns?: string[];
  icon?: { light: string; dark: string };
};
type Contributions = { iconThemes?: { id: string; path: string }[]; languages?: Language[] };
type Contribution = { root: v.Uri; data?: Contributions };
type Rule = { matches: (value: string) => boolean; language: string; path: boolean; length: number };
function rules(entries: [string, string][]): Rule[] {
  return entries.map(([pattern, language]) => ({
    language,
    path: pattern.includes('/'),
    length: pattern.length,
    matches: picomatch(pattern, { nocase: true, dot: true, nonegate: true }),
  }));
}
function resource(pathname: string, extension: v.Uri, from = extension): v.Uri | undefined {
  if (!pathname || /^[a-z]+:|^[\\/]/i.test(pathname) || pathname.includes('\\')) return;
  const uri = v.Uri.joinPath(from, pathname);
  return uri.path.startsWith(extension.path.replace(/\/$/, '') + '/') ? uri : undefined;
}
export async function iconCatalog(ctx: v.ExtensionContext): Promise<Contribution[]> {
  const installed = v.extensions.all.map((ext) => ({
    root: ext.extensionUri,
    data: ext.packageJSON.contributes as Contributions | undefined,
  }));
  if (!v.env.remoteName) return installed;
  // UI-only extensions are absent from a remote extension host's public registry.
  // Prefer a theme installed on that host, then the bundled native desktop resources.
  const localThemes: Contribution[] = [];
  if (ctx.extensionMode === v.ExtensionMode.Production) {
    const parent = v.Uri.joinPath(ctx.extensionUri, '..');
    const known = new Set(installed.map((entry) => entry.root.toString()));
    const siblings = await v.workspace.fs.readDirectory(parent).then(
      (entries) => entries,
      () => [],
    );
    const extra = await Promise.all(
      siblings
        .filter(([, type]) => type & v.FileType.Directory)
        .map(async ([name]) => {
          const root = v.Uri.joinPath(parent, name);
          if (name.startsWith('.') || known.has(root.toString())) return;
          try {
            const raw = await v.workspace.fs.readFile(v.Uri.joinPath(root, 'package.json'));
            const data: Contributions | undefined = JSON.parse(Buffer.from(raw).toString('utf8')).contributes;
            if (data?.iconThemes?.length || data?.languages?.length) return { root, data };
          } catch {
            /* An extension can be uninstalled while the registry changes. */
          }
        }),
    );
    for (const entry of extra) if (entry) localThemes.push(entry);
  }
  const root = v.Uri.joinPath(ctx.extensionUri, 'media', 'builtin-icons');
  const catalog = [...installed, ...localThemes];
  try {
    const bytes = await v.workspace.fs.readFile(v.Uri.joinPath(root, 'contributions.json'));
    catalog.push({ root, data: JSON.parse(Buffer.from(bytes).toString('utf8')) });
  } catch {
    /* The sidebar remains available when a theme cannot be read. */
  }
  return catalog;
}
// Declare theme and language assets before assigning the webview HTML.
// Changing localResourceRoots while the webview is visible recreates its document.
export function installedIconRoots(contributions: Contribution[]) {
  const roots = new Map<string, v.Uri>();
  const add = (uri: v.Uri) => roots.set(uri.toString(), uri);
  for (const { root, data: manifest } of contributions) {
    if (manifest?.iconThemes?.length) add(root);
    for (const lang of manifest?.languages ?? [])
      for (const name of [lang.icon?.light, lang.icon?.dark]) {
        const uri = name && resource(name, root);
        if (uri) add(v.Uri.joinPath(uri, '..'));
      }
  }
  return [...roots.values()];
}
export async function loadFileTheme(web: v.Webview, revision: number, contributions: Contribution[]) {
  const id = v.workspace.getConfiguration('workbench').get<string | null>('iconTheme');
  const found = contributions
    .flatMap(({ root, data }) => (data?.iconThemes ?? []).map((theme) => ({ root, theme })))
    .find((entry) => entry.theme.id === id);
  if (!found) return;
  const file = resource(found.theme.path, found.root);
  if (!file) return;
  const errors: ParseError[] = [];
  const data: ThemeData = parse(Buffer.from(await v.workspace.fs.readFile(file)).toString('utf8'), errors, {
    allowTrailingComma: true,
  });
  if (errors.length || !data?.iconDefinitions) return;
  const kind = v.window.activeColorTheme.kind;
  const light = kind === v.ColorThemeKind.Light || kind === v.ColorThemeKind.HighContrastLight;
  const variant =
    kind === v.ColorThemeKind.Light ? 'light' : kind === v.ColorThemeKind.Dark ? undefined : 'highContrast';
  const mapping = iconAssociations(data, variant);
  const asset = (p: string) => {
    const uri = resource(p, found.root, v.Uri.joinPath(file, '..'));
    return uri && web.asWebviewUri(uri).toString();
  };
  const fonts: IconFont[] = [];
  const families = new Map<string, { name: string; size?: string }>();
  for (const font of data.fonts ?? []) {
    const sources = font.src.map((src) => asset(src.path)).filter((uri): uri is string => !!uri);
    if (!sources.length) continue;
    const family = 'go-file-' + revision + '-' + fonts.length;
    fonts.push({ family, sources, weight: font.weight, style: font.style });
    families.set(font.id, { name: family, size: font.size });
  }
  const marks = new Map<string, FileMark | undefined>();
  function mark(key?: string) {
    if (!key) return;
    if (marks.has(key)) return marks.get(key);
    const definition = data.iconDefinitions?.[key];
    if (!definition) return;
    const img = definition.iconPath && asset(definition.iconPath);
    const mask = definition.iconMaskPath && asset(definition.iconMaskPath);
    const font = families.get(definition.fontId ?? data.fonts?.[0]?.id ?? '');
    const glyph = fontGlyph(definition.fontCharacter);
    let result: FileMark | undefined;
    if (img || mask) {
      result = { image: img || mask, mask: !!data.usesCurrentColor || !img };
      if (img && mask && !result.mask) result.overlay = mask;
    } else if (glyph && font) {
      result = {
        glyph,
        family: font.name,
        color: definition.fontColor,
        size: definition.fontSize ?? font.size,
      };
    }
    marks.set(key, result);
    return result;
  }
  const roots = [found.root];
  const langs = new Map<string, FileMark>(),
    names = new Map<string, string>(),
    extensions = new Map<string, string>();
  const patterns: [string, string][] = [];
  for (const { root, data: manifest } of contributions.slice().reverse())
    for (const language of manifest?.languages ?? []) {
      for (const name of language.filenames ?? []) names.set(name.toLowerCase(), language.id);
      for (const ext of language.extensions ?? []) extensions.set(ext.toLowerCase(), language.id);
      for (const pattern of language.filenamePatterns ?? []) patterns.push([pattern, language.id]);
      const icon = language.icon?.[light ? 'light' : 'dark'];
      const uri = icon && mapping.languageDefaults && resource(icon, root);
      if (uri) {
        roots.push(v.Uri.joinPath(uri, '..'));
        langs.set(language.id, { image: web.asWebviewUri(uri).toString() });
      }
    }
  const builtIn = rules(patterns).sort((a, b) => b.length - a.length);
  const configured = new Map<string, Rule[]>();
  return {
    roots,
    fonts,
    resolver(root: string) {
      const rootUri = v.Uri.file(root);
      const remote = v.workspace.workspaceFolders?.find((folder) => folder.uri.scheme === 'vscode-remote');
      const uri = remote ? remote.uri.with({ path: rootUri.path }) : rootUri;
      let custom = configured.get(root);
      if (!custom) {
        const values = v.workspace
          .getConfiguration('files', uri)
          .get<Record<string, string>>('associations', {});
        custom = rules(Object.entries(values).reverse());
        configured.set(root, custom);
      }
      const open = new Map(v.workspace.textDocuments.map((doc) => [doc.uri.fsPath, doc.languageId]));
      return (filePath: string) => {
        const abs = path.join(root, filePath),
          normalized = abs.replace(/\\/g, '/'),
          name = filePath.split('/').pop()!.toLowerCase();
        const test = (r: Rule) => r.matches(r.path ? normalized : name);
        let lang =
          open.get(abs) ?? custom.find(test)?.language ?? names.get(name) ?? builtIn.find(test)?.language;
        for (let i = name.indexOf('.'); !lang && i >= 0; i = name.indexOf('.', i + 1))
          lang = extensions.get(name.slice(i));
        return (
          mark(mapping.specific(normalized, lang ?? '')) ??
          ((lang && langs.get(lang)) || undefined) ??
          mark(mapping.generic)
        );
      };
    },
  };
}
