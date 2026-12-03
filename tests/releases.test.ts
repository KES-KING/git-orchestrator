import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fixture } from './fixture';
import { downloadRelease, latestRelease, newer, verifyVsix, packageName, repository } from '../src/releases';

test('GitHub updater accepts only a newer stable version, the fixed release asset and its published digest', async () => {
  assert.equal(newer('0.13.10', '0.13.2'), true);
  for (const v of ['0.13.2', '0.12.99', '1.0.0-beta', '01.3.4', '1.3'])
    assert.equal(newer(v, '0.13.2'), false);
  const asset = {
    name: packageName,
    digest: 'sha256:' + 'f'.repeat(64),
    size: 429,
    browser_download_url: 'https://github.com/' + repository + '/releases/download/v0.13.10/' + packageName,
  };
  const read = (over: object = {}) =>
    latestRelease(async (url) => {
      assert.equal(url, 'https://api.github.com/repos/' + repository + '/releases/latest');
      return Response.json({
        tag_name: 'v0.13.10',
        draft: false,
        prerelease: false,
        assets: [asset],
        ...over,
      });
    });
  assert.equal((await read())?.version, '0.13.10');
  assert.equal(await read({ prerelease: true }), undefined);
  assert.equal(await read({ draft: true }), undefined);
  assert.equal(await latestRelease(async () => new Response('', { status: 404 })), undefined);
  for (const changed of [
    { digest: '' },
    { browser_download_url: 'https://example.org/update.vsix' },
    { size: 2 ** 31 },
  ])
    await assert.rejects(read({ assets: [{ ...asset, ...changed }] }), /RELEASE_ASSET_INVALID/);
});
test('VSIX installer checks package checksum, manifest identity and version, exact length, and official redirect origin', async (t) => {
  const f = await fixture(t);
  const make = async (publisher: string, version: string) => {
    await f.commit(
      'package.json',
      JSON.stringify({ publisher, name: 'git-orchestrator', version }),
      publisher + version,
    );
    return f.g.bytes(f.root, ['archive', '--format=zip', '--prefix=extension/', 'HEAD']);
  };
  const data = await make('local-preview', '0.13.0');
  const info = (b: Buffer) => ({
    version: '0.13.0',
    size: b.length,
    digest: createHash('sha256').update(b).digest('hex'),
    url: 'https://github.com/' + repository + '/releases/download/v0.13.0/' + packageName,
  });
  const controller = new AbortController();
  const request: typeof fetch = async (u) =>
    String(u).includes('github.com/')
      ? new Response(null, {
          status: 302,
          headers: { location: 'https://release-assets.githubusercontent.com/asset' },
        })
      : new Response(new Uint8Array(data));
  assert.deepEqual(await downloadRelease(info(data), controller.signal, request), data);
  await assert.rejects(verifyVsix(data, { ...info(data), digest: '0'.repeat(64) }), /CHECKSUM/);
  await assert.rejects(verifyVsix(data, { ...info(data), version: '0.13.1' }), /MANIFEST/);
  const different = await make('different', '0.13.0');
  await assert.rejects(verifyVsix(different, info(different)), /MANIFEST/);
  await assert.rejects(
    downloadRelease(
      info(data),
      controller.signal,
      async () => new Response(null, { status: 302, headers: { location: 'https://example.org/asset' } }),
    ),
    /REDIRECT/,
  );
  await assert.rejects(
    downloadRelease({ ...info(data), size: 4 }, controller.signal, request),
    /RELEASE_SIZE/,
  );
});
