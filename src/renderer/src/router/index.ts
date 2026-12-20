/**
 * Route table. Hash history is required because the packaged renderer is served from file://.
 *
 * `titleKey` points at a language-pack key rather than finished copy, so the top bar can re-translate
 * the breadcrumb the moment the locale changes. Workbench routes are immersive children of the
 * screenplay shell and show the live script name in the breadcrumb instead of a static page title.
 */

import ScreenplayLayout from '@renderer/layouts/ScreenplayLayout.vue'
import { CHARACTER_TABS } from '@renderer/lib/character-tabs'
import InspirationPage from '@renderer/pages/InspirationPage.vue'
import SettingsPage from '@renderer/pages/SettingsPage.vue'
import SkillsPage from '@renderer/pages/SkillsPage.vue'
import WorkbenchCharacterPage from '@renderer/pages/WorkbenchCharacterPage.vue'
import WorkbenchCharactersPage from '@renderer/pages/WorkbenchCharactersPage.vue'
import WorkbenchHomePage from '@renderer/pages/WorkbenchHomePage.vue'
import WorkbenchLocationsPage from '@renderer/pages/WorkbenchLocationsPage.vue'
import WorkbenchOutlinePage from '@renderer/pages/WorkbenchOutlinePage.vue'
import WorkbenchScenesPage from '@renderer/pages/WorkbenchScenesPage.vue'
import WorkbenchShotsPage from '@renderer/pages/WorkbenchShotsPage.vue'
import WorkbenchStoryboardPage from '@renderer/pages/WorkbenchStoryboardPage.vue'
import WorkbenchWorldviewPage from '@renderer/pages/WorkbenchWorldviewPage.vue'
import WorkbenchWritePage from '@renderer/pages/WorkbenchWritePage.vue'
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
      path: '/inspiration',
      name: 'inspiration',
      component: InspirationPage,
      meta: { titleKey: 'app.pages.inspiration' },
    },
    {
      path: '/shots',
      name: 'shots',
      component: WorkbenchShotsPage,
      meta: { titleKey: 'app.pages.shots' },
    },
    {
      path: '/skills',
      name: 'skills',
      component: SkillsPage,
      meta: { titleKey: 'app.pages.skills' },
    },
    {
      path: '/settings',
      name: 'settings',
      component: SettingsPage,
      meta: { titleKey: 'app.pages.settings' },
    },
    {
      path: '/workbench/:scriptId',
      component: ScreenplayLayout,
      meta: { titleKey: 'app.pages.workbench', immersive: true },
      children: [
        {
          path: '',
          name: 'workbench-home',
          component: WorkbenchHomePage,
          meta: { titleKey: 'script.shell.sidebar.home' },
        },
        {
          path: 'write',
          name: 'workbench-write',
          component: WorkbenchWritePage,
          meta: { titleKey: 'script.shell.sidebar.write' },
        },
        {
          path: 'characters',
          name: 'workbench-characters',
          component: WorkbenchCharactersPage,
          meta: { titleKey: 'script.shell.sidebar.characters' },
        },
        {
          path: 'characters/:characterId',
          redirect: to => ({
            name: 'workbench-character-bio',
            params: { characterId: to.params.characterId },
          }),
        },
        ...CHARACTER_TABS.map(tab => ({
          path: `characters/:characterId/${tab.slug}`,
          name: tab.routeName,
          component: WorkbenchCharacterPage,
          meta: { titleKey: tab.labelKey },
        })),
        {
          path: 'outline',
          name: 'workbench-outline',
          component: WorkbenchOutlinePage,
          meta: { titleKey: 'script.shell.sidebar.outline' },
        },
        {
          path: 'worldview',
          name: 'workbench-worldview',
          component: WorkbenchWorldviewPage,
          meta: { titleKey: 'script.shell.sidebar.worldview' },
        },
        {
          path: 'locations',
          name: 'workbench-locations',
          component: WorkbenchLocationsPage,
          meta: { titleKey: 'script.shell.sidebar.locations' },
        },
        {
          path: 'storyboard',
          name: 'workbench-storyboard',
          component: WorkbenchStoryboardPage,
          meta: { titleKey: 'script.shell.sidebar.storyboard' },
        },
        {
          path: 'scenes',
          name: 'workbench-scenes',
          component: WorkbenchScenesPage,
          meta: { titleKey: 'script.shell.sidebar.scenes' },
        },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: '/workspace' },
  ],
})
