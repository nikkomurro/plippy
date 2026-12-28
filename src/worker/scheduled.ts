import { Accounts } from './accounts';

/** Checks everyone's Switch, and removes members who stopped using the app. */
export async function checkEveryone(env: Env): Promise<void> {
  const accounts = new Accounts(env);
  const { members } = await accounts.members.list();
  const results = await Promise.allSettled([
    accounts.getWatcher(accounts.ownerId).check(),
    ...members.map(({ id }) => checkMember(accounts, id)),
  ]);
  for (const result of results) {
    if (result.status === 'rejected') console.error('Check failed:', String(result.reason));
  }
}

async function checkMember(accounts: Accounts, watcherId: string): Promise<void> {
  const isInUse = await accounts.getWatcher(watcherId).check();
  if (!isInUse) await accounts.removeMember(watcherId);
}
