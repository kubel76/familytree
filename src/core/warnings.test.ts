import { describe, expect, it } from 'vitest'
import type { GenealogyDate } from './dates.ts'
import type { Event, EventType, ParentLink, Person, Sex } from './types.ts'
import { findDateWarnings, type DateWarning, type WarningCode } from './warnings.ts'

function person(id: string, sex: Sex = 'unknown'): Person {
  return { id, lastName: '', firstName: id, sex }
}

let eventCounter = 0

function event(
  personId: string,
  type: EventType,
  date: GenealogyDate | undefined,
  isPrimary = true,
): Event {
  eventCounter += 1
  return { id: `e${eventCounter}`, personId, type, date, isPrimary }
}

function link(parentId: string, childId: string, type: ParentLink['type'] = 'biological'): ParentLink {
  return { parentId, childId, type }
}

function exact(value: string): GenealogyDate {
  return { qualifier: 'exact', value }
}

function about(value: string): GenealogyDate {
  return { qualifier: 'about', value }
}

function warningCodes(warnings: DateWarning[]): WarningCode[] {
  return warnings.map((warning) => warning.code)
}

describe('findDateWarnings: death before birth and age over 120', () => {
  it('returns no warnings for plausible dates', () => {
    const warnings = findDateWarnings({
      persons: [person('p')],
      events: [event('p', 'birth', exact('1850-03-12')), event('p', 'death', exact('1920-05-01'))],
      parentLinks: [],
    })
    expect(warnings).toEqual([])
  })

  it('warns when death is guaranteed before birth', () => {
    const warnings = findDateWarnings({
      persons: [person('p')],
      events: [event('p', 'birth', exact('1850')), event('p', 'death', exact('1840'))],
      parentLinks: [],
    })
    expect(warnings).toEqual([{ code: 'death-before-birth', personId: 'p' }])
  })

  it('does not warn when partial death and birth intervals overlap', () => {
    const sameYear = findDateWarnings({
      persons: [person('p')],
      events: [event('p', 'birth', exact('1850')), event('p', 'death', exact('1850'))],
      parentLinks: [],
    })
    expect(sameYear).toEqual([])

    const aboutOverlap = findDateWarnings({
      persons: [person('p')],
      events: [event('p', 'birth', about('1850')), event('p', 'death', exact('1845'))],
      parentLinks: [],
    })
    expect(aboutOverlap).toEqual([])
  })

  it('warns for before/after and about dates only when the violation is guaranteed', () => {
    const beforeDeath = findDateWarnings({
      persons: [person('p')],
      events: [
        event('p', 'birth', exact('1850')),
        event('p', 'death', { qualifier: 'before', value: '1850' }),
      ],
      parentLinks: [],
    })
    expect(warningCodes(beforeDeath)).toEqual(['death-before-birth'])

    const aboutBirth = findDateWarnings({
      persons: [person('p')],
      events: [event('p', 'birth', about('1850')), event('p', 'death', exact('1840'))],
      parentLinks: [],
    })
    expect(warningCodes(aboutBirth)).toEqual(['death-before-birth'])
  })

  it('warns when minimum possible age exceeds 120', () => {
    const at121 = findDateWarnings({
      persons: [person('p')],
      events: [
        event('p', 'birth', exact('1900-12-31')),
        event('p', 'death', exact('2021-01-01')),
      ],
      parentLinks: [],
    })
    expect(warningCodes(at121)).toEqual(['age-over-120'])

    const at120 = findDateWarnings({
      persons: [person('p')],
      events: [
        event('p', 'birth', exact('1900-12-31')),
        event('p', 'death', exact('2020-12-31')),
      ],
      parentLinks: [],
    })
    expect(at120).toEqual([])
  })

  it('handles partial and approximate dates for age over 120', () => {
    const yearSpan = findDateWarnings({
      persons: [person('p')],
      events: [event('p', 'birth', exact('1900')), event('p', 'death', exact('2021'))],
      parentLinks: [],
    })
    expect(warningCodes(yearSpan)).toEqual(['age-over-120'])

    const yearExact120 = findDateWarnings({
      persons: [person('p')],
      events: [event('p', 'birth', exact('1900')), event('p', 'death', exact('2020'))],
      parentLinks: [],
    })
    expect(yearExact120).toEqual([])

    const aboutNotGuaranteed = findDateWarnings({
      persons: [person('p')],
      events: [event('p', 'birth', about('1900')), event('p', 'death', exact('2021'))],
      parentLinks: [],
    })
    expect(aboutNotGuaranteed).toEqual([])

    const aboutGuaranteed = findDateWarnings({
      persons: [person('p')],
      events: [event('p', 'birth', about('1900')), event('p', 'death', exact('2026'))],
      parentLinks: [],
    })
    expect(warningCodes(aboutGuaranteed)).toEqual(['age-over-120'])
  })

  it('uses only primary birth and death events', () => {
    const warnings = findDateWarnings({
      persons: [person('p')],
      events: [
        event('p', 'birth', exact('1850'), true),
        event('p', 'death', exact('1840'), false),
        event('p', 'death', exact('1920'), true),
      ],
      parentLinks: [],
    })
    expect(warnings).toEqual([])
  })

  it('ignores events without dates and non birth/death types', () => {
    const warnings = findDateWarnings({
      persons: [person('p')],
      events: [
        event('p', 'birth', undefined),
        event('p', 'death', exact('1840')),
        event('p', 'burial', exact('1800')),
        { id: 'u', unionId: 'u1', type: 'death', date: exact('1800'), isPrimary: true },
      ],
      parentLinks: [],
    })
    expect(warnings).toEqual([])
  })
})

describe('findDateWarnings: parent age at child birth', () => {
  it('warns when a parent is definitely younger than 12', () => {
    const warnings = findDateWarnings({
      persons: [person('parent'), person('child')],
      events: [
        event('parent', 'birth', exact('1900-01-01')),
        event('child', 'birth', exact('1911-12-31')),
      ],
      parentLinks: [link('parent', 'child')],
    })
    expect(warnings).toEqual([{ code: 'parent-too-young', personId: 'child', parentId: 'parent' }])
  })

  it('does not warn at exactly 12 years', () => {
    const warnings = findDateWarnings({
      persons: [person('parent'), person('child')],
      events: [
        event('parent', 'birth', exact('1900-01-01')),
        event('child', 'birth', exact('1912-01-01')),
      ],
      parentLinks: [link('parent', 'child')],
    })
    expect(warnings).toEqual([])
  })

  it('checks partial dates for too-young parents', () => {
    const warning = findDateWarnings({
      persons: [person('parent'), person('child')],
      events: [event('parent', 'birth', exact('1900')), event('child', 'birth', exact('1911'))],
      parentLinks: [link('parent', 'child')],
    })
    expect(warningCodes(warning)).toEqual(['parent-too-young'])

    const noWarning = findDateWarnings({
      persons: [person('parent'), person('child')],
      events: [event('parent', 'birth', exact('1900')), event('child', 'birth', exact('1912'))],
      parentLinks: [link('parent', 'child')],
    })
    expect(noWarning).toEqual([])
  })

  it('warns when a parent is definitely older than 70', () => {
    const warnings = findDateWarnings({
      persons: [person('parent'), person('child')],
      events: [
        event('parent', 'birth', exact('1900-12-31')),
        event('child', 'birth', exact('1971-01-01')),
      ],
      parentLinks: [link('parent', 'child')],
    })
    expect(warnings).toEqual([{ code: 'parent-too-old', personId: 'child', parentId: 'parent' }])
  })

  it('does not warn at exactly 70 years', () => {
    const warnings = findDateWarnings({
      persons: [person('parent'), person('child')],
      events: [
        event('parent', 'birth', exact('1900-12-31')),
        event('child', 'birth', exact('1970-12-31')),
      ],
      parentLinks: [link('parent', 'child')],
    })
    expect(warnings).toEqual([])
  })

  it('checks partial dates for too-old parents', () => {
    const warning = findDateWarnings({
      persons: [person('parent'), person('child')],
      events: [event('parent', 'birth', exact('1900')), event('child', 'birth', exact('1971'))],
      parentLinks: [link('parent', 'child')],
    })
    expect(warningCodes(warning)).toEqual(['parent-too-old'])

    const noWarning = findDateWarnings({
      persons: [person('parent'), person('child')],
      events: [event('parent', 'birth', exact('1900')), event('child', 'birth', exact('1970'))],
      parentLinks: [link('parent', 'child')],
    })
    expect(noWarning).toEqual([])
  })

  it('applies parent age checks to every parent link type and both sexes', () => {
    const warnings = findDateWarnings({
      persons: [person('mother', 'female'), person('father', 'male'), person('child')],
      events: [
        event('mother', 'birth', exact('1899')),
        event('father', 'birth', exact('1900')),
        event('child', 'birth', exact('1910')),
      ],
      parentLinks: [link('mother', 'child', 'adoption'), link('father', 'child', 'unknown')],
    })
    expect(warnings).toEqual([
      { code: 'parent-too-young', personId: 'child', parentId: 'mother' },
      { code: 'parent-too-young', personId: 'child', parentId: 'father' },
    ])
  })

  it('skips checks when parent or child birth date is missing', () => {
    const warnings = findDateWarnings({
      persons: [person('parent'), person('child')],
      events: [event('parent', 'birth', exact('1900')), event('child', 'death', exact('1950'))],
      parentLinks: [link('parent', 'child')],
    })
    expect(warnings).toEqual([])
  })
})

describe('findDateWarnings: birth after parent death', () => {
  it('warns when a child is born after the mother died', () => {
    const warnings = findDateWarnings({
      persons: [person('mother', 'female'), person('child')],
      events: [
        event('mother', 'death', exact('1850-01-01')),
        event('child', 'birth', exact('1850-01-02')),
      ],
      parentLinks: [link('mother', 'child')],
    })
    expect(warnings).toEqual([
      { code: 'birth-after-mother-death', personId: 'child', parentId: 'mother' },
    ])
  })

  it('does not warn for birth on the same day as the mother died', () => {
    const warnings = findDateWarnings({
      persons: [person('mother', 'female'), person('child')],
      events: [
        event('mother', 'death', exact('1850-01-01')),
        event('child', 'birth', exact('1850-01-01')),
      ],
      parentLinks: [link('mother', 'child')],
    })
    expect(warnings).toEqual([])
  })

  it('warns for the father only when birth is later than one year after death', () => {
    const lateEnough = findDateWarnings({
      persons: [person('father', 'male'), person('child')],
      events: [
        event('father', 'death', exact('1850-01-01')),
        event('child', 'birth', exact('1851-01-02')),
      ],
      parentLinks: [link('father', 'child')],
    })
    expect(lateEnough).toEqual([
      { code: 'birth-after-father-death', personId: 'child', parentId: 'father' },
    ])

    const exactlyOneYear = findDateWarnings({
      persons: [person('father', 'male'), person('child')],
      events: [
        event('father', 'death', exact('1850-01-01')),
        event('child', 'birth', exact('1851-01-01')),
      ],
      parentLinks: [link('father', 'child')],
    })
    expect(exactlyOneYear).toEqual([])

    const fatherWithinYear = findDateWarnings({
      persons: [person('father', 'male'), person('child')],
      events: [
        event('father', 'death', exact('1850-01-01')),
        event('child', 'birth', exact('1850-06-01')),
      ],
      parentLinks: [link('father', 'child')],
    })
    expect(fatherWithinYear).toEqual([])
  })

  it('treats unknown-sex parents with the stricter mother rule', () => {
    const warnings = findDateWarnings({
      persons: [person('parent', 'unknown'), person('child')],
      events: [
        event('parent', 'death', exact('1850-01-01')),
        event('child', 'birth', exact('1851-06-01')),
      ],
      parentLinks: [link('parent', 'child')],
    })
    expect(warnings).toEqual([
      { code: 'birth-after-mother-death', personId: 'child', parentId: 'parent' },
    ])
  })

  it('uses partial dates conservatively for parent death', () => {
    const motherYear = findDateWarnings({
      persons: [person('mother', 'female'), person('child')],
      events: [event('mother', 'death', exact('1850')), event('child', 'birth', exact('1851'))],
      parentLinks: [link('mother', 'child')],
    })
    expect(warningCodes(motherYear)).toEqual(['birth-after-mother-death'])

    const motherSameYear = findDateWarnings({
      persons: [person('mother', 'female'), person('child')],
      events: [event('mother', 'death', exact('1850')), event('child', 'birth', exact('1850'))],
      parentLinks: [link('mother', 'child')],
    })
    expect(motherSameYear).toEqual([])

    const fatherYear = findDateWarnings({
      persons: [person('father', 'male'), person('child')],
      events: [event('father', 'death', exact('1850')), event('child', 'birth', exact('1852'))],
      parentLinks: [link('father', 'child')],
    })
    expect(warningCodes(fatherYear)).toEqual(['birth-after-father-death'])

    const fatherNextYear = findDateWarnings({
      persons: [person('father', 'male'), person('child')],
      events: [event('father', 'death', exact('1850')), event('child', 'birth', exact('1851'))],
      parentLinks: [link('father', 'child')],
    })
    expect(fatherNextYear).toEqual([])
  })

  it('warns independently for each dead parent', () => {
    const warnings = findDateWarnings({
      persons: [person('mother', 'female'), person('father', 'male'), person('child')],
      events: [
        event('mother', 'death', exact('1850')),
        event('father', 'death', exact('1850')),
        event('child', 'birth', exact('1852')),
      ],
      parentLinks: [link('mother', 'child'), link('father', 'child')],
    })
    expect(warnings).toEqual([
      { code: 'birth-after-mother-death', personId: 'child', parentId: 'mother' },
      { code: 'birth-after-father-death', personId: 'child', parentId: 'father' },
    ])
  })

  it('reports all applicable warnings in a deterministic order', () => {
    const warnings = findDateWarnings({
      persons: [person('parent'), person('childTooYoung'), person('childAfterDeath')],
      events: [
        event('parent', 'birth', exact('1800')),
        event('parent', 'death', exact('1930')),
        event('childTooYoung', 'birth', exact('1805')),
        event('childAfterDeath', 'birth', exact('1931')),
      ],
      parentLinks: [link('parent', 'childTooYoung'), link('parent', 'childAfterDeath')],
    })
    expect(warnings).toEqual([
      { code: 'age-over-120', personId: 'parent' },
      { code: 'parent-too-young', personId: 'childTooYoung', parentId: 'parent' },
      { code: 'parent-too-old', personId: 'childAfterDeath', parentId: 'parent' },
      { code: 'birth-after-mother-death', personId: 'childAfterDeath', parentId: 'parent' },
    ])
  })
})
