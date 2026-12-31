import { describe, expect, it } from 'vitest'
import { validateGenealogyDate } from '../core/dates.ts'
import { findDateWarnings } from '../core/warnings.ts'
import { MemoryRepository } from '../storage/memory-repository.ts'
import {
  FOCUS_PERSON_ID,
  SAMPLE_EVENTS,
  SAMPLE_PARENT_LINKS,
  SAMPLE_PERSONS,
  SAMPLE_UNION_MEMBERS,
  SAMPLE_UNIONS,
  seedSampleFamily,
} from './sample-family.ts'

function sorted(values: string[]): string[] {
  return [...values].sort()
}

describe('sample family dataset', () => {
  it('has 20-30 people and 7-8 unions with unique ids', async () => {
    expect(SAMPLE_PERSONS.length).toBeGreaterThanOrEqual(20)
    expect(SAMPLE_PERSONS.length).toBeLessThanOrEqual(30)
    expect(SAMPLE_PERSONS.length).toBe(24)
    expect(SAMPLE_UNIONS.length).toBeGreaterThanOrEqual(7)
    expect(SAMPLE_UNIONS.length).toBeLessThanOrEqual(8)
    expect(SAMPLE_UNIONS.length).toBe(8)
    expect(new Set(SAMPLE_PERSONS.map((person) => person.id)).size).toBe(SAMPLE_PERSONS.length)
    expect(new Set(SAMPLE_UNIONS.map((union) => union.id)).size).toBe(SAMPLE_UNIONS.length)
    expect(new Set(SAMPLE_EVENTS.map((event) => event.id)).size).toBe(SAMPLE_EVENTS.length)
    expect(SAMPLE_PERSONS.some((person) => person.id === FOCUS_PERSON_ID)).toBe(true)

    const repository = new MemoryRepository()
    await seedSampleFamily(repository)
    expect(await repository.listPersons()).toHaveLength(SAMPLE_PERSONS.length)
    expect(await repository.listUnions()).toHaveLength(SAMPLE_UNIONS.length)
    expect(await repository.listParentLinks()).toHaveLength(SAMPLE_PARENT_LINKS.length)
    expect(await repository.listEvents()).toHaveLength(24 + 4 + 8)
  })

  it('gives the focus person two sets of parents through two unions', () => {
    const links = SAMPLE_PARENT_LINKS.filter((link) => link.childId === FOCUS_PERSON_ID)
    expect(links).toHaveLength(4)
    expect(sorted(links.filter((link) => link.type === 'biological').map((link) => link.parentId))).toEqual(['p05', 'p07'])
    expect(sorted(links.filter((link) => link.type === 'adoption').map((link) => link.parentId))).toEqual(['p11', 'p12'])
    expect(new Set(links.map((link) => link.unionId))).toEqual(new Set(['u3', 'u5']))
  })

  it('includes repeated marriages and half-siblings from different unions', () => {
    const linksByUnion = (unionId: string) =>
      sorted(SAMPLE_PARENT_LINKS.filter((link) => link.unionId === unionId).map((link) => link.childId))

    expect(linksByUnion('u3')).toEqual(['p13', 'p13', 'p14', 'p14'])
    expect(linksByUnion('u4')).toEqual(['p15', 'p15', 'p23', 'p23'])
    expect(linksByUnion('u6')).toEqual(['p16', 'p16', 'p24', 'p24'])
    expect(linksByUnion('u5')).toEqual(['p13', 'p13', 'p17', 'p17'])

    const unionsOf = (personId: string) =>
      sorted(
        SAMPLE_UNION_MEMBERS.filter((member) => member.personId === personId).map(
          (member) => member.unionId,
        ),
      )
    expect(unionsOf('p05')).toEqual(['u3', 'u4'])
    expect(unionsOf('p07')).toEqual(['u3', 'u6'])
  })

  it('includes a union with one known member and a single known parent', () => {
    const membersByUnion = (unionId: string) =>
      sorted(
        SAMPLE_UNION_MEMBERS.filter((member) => member.unionId === unionId).map(
          (member) => member.personId,
        ),
      )
    expect(membersByUnion('u8')).toEqual(['p06'])

    const childrenOfSoloUnion = SAMPLE_PARENT_LINKS.filter((link) => link.unionId === 'u8')
    expect(sorted(childrenOfSoloUnion.map((link) => link.childId))).toEqual(['p19', 'p20'])
    expect(childrenOfSoloUnion.every((link) => link.parentId === 'p06')).toBe(true)

    const p19Parents = SAMPLE_PARENT_LINKS.filter((link) => link.childId === 'p19')
    expect(p19Parents).toHaveLength(1)
    expect(p19Parents[0]?.parentId).toBe('p06')
    const p20Parents = SAMPLE_PARENT_LINKS.filter((link) => link.childId === 'p20')
    expect(p20Parents).toHaveLength(1)
  })

  it('includes an unknown-sex child in a peripheral branch', () => {
    const unknown = SAMPLE_PERSONS.filter((person) => person.sex === 'unknown')
    expect(unknown).toHaveLength(1)
    expect(unknown[0]?.id).toBe('p19')
    expect(unknown[0]?.firstName).toBe('Женя')
  })

  it('only references existing unions and unions in which the parent is a member', () => {
    const unionIds = new Set(SAMPLE_UNIONS.map((union) => union.id))
    const membershipKeys = new Set(
      SAMPLE_UNION_MEMBERS.map((member) => `${member.unionId}:${member.personId}`),
    )
    for (const link of SAMPLE_PARENT_LINKS) {
      if (link.unionId === undefined) continue
      expect(unionIds.has(link.unionId)).toBe(true)
      expect(membershipKeys.has(`${link.unionId}:${link.parentId}`)).toBe(true)
    }
  })

  it('uses valid partial dates and produces no suspicious date warnings', () => {
    for (const event of SAMPLE_EVENTS) {
      if (event.date !== undefined) expect(validateGenealogyDate(event.date)).toBeNull()
    }
    expect(SAMPLE_EVENTS.some((event) => event.date?.value.length === 4)).toBe(true)
    expect(SAMPLE_EVENTS.some((event) => event.date?.value.length === 7)).toBe(true)
    expect(SAMPLE_EVENTS.some((event) => event.date?.value.length === 10)).toBe(true)
    expect(
      findDateWarnings({
        persons: SAMPLE_PERSONS,
        events: SAMPLE_EVENTS,
        parentLinks: SAMPLE_PARENT_LINKS,
      }),
    ).toEqual([])
  })
})
