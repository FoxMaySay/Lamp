/**
 * Renderer ambient types: Vite client types plus the `*.vue` module shim used by vue-tsc.
 *
 * The triple-slash reference has to stay at the top of the file, so the description sits above it.
 */
/// <reference types="vite/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue'

  const component: DefineComponent<object, object, unknown>
  export default component
}
