/**
 * RFC 9562 UUIDv7 generation.
 *
 * The 48-bit millisecond timestamp keeps ids lexicographically ordered by creation time; calls in
 * the same millisecond increment the random tail instead of drawing new bytes, so consecutive ids
 * are strictly increasing. `globalThis.crypto` exists in both Node and Chromium, so main and the
 * renderer generate identical ids.
 */

const UUID_BYTE_LENGTH = 16
const RANDOM_BYTE_LENGTH = 10
const VERSION_NIBBLE = 0x7
const VARIANT_BITS = 0b10
const MAX_TIMESTAMP_PART = 0x10000

const lastRandomBytes = new Uint8Array(RANDOM_BYTE_LENGTH)
const lastRandomView = new DataView(lastRandomBytes.buffer)
let lastTimestampMs = -1

function incrementRandom(): void {
  for (let index = RANDOM_BYTE_LENGTH - 1; index >= 0; index -= 1) {
    const current = lastRandomView.getUint8(index)
    if (current < 0xFF) {
      lastRandomView.setUint8(index, current + 1)
      return
    }
    lastRandomView.setUint8(index, 0)
  }
  globalThis.crypto.getRandomValues(lastRandomBytes)
}

export function uuid7(): string {
  const timestampMs = Date.now()
  if (timestampMs === lastTimestampMs) {
    incrementRandom()
  }
  else {
    lastTimestampMs = timestampMs
    globalThis.crypto.getRandomValues(lastRandomBytes)
  }

  const bytes = new Uint8Array(UUID_BYTE_LENGTH)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, Math.floor(timestampMs / MAX_TIMESTAMP_PART))
  view.setUint16(4, timestampMs % MAX_TIMESTAMP_PART)

  view.setUint8(6, (VERSION_NIBBLE << 4) | (lastRandomView.getUint8(0) & 0x0F))
  view.setUint8(7, lastRandomView.getUint8(1))
  view.setUint8(8, (VARIANT_BITS << 6) | (lastRandomView.getUint8(2) & 0x3F))
  for (let index = 0; index < RANDOM_BYTE_LENGTH - 3; index += 1) {
    view.setUint8(9 + index, lastRandomView.getUint8(3 + index))
  }

  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value)
}
