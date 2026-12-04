import { actions } from './actions';
export const extra = [
  'timeline',
  'allRefs',
  'diff',
  'fileHistory',
  'editFile',
  'compare',
  'detail',
  'historyDiff',
  'pairDiff',
  'chooseTask',
  'saveTask',
  'editTask',
  'removeTask',
  'copyOid',
  'check',
  'reflog',
  'fsck',
  'identity',
  'lfsInfo',
  'subInfo',
  'worktreeOpen',
  'worktreeList',
  'stashList',
  'action',
  'terminal',
  'pin',
  'group',
  'refresh',
  'export',
  'clear',
  'add',
  'removeRepo',
  'init',
  'clone',
  'batchFetch',
  'batchPush',
  'retry',
] as const;
export interface Request {
  v: 1;
  id: string;
  type:
    | 'ping'
    | 'ready'
    | 'select'
    | 'act'
    | 'draft'
    | 'view'
    | 'refreshGraph'
    | 'history'
    | 'activity'
    | 'branches'
    | 'repoInfo'
    | 'pullRequest'
    | 'comparePair'
    | 'generateMessage'
    | 'commitDetail'
    | 'combined'
    | 'merged'
    | 'files'
    | 'cancel'
    | 'editor';
  repo?: string;
  snapshot?: string;
  historyId?: string;
  scope?: 'branch' | 'all';
  generation?: number;
  action?: string;
  selection?: string[];
  ranges?: [number, number][];
  side?: string;
  ref?: string;
  parent?: string;
  text?: string;
  quick?: boolean;
  signIn?: boolean;
  refresh?: boolean;
  offset?: number;
  query?: Record<string, string>;
  job?: string;
  editId?: string;
  rows?: { oid: string; verb: string }[];
}
const keys: Record<Request['type'], string[]> = {
  ping: [],
  ready: [],
  select: ['repo'],
  view: ['repo', 'snapshot', 'generation', 'text'],
  refreshGraph: ['repo', 'snapshot', 'generation'],
  act: [
    'quick',
    'repo',
    'snapshot',
    'generation',
    'action',
    'selection',
    'ranges',
    'side',
    'ref',
    'parent',
    'job',
    'text',
  ],
  draft: ['repo', 'snapshot', 'generation', 'text'],
  branches: ['repo', 'snapshot', 'generation'],
  repoInfo: ['repo', 'snapshot', 'generation', 'signIn'],
  pullRequest: ['repo', 'snapshot', 'generation', 'refresh'],
  comparePair: ['repo', 'snapshot', 'generation', 'ref', 'parent'],
  generateMessage: ['repo', 'snapshot', 'generation'],
  history: ['repo', 'snapshot', 'generation', 'query', 'offset', 'scope', 'ref'],
  activity: ['repo', 'snapshot', 'generation', 'historyId', 'scope', 'ref'],
  commitDetail: ['repo', 'snapshot', 'generation', 'ref', 'parent'],
  combined: ['repo', 'snapshot', 'generation', 'ref'],
  merged: ['repo', 'snapshot', 'generation', 'ref', 'offset'],
  files: ['repo', 'snapshot', 'generation', 'offset'],
  cancel: ['repo', 'snapshot', 'generation', 'job'],
  editor: ['editId', 'text', 'rows'],
};
export function parseRequest(x: unknown): Request {
  if (!x || typeof x !== 'object' || Array.isArray(x)) throw new Error('INVALID_REQUEST');
  const m = x as Record<string, unknown>;
  if (
    m.v !== 1 ||
    typeof m.id !== 'string' ||
    !/^[\w-]{1,80}$/.test(m.id) ||
    typeof m.type !== 'string' ||
    !Object.hasOwn(keys, m.type)
  )
    throw new Error('INVALID_REQUEST');
  if (Object.keys(m).some((k) => !['id', 'v', 'type', ...keys[m.type as Request['type']]].includes(k)))
    throw new Error('INVALID_REQUEST');
  if (JSON.stringify(m).length > 300000) throw new Error('MESSAGE_LIMIT');
  if (m.type === 'activity' && (typeof m.historyId !== 'string' || !/^[a-f0-9]{64}$/.test(m.historyId)))
    throw new Error('INVALID_REQUEST');
  if (m.scope !== undefined && m.scope !== 'branch' && m.scope !== 'all') throw new Error('INVALID_QUERY');
  for (const k of ['repo', 'snapshot'])
    if (m[k] !== undefined && (typeof m[k] !== 'string' || !/^([a-f0-9]{64})?$/.test(m[k] as string)))
      throw new Error('INVALID_REQUEST');
  if (!['ping', 'ready', 'editor'].includes(m.type) && typeof m.repo !== 'string')
    throw new Error('INVALID_REQUEST');
  if (
    !['ping', 'ready', 'editor', 'select'].includes(m.type) &&
    (typeof m.snapshot !== 'string' || !Number.isSafeInteger(m.generation))
  )
    throw new Error('INVALID_REQUEST');
  if (m.type === 'view' && !['repos', 'changes', 'refs', 'history', 'jobs'].includes(String(m.text)))
    throw new Error('INVALID_REQUEST');
  if (
    m.type === 'act' &&
    (typeof m.action !== 'string' ||
      (!(actions as readonly string[]).includes(m.action) &&
        !(extra as readonly string[]).includes(m.action)))
  )
    throw new Error('INVALID_ACTION');
  if (
    m.selection !== undefined &&
    (!Array.isArray(m.selection) ||
      m.selection.length > 500 ||
      m.selection.some((i) => typeof i !== 'string' || !/^[a-f0-9]{64}$/.test(i)))
  )
    throw new Error('INVALID_SELECTION');
  if (m.ranges !== undefined) {
    if (
      !['stage', 'unstage'].includes(String(m.action)) ||
      m.selection !== undefined ||
      !(m.action === 'unstage' ? m.side === 'staged' : ['unstaged', 'conflict'].includes(String(m.side))) ||
      !Array.isArray(m.ranges) ||
      !m.ranges.length
    )
      throw new Error('INVALID_SELECTION');
    let previous = -1;
    for (const pair of m.ranges) {
      if (
        !Array.isArray(pair) ||
        pair.length !== 2 ||
        !pair.every(Number.isSafeInteger) ||
        pair[0] <= previous ||
        pair[1] < pair[0]
      )
        throw new Error('INVALID_SELECTION');
      previous = pair[1];
    }
  }
  if (m.side !== undefined && !['staged', 'unstaged', 'untracked', 'conflict'].includes(String(m.side)))
    throw new Error('INVALID_REQUEST');
  if (
    m.quick !== undefined &&
    (m.quick !== true || !['push', 'pull', 'fetch', 'lease', 'branchCreate'].includes(String(m.action)))
  )
    throw new Error('INVALID_REQUEST');
  if (m.signIn !== undefined && typeof m.signIn !== 'boolean') throw new Error('INVALID_REQUEST');
  if (m.refresh !== undefined && typeof m.refresh !== 'boolean') throw new Error('INVALID_REQUEST');
  if (
    m.action === 'branchSwitch' &&
    m.ref !== undefined &&
    (typeof m.ref !== 'string' || !/^refs\/(heads|remotes)\/.+/.test(m.ref))
  )
    throw new Error('INVALID_REF');
  const objectId = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
  if (
    ['branchDelete', 'branchForceDelete'].includes(String(m.action)) &&
    m.ref !== undefined &&
    (typeof m.ref !== 'string' || !/^refs\/heads\/.+/.test(m.ref))
  )
    throw new Error('INVALID_REF');
  if (
    (['commitDetail', 'combined', 'merged', 'comparePair'].includes(String(m.type)) ||
      ['historyDiff', 'copyOid', 'pairDiff'].includes(String(m.action))) &&
    (typeof m.ref !== 'string' || !objectId.test(m.ref))
  )
    throw new Error('INVALID_OID');
  if (m.parent !== undefined && (typeof m.parent !== 'string' || !objectId.test(m.parent)))
    throw new Error('INVALID_PARENT');
  if ((m.type === 'comparePair' || m.action === 'pairDiff') && typeof m.parent !== 'string')
    throw new Error('INVALID_PARENT');
  if (
    ['historyDiff', 'pairDiff'].includes(String(m.action)) &&
    (!Array.isArray(m.selection) || m.selection.length !== 1)
  )
    throw new Error('INVALID_SELECTION');
  if (
    m.type === 'act' &&
    m.text !== undefined &&
    !['commit', 'commitPush', 'amend'].includes(String(m.action))
  )
    throw new Error('INVALID_TEXT');
  if (m.ref !== undefined && (typeof m.ref !== 'string' || m.ref.length > 2048 || /[\x00-\x1f]/.test(m.ref)))
    throw new Error('INVALID_REF');
  if (
    (m.text !== undefined || m.type === 'draft') &&
    (typeof m.text !== 'string' || m.text.length > 65536 || m.text.includes('\0'))
  )
    throw new Error('INVALID_TEXT');
  if (
    m.offset !== undefined &&
    (!Number.isSafeInteger(m.offset) || Number(m.offset) < 0 || Number(m.offset) > 10000000)
  )
    throw new Error('INVALID_PAGE');
  if (
    m.query !== undefined &&
    (!m.query ||
      typeof m.query !== 'object' ||
      Object.entries(m.query).some(
        ([k, v]) =>
          !['author', 'ref', 'path', 'since', 'until', 'message', 'day', 'direction'].includes(k) ||
          typeof v !== 'string' ||
          v.length > 2048 ||
          v.includes('\0'),
      ))
  )
    throw new Error('INVALID_QUERY');
  if (m.query) {
    const q = m.query as Record<string, string>;
    if ((q.day !== undefined || q.direction !== undefined) && Object.keys(q).length !== 1)
      throw new Error('INVALID_QUERY');
    if (
      q.day !== undefined &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(q.day) ||
        !Number.isFinite(Date.parse(q.day)) ||
        new Date(q.day).toISOString().slice(0, 10) !== q.day)
    )
      throw new Error('INVALID_QUERY');
    if (q.direction !== undefined && !['incoming', 'outgoing'].includes(q.direction))
      throw new Error('INVALID_QUERY');
  }
  for (const k of ['job', 'editId'])
    if (m[k] !== undefined && (typeof m[k] !== 'string' || !/^[a-f0-9-]{36}$/.test(m[k] as string)))
      throw new Error('INVALID_REQUEST');
  if (
    m.rows !== undefined &&
    (!Array.isArray(m.rows) ||
      m.rows.length > 2000 ||
      m.rows.some(
        (r) =>
          !r ||
          typeof r !== 'object' ||
          Object.keys(r).some((k) => !['oid', 'verb'].includes(k)) ||
          !/^([a-f0-9]{40}|[a-f0-9]{64})$/.test(r.oid) ||
          !['pick', 'edit', 'reword', 'squash', 'fixup', 'drop'].includes(r.verb),
      ))
  )
    throw new Error('INVALID_TODO');
  return m as unknown as Request;
}
