import type { ShownGame } from '../../shared/api';
import type { Activity } from '../integrations/discord';

export function toActivity(game: ShownGame, applicationId: string): Activity {
  const name = toActivityText(game.name);
  return {
    type: 0,
    application_id: applicationId,
    platform: 'desktop',
    name: name ?? 'Nintendo Switch',
    details: toActivityText(game.details),
    state: `on ${game.platform}`,
    timestamps: game.since ? { start: game.since } : undefined,
    assets: game.image ? { large_image: game.image, large_text: name } : undefined,
  };
}

/** Discord rejects the whole activity if one of its texts isn't 2 to 128 characters long. */
function toActivityText(value: string | undefined): string | undefined {
  const text = value?.trim() ?? '';
  return text.length >= 2 ? text.slice(0, 128) : undefined;
}
