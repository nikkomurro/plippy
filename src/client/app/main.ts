import type { AccountState } from '../../shared/api';
import { SECOND } from '../../shared/time';
import { AccountStore } from './account-store';
import { api, ApiRequestError } from './api-client';
import { byId } from './dom';
import { mountAccountFooter } from './views/account-footer';
import { mountFollowPanel } from './views/follow-panel';
import { mountMembersPanel } from './views/members-panel';
import { mountNowShowing } from './views/now-showing';
import { mountPickPanel } from './views/pick-panel';
import { hideSignIn, showSignIn } from './views/sign-in';
import { mountTabs } from './views/tabs';

const REFRESH_INTERVAL = 15 * SECOND;

const store = new AccountStore();
const offlineNotice = byId('offline', HTMLElement);

mountNowShowing(store);
mountFollowPanel(store);
mountPickPanel(store);
mountAccountFooter(store);
const loadMembers = mountMembersPanel();
const tabs = mountTabs((name) => {
  if (name === 'people') loadMembers();
});

const isPickedByHand = ({ mode, link }: AccountState): boolean => mode === 'manual' && !link;

let isSignedIn = false;
store.subscribe((state) => {
  tabs.setAvailable('people', state.isOwner);
  if (isSignedIn) return;
  isSignedIn = true;
  tabs.select(isPickedByHand(state) ? 'pick' : 'follow');
  hideSignIn();
});

async function refresh(): Promise<void> {
  try {
    await store.update(api.getState());
    offlineNotice.hidden = true;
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
