/**
 * Route table. Hash history is required because the packaged renderer is served from file://.
 *
 * `titleKey` points at a language-pack key rather than finished copy, so the top bar can re-translate
 * the breadcrumb the moment the locale changes.
 */

import CalendarPage from '@renderer/pages/CalendarPage.vue'
import InspirationPage from '@renderer/pages/InspirationPage.vue'
import SettingsPage from '@renderer/pages/SettingsPage.vue'
import StatsPage from '@renderer/pages/StatsPage.vue'
import TasksPage from '@renderer/pages/TasksPage.vue'
import { createRouter, createWebHashHistory } from 'vue-router'

declare module 'vue-router' {
  interface RouteMeta {
    titleKey: string
  }
}

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/inspiration' },
    {
      path: '/inspiration',
      name: 'inspiration',
      component: InspirationPage,
      meta: { titleKey: 'app.pages.inspiration' },
    },
    {
      path: '/tasks/:projectId?',
      name: 'tasks',
      component: TasksPage,
      meta: { titleKey: 'app.pages.tasks' },
    },
    {
      path: '/stats',
      name: 'stats',
      component: StatsPage,
      meta: { titleKey: 'app.pages.stats' },
    },
    {
      path: '/calendar',
      name: 'calendar',
      component: CalendarPage,
      meta: { titleKey: 'app.pages.calendar' },
    },
    {
      path: '/settings',
      name: 'settings',
      component: SettingsPage,
      meta: { titleKey: 'app.pages.settings' },
    },
    { path: '/:pathMatch(.*)*', redirect: '/inspiration' },
  ],
})
