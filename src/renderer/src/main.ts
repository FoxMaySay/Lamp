/**
 * Renderer entry: mounts the Vue app with the hash router and the Tailwind token sheet.
 */

import { createApp } from 'vue'
import App from './App.vue'
import { router } from './router'
import './style.css'

createApp(App).use(router).mount('#app')
