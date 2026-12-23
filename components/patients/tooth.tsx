'use client'

import { useId } from 'react'
import { isRight, isUpper, toothKind, type Surface, type ToothKind } from '@/lib/teeth'
import { cn } from '@/lib/utils'

/** How a finding, or planned or performed work, is drawn on a tooth. */
export type MarkShape =
  | 'surface'
  | 'crown'
  | 'ring'
  | 'canal'
  | 'post'
  | 'pulp'
  | 'apexSmall'
  | 'apexMedium'
  | 'apexLarge'
  | 'gone'
  | 'extract'
  | 'crack'
  | 'rotate'
  | 'shift'
  | 'unerupted'
  | 'screw'
  | 'bracket'
  | 'gum'
  | 'wave'
  | 'none'

export interface Mark {
  shape: MarkShape
  color: string
  surfaces?: Surface[]
}

export const CONDITIONS: Record<string, { shape: MarkShape; color: string }> = {
  PULPITIS: { shape: 'pulp', color: '#dc2626' },
  CARIES: { shape: 'surface', color: '#dc2626' },
  INCIPIENT_CARIES: { shape: 'surface', color: '#f59e0b' },
  PIGMENTATION: { shape: 'surface', color: '#92400e' },
  FRACTURED: { shape: 'crack', color: '#be185d' },
  MISSING: { shape: 'gone', color: '#6b7280' },
  PERIAPICAL_SMALL: { shape: 'apexSmall', color: '#b91c1c' },
  PERIAPICAL_MEDIUM: { shape: 'apexMedium', color: '#b91c1c' },
  PERIAPICAL_LARGE: { shape: 'apexLarge', color: '#b91c1c' },
  ABSCESS: { shape: 'apexLarge', color: '#c2410c' },
  ROTATED: { shape: 'rotate', color: '#7c3aed' },
  DISPLACED: { shape: 'shift', color: '#d97706' },
  UNERUPTED: { shape: 'unerupted', color: '#64748b' },
  SENSITIVE: { shape: 'wave', color: '#0891b2' },
  FILLED: { shape: 'surface', color: '#2563eb' },
  INLAY: { shape: 'surface', color: '#0d9488' },
  VENEER: { shape: 'crown', color: '#a78bfa' },
  CROWN: { shape: 'crown', color: '#eab308' },
  BRIDGE: { shape: 'crown', color: '#f97316' },
  DENTURE: { shape: 'crown', color: '#ec4899' },
  IMPLANT: { shape: 'screw', color: '#7c3aed' },
  ROOT_CANAL: { shape: 'canal', color: '#db2777' },
  POST: { shape: 'post', color: '#475569' },
  BRACKET: { shape: 'bracket', color: '#334155' },
  SEALANT: { shape: 'surface', color: '#16a34a' },
  PERIODONTAL: { shape: 'gum', color: '#e11d48' },
  MOBILITY: { shape: 'wave', color: '#4f46e5' },
  EXTRACTION: { shape: 'gone', color: '#374151' },
}

const PLANNED = '#2563eb'
const PERFORMED = '#16a34a'

/** Planned work is blue and performed work green, drawn by what it is. */
export function procedureMark(
  procedure: { name: string; category: string },
  performed: boolean
): Mark {
  const color = performed ? PERFORMED : PLANNED
  const shape: MarkShape = /extract/i.test(procedure.name)
    ? 'extract'
    : /implant(?! crown)/i.test(procedure.name)
      ? 'screw'
      : (({
          RESTORATIVE: 'surface',
          PREVENTIVE: 'surface',
          PROSTHODONTIC: 'ring',
          COSMETIC: 'ring',
          ENDODONTIC: 'canal',
          PERIODONTIC: 'gum',
          ORTHODONTIC: 'bracket',
        }[procedure.category] as MarkShape | undefined) ?? 'none')
  return { shape, color }
}

// Drawn for an upper tooth, roots up, in a box of 40 by 84; lower ones are flipped.
const CROWN: Record<ToothKind, string> = {
  incisor: 'M12 52 C9 60 9 70 10 77 Q20 81 30 77 C31 70 31 60 28 52 Q20 47 12 52 Z',
  canine: 'M12 52 C9 59 9 67 11 72 L20 81 L29 72 C31 67 31 59 28 52 Q20 47 12 52 Z',
  premolar: 'M11 52 C8 60 8 68 10 76 Q15 81 20 76 Q25 81 30 76 C32 68 32 60 29 52 Q20 48 11 52 Z',
  molar:
    'M5 52 C1 60 2 70 5 77 Q10 82 15 78 Q20 74 25 78 Q30 82 35 77 C38 70 39 60 35 52 Q20 47 5 52 Z',
}
const SINGLE_ROOT = 'M12 52 C13 34 16 14 20 9 C24 14 27 34 28 52 Q20 47 12 52 Z'
const UPPER_MOLAR_ROOTS =
  'M6 52 C5 36 7 20 11 12 C14 23 15 32 17 40 C18 30 19 21 20 16 C21 21 22 30 23 40 C25 32 26 23 29 12 C33 20 35 36 34 52 Q20 47 6 52 Z'
const LOWER_MOLAR_ROOTS =
  'M6 52 C5 36 7 20 12 12 C15 23 17 32 20 38 C23 32 25 23 28 12 C33 20 35 36 34 52 Q20 47 6 52 Z'

const PRESENT = 'fill-white stroke-slate-500 dark:fill-slate-200'

interface ToothSideProps {
  number: number
  marks: Mark[]
  className?: string
}

/** A tooth from the front. */
export function ToothSide({ number, marks, className }: ToothSideProps) {
  const kind = toothKind(number)
  const upper = isUpper(number)
  const molar = kind === 'molar'
  const apexes = !molar
    ? [[20, 10]]
    : upper
      ? [
          [11, 13],
          [20, 17],
          [29, 13],
        ]
      : [
          [12, 13],
          [28, 13],
        ]
  const has = (shape: MarkShape) => marks.find((m) => m.shape === shape)
  const gone = has('gone')
  const unerupted = has('unerupted')
  const screw = has('screw')
  const roots = !molar ? SINGLE_ROOT : upper ? UPPER_MOLAR_ROOTS : LOWER_MOLAR_ROOTS

  const draw = ({ shape, color }: Mark, key: number) => {
    const line = { stroke: color, fill: 'none', strokeWidth: 2.2, strokeLinecap: 'round' as const }
    const apex = { apexSmall: 3, apexMedium: 5, apexLarge: 7.5 }[shape as string]
    if (apex) {
      return apexes.map(([x, y]) => (
        <circle key={`${key}-${x}`} cx={x} cy={y} r={apex} fill={color} opacity={0.75} />
      ))
    }
    switch (shape) {
      case 'crown':
        return <path key={key} d={CROWN[kind]} fill={color} opacity={0.65} />
      case 'ring':
        return <path key={key} d={CROWN[kind]} {...line} />
      case 'canal':
        return apexes.map(([x, y]) => (
          <path key={`${key}-${x}`} d={`M20 60 Q${x} 44 ${x} ${y + 3}`} {...line} />
        ))
      case 'post':
        return <path key={key} d="M20 66 V30" {...line} strokeWidth={4} />
      case 'pulp':
        return <ellipse key={key} cx={20} cy={60} rx={molar ? 8 : 4.5} ry={6} fill={color} />
      case 'gone':
      case 'extract':
        return <path key={key} d="M8 14 L32 76 M32 14 L8 76" {...line} />
      case 'crack':
        return <path key={key} d="M17 44 L22 53 L17 60 L23 67 L19 76" {...line} />
      case 'rotate':
        return (
          <path key={key} d="M29 60 A9 9 0 1 1 24 53 M24 53 L18.5 51.5 M24 53 L21.5 58" {...line} />
        )
      case 'shift':
        return (
          <path
            key={key}
            d="M8 64 H32 M8 64 L13 60 M8 64 L13 68 M32 64 L27 60 M32 64 L27 68"
            {...line}
          />
        )
      case 'bracket':
        return (
          <g key={key} stroke={color} fill="none" strokeWidth={2}>
            <path d="M0 65 H40" />
            <rect x={15} y={60} width={10} height={10} fill={color} />
          </g>
        )
      case 'gum':
        return <path key={key} d="M3 50 Q12 40 20 48 Q28 40 37 50" {...line} />
      case 'wave':
        return <path key={key} d="M4 58 Q0 64 4 70 M36 58 Q40 64 36 70" {...line} />
      default:
        return null
    }
  }

  return (
    <svg viewBox="0 0 40 84" className={className} aria-hidden="true">
      <g transform={upper ? undefined : 'matrix(1 0 0 -1 0 84)'}>
        {screw ? (
          <path
            d="M16 50 V16 L20 10 L24 16 V50 M13 44 L27 40 M13 36 L27 32 M13 28 L27 24"
            fill="none"
            stroke={screw.color}
            strokeWidth={2.2}
          />
        ) : (
          <path
            d={roots}
            className={PRESENT}
            opacity={gone ? 0.25 : 1}
            strokeDasharray={unerupted ? '3 2' : undefined}
          />
        )}
        <path
          d={CROWN[kind]}
          className={PRESENT}
          opacity={gone ? 0.25 : 1}
          strokeDasharray={unerupted ? '3 2' : undefined}
        />
        {unerupted && <path d="M0 80 H40" stroke={unerupted.color} strokeWidth={2.5} />}
        {marks.map(draw)}
      </g>
    </svg>
  )
}

const OUTLINE: Record<ToothKind, React.ReactNode> = {
  incisor: <rect x={3} y={8} width={34} height={24} rx={8} />,
  canine: <path d="M20 3 Q31 9 36 20 Q31 31 20 37 Q9 31 4 20 Q9 9 20 3 Z" />,
  premolar: <ellipse cx={20} cy={20} rx={14} ry={17} />,
  molar: <rect x={3} y={3} width={34} height={34} rx={10} />,
}
const AREAS = {
  top: '0,0 40,0 27,13 13,13',
  right: '40,0 40,40 27,27 27,13',
  bottom: '0,40 40,40 27,27 13,27',
  left: '0,0 0,40 13,27 13,13',
  middle: '13,13 27,13 27,27 13,27',
}

/** Which part of the view from above is which surface. */
function layout(number: number): Record<keyof typeof AREAS, Surface> {
  const upper = isUpper(number)
  const right = isRight(number)
  return {
    top: upper ? 'buccal' : 'lingual',
    bottom: upper ? 'lingual' : 'buccal',
    left: right ? 'distal' : 'mesial',
    right: right ? 'mesial' : 'distal',
    middle: 'occlusal',
  }
}

interface ToothTopProps {
  number: number
  marks: Mark[]
  selected: Set<Surface>
  label: (surface: Surface) => string
  onSurface?: (surface: Surface) => void
}

/** A tooth from above, in its five surfaces. */
export function ToothTop({ number, marks, selected, label, onSurface }: ToothTopProps) {
  const id = useId()
  const outline = OUTLINE[toothKind(number)]
  const gone = marks.some((m) => m.shape === 'gone')
  return (
    <svg viewBox="0 0 40 40" className={cn('h-7 w-7 sm:h-8 sm:w-8', gone && 'opacity-25')}>
      <clipPath id={id}>{outline}</clipPath>
      <g clipPath={`url(#${id})`}>
        {Object.entries(layout(number)).map(([area, surface]) => {
          const mark = marks.find(
            (m) => m.shape === 'surface' && (m.surfaces ?? ['occlusal']).includes(surface)
          )
          return (
            <polygon
              key={area}
              points={AREAS[area as keyof typeof AREAS]}
              className={cn(
                'stroke-slate-400',
                !mark && 'fill-white dark:fill-slate-200',
                selected.has(surface) && 'fill-sky-300 dark:fill-sky-300',
                onSurface && 'cursor-pointer hover:opacity-70'
              )}
              fill={mark?.color}
              onClick={
                onSurface &&
                ((e) => {
                  e.stopPropagation()
                  onSurface(surface)
                })
              }
            >
              <title>{label(surface)}</title>
            </polygon>
          )
        })}
      </g>
      <g className="pointer-events-none fill-none stroke-slate-500" strokeWidth={1.5}>
        {outline}
      </g>
    </svg>
  )
}
