import { createHash } from 'node:crypto';
import { buffer } from 'node:stream/consumers';
import { fromBufferPromise } from 'yauzl';

export const repository = 'KES-KING/git-orchestrator';
export const packageName = 'git-orchestrator.vsix';
export const extensionId = 'local-preview.git-orchestrator';
const api = 'https://api.github.com/repos/' + repository;
const maxSize = 32 * 1024 * 1024;
export interface Release {
  version: string;
  digest: string;
  size: number;
  url: string;
}
const stable = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
export function newer(candidate: string, current: string) {
  if (!stable.test(candidate) || !stable.test(current)) return false;
  const a = candidate.split('.').map(Number),
    b = current.split('.').map(Number);
  const index = a.findIndex((v, i) => v !== b[i]);
  return index !== -1 && a[index] > b[index];
}
export async function latestRelease(
  request: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<Release | undefined> {
  const res = await request(api + '/releases/latest', {
    redirect: 'error',
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Git-Orchestrator' },
    signal,
  });
  if (res.status === 404) return;
  if (!res.ok) throw new Error('GITHUB_HTTP_' + res.status);
  const r = await res.json();
  const version = typeof r.tag_name === 'string' && r.tag_name.startsWith('v') ? r.tag_name.slice(1) : '';
  if (r.prerelease || r.draft || !stable.test(version)) return;
  const url = 'https://github.com/' + repository + '/releases/download/v' + version + '/' + packageName;
  const asset = Array.isArray(r.assets) && r.assets.find((a: { name: string }) => a.name === packageName);
  if (
    asset?.browser_download_url !== url ||
    !/^sha256:[0-9a-f]{64}$/.test(asset.digest) ||
    !Number.isSafeInteger(asset.size) ||
    asset.size < 1 ||
    asset.size > maxSize
  )
    throw new Error('RELEASE_ASSET_INVALID');
  return { version, url, digest: asset.digest.slice(7), size: asset.size };
}
export async function verifyVsix(data: Buffer, release: Release) {
  if (data.length !== release.size || createHash('sha256').update(data).digest('hex') !== release.digest)
    throw new Error('RELEASE_CHECKSUM');
  const zip = await fromBufferPromise(data, { lazyEntries: true });
  let found = false;
  try {
    for await (const entry of zip.eachEntry()) {
      if (entry.fileName !== 'extension/package.json') continue;
      if (found || entry.uncompressedSize > 1024 * 1024) throw new Error('RELEASE_MANIFEST');
      const pkg = JSON.parse((await buffer(await zip.openReadStreamPromise(entry))).toString());
      if (pkg.publisher + '.' + pkg.name !== extensionId || pkg.version !== release.version)
        throw new Error('RELEASE_MANIFEST');
      found = true;
    }
  } finally {
    zip.close();
  }
  if (!found) throw new Error('RELEASE_MANIFEST');
}
export async function downloadRelease(release: Release, signal: AbortSignal, request: typeof fetch = fetch) {
  let url = release.url;
  for (let hop = 0; hop < 5; hop++) {
    const response = await request(url, {
      signal,
      redirect: 'manual',
      headers: { 'User-Agent': 'Git-Orchestrator' },
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location) throw new Error('RELEASE_REDIRECT');
      const next = new URL(location, url);
      if (
        next.protocol !== 'https:' ||
        next.username ||
        next.password ||
        next.port ||
        !['github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com'].includes(
          next.hostname,
        )
      )
        throw new Error('RELEASE_REDIRECT');
      url = next.href;
      continue;
    }
    if (!response.ok || !response.body) throw new Error('GITHUB_HTTP_' + response.status);
    const reader = response.body.getReader(),
      chunks: Buffer[] = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > release.size || size > maxSize) throw new Error('RELEASE_SIZE');
        chunks.push(Buffer.from(value));
      }
    } finally {
      await reader.cancel();
    }
    const data = Buffer.concat(chunks);
    await verifyVsix(data, release);
    return data;
  }
  throw new Error('RELEASE_REDIRECT');
}
