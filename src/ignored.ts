import { Git, fields } from './git';
/** Git's rebase/reset checkout can overwrite an ignored local file without reporting a dirty tree. */
export async function guardIgnored(
  g: Git,
  root: string,
  from: string,
  to: string,
  revisions: string[] = [],
  sequence = false,
) {
  const ignored = fields(
    await g.bytes(root, ['ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '-z']),
  );
  if (!ignored.length) return;
  const exact = new Set<string>(),
    parents = new Set<string>();
  for (const raw of ignored) {
    const name = raw.toString('latin1').replace(/\/$/, '');
    exact.add(name);
    for (let slash = name.indexOf('/'); slash >= 0; slash = name.indexOf('/', slash + 1))
      parents.add(name.slice(0, slash));
  }
  const outputs = [
    await g.bytes(root, [
      'diff',
      '--no-ext-diff',
      '--no-textconv',
      '--no-renames',
      '--name-only',
      '-z',
      from,
      to,
      '--',
    ]),
  ];
  if (revisions.length)
    outputs.push(
      await g.bytes(root, [
        'log',
        '--no-ext-diff',
        '--no-textconv',
        '--no-renames',
        '--format=',
        '--root',
        '-m',
        '--name-only',
        '-z',
        ...(sequence ? ['--no-walk'] : []),
        ...revisions,
        '--',
      ]),
    );
  for (const output of outputs)
    for (const raw of fields(output)) {
      const name = raw.toString('latin1');
      if (exact.has(name) || parents.has(name)) throw new Error('IGNORED_PATH_AT_RISK');
      for (let slash = name.indexOf('/'); slash >= 0; slash = name.indexOf('/', slash + 1))
        if (exact.has(name.slice(0, slash))) throw new Error('IGNORED_PATH_AT_RISK');
    }
}
