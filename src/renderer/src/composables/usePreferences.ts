/**
 * Persisted creator preferences shared by the settings page and the studio composer.
 */

import { episodeOptions, genreOptions } from '@renderer/data/demo'
import { createGlobalState, useStorage } from '@vueuse/core'

export const usePreferences = createGlobalState(() => {
  const genre = useStorage<string>('inksss:genre', genreOptions[0])
  const episodes = useStorage<number>('inksss:episodes', episodeOptions[1])

  return { genre, episodes }
})
