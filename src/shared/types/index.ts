/**
 * Barrel for the cross-process type contract, so every layer imports `@shared/types`.
 *
 * Types only: nothing here survives compilation, which keeps the main process, the preload bridge
 * and the renderer from drifting apart.
 */

export type * from './api'
export * from './app'
export type * from './ipc'
export * from './note'
export * from './project'
export * from './settings'
export * from './task'
