/**
 * Renderer entry: mounts the Vue app with the hash router, i18n and the Tailwind token sheet.
 */

import { createApp } from 'vue'
import App from './App.vue'
import { i18n } from './i18n'
import { router } from './router'
import './style.css'

createApp(App).use(router).use(i18n).mount('#app')
