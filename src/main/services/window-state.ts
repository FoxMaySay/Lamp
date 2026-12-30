/**
 * Window state persistence: remembers normal bounds, maximized and fullscreen flags in main preferences.
 *
 * Saved bounds are validated on read and their position is dropped when they no longer intersect any
 * display, so a disconnected monitor cannot leave the window off-screen.
 */

import type { BrowserWindow, Rectangle } from 'electron'
import type { LocalStore } from '../data/store'
import { screen } from 'electron'

export const PREF_WINDOW_STATE = 'window.state'

export const DEFAULT_WINDOW_BOUNDS = { width: 1080, height: 760 }
export const MIN_WINDOW_WIDTH = 880
export const MIN_WINDOW_HEIGHT = 620

export interface WindowState {
  bounds: Rectangle
  maximized: boolean
  fullscreen: boolean
}

export interface RestoreBounds {
  width: number
  height: number
  x?: number
  y?: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : null
}

export function parseWindowState(preferences: Record<string, string>): WindowState | null {
  const raw = preferences[PREF_WINDOW_STATE]
  if (!raw) {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || !isRecord(parsed.bounds)) {
      return null
    }
    const x = readNumber(parsed.bounds.x)
    const y = readNumber(parsed.bounds.y)
    const width = readNumber(parsed.bounds.width)
    const height = readNumber(parsed.bounds.height)
    if (x === null || y === null || width === null || height === null) {
      return null
    }
    return {
      bounds: {
        x: Math.round(x),
        y: Math.round(y),
        width: Math.max(MIN_WINDOW_WIDTH, Math.round(width)),
        height: Math.max(MIN_WINDOW_HEIGHT, Math.round(height)),
      },
      maximized: parsed.maximized === true,
      fullscreen: parsed.fullscreen === true,
    }
  }
  catch {
    return null
  }
}

function isVisibleOnDisplay(bounds: Rectangle): boolean {
  return screen.getAllDisplays().some(({ workArea }) =>
    bounds.x < workArea.x + workArea.width
    && bounds.x + bounds.width > workArea.x
    && bounds.y < workArea.y + workArea.height
    && bounds.y + bounds.height > workArea.y,
  )
}

export function getRestoreBounds(state: WindowState | null): RestoreBounds {
  if (!state) {
    return { ...DEFAULT_WINDOW_BOUNDS }
  }
  const { bounds } = state
  if (!isVisibleOnDisplay(bounds)) {
    return { width: bounds.width, height: bounds.height }
  }
  return {
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
  }
}

export async function saveWindowState(store: LocalStore, win: BrowserWindow): Promise<void> {
  if (win.isDestroyed()) {
    return
  }
  const maximized = win.isMaximized()
  const fullscreen = win.isFullScreen()
  const bounds = maximized || fullscreen
    ? win.getNormalBounds()
    : win.getBounds()
  const state: WindowState = { bounds, maximized, fullscreen }
  await store.setPreference(PREF_WINDOW_STATE, JSON.stringify(state))
}
