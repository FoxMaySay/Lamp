/**
 * electron-vite builds three targets from one config:
 *  - main     : Electron main process (Node)
 *  - preload  : bridge script with limited Node access
 *  - renderer : Vue 3 + Tailwind 4 single-page client bundle
 */

import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'

const sharedAlias = {
  '@shared': resolve('src/shared'),
}

export default defineConfig({
  main: {
    plugins: [
      externalizeDepsPlugin(),
    ],
    resolve: { alias: sharedAlias },
  },
  preload: {
    plugins: [
      externalizeDepsPlugin(),
    ],
    resolve: { alias: sharedAlias },
  },
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src'),
        ...sharedAlias,
      },
    },
    plugins: [
      vue(),
      tailwindcss(),
    ],
  },
})
