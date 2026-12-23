/**
 * Teeth by their FDI number: the first digit is the quarter of the mouth (1-4
 * permanent, 5-8 primary), the second counts from the middle. In the order
 * they are drawn, seen from in front of the patient.
 */
const row = (right: number, left: number, count: number) => [
  ...Array.from({ length: count }, (_, i) => right * 10 + count - i),
  ...Array.from({ length: count }, (_, i) => left * 10 + i + 1),
]

export const ARCHES = {
  permanent: { upper: row(1, 2, 8), lower: row(4, 3, 8) },
  primary: { upper: row(5, 6, 5), lower: row(8, 7, 5) },
}
export type Dentition = keyof typeof ARCHES

const ALL = new Set(Object.values(ARCHES).flatMap((a) => [...a.upper, ...a.lower]))

export const isTooth = (n: unknown): n is number => typeof n === 'number' && ALL.has(n)
export const isPrimary = (n: number) => n > 50
export const isUpper = (n: number) => [1, 2, 5, 6].includes(Math.floor(n / 10))
/** On the patient's right, so drawn on the left. */
export const isRight = (n: number) => [1, 4, 5, 8].includes(Math.floor(n / 10))

export type ToothKind = 'incisor' | 'canine' | 'premolar' | 'molar'

export function toothKind(n: number): ToothKind {
  const place = n % 10
  if (place <= 2) return 'incisor'
  if (place === 3) return 'canine'
  return place <= 5 && !isPrimary(n) ? 'premolar' : 'molar'
}

/** The teeth named in a plan's or treatment's free text ("14, 15"). */
export function parseTeeth(text: string | null | undefined): number[] {
  return [...new Set((text?.match(/\b\d{2}\b/g) ?? []).map(Number).filter(isTooth))]
}

export const SURFACES = ['mesial', 'distal', 'occlusal', 'buccal', 'lingual'] as const
export type Surface = (typeof SURFACES)[number]

const LETTERS: Record<string, Surface> = {
  M: 'mesial',
  D: 'distal',
  O: 'occlusal',
  B: 'buccal',
  L: 'lingual',
}

/** The surfaces named after a tooth, as in "17 (O, D)"; none if it has none. */
export function parseSurfaces(text: string | null | undefined, tooth: number): Surface[] {
  const named = text?.match(new RegExp(`\\b${tooth}\\s*\\(([MDOBL,\\s]+)\\)`))?.[1] ?? ''
  return [...new Set((named.match(/[MDOBL]/g) ?? []).map((letter) => LETTERS[letter]))]
}
