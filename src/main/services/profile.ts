/**
 * Local author profile: a nickname, signature, preferred genre and optional avatar stored in the
 * single-row `app_profile` table. There is no account or sync; this is only what the workbench
 * shows on this device.
 */

import type { ProfileDto, ProfileGenre, ProfileUpdateInput } from '@shared/types'
import type { LocalStore, ProfileRecord } from '../data/store'
import {
  DEFAULT_PROFILE_GENRE,
  isProfileGenre,
  PROFILE_AVATAR_MAX_LENGTH,
  PROFILE_NICKNAME_MAX_LENGTH,
  PROFILE_SIGNATURE_MAX_LENGTH,
} from '@shared/types'
import { nowIso } from '@shared/utils/date'
import { DomainError } from './errors'

const AVATAR_DATA_URL = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/u

function toDto(record: ProfileRecord | null): ProfileDto {
  return {
    nickname: record?.nickname ?? '',
    signature: record?.signature ?? '',
    genre: record?.genre ?? DEFAULT_PROFILE_GENRE,
    avatar: record?.avatar ?? '',
    updatedAt: record?.updatedAt ?? null,
  }
}

function assertText(value: unknown, max: number, field: string): string {
  if (typeof value !== 'string') {
    throw new DomainError('INVALID_PROFILE_INPUT', { field })
  }
  const trimmed = value.trim()
  if (trimmed.length > max) {
    throw new DomainError('INVALID_PROFILE_INPUT', { field, max })
  }
  return trimmed
}

export async function getProfile(store: LocalStore): Promise<ProfileDto> {
  const state = await store.read()
  return toDto(state.profile)
}

export async function saveProfile(store: LocalStore, input: ProfileUpdateInput): Promise<ProfileDto> {
  if (!input || typeof input !== 'object') {
    throw new DomainError('INVALID_PROFILE_INPUT', { field: 'body' })
  }
  const nickname = assertText(input.nickname, PROFILE_NICKNAME_MAX_LENGTH, 'nickname')
  if (!nickname) {
    throw new DomainError('INVALID_PROFILE_INPUT', { field: 'nickname' })
  }
  const signature = assertText(input.signature, PROFILE_SIGNATURE_MAX_LENGTH, 'signature')
  if (!isProfileGenre(input.genre)) {
    throw new DomainError('INVALID_PROFILE_INPUT', { field: 'genre' })
  }
  const genre: ProfileGenre = input.genre
  if (typeof input.avatar !== 'string') {
    throw new DomainError('INVALID_PROFILE_INPUT', { field: 'avatar' })
  }
  const avatar = input.avatar
  if (avatar.length > 0 && (avatar.length > PROFILE_AVATAR_MAX_LENGTH || !AVATAR_DATA_URL.test(avatar))) {
    throw new DomainError('INVALID_PROFILE_INPUT', { field: 'avatar' })
  }

  return store.update((state) => {
    state.profile = {
      nickname,
      signature,
      genre,
      avatar,
      updatedAt: nowIso(),
    }
    return toDto(state.profile)
  })
}
