import type { AccountStore } from '../account-store';
import { byId } from '../dom';
import { summarize } from '../format';

/** The top of the app: whether it works, or what to do next. */
export function mountSummary(store: AccountStore): void {
  const title = byId('summary', HTMLElement);
  const note = byId('summary-note', HTMLElement);

  store.subscribe((state) => {
    const summary = summarize(state);
    // Screen readers announce every change, so leave a text alone if it stays the same.
    if (title.textContent !== summary.title) title.textContent = summary.title;
    if (note.textContent !== summary.note) note.textContent = summary.note;
  });
}
