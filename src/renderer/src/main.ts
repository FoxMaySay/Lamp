/**
 * Renderer entry: installs i18n and mounts the single-page Vue app.
 */

import { createApp } from 'vue'
import App from './App.vue'
import { i18n } from './i18n'
import './style.css'

createApp(App).use(i18n).mount('#app')
