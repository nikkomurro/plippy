// The table on the front page: pick a made-up game and the ball carries it over to your friends.

const $ = id => document.getElementById(id);
const court = $('court');
const ball = court.querySelector('.ball');
const buttons = [...document.querySelectorAll('.games button')];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const FALL = 'cubic-bezier(.55, .09, .68, .53)';
const RISE = 'cubic-bezier(.25, .46, .45, .94)';
const HOP = { duration: 1300 };
const BOUNCES = [.26, .76]; // how far along the ball touches the table, on each side of the net
let latest = 0; // only the newest serve may land
let since = null;

/** Once over the net, touching the table on both sides. */
function hop() {
    const height = court.clientHeight - ball.offsetHeight;
    const across = ball.animate({ left: ['0%', '100%'], opacity: [1, 1, 1, 1, 1, 1, 1, 0] }, HOP);
    ball.firstElementChild.animate([
        { translate: '0 0', easing: RISE },
        { translate: `0 ${-height * .45}px`, offset: .11, easing: FALL },
        { translate: '0 0', offset: BOUNCES[0], easing: RISE },
        { translate: `0 ${-height}px`, offset: .51, easing: FALL },
        { translate: '0 0', offset: BOUNCES[1], easing: RISE },
        { translate: `0 ${-height * .6}px` },
    ], HOP);
    court.querySelectorAll('.plip').forEach((word, i) => word.animate(
        [{ opacity: 0, translate: '-50% 6px' }, { opacity: 1, translate: '-50% -4px', offset: .3 }, { opacity: 0, translate: '-50% -12px' }],
        { duration: 700, delay: HOP.duration * BOUNCES[i], easing: 'ease-out' }));
    return across.finished;
}

async function serve(button) {
    const serve = ++latest;
    for (const other of buttons) other.setAttribute('aria-pressed', other === button);
    if (!calm.matches) await hop();
    if (serve !== latest) return;
    $('demo-art').replaceChildren(button.querySelector('svg').cloneNode(true));
    $('demo-name').textContent = button.dataset.name;
    $('demo-on').textContent = 'on Nintendo Switch 2';
    $('demo').classList.add('live');
    since = Date.now();
    tick();
}

function tick() {
    if (!since) return;
    const seconds = Math.floor((Date.now() - since) / 1000);
    $('demo-timer').textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} elapsed`;
}
setInterval(tick, 1000);

for (const button of buttons) button.onclick = () => serve(button);

// Serves the first one by itself, once it's on screen.
new IntersectionObserver((entries, observer) => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    if (!latest) serve(buttons[0]);
}, { threshold: .6 }).observe(court);
