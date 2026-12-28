import { Accounts } from './accounts';

/** Checks everyone's Switch, and removes people who stopped using the app. */
export async function checkEveryone(env: Env): Promise<void> {
  const accounts = new Accounts(env);
  const watcherIds = await accounts.list();
  const results = await Promise.allSettled(watcherIds.map((id) => check(accounts, id)));
  for (const result of results) {
    if (result.status === 'rejected') console.error('Check failed:', String(result.reason));
  }
}

async function check(accounts: Accounts, watcherId: string): Promise<void> {
  const isInUse = await accounts.getWatcher(watcherId).check();
  if (!isInUse) await accounts.remove(watcherId);
}
