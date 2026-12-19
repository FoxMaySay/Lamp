<script setup lang="ts">
/**
 * Framing schematic for one shot type, drawn with currentColor so light and dark themes share the
 * same artwork.
 *
 * Every diagram is the same 16:10 screen with the same corner marks, and the subject is one shared
 * figure scaled and cropped per shot, so the framing reads as a change of camera rather than a
 * change of artwork. `pen` keeps the line weight constant across scales, and the ids from `useId`
 * keep the clip path and the figure definitions collision-free when several diagrams share a page.
 */

import type { ShotType } from '@shared/types'
import { computed, useId } from 'vue'

const props = defineProps<{
  shot: ShotType
}>()

const uid = useId()
const clipId = computed(() => `shot-clip-${uid}`)
const bodyId = computed(() => `shot-body-${uid}`)
const cameraId = computed(() => `shot-camera-${uid}`)

function place(x: number, y: number, scale: number): string {
  return `translate(${x} ${y}) scale(${scale})`
}

function pen(scale: number): number {
  return Number((1.5 / scale).toFixed(3))
}
</script>

<template>
  <svg
    viewBox="0 0 240 150"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <defs>
      <clipPath :id="clipId">
        <rect x="8" y="8" width="224" height="134" rx="10" />
      </clipPath>

      <!-- Standing figure, 198 units tall with the feet at y=198 and the head top at y=0. -->
      <g :id="bodyId">
        <path d="M0 0c7.5 0 13 6.5 13 15.5 0 7.5-3.5 13.5-8 17l0 4c7 2 16 4 20 11.5l4.5 55c0 7.5-6 7.5-6 0L21 64l-2.5 34 1.5 24 1.5 64 5.5 12h-11.5l-5-12L4 128h-8l-6.5 58-5 12h-11.5l5.5-12 1.5-64 1.5-24L-21 64l2.5 39c0 7.5-6 7.5-6 0L-25 48c4-7.5 13-9.5 20-11.5l0-4c-4.5-3.5-8-9.5-8-17C-13 6.5-7.5 0 0 0z" />
      </g>

      <!-- Film camera pointing right, used to mark where the camera sits in the angle shots. -->
      <g :id="cameraId">
        <rect x="-13" y="-7" width="18" height="14" rx="3" />
        <path d="M5-5l9-4v18l-9-4z" />
        <circle cx="-9" cy="-12" r="5" />
        <circle cx="1" cy="-12" r="5" />
      </g>
    </defs>

    <rect x="8" y="8" width="224" height="134" rx="10" fill="currentColor" fill-opacity="0.04" stroke-opacity="0.22" />

    <g :clip-path="`url(#${clipId})`">
      <!-- Extreme wide: a tiny figure under a tall sky. -->
      <template v-if="props.shot === 'extreme-wide'">
        <path d="M8 108 46 80l24 16 34-30 34 28 28-16 66 34v30H8z" fill="currentColor" fill-opacity="0.07" stroke-opacity="0.38" />
        <path d="M8 128 58 106l34 16 42-14 98 22v12H8z" fill="currentColor" fill-opacity="0.1" stroke-opacity="0.42" />
        <circle cx="186" cy="40" r="11" stroke-opacity="0.5" />
        <path d="M26 38h30M44 50h20" stroke-opacity="0.28" />
        <path d="M8 134h224" stroke-opacity="0.35" />
        <ellipse cx="116" cy="134.5" rx="9" ry="1.6" fill="currentColor" fill-opacity="0.24" stroke="none" />
        <use :href="`#${bodyId}`" :transform="place(116, 107.3, 0.135)" :stroke-width="pen(0.135)" fill="currentColor" fill-opacity="0.3" />
      </template>

      <!-- Wide: the figure is small but the setting still carries the frame. -->
      <template v-else-if="props.shot === 'wide'">
        <path d="M8 116 54 88l30 16 44-30 48 28 56-18v58H8z" fill="currentColor" fill-opacity="0.07" stroke-opacity="0.38" />
        <circle cx="188" cy="98" r="15" fill="currentColor" fill-opacity="0.1" stroke-opacity="0.5" />
        <path d="M188 113v13" stroke-opacity="0.5" />
        <path d="M8 126h224" stroke-opacity="0.32" />
        <ellipse cx="102" cy="126.5" rx="16" ry="2.2" fill="currentColor" fill-opacity="0.22" stroke="none" />
        <use :href="`#${bodyId}`" :transform="place(102, 62.6, 0.32)" :stroke-width="pen(0.32)" fill="currentColor" fill-opacity="0.2" />
      </template>

      <!-- Full: head to feet inside the frame with air around the body. -->
      <template v-else-if="props.shot === 'full'">
        <path d="M8 96h224" stroke-opacity="0.16" />
        <path d="M8 134h224" stroke-opacity="0.32" />
        <ellipse cx="120" cy="134.5" rx="27" ry="3" fill="currentColor" fill-opacity="0.2" stroke="none" />
        <use :href="`#${bodyId}`" :transform="place(120, 19.2, 0.58)" :stroke-width="pen(0.58)" fill="currentColor" fill-opacity="0.17" />
      </template>

      <!-- Medium: cut at the knees. -->
      <template v-else-if="props.shot === 'medium'">
        <circle cx="120" cy="78" r="56" fill="currentColor" fill-opacity="0.05" stroke="none" />
        <path d="M8 126h224" stroke-opacity="0.16" />
        <use :href="`#${bodyId}`" :transform="place(120, 14, 0.9)" :stroke-width="pen(0.9)" fill="currentColor" fill-opacity="0.17" />
      </template>

      <!-- Medium close: cut at the waist. -->
      <template v-else-if="props.shot === 'medium-close'">
        <circle cx="120" cy="76" r="60" fill="currentColor" fill-opacity="0.05" stroke="none" />
        <use :href="`#${bodyId}`" :transform="place(120, 20, 1.4)" :stroke-width="pen(1.4)" fill="currentColor" fill-opacity="0.17" />
      </template>

      <!-- Close: chest up. -->
      <template v-else-if="props.shot === 'close'">
        <circle cx="120" cy="74" r="64" fill="currentColor" fill-opacity="0.05" stroke="none" />
        <use :href="`#${bodyId}`" :transform="place(120, 24, 1.95)" :stroke-width="pen(1.95)" fill="currentColor" fill-opacity="0.17" />
      </template>

      <!-- Close-up: the face fills the frame. -->
      <template v-else-if="props.shot === 'close-up'">
        <circle cx="120" cy="72" r="70" fill="currentColor" fill-opacity="0.05" stroke="none" />
        <use :href="`#${bodyId}`" :transform="place(120, 12, 3.2)" :stroke-width="pen(3.2)" fill="currentColor" fill-opacity="0.17" />
      </template>

      <!-- Extreme close-up: one eye fills the frame. -->
      <template v-else-if="props.shot === 'extreme-close-up'">
        <path d="M46 48c28-16 72-18 108-8" stroke-width="2.6" stroke-opacity="0.85" />
        <path d="M52 84c20-26 74-28 104-4-22 24-76 28-104 4z" fill="currentColor" fill-opacity="0.08" />
        <circle cx="106" cy="80" r="18" fill="currentColor" fill-opacity="0.18" />
        <circle cx="106" cy="80" r="7" fill="currentColor" stroke="none" />
        <path d="M52 84c20-26 74-28 104-4" stroke-width="2.4" />
        <path d="M150 74l10-9M138 64l7-11M122 58l3-12" stroke-opacity="0.6" />
        <path d="M74 108c14 8 34 10 52 6" stroke-opacity="0.3" />
      </template>

      <!-- Over the shoulder: a dark foreground back of the head, the other person facing us. -->
      <template v-else-if="props.shot === 'over-shoulder'">
        <path d="M8 118h224" stroke-opacity="0.16" />
        <use :href="`#${bodyId}`" :transform="place(162, 28, 0.82)" :stroke-width="pen(0.82)" fill="currentColor" fill-opacity="0.15" />
        <path d="M90 72 148 48" stroke-opacity="0.34" stroke-dasharray="3 5" />
        <use :href="`#${bodyId}`" :transform="place(56, 46, 2.2)" :stroke-width="pen(2.2)" fill="currentColor" fill-opacity="0.3" />
      </template>

      <!-- Reverse: the same setup mirrored, so the camera has turned around. -->
      <template v-else-if="props.shot === 'reverse'">
        <g transform="translate(240 0) scale(-1 1)">
          <path d="M8 118h224" stroke-opacity="0.16" />
          <use :href="`#${bodyId}`" :transform="place(162, 28, 0.82)" :stroke-width="pen(0.82)" fill="currentColor" fill-opacity="0.15" />
          <path d="M90 72 148 48" stroke-opacity="0.34" stroke-dasharray="3 5" />
          <use :href="`#${bodyId}`" :transform="place(56, 46, 2.2)" :stroke-width="pen(2.2)" fill="currentColor" fill-opacity="0.3" />
        </g>
      </template>

      <!-- POV: the camera is the eye, with a focus bracket on what is being looked at. -->
      <template v-else-if="props.shot === 'pov'">
        <path d="M8 142 92 98M232 142 148 98" stroke-opacity="0.3" stroke-dasharray="4 5" />
        <use :href="`#${bodyId}`" :transform="place(120, 34, 1.05)" :stroke-width="pen(1.05)" fill="currentColor" fill-opacity="0.17" />
        <path d="M82 46V32h14M158 46V32h-14M82 82v14h14M158 82v14h-14" stroke-width="1.9" stroke-opacity="0.8" />
      </template>

      <!-- Low angle: the camera sits near the ground and looks up at the subject. -->
      <template v-else-if="props.shot === 'low-angle'">
        <path d="M8 132h224" stroke-opacity="0.32" />
        <ellipse cx="120" cy="132.5" rx="27" ry="3" fill="currentColor" fill-opacity="0.2" stroke="none" />
        <use :href="`#${bodyId}`" :transform="place(120, 13.2, 0.6)" :stroke-width="pen(0.6)" fill="currentColor" fill-opacity="0.17" />
        <use :href="`#${cameraId}`" transform="translate(42 116) rotate(-42)" fill="currentColor" fill-opacity="0.14" />
        <path d="M60 100 90 70" stroke-opacity="0.45" stroke-dasharray="3 5" />
      </template>

      <!-- High angle: the camera looks down on the subject and the ground opens up. -->
      <template v-else-if="props.shot === 'high-angle'">
        <ellipse cx="120" cy="128" rx="42" ry="8" fill="currentColor" fill-opacity="0.08" stroke-opacity="0.3" />
        <use :href="`#${bodyId}`" :transform="place(120, 29, 0.5)" :stroke-width="pen(0.5)" fill="currentColor" fill-opacity="0.17" />
        <use :href="`#${cameraId}`" transform="translate(42 34) rotate(42)" fill="currentColor" fill-opacity="0.14" />
        <path d="M60 50 90 80" stroke-opacity="0.45" stroke-dasharray="3 5" />
      </template>
    </g>

    <path d="M8 30V18a10 10 0 0 1 10-10h12M210 8h12a10 10 0 0 1 10 10v12M232 120v12a10 10 0 0 1-10 10h-12M30 142H18a10 10 0 0 1-10-10v-12" stroke-width="1.9" stroke-opacity="0.7" />
  </svg>
</template>
