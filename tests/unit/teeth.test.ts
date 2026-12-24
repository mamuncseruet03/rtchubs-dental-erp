// @ts-nocheck
import { describe, expect, it } from 'vitest'
import { clinicalAt } from '@/components/patients/clinical-types'
import { patientAge } from '@/lib/patient-format'
import { ARCHES, isTooth, parseSurfaces, parseTeeth, toothKind } from '@/lib/teeth'

describe('teeth', () => {
  it('has 32 permanent and 20 primary teeth, in the order they are seen', () => {
    const { permanent, primary } = ARCHES
    expect([...permanent.upper, ...permanent.lower]).toHaveLength(32)
    expect([...primary.upper, ...primary.lower]).toHaveLength(20)
    expect(permanent.upper.slice(6, 10)).toEqual([12, 11, 21, 22])
    expect(primary.lower.slice(0, 2)).toEqual([85, 84])
  })

  it('knows a tooth and its kind', () => {
    expect([18, 55, 19, 56, 91, '11'].map(isTooth)).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
    ])
    expect([11, 23, 34, 46, 54].map(toothKind)).toEqual([
      'incisor',
      'canine',
      'premolar',
      'molar',
      'molar',
    ])
  })

  it('reads teeth out of free text', () => {
    expect(parseTeeth('14, 15;14 and 99')).toEqual([14, 15])
    expect(parseTeeth(null)).toEqual([])
  })
})

describe('patientAge', () => {
  it('counts whole years, or takes the age given', () => {
    const now = new Date('2026-12-23T00:00:00Z')
    expect(patientAge({ dateOfBirth: '1998-12-24' }, now)).toBe(27)
    expect(patientAge({ dateOfBirth: '1998-12-23' }, now)).toBe(28)
    expect(patientAge({ dateOfBirth: null, age: 40 }, now)).toBe(40)
    expect(patientAge({}, now)).toBeNull()
  })
})

describe('parseSurfaces', () => {
  it('reads the surfaces written after a tooth', () => {
    expect(parseSurfaces('17 (O, D)', 17)).toEqual(['occlusal', 'distal'])
    expect(parseSurfaces('17 (O), 27 (MO)', 27)).toEqual(['mesial', 'occlusal'])
    expect(parseSurfaces('17, 27 (MO)', 17)).toEqual([])
    expect(parseSurfaces(null, 17)).toEqual([])
  })
})

describe('clinicalAt', () => {
  const at = (day) => new Date(`${day}T23:59:59Z`)
  const data = {
    findings: [
      { id: 'f1', diagnosedDate: '2024-01-01T10:00:00Z', resolvedDate: '2024-03-01T10:00:00Z' },
    ],
    treatments: [
      {
        id: 't1',
        status: 'COMPLETED',
        createdAt: '2024-01-05T10:00:00Z',
        endTime: '2024-03-01T10:00:00Z',
      },
    ],
    plans: [
      {
        id: 'p1',
        createdAt: '2024-02-01T10:00:00Z',
        items: [
          { id: 'i1', status: 'COMPLETED', treatmentId: 't1', updatedAt: '2024-04-01T10:00:00Z' },
        ],
      },
    ],
  }
  it('undoes what had not happened yet', () => {
    const january = clinicalAt(data, at('2024-01-31'))
    expect(january.findings[0].resolvedDate).toBeNull()
    expect(january.treatments).toEqual([])
    expect(january.plans).toEqual([])
    const february = clinicalAt(data, at('2024-02-28'))
    expect(february.plans[0].items[0].status).toBe('PENDING')
    const march = clinicalAt(data, at('2024-03-02'))
    expect(march.findings[0].resolvedDate).not.toBeNull()
    expect(march.plans[0].items[0].status).toBe('COMPLETED')
    expect(march.treatments).toHaveLength(1)
  })
})
