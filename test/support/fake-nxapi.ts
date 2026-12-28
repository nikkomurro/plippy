const SECOND = 1000;

export interface FakeGame {
  name: string;
  imageUri: string;
}

export const ZELDA: FakeGame = {
  name: 'The Legend of Zelda: Ocarina of Time',
  imageUri: 'https://assets.nintendo.com/zelda.jpg',
};
export const CLASSICS: FakeGame = {
  name: 'Nintendo 64 – Nintendo Classics',
  imageUri: 'https://assets.nintendo.com/n64.jpg',
};

interface FakeConsole {
  nickname: string;
  game: FakeGame | null;
  startedAt: number | null;
  /** Null stands for now. */
  updatedAt: number | null;
  isHidden: boolean;
}

/** Stands in for nxapi, with one console for every presence ID that's been added. */
export class FakeNxapi {
  /** Every presence ID that was asked for, oldest first. */
  readonly calls: string[] = [];
  /** When set, this is the answer to everything. */
  failure: (() => Response) | null = null;
  readonly #consoles = new Map<string, FakeConsole>();

  addConsole(presenceId: string, nickname: string): FakeConsole {
    const added = { nickname, game: null, startedAt: null, updatedAt: null, isHidden: false };
    this.#consoles.set(presenceId, added);
    return added;
  }

  handle(request: Request): Response {
    const presenceId = new URL(request.url).pathname.split('/').at(-1) ?? '';
    this.calls.push(presenceId);
    if (this.failure) return this.failure();
    const console = this.#consoles.get(presenceId);
    return console ? toResponse(console) : Response.json({}, { status: 404 });
  }
}

function toResponse({ nickname, game, startedAt, updatedAt, isHidden }: FakeConsole): Response {
  const toSeconds = (time: number): number => Math.floor(time / SECOND);
  return Response.json({
    friend: {
      name: nickname,
      presence: {
        state: isHidden ? 'OFFLINE' : game ? 'PLAYING' : 'INACTIVE',
        updatedAt: isHidden ? 0 : toSeconds(updatedAt ?? Date.now()),
        platform: 2,
        game: game ?? {},
      },
    },
    title: game && startedAt !== null ? { since: new Date(startedAt).toISOString() } : null,
  });
}
