import type { Game } from '../../../shared/api';

/** Fills a square with the game's art, on top of its first letter in case the art doesn't load. */
export function renderCover(element: HTMLElement, game: Game | null): void {
  // Rebuilding an unchanged cover would make its picture flicker.
  const key = game ? JSON.stringify([game.name, game.image]) : '';
  if (element.dataset['key'] === key) return;
  element.dataset['key'] = key;

  element.textContent = game?.name.trim().charAt(0).toUpperCase() ?? '';
  if (!game?.image) return;
  const image = new Image();
  image.alt = '';
  image.addEventListener('error', () => {
    image.remove();
  });
  image.src = game.image;
  element.append(image);
}
