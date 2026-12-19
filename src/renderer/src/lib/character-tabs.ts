/**
 * Single source for the four routed character sections: path slug, route name and label key are
 * shared by the router, the character page tabs and the active-tab lookup.
 */

export const CHARACTER_TABS = [
  {
    key: 'bio',
    slug: 'bio',
    routeName: 'workbench-character-bio',
    labelKey: 'script.shell.characters.tabs.bio',
  },
  {
    key: 'relations',
    slug: 'relations',
    routeName: 'workbench-character-relations',
    labelKey: 'script.shell.characters.tabs.relations',
  },
  {
    key: 'voice',
    slug: 'voice',
    routeName: 'workbench-character-voice',
    labelKey: 'script.shell.characters.tabs.voice',
  },
  {
    key: 'scenes',
    slug: 'scenes',
    routeName: 'workbench-character-scenes',
    labelKey: 'script.shell.characters.tabs.scenes',
  },
] as const

export type CharacterTab = (typeof CHARACTER_TABS)[number]['key']

export function characterTabForRouteName(name: unknown): CharacterTab {
  return CHARACTER_TABS.find(tab => tab.routeName === name)?.key ?? 'bio'
}
