import { api } from '../api-client';
import { byId, onClick } from '../dom';

const ERASE_WARNING =
  'This clears your status, disconnects Discord and deletes everything Plippy stores about you.';

/** Signing out, and leaving for good. */
export function mountAccountFooter(): void {
  const problem = byId('account-problem', HTMLElement);

  onClick(byId('sign-out', HTMLButtonElement), problem, async () => {
    await api.signOut();
    location.assign('/');
  });

  onClick(byId('erase', HTMLButtonElement), problem, async () => {
    if (!confirm(ERASE_WARNING)) return;
    await api.eraseAccount();
    location.assign('/');
  });
}
