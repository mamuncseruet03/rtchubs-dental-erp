import { describe, expect, it } from 'vitest'
import { patientAge } from '@/lib/patient-format'
import { ARCHES, isTooth, parseTeeth, toothKind } from '@/lib/teeth'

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
