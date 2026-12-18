/**
 * Route table. Hash history is required because the packaged renderer is served from file://.
 */

import LibraryPage from '@renderer/pages/LibraryPage.vue'
import SettingsPage from '@renderer/pages/SettingsPage.vue'
import StudioPage from '@renderer/pages/StudioPage.vue'
import { createRouter, createWebHashHistory } from 'vue-router'

declare module 'vue-router' {
  interface RouteMeta {
    title: string
  }
}

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/studio' },
    {
      path: '/studio',
      name: 'studio',
      component: StudioPage,
      meta: { title: '创作台' },
    },
    {
      path: '/library',
      name: 'library',
      component: LibraryPage,
      meta: { title: '脚本库' },
    },
    {
      path: '/settings',
      name: 'settings',
      component: SettingsPage,
      meta: { title: '设置' },
    },
    { path: '/:pathMatch(.*)*', redirect: '/studio' },
  ],
})
