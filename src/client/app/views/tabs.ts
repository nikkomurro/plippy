import { byId } from '../dom';

const NAMES = ['follow', 'pick', 'people'] as const;
export type TabName = (typeof NAMES)[number];

export interface Tabs {
  select(name: TabName): void;
  setAvailable(name: TabName, isAvailable: boolean): void;
}

/** Follows the ARIA tabs pattern: Tab enters the list, and the arrow keys move within it. */
export function mountTabs(onSelect: (name: TabName) => void): Tabs {
  const tabs = NAMES.map((name) => ({
    name,
    button: byId(`tab-${name}`, HTMLButtonElement),
    panel: byId(`panel-${name}`, HTMLElement),
  }));

  function select(name: TabName): void {
    for (const { name: tabName, button, panel } of tabs) {
      const isSelected = tabName === name;
      button.setAttribute('aria-selected', String(isSelected));
      button.tabIndex = isSelected ? 0 : -1;
      panel.hidden = !isSelected;
    }
    onSelect(name);
  }

  function selectNeighbour(name: TabName, offset: -1 | 1): void {
    const available = tabs.filter(({ button }) => !button.hidden);
    const index = available.findIndex((tab) => tab.name === name);
    const neighbour = available.at((index + offset) % available.length);
    if (!neighbour) return;
    select(neighbour.name);
    neighbour.button.focus();
  }

  for (const { name, button } of tabs) {
    button.addEventListener('click', () => {
      select(name);
    });
    button.addEventListener('keydown', ({ key }) => {
      if (key === 'ArrowLeft') selectNeighbour(name, -1);
      if (key === 'ArrowRight') selectNeighbour(name, 1);
    });
  }

  return {
    select,
    setAvailable(name, isAvailable) {
      byId(`tab-${name}`, HTMLButtonElement).hidden = !isAvailable;
    },
  };
}
