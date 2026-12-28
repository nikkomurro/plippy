import { describe, expect, it } from 'vitest';

import type { ShownGame } from '../../src/shared/api';
import { toActivity } from '../../src/worker/watcher/activity';

const game: ShownGame = {
  name: 'Zelda',
  image: 'https://assets.nintendo.com/zelda.jpg',
  platform: 'Nintendo Switch 2',
  since: 5000,
};

describe('toActivity', () => {
  it('has everything Discord shows', () => {
    expect(toActivity({ ...game, details: 'Story mode' }, '123')).toEqual({
      type: 0,
      application_id: '123',
      platform: 'desktop',
      name: 'Zelda',
      details: 'Story mode',
      state: 'on Nintendo Switch 2',
      timestamps: { start: 5000 },
      assets: { large_image: game.image, large_text: 'Zelda' },
    });
  });

  it('leaves out what isn’t known', () => {
    const activity = toActivity({ ...game, image: null, since: null }, '123');
    expect(Object.keys(JSON.parse(JSON.stringify(activity)) as object)).toEqual([
      'type',
      'application_id',
      'platform',
      'name',
      'state',
    ]);
  });

  it('sends only texts of a length Discord accepts', () => {
    expect(toActivity({ ...game, name: 'N', details: ' x ' }, '123')).toMatchObject({
      name: 'Nintendo Switch',
      details: undefined,
    });
    expect(toActivity({ ...game, name: 'x'.repeat(200) }, '123').name).toHaveLength(128);
  });
});
