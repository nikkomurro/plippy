const $ = id => document.getElementById(id);

/** Asks the app for something, or tells it to do something if there's a body. */
async function call(action, body) {
    const res = await fetch(`/api/${action}`, body && { method: 'POST', body: JSON.stringify(body) });
    const result = await res.json();
    if (res.status === 401) showSignIn();
    if (!res.ok) throw new Error(result.error ?? 'Something went wrong.');
    return result;
}

/** For the actions that answer with the new state. */
const post = async (action, body = {}) => show(await call(action, body));

/** Fills a cover square: the art if there is any, otherwise the game's first letter. */
function fillCover(element, game) {
    const key = game ? `${game.name}|${game.image}` : '';
    if (element.dataset.key === key) return;
    element.dataset.key = key;
    element.textContent = game ? game.name.trim()[0].toUpperCase() : '';
    if (!game?.image) return;
    const img = new Image();
    img.alt = '';
    img.onerror = () => img.remove();
    img.src = game.image;
    element.append(img);
}

// -------------------------------------------------------------------- searching

function createTile({ name, image, system }, onClick) {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'tile';
    tile.title = name;
    tile.onclick = onClick;
    const cover = document.createElement('span');
    cover.className = 'cover';
    fillCover(cover, { name, image });
    const label = document.createElement('span');
    label.className = 'name';
    label.textContent = name;
    tile.append(cover, label);
    if (system) {
        const note = document.createElement('span');
        note.className = 'system';
        note.textContent = system;
        tile.append(note);
    }
    const item = document.createElement('li');
    item.append(tile);
    return item;
}

/** A search box with cover tiles. `onPick` gets the chosen { name, image }. */
function createSearch(host, onPick) {
    host.append($('search-template').content.cloneNode(true));
    const input = host.querySelector('input');
    const status = host.querySelector('.search-status');
    const tiles = host.querySelector('.tiles');
    const asTyped = host.querySelector('.as-typed');
    let recents = [];
    let latest = 0; // only the newest search may draw its results
    let timer;

    function draw(games) {
        tiles.classList.remove('waiting');
        tiles.replaceChildren(...games.map(game => createTile(game, () => pick(game))));
    }

    async function pick({ name, image }) {
        try {
            await onPick({ name, image });
            clearTimeout(timer);
            input.value = '';
            showRecents();
            scrollTo({ top: 0, behavior: 'smooth' });
        } catch (err) {
            status.textContent = err.message;
        }
    }

    function showRecents() {
        latest++;
        asTyped.hidden = true;
        status.textContent = recents.length ? 'Recent' : 'Search for a game and click it. Friends see it right away.';
        draw(recents);
    }

    async function search() {
        const query = input.value.trim();
        if (!query) return showRecents();
        const id = ++latest;
        status.textContent = 'Searching…';
        tiles.classList.add('waiting');
        try {
            const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
            const body = await res.json();
            if (id !== latest) return;
            if (!res.ok) throw new Error(body.error);
            status.textContent = body.length ? 'Click the one you’re playing' : 'Nintendo’s store has no match for that.';
            draw(body);
        } catch (err) {
            if (id !== latest) return;
            status.textContent = `Search isn’t working right now. ${err.message}`;
            draw([]);
        }
    }

    input.oninput = () => {
        const query = input.value.trim();
        asTyped.hidden = !query;
        asTyped.textContent = `Just show “${query}”`;
        asTyped.onclick = () => pick({ name: query, image: null });
        clearTimeout(timer);
        timer = setTimeout(search, query ? 300 : 0);
    };

    return {
        focus: () => input.focus(),
        setRecents(games) {
            if (JSON.stringify(games) === JSON.stringify(recents)) return;
            recents = games;
            if (!input.value.trim()) showRecents();
        },
        start: showRecents,
    };
}

const pickSearch = createSearch($('pick-search'), game => post('play', game));
const relabelSearch = createSearch($('relabel-search'), async game => {
    await post('relabel', game);
    $('relabel').hidden = true;
});
pickSearch.start();
relabelSearch.start();

// ------------------------------------------------------------------------- tabs

const tabs = ['follow', 'pick', 'people'];

function selectTab(name) {
    for (const tab of tabs) {
        const selected = tab === name;
        $(`tab-${tab}`).setAttribute('aria-selected', selected);
        $(`tab-${tab}`).tabIndex = selected ? 0 : -1;
        $(`panel-${tab}`).hidden = !selected;
    }
    if (name === 'people') loadPeople();
}

for (const tab of tabs) {
    $(`tab-${tab}`).onclick = () => selectTab(tab);
    $(`tab-${tab}`).onkeydown = event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        const shown = tabs.filter(name => !$(`tab-${name}`).hidden);
        const other = shown.at((shown.indexOf(tab) + (event.key === 'ArrowLeft' ? -1 : 1)) % shown.length);
        selectTab(other);
        $(`tab-${other}`).focus();
    };
}

// ---------------------------------------------------------------------- buttons

const click = (id, action) => ($(id).onclick = () => post(action).catch(err => alert(err.message)));
click('follow-start', 'follow');
click('unlink', 'unlink');
click('relabel-undo', 'relabel');

$('stop').onclick = () => post(state.mode === 'manual' && state.linked ? 'follow' : 'stop').catch(err => alert(err.message));

$('sign-out').onclick = async () => {
    try {
        await call('sign-out', {});
        location.assign('/');
    } catch (err) {
        alert(err.message);
    }
};

$('erase').onclick = async () => {
    const everyone = state.isOwner ? ' It also removes everyone who joined and stops new people joining.' : '';
    if (!confirm(`This clears your status, disconnects Discord and deletes your link and recent games from the app.${everyone}`)) return;
    try {
        await call('erase', {});
        location.assign('/');
    } catch (err) {
        alert(err.message);
    }
};

$('relabel-open').onclick = () => {
    $('relabel').hidden = !$('relabel').hidden;
    if (!$('relabel').hidden) relabelSearch.focus();
};

/** Runs something slow for a button, showing how it goes in `status`. */
async function attempt(button, status, work) {
    status.textContent = '';
    button.disabled = true;
    try {
        await work();
    } catch (err) {
        status.textContent = err.message;
    } finally {
        button.disabled = false;
    }
}

$('link-form').onsubmit = event => {
    event.preventDefault();
    attempt($('link-button'), $('link-error'), async () => {
        await post('link', { url: $('link-url').value });
        $('link-url').value = '';
    });
};

// ----------------------------------------------------------------------- people

let canJoin = null;

function drawPeople({ people, max, open }) {
    canJoin = open;
    $('joining').textContent = !open ? 'Nobody new can join. People who already joined can still use it.'
        : people.length < max ? `Anyone can join until all ${max} places are taken.` : 'All places are taken, so nobody new can join.';
    $('set-open').textContent = open ? 'Stop new people joining' : 'Let new people join';
    $('people-title').textContent = people.length ? `${people.length} of ${max} places used` : 'Nobody has joined yet';
    $('people').replaceChildren(...people.map(({ id, joined }) => {
        const label = document.createElement('span');
        label.textContent = `Joined ${new Date(joined).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'quiet';
        button.textContent = 'Remove';
        button.onclick = () => {
            if (!confirm(`Remove the person who ${label.textContent.replace('J', 'j')}? This clears their status and deletes their data. They can join again unless you’ve stopped new people joining.`)) return;
            attempt(button, $('people-problem'), async () => drawPeople(await call('remove', { id })));
        };
        const item = document.createElement('li');
        item.append(label, button);
        return item;
    }));
}

const loadPeople = () => attempt($('set-open'), $('people-problem'), async () => drawPeople(await call('people')));
$('set-open').onclick = () => attempt($('set-open'), $('people-problem'), async () => drawPeople(await call('open', { on: !canJoin })));
$('app-link').value = location.origin;
$('app-link-copy').onclick = () => attempt($('app-link-copy'), $('people-problem'), async () => {
    await navigator.clipboard.writeText($('app-link').value);
    $('app-link-copy').textContent = 'Copied';
    setTimeout(() => ($('app-link-copy').textContent = 'Copy'), 2_000);
});

// ------------------------------------------------------------------------ state

const PROBLEMS = {
    cancelled: 'That sign-in didn’t finish. Try again.',
    closed: 'This app isn’t taking new people right now.',
    full: 'All places are taken right now. They free up when people leave, so try again another day.',
    busy: 'That’s a lot of tries at once. Wait a minute and try again.',
    failed: 'Discord didn’t accept the sign-in. Try again in a minute.',
};
let state = null;

function showSignIn() {
    $('signed-in').hidden = true;
    $('signed-out').hidden = false;
    document.body.classList.remove('app');
    $('sign-in-problem').textContent = PROBLEMS[new URLSearchParams(location.search).get('problem')] ?? '';
    // The page was empty until now, so the browser couldn't go to #connect by itself.
    if ($('sign-in-problem').textContent || location.hash === '#connect') $('connect').scrollIntoView();
}

function show(newState) {
    const first = !state;
    state = newState;
    if (first) selectTab(state.linked || state.mode === 'off' ? 'follow' : 'pick');
    document.body.classList.add('app');
    $('signed-out').hidden = true;
    $('signed-in').hidden = false;
    render();
}

function render() {
    const { showing, mode, linked, onSwitch } = state;
    $('tab-people').hidden = !state.isOwner;

    $('discord').textContent = state.discord ? `Connected to Discord as ${state.user}` : 'Not connected to Discord';
    $('discord').classList.toggle('connected', state.discord);
    $('discord-problem').textContent = state.discordProblem;
    $('discord-again').hidden = state.discord;

    $('now').classList.toggle('live', Boolean(showing && state.discord && !state.discordProblem));
    fillCover($('now-cover'), showing);
    $('now-name').textContent = showing?.name ?? 'Nothing showing';
    $('now-detail').textContent = showing
        ? [showing.details, `on ${showing.platform}`].filter(Boolean).join(', ')
        : mode === 'auto' ? 'Start a game on your Switch and it appears here.'
        : linked ? 'Follow your Switch, or pick a game.' : 'Link your Switch, or pick a game.';
    $('stop').hidden = mode === 'off';
    $('stop').textContent = mode === 'auto' ? 'Stop following' : linked ? 'Go back to my Switch' : 'Stop showing';

    const until = state.endsAt && new Date(state.endsAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    $('now-note').textContent = mode === 'auto' ? 'You can close this page. Your status keeps updating.'
        : mode === 'manual' ? `You can close this page. At ${until} it ${linked ? 'goes back to following your Switch' : 'clears by itself'}.` : '';

    pickSearch.setRecents(state.recents);
    relabelSearch.setRecents(state.recents);

    $('follow-setup').hidden = linked;
    $('follow-linked').hidden = !linked;
    $('follow-title').textContent = `Linked to ${state.account || 'your Switch'}`;
    $('follow-problem').textContent = mode === 'auto' ? state.problem : '';
    $('follow-start').hidden = mode === 'auto';
    $('relabel-open').hidden = !onSwitch;
    $('relabel-undo').hidden = !state.relabelled;
    if (!onSwitch) $('relabel').hidden = true;
    tick();
}

/** The parts that change with the clock. */
function tick() {
    if (!state) return;
    const { showing, mode, checkedAt, onSwitch } = state;

    const seconds = showing?.since ? Math.max(0, Math.floor((Date.now() - showing.since) / 1000)) : null;
    const pad = value => String(value).padStart(2, '0');
    const hours = Math.floor(seconds / 3600);
    $('now-timer').textContent = seconds === null ? ''
        : `${hours ? `${hours}:${pad(Math.floor(seconds / 60) % 60)}` : Math.floor(seconds / 60)}:${pad(seconds % 60)} elapsed`;

    const ago = checkedAt && Math.floor((Date.now() - checkedAt) / 60_000);
    $('follow-status').textContent = mode !== 'auto' ? 'Not following it right now.'
        : checkedAt === null ? 'Checking your Switch…'
        : `${onSwitch ? `It’s playing ${onSwitch}.` : 'It isn’t in a game.'} Checked ${ago ? `${ago} min ago` : 'just now'}.`;
}
setInterval(tick, 1000);

async function load() {
    try {
        const res = await fetch('/api/state');
        $('offline').hidden = true;
        if (res.status === 401) return showSignIn();
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        show(await res.json());
    } catch {
        $('offline').hidden = false;
    }
}
load();
setInterval(() => document.hidden || !state || load(), 15_000);
document.onvisibilitychange = () => document.hidden || load();
