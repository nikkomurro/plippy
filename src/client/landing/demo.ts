/** The table on the front page: pick a made-up game, and the ball carries it over to your friends. */

import { SECOND } from '../../shared/time';
import { byId, createElement } from '../app/dom';
import { formatElapsed } from '../app/format';

const FALL = 'cubic-bezier(.55, .09, .68, .53)';
const RISE = 'cubic-bezier(.25, .46, .45, .94)';
const HOP_DURATION = 1300;
/** How far along the ball touches the table, on each side of the net. */
const BOUNCES = [0.26, 0.76] as const;

const court = byId('court', HTMLElement);
const card = byId('demo', HTMLElement);
const timer = byId('demo-timer', HTMLElement);
const buttons = [...document.querySelectorAll<HTMLButtonElement>('.games button')];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

/** Only the newest serve may land. */
let newestServe = 0;
let landedAt: number | null = null;

async function serve(button: HTMLButtonElement): Promise<void> {
  const serve = ++newestServe;
  for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
  if (!reducedMotion.matches) await hopOverNet();
  if (serve !== newestServe) return;

  const cover = createElement('img', '');
  cover.src = button.querySelector('img')?.src ?? '';
  cover.alt = '';
  byId('demo-art', HTMLElement).replaceChildren(cover);
  byId('demo-name', HTMLElement).textContent = button.textContent.trim();
  byId('demo-platform', HTMLElement).textContent = 'on Nintendo Switch 2';
  card.classList.add('live');
  landedAt = Date.now();
  renderTimer();
}

async function hopOverNet(): Promise<void> {
  const ball = court.querySelector<HTMLElement>('.ball');
  const face = ball?.querySelector('img');
  if (!ball || !face) return;

  const height = court.clientHeight - ball.offsetHeight;
  const toHeight = (share: number): string => `0 ${String(-height * share)}px`;
  const options = { duration: HOP_DURATION };
  const across = ball.animate({ left: ['0%', '100%'], opacity: [1, 1, 1, 1, 1, 1, 1, 0] }, options);
  face.animate(
    [
      { translate: '0 0', easing: RISE },
      { translate: toHeight(0.45), offset: 0.11, easing: FALL },
      { translate: '0 0', offset: BOUNCES[0], easing: RISE },
      { translate: toHeight(1), offset: 0.51, easing: FALL },
      { translate: '0 0', offset: BOUNCES[1], easing: RISE },
      { translate: toHeight(0.6) },
    ],
    options,
  );
  court.querySelectorAll('.plip').forEach((word, index) => {
    word.animate(
      [
        { opacity: 0, translate: '-50% 6px' },
        { opacity: 1, translate: '-50% -4px', offset: 0.3 },
        { opacity: 0, translate: '-50% -12px' },
      ],
      { duration: 700, delay: HOP_DURATION * (BOUNCES[index] ?? 0), easing: 'ease-out' },
    );
  });
  await across.finished;
}

function renderTimer(): void {
  if (landedAt !== null) timer.textContent = `${formatElapsed(Date.now() - landedAt)} elapsed`;
}

for (const button of buttons) button.addEventListener('click', () => void serve(button));
setInterval(renderTimer, SECOND);

// The first serve comes by itself, once the table is on screen.
new IntersectionObserver(
  (entries, observer) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    const [first] = buttons;
    if (first && newestServe === 0) void serve(first);
  },
  { threshold: 0.6 },
).observe(court);
