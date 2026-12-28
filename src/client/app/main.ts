import { SECOND } from '../../shared/time';
import { AccountStore } from './account-store';
import { api, ApiRequestError } from './api-client';
import { byId } from './dom';
import { mountAccountFooter } from './views/account-footer';
import { mountDiscordSide } from './views/discord-side';
import { mountRelabelPanel } from './views/relabel-panel';
import { hideSignIn, showSignIn } from './views/sign-in';
import { mountSummary } from './views/summary';
import { mountSwitchSide } from './views/switch-side';

const REFRESH_INTERVAL = 15 * SECOND;

const store = new AccountStore();
const offlineNotice = byId('offline', HTMLElement);

mountSummary(store);
mountSwitchSide(store);
mountDiscordSide(store);
mountRelabelPanel(store);
mountAccountFooter();

let isSignedIn = false;

async function refresh(): Promise<void> {
  try {
    await store.update(api.getState());
    offlineNotice.hidden = true;
    isSignedIn = true;
    hideSignIn();
  } catch (error) {
    const isSignedOut = error instanceof ApiRequestError && error.status === 401;
    offlineNotice.hidden = isSignedOut;
    if (isSignedOut) {
      isSignedIn = false;
      showSignIn();
    }
  }
}

void refresh();
setInterval(() => {
  if (!document.hidden && isSignedIn) void refresh();
}, REFRESH_INTERVAL);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void refresh();
});
