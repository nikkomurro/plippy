import type { AccountState } from '../../../shared/api';
import { SECOND } from '../../../shared/time';
import type { AccountStore } from '../account-store';
import { api } from '../api-client';
import { attempt, byId, onClick } from '../dom';
import { describeSwitch } from '../format';
import { renderCover } from './cover';

/** The left of the bridge: linking a Switch, and what it reports once linked. */
export function mountSwitchSide(store: AccountStore): void {
  const bridge = byId('bridge', HTMLElement);
  const title = byId('switch-title', HTMLElement);
  const cover = byId('switch-cover', HTMLElement);
  const form = byId('link-form', HTMLFormElement);
  const linked = byId('linked', HTMLElement);
  const status = byId('switch-status', HTMLElement);
  const problem = byId('switch-problem', HTMLElement);
  const pause = byId('pause', HTMLButtonElement);
  const resume = byId('resume', HTMLButtonElement);

  mountLinkForm(store, form);
  const actionProblem = byId('action-problem', HTMLElement);
  onClick(pause, actionProblem, () => store.update(api.pause()));
  onClick(resume, actionProblem, () => store.update(api.resume()));
  onClick(byId('unlink', HTMLButtonElement), actionProblem, () => store.update(api.unlink()));

  function render({ link }: AccountState): void {
    bridge.classList.toggle('is-paused', link?.isPaused ?? false);
    title.textContent = link?.account ? `${link.account}’s Switch` : 'Your Switch';
    renderCover(cover, link?.playing ?? null);
    form.hidden = link !== null;
    linked.hidden = link === null;
    problem.textContent = link?.problem ?? '';
    pause.hidden = link?.isPaused ?? false;
    resume.hidden = !pause.hidden;
    renderStatus();
  }

  function renderStatus(): void {
    const link = store.state?.link;
    if (link) status.textContent = describeSwitch(link, Date.now());
  }

  store.subscribe(render);
  setInterval(renderStatus, SECOND);
}

function mountLinkForm(store: AccountStore, form: HTMLFormElement): void {
  const url = byId('link-url', HTMLInputElement);
  const button = byId('link-button', HTMLButtonElement);
  const problem = byId('link-problem', HTMLElement);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void attempt(button, problem, async () => {
      await store.update(api.link(url.value));
      url.value = '';
    });
  });
}
