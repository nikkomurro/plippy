import type { SignInProblem } from '../../../shared/api';
import { byId } from '../dom';

const PROBLEMS: Record<SignInProblem, string> = {
  busy: 'That’s a lot of tries at once. Wait a minute and try again.',
  cancelled: 'That sign-in didn’t finish. Try again.',
  closed: 'Plippy isn’t taking new people right now.',
  failed: 'Discord didn’t accept the sign-in. Try again in a minute.',
  full: 'All places are taken. Try again another day.',
};

/** Shows the front page, and why the last sign-in failed if it did. */
export function showSignIn(): void {
  byId('signed-in', HTMLElement).hidden = true;
  byId('signed-out', HTMLElement).hidden = false;
  document.body.classList.remove('app');

  const problem = new URLSearchParams(location.search).get('problem');
  byId('sign-in-problem', HTMLElement).textContent = isProblem(problem) ? PROBLEMS[problem] : '';
  // The page was hidden while it loaded, so the browser couldn't go to #connect by itself.
  if (isProblem(problem) || location.hash === '#connect') {
    byId('connect', HTMLElement).scrollIntoView();
  }
}

export function hideSignIn(): void {
  byId('signed-out', HTMLElement).hidden = true;
  byId('signed-in', HTMLElement).hidden = false;
  document.body.classList.add('app');
}

const isProblem = (value: string | null): value is SignInProblem =>
  value !== null && Object.hasOwn(PROBLEMS, value);
