import type { AccountStore } from '../account-store';
import { api } from '../api-client';
import { byId, onClick } from '../dom';

const ERASE_WARNING =
  'This clears your status, disconnects Discord and deletes your link and recent games from the app.';
const OWNER_WARNING = 'It also removes everyone who joined and stops new people joining.';

/** Signing out, and leaving for good. */
export function mountAccountFooter(store: AccountStore): void {
  const problem = byId('account-problem', HTMLElement);

  onClick(byId('sign-out', HTMLButtonElement), problem, async () => {
    await api.signOut();
    location.assign('/');
  });

  onClick(byId('erase', HTMLButtonElement), problem, async () => {
    const warning = store.state?.isOwner ? `${ERASE_WARNING} ${OWNER_WARNING}` : ERASE_WARNING;
    if (!confirm(warning)) return;
    await api.eraseAccount();
    location.assign('/');
  });
}
