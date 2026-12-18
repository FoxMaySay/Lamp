/**
 * electron-vite builds three targets from one config:
 *  - main     : Electron main process (Node)
 *  - preload  : bridge script with limited Node access
 *  - renderer : Vue 3 + Tailwind 4 client bundle
 */

import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'

export default defineConfig({
  main: {
    plugins: [
      externalizeDepsPlugin(),
    ],
    resolve: {
      alias: {
        '@shared': resolve('src/shared'),
      },
    },
  },
  preload: {
    plugins: [
      externalizeDepsPlugin(),
    ],
    resolve: {
      alias: {
        '@shared': resolve('src/shared'),
      },
    },
  },
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src'),
        '@shared': resolve('src/shared'),
      },
    },
    plugins: [
      vue(),
      tailwindcss(),
    ],
  },
})
