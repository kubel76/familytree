import { describe, expect, it } from 'vitest'
import {
  FOCUS_PERSON_ID,
  SAMPLE_PARENT_LINKS,
  SAMPLE_PERSONS,
  SAMPLE_UNION_MEMBERS,
  SAMPLE_UNIONS,
} from './sample-family.ts'
import { selectVisibleFamily, type FamilySnapshot, type VisibleFamily } from './select-visible.ts'

const family: FamilySnapshot = {
  persons: SAMPLE_PERSONS,
  unions: SAMPLE_UNIONS,
  unionMembers: SAMPLE_UNION_MEMBERS,
  parentLinks: SAMPLE_PARENT_LINKS,
}

function visible(focusId: string, up: number, down: number): VisibleFamily {
  return selectVisibleFamily(family, focusId, up, down)
}

function personIds(result: VisibleFamily): string[] {
  return result.persons.map((person) => person.id).sort()
}

function unionIds(result: VisibleFamily): string[] {
  return result.unions.map((union) => union.id).sort()
}

function expectConsistent(result: VisibleFamily): void {
  const ids = new Set(result.persons.map((person) => person.id))
  const unionIdsSet = new Set(result.unions.map((union) => union.id))
  for (const member of result.unionMembers) {
    expect(unionIdsSet.has(member.unionId)).toBe(true)
    expect(ids.has(member.personId)).toBe(true)
  }
  for (const link of result.parentLinks) {
    expect(ids.has(link.parentId)).toBe(true)
    expect(ids.has(link.childId)).toBe(true)
    if (link.unionId !== undefined) {
      expect(unionIdsSet.has(link.unionId)).toBe(true)
      const parentIsMember = result.unionMembers.some(
        (member) => member.unionId === link.unionId && member.personId === link.parentId,
      )
      expect(parentIsMember).toBe(true)
    }
  }
}

describe('selectVisibleFamily', () => {
  it('includes focus, ancestors, descendants, siblings and spouses at 2/2', () => {
    const result = visible(FOCUS_PERSON_ID, 2, 2)
    expect(personIds(result)).toEqual([
      'p01',
      'p02',
      'p03',
      'p04',
      'p05',
      'p07',
      'p09',
      'p10',
      'p11',
      'p12',
      'p13',
      'p14',
      'p15',
      'p16',
      'p17',
      'p18',
      'p21',
      'p22',
      'p23',
      'p24',
    ])
    expect(result.persons).toHaveLength(20)
    expect(unionIds(result)).toEqual(['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7'])
    expect(result.parentLinks).toHaveLength(24)
    expect(result.persons.some((person) => ['p06', 'p08', 'p19', 'p20'].includes(person.id))).toBe(false)
    expectConsistent(result)
  })

  it('includes both sets of parents, siblings and spouses at 1/1 but not grandparents', () => {
    const result = visible(FOCUS_PERSON_ID, 1, 1)
    expect(personIds(result)).toEqual([
      'p05',
      'p07',
      'p09',
      'p10',
      'p11',
      'p12',
      'p13',
      'p14',
      'p15',
      'p16',
      'p17',
      'p18',
      'p21',
      'p22',
      'p23',
      'p24',
    ])
    expect(unionIds(result)).toEqual(['u3', 'u4', 'u5', 'u6', 'u7'])
    expect(personIds(result).some((id) => ['p01', 'p02', 'p03', 'p04'].includes(id))).toBe(false)
    expectConsistent(result)
  })

  it('shows only the focus and spouse at 0/0', () => {
    const result = visible(FOCUS_PERSON_ID, 0, 0)
    expect(personIds(result)).toEqual(['p13', 'p18'])
    expect(unionIds(result)).toEqual(['u7'])
    expect(result.unionMembers).toHaveLength(2)
    expect(result.parentLinks).toEqual([])
    expectConsistent(result)
  })

  it('hides ancestors and siblings at depth 0 but keeps descendants', () => {
    const result = visible(FOCUS_PERSON_ID, 0, 1)
    expect(personIds(result)).toEqual(['p13', 'p18', 'p21', 'p22'])
    expect(unionIds(result)).toEqual(['u7'])
    expect(result.parentLinks).toHaveLength(4)
    expectConsistent(result)
  })

  it('hides descendants at depth 0 but keeps parents and siblings', () => {
    const result = visible(FOCUS_PERSON_ID, 1, 0)
    expect(personIds(result)).toEqual([
      'p05',
      'p07',
      'p09',
      'p10',
      'p11',
      'p12',
      'p13',
      'p14',
      'p15',
      'p16',
      'p17',
      'p18',
      'p23',
      'p24',
    ])
    expect(personIds(result)).not.toContain('p21')
    expect(personIds(result)).not.toContain('p22')
    expectConsistent(result)
  })

  it('adds grandparents at ancestors depth 2 without pulling their other children', () => {
    const result = visible('p13', 2, 0)
    expect(personIds(result)).toEqual([
      'p01',
      'p02',
      'p03',
      'p04',
      'p05',
      'p07',
      'p09',
      'p10',
      'p11',
      'p12',
      'p13',
      'p14',
      'p15',
      'p16',
      'p17',
      'p18',
      'p23',
      'p24',
    ])
    expect(personIds(result)).not.toContain('p06')
    expect(personIds(result)).not.toContain('p08')
    expect(unionIds(result)).toEqual(['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7'])
    expectConsistent(result)
  })

  it('keeps all members of an included union so couples are never split', () => {
    const result = visible(FOCUS_PERSON_ID, 2, 2)
    const ids = new Set(result.persons.map((person) => person.id))
    for (const union of result.unions) {
      const members = result.unionMembers.filter((member) => member.unionId === union.id)
      expect(members.length).toBeGreaterThan(0)
      for (const member of members) expect(ids.has(member.personId)).toBe(true)
    }
    const u4Members = result.unionMembers
      .filter((member) => member.unionId === 'u4')
      .map((member) => member.personId)
      .sort()
    expect(u4Members).toEqual(['p05', 'p09'])
  })

  it('handles a focus person with a single-member union', () => {
    const result = visible('p06', 2, 1)
    expect(personIds(result)).toEqual(['p01', 'p02', 'p05', 'p06', 'p07', 'p09', 'p19', 'p20'])
    expect(unionIds(result)).toEqual(['u1', 'u3', 'u4', 'u8'])
    expect(personIds(result)).not.toContain('p10')
    expectConsistent(result)
  })

  it('clamps negative and fractional depths to zero or integer generation steps', () => {
    expect(personIds(visible(FOCUS_PERSON_ID, -2, -1))).toEqual(['p13', 'p18'])
    const fractional = visible(FOCUS_PERSON_ID, 1.8, 0.2)
    expect(personIds(fractional)).toEqual(personIds(visible(FOCUS_PERSON_ID, 1, 0)))
  })

  it('throws for an unknown focus person', () => {
    expect(() => selectVisibleFamily(family, 'missing', 2, 2)).toThrow(/Unknown focus person/)
  })

  it('returns consistent data for every depth combination', () => {
    for (const up of [0, 1, 2, 3]) {
      for (const down of [0, 1, 2, 3]) {
        expectConsistent(visible(FOCUS_PERSON_ID, up, down))
        expectConsistent(visible('p06', up, down))
        expectConsistent(visible('p19', up, down))
      }
    }
  })

  it('does not mutate the shared source snapshot', () => {
    const before = JSON.stringify(family)
    const result = visible(FOCUS_PERSON_ID, 2, 2)
    result.persons.pop()
    result.parentLinks.pop()
    expect(JSON.stringify(family)).toBe(before)
  })
})
