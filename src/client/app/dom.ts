/** Finds an element the page can't work without, and makes sure it's of the expected kind. */
export function byId<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`The page has no ${type.name} #${id}.`);
  return element;
}

export function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  element.append(...children);
  return element;
}

/** Runs something slow for a button, and shows what went wrong in `problem`. */
export async function attempt(
  button: HTMLButtonElement,
  problem: HTMLElement,
  work: () => Promise<void>,
): Promise<void> {
  problem.textContent = '';
  button.disabled = true;
  try {
    await work();
  } catch (error) {
    problem.textContent = toMessage(error);
  } finally {
    button.disabled = false;
  }
}

/** `attempt`, each time the button is clicked. */
export function onClick(
  button: HTMLButtonElement,
  problem: HTMLElement,
  work: () => Promise<void>,
): void {
  button.addEventListener('click', () => void attempt(button, problem, work));
}

export const toMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
