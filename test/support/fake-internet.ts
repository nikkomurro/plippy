import { CREDENTIALS } from './credentials';
import { FakeDiscord } from './fake-discord';
import { FakeNxapi } from './fake-nxapi';

/** Everything the app can reach. Requests to anywhere else fail the test. */
export class FakeInternet {
  readonly discord = new FakeDiscord(CREDENTIALS);
  readonly nxapi = new FakeNxapi();
  isStoreDown = false;
  /** Addresses the app called that it has no business calling. */
  readonly strays: string[] = [];

  readonly fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    switch (new URL(request.url).hostname) {
      case 'discord.com':
        return this.discord.handle(request);
      case 'nxapi-presence.fancy.org.uk':
        return this.nxapi.handle(request);
      case 'searching.nintendo-europe.com':
        return this.isStoreDown ? new Response('', { status: 503 }) : searchStore(request);
      default:
        this.strays.push(request.url);
        throw new Error(`Unexpected request to ${request.url}`);
    }
  };
}

const CATALOG = [
  { title: 'Mario Kart 7', system: 'Nintendo 3DS' },
  { title: 'Mario Kart World', system: 'Nintendo Switch 2' },
  { title: 'Super Mario Odyssey', system: 'Nintendo Switch' },
  { title: 'Mario Kart Tour', system: 'Smart device' },
];

function searchStore(request: Request): Response {
  const query = new URL(request.url).searchParams.get('q') ?? '';
  const [word = ''] = query.toLowerCase().split(' ');
  const docs = CATALOG.filter(({ title }) => title.toLowerCase().includes(word)).map(
    ({ title, system }) => ({
      title,
      image_url_sq_s: '//assets.nintendo.eu/cover.jpg',
      system_names_txt: [system],
    }),
  );
  return Response.json({ response: { docs } });
}
