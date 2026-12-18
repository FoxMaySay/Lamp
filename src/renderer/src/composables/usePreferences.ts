/**
 * Persisted creator preferences shared by the settings page and the studio composer.
 */
import { createGlobalState, useStorage } from '@vueuse/core'
import { genreOptions, episodeOptions } from '@renderer/data/demo'

export const usePreferences = createGlobalState(() => {
  const genre = useStorage<string>('inksss:genre', genreOptions[0])
  const episodes = useStorage<number>('inksss:episodes', episodeOptions[1])

  return { genre, episodes }
})
