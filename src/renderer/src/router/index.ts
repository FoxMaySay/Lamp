/**
 * Route table. Hash history is required because the packaged renderer is served from file://.
 *
 * `titleKey` points at a language-pack key rather than finished copy, so the top bar can re-translate
 * the breadcrumb the moment the locale changes.
 */

import SettingsPage from '@renderer/pages/SettingsPage.vue'
import WorkspacePage from '@renderer/pages/WorkspacePage.vue'
import { createRouter, createWebHashHistory } from 'vue-router'

declare module 'vue-router' {
  interface RouteMeta {
    titleKey: string
    immersive?: boolean
  }
}

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/workspace' },
    {
      path: '/workspace',
      name: 'workspace',
      component: WorkspacePage,
      meta: { titleKey: 'app.pages.workspace' },
    },
    {
      path: '/settings',
      name: 'settings',
      component: SettingsPage,
      meta: { titleKey: 'app.pages.settings' },
    },
    { path: '/:pathMatch(.*)*', redirect: '/workspace' },
  ],
})
