export const groups = {
  changes: [
    'stage',
    'stageAll',
    'unstage',
    'restoreDeleted',
    'stageLines',
    'unstageLines',
    'commit',
    'amend',
    'commitPush',
  ],
  network: [
    'fetch',
    'pull',
    'push',
    'lease',
    'pushTag',
    'deleteRemoteTag',
    'deleteRemoteBranch',
    'remoteAdd',
    'remoteRename',
    'remoteRemove',
    'remoteFetchUrl',
    'remotePushUrl',
    'remoteAddPushUrl',
    'upstream',
  ],
  refs: [
    'branchCreate',
    'branchSwitch',
    'branchRename',
    'branchDelete',
    'branchForceDelete',
    'tagCreate',
    'tagAnnotated',
    'tagSigned',
    'tagMove',
    'tagDelete',
  ],
  integrate: [
    'merge',
    'rebase',
    'interactive',
    'cherryPick',
    'revert',
    'continue',
    'skip',
    'abort',
    'stashCreate',
    'stashApply',
    'stashPop',
    'stashDrop',
    'stashBranch',
  ],
  workspace: [
    'worktreeAdd',
    'worktreeNew',
    'worktreeMove',
    'worktreeRemove',
    'submoduleUpdate',
    'submoduleRemote',
    'lfsPull',
  ],
  recovery: ['reset', 'discard', 'clean', 'restoreBackup', 'deleteBackup', 'recoverBranch'],
} as const;
export type Action = (typeof groups)[keyof typeof groups][number];
export const actions = Object.values(groups).flat() as readonly Action[];
export interface Params {
  ids?: string[];
  source?: string;
  target?: string;
  name?: string;
  switchAfterCreate?: boolean;
  remote?: string;
  url?: string;
  mode?: string;
  message?: string;
  author?: string;
  empty?: boolean;
  sign?: 'configured' | 'signed' | 'unsigned';
  upstream?: boolean;
  prune?: boolean;
  tags?: boolean;
  patchId?: string;
  lines?: string[];
  commits?: string[];
  mainline?: number;
  mainlines?: Record<string, number>;
  path?: string;
  recursive?: boolean;
  keepMerges?: boolean;
  restoreIndex?: boolean;
  backup?: string;
  ignored?: boolean;
}
