/**
 * File delivery for exports: a native save dialog for text, and printToPDF for a printable HTML file.
 *
 * Ask for the destination before generating anything, so a cancelled dialog costs no work. The PDF
 * comes from a hidden BrowserWindow loading the same standalone HTML the user could save directly,
 * which keeps the printed layout identical to the previewed one.
 */

import type { SavedFile, SavePdfPayload, SaveTextPayload } from '@shared/types'
import type { BrowserWindow } from 'electron'
import { unlink, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { uuid7 } from '@shared/utils/uuid7'
import { app, dialog, BrowserWindow as ElectronBrowserWindow } from 'electron'
import { DomainError } from './services/errors'

async function askDestination(
  owner: BrowserWindow | null,
  defaultName: string,
  extension: string,
): Promise<string | null> {
  const options = {
    defaultPath: join(app.getPath('documents'), basename(defaultName)),
    filters: [
      {
        name: extension.toUpperCase(),
        extensions: [extension],
      },
    ],
  }
  const result = owner
    ? await dialog.showSaveDialog(owner, options)
    : await dialog.showSaveDialog(options)
  return result.canceled
    ? null
    : result.filePath ?? null
}

function describe(cause: unknown): string {
  return cause instanceof Error
    ? cause.message
    : String(cause)
}

export async function saveText(owner: BrowserWindow | null, payload: SaveTextPayload): Promise<SavedFile> {
  const extension = extname(payload.defaultName).replace('.', '') || 'txt'
  const filePath = await askDestination(owner, payload.defaultName, extension)
  if (!filePath) {
    return { canceled: true, filePath: null }
  }

  try {
    await writeFile(filePath, payload.content, 'utf8')
  }
  catch (cause) {
    throw new DomainError('INTERNAL_ERROR', {
      path: filePath,
      cause: describe(cause),
    })
  }
  return { canceled: false, filePath }
}

export async function savePdf(owner: BrowserWindow | null, payload: SavePdfPayload): Promise<SavedFile> {
  const filePath = await askDestination(owner, payload.defaultName, 'pdf')
  if (!filePath) {
    return { canceled: true, filePath: null }
  }

  const sourcePath = join(app.getPath('temp'), `inksss-export-${uuid7()}.html`)
  const window = new ElectronBrowserWindow({
    show: false,
    width: 794,
    height: 1123,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  try {
    await writeFile(sourcePath, payload.html, 'utf8')
    await window.loadFile(sourcePath)
    const pdf = await window.webContents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
    })
    await writeFile(filePath, pdf)
  }
  catch (cause) {
    throw new DomainError('EXPORT_PDF_FAILED', {
      path: filePath,
      cause: describe(cause),
    })
  }
  finally {
    window.destroy()
    await unlink(sourcePath).catch(() => undefined)
  }

  return { canceled: false, filePath }
}
