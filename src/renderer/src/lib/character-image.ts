/**
 * Character portrait preparation: validate the chosen file and crop it to a square JPEG data URL.
 *
 * Images are kept small enough to live inside the SQLite graph like profile avatars, so no custom
 * protocol or CSP change is needed and the portrait is available the moment a character list loads.
 */

import { SCRIPT_CHARACTER_IMAGE_MAX_LENGTH } from '@shared/types'

const PORTRAIT_SIZE = 512
const MAX_SOURCE_BYTES = 12 * 1024 * 1024
const JPEG_QUALITIES = [0.86, 0.74, 0.6, 0.48] as const

export type CharacterImageErrorCode = 'invalid-type' | 'source-too-large' | 'decode-failed' | 'encoded-too-large'

export class CharacterImageError extends Error {
  readonly code: CharacterImageErrorCode

  constructor(code: CharacterImageErrorCode) {
    super(code)
    this.name = 'CharacterImageError'
    this.code = code
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new CharacterImageError('decode-failed'))
    reader.readAsDataURL(file)
  })
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new CharacterImageError('decode-failed'))
    image.src = src
  })
}

function cropToSquareJpeg(image: HTMLImageElement, quality: number): string {
  const side = Math.min(image.naturalWidth, image.naturalHeight)
  if (!side) {
    throw new CharacterImageError('decode-failed')
  }
  const canvas = document.createElement('canvas')
  canvas.width = PORTRAIT_SIZE
  canvas.height = PORTRAIT_SIZE
  const context = canvas.getContext('2d')
  if (!context) {
    throw new CharacterImageError('decode-failed')
  }
  context.drawImage(
    image,
    (image.naturalWidth - side) / 2,
    (image.naturalHeight - side) / 2,
    side,
    side,
    0,
    0,
    PORTRAIT_SIZE,
    PORTRAIT_SIZE,
  )
  return canvas.toDataURL('image/jpeg', quality)
}

export async function prepareCharacterImage(file: File): Promise<string> {
  if (!/^image\/(?:png|jpeg|webp)$/u.test(file.type)) {
    throw new CharacterImageError('invalid-type')
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new CharacterImageError('source-too-large')
  }
  const source = await readFileAsDataUrl(file)
  const image = await loadImage(source)
  for (const quality of JPEG_QUALITIES) {
    const encoded = cropToSquareJpeg(image, quality)
    if (encoded.length <= SCRIPT_CHARACTER_IMAGE_MAX_LENGTH) {
      return encoded
    }
  }
  throw new CharacterImageError('encoded-too-large')
}
