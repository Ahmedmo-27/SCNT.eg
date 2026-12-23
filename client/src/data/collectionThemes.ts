import type { CollectionId } from '../types/catalog'

/** Visual tokens for immersive collection backdrops — keep opacity low for visual control. */
export const collectionTheme = {
  executive: {
    /** High-impact UI (sweeps, chromatic accents) */
    vivid: '#2e5a88',
    /** Grid stroke — executive line */
    gridStroke: '#7a8fa3',
    gridStrokeOpacity: 0.18,
    coolMistTop: 'rgba(180, 198, 220, 0.22)',
    coolMistMid: 'rgba(210, 218, 232, 0.12)',
    coolMistBottom: 'transparent',
  },
  explorer: {
    vivid: '#006d6d',
    wave: '#3d8b8b',
    horizon: 'rgba(61, 139, 139, 0.12)',
    spray: 'rgba(125, 211, 252, 0.08)',
  },
  charmer: {
    vivid: '#b92d5d',
    /** Magenta dusk — cursor bloom follows the gaze */
    bloomFollow: 'rgba(139, 61, 92, 0.075)',
    veil: 'rgba(90, 40, 65, 0.075)',
    /** Soft candle core — very low opacity */
    candleCore: 'rgba(255, 214, 178, 0.07)',
    /** Table / low horizon warmth */
    amberTable: 'rgba(72, 28, 48, 0.11)',
    bokeh: 'rgba(255, 198, 175, 0.16)',
  },
  icon: {
    vivid: '#d4af37',
    starAccent: '#b89b5e',
    gold: 'rgba(184, 155, 94, 0.22)',
    goldDeep: 'rgba(160, 120, 55, 0.12)',
    shine: 'rgba(255, 248, 230, 0.35)',
  },
} as const

export type CollectionThemeId = keyof typeof collectionTheme

export function getCollectionVivid(id: CollectionId): string {
  return collectionTheme[id].vivid
}

/** Colour of the perfume itself, taken from the bottle photos */
export const perfumeTint: Record<CollectionId, string> = {
  executive: '#8fb0c9',
  explorer: '#5fbcb8',
  charmer: '#a8520c',
  icon: '#cf9a3a',
}
