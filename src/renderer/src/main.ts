/**
 * Renderer entry: restores preferences, installs i18n and the router, then mounts the app.
 */

import { createApp } from 'vue'
import App from './App.vue'
import { initializePreferences } from './composables/usePreferences'
import { i18n } from './i18n'
import { router } from './router'
import './style.css'

initializePreferences()

createApp(App).use(i18n).use(router).mount('#app')
