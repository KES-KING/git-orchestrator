import { promises as fs } from 'node:fs';
import path from 'node:path';
export type Preference = { pin?: boolean; group?: string; draft?: string; tab?: string };
interface SettingsStore {
  get<T>(key: string): T | undefined;
  update(key: string, value: unknown): PromiseLike<void>;
}
export async function preferences(store: SettingsStore, storageDir?: string) {
  const current = store.get<Record<string, Preference>>('prefs.v1');
  if (current) return current;
  let legacy: Record<string, Preference> | undefined;
  if (storageDir)
    try {
      const file = path.join(storageDir, 'prefs-v0.json');
      if ((await fs.stat(file)).size > 4 * 1024 * 1024) throw new Error('PREFERENCE_LIMIT');
      const raw = JSON.parse(await fs.readFile(file, 'utf8'));
      if (raw.version !== 0 || !raw.repositories || typeof raw.repositories !== 'object')
        throw new Error('PREFERENCE_SCHEMA');
      legacy = raw.repositories;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
  const previous = store.get<Record<string, Preference>>('prefs') ?? legacy ?? {},
    result: Record<string, Preference> = {};
  for (const [id, p] of Object.entries(previous))
    if (/^[a-f0-9]{64}$/.test(id) && p && typeof p === 'object')
      result[id] = {
        pin: p.pin === true,
        group: typeof p.group === 'string' ? p.group.slice(0, 256) : undefined,
        draft: typeof p.draft === 'string' ? p.draft.slice(0, 65536) : undefined,
      };
  await store.update('prefs.v1', result);
  return result;
}
