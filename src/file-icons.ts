export interface FileMark {
  image?: string;
  mask?: boolean;
  overlay?: string;
  glyph?: string;
  family?: string;
  color?: string;
  size?: string;
}
export interface IconFont {
  family: string;
  sources: string[];
  weight?: string;
  style?: string;
}
type Associations = {
  file?: string;
  fileNames?: Record<string, string>;
  fileExtensions?: Record<string, string>;
  languageIds?: Record<string, string>;
};
export interface ThemeData extends Associations {
  light?: Associations;
  highContrast?: Associations;
  usesCurrentColor?: boolean;
  showLanguageModeIcons?: boolean;
  fonts?: {
    id: string;
    src: { path: string; format?: string }[];
    size?: string;
    weight?: string;
    style?: string;
  }[];
  iconDefinitions?: Record<
    string,
    {
      iconPath?: string;
      iconMaskPath?: string;
      fontCharacter?: string;
      fontId?: string;
      fontColor?: string;
      fontSize?: string;
    }
  >;
}
function combine(base: Record<string, string> = {}, variant: Record<string, string> = {}) {
  return new Map([...Object.entries(base), ...Object.entries(variant)].map(([k, v]) => [k.toLowerCase(), v]));
}
export function iconAssociations(data: ThemeData, variant?: 'light' | 'highContrast') {
  const extra = variant ? data[variant] : undefined;
  const names = combine(data.fileNames, extra?.fileNames);
  const extensions = combine(data.fileExtensions, extra?.fileExtensions);
  const languages = combine(data.languageIds, extra?.languageIds);
  if (!languages.has('jsonc') && languages.has('json')) languages.set('jsonc', languages.get('json')!);
  return {
    generic: extra?.file ?? data.file,
    languageDefaults: data.showLanguageModeIcons ?? Boolean(names.size || extensions.size || languages.size),
    specific(path: string, language: string) {
      const parts = path.toLowerCase().split('/');
      const base = parts.pop() ?? '',
        parent = parts.pop() ?? '';
      const lookup = (map: Map<string, string>, key: string) => map.get(parent + '/' + key) ?? map.get(key);
      const exact = lookup(names, base);
      if (exact) return exact;
      for (let dot = base.indexOf('.'); dot !== -1; dot = base.indexOf('.', dot + 1)) {
        const icon = lookup(extensions, base.slice(dot + 1));
        if (icon) return icon;
      }
      return languages.get(language.toLowerCase());
    },
  };
}
export function fontGlyph(value?: string) {
  if (!value) return;
  const match = /^\\([0-9a-f]{1,6})\s?$/i.exec(value);
  if (!match) return value;
  const code = parseInt(match[1], 16);
  return code <= 0x10ffff ? String.fromCodePoint(code) : undefined;
}
