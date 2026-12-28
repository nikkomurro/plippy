import type { AccountState } from '../../shared/api';

type Listener = (state: AccountState) => void;

/** Holds the latest state from the server, and tells the views whenever it's replaced. */
export class AccountStore {
  #state: AccountState | null = null;
  readonly #listeners: Listener[] = [];

  /** Null until the first answer. */
  get state(): AccountState | null {
    return this.#state;
  }

  subscribe(listener: Listener): void {
    this.#listeners.push(listener);
  }

  /** Every change to an account is answered with its new state, which this takes over. */
  async update(answer: Promise<AccountState>): Promise<void> {
    const state = await answer;
    this.#state = state;
    for (const listener of this.#listeners) listener(state);
  }
}
