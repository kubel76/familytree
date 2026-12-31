import { describe, expect, it } from 'vitest'
import { toFamilyChartData } from './family-chart-adapter.ts'
import {
  FOCUS_PERSON_ID,
  SAMPLE_EVENTS,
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

describe('toFamilyChartData', () => {
  const sample = visible(FOCUS_PERSON_ID, 2, 2)
  const data = toFamilyChartData(sample, SAMPLE_EVENTS)

  it('creates one datum per visible person with card data', () => {
    expect(data.map((datum) => datum.id).sort()).toEqual(
      sample.persons.map((person) => person.id).sort(),
    )
    expect(data).toHaveLength(20)
    expect(data.find((datum) => datum.id === 'p13')).toEqual({
      id: 'p13',
      data: {
        gender: 'F',
        name: 'Олена Шевченко',
        years: '1985–',
        birthLabel: '14.05.1985',
      },
      rels: {
        parents: ['p05', 'p07', 'p11', 'p12'],
        spouses: ['p18'],
        children: ['p21', 'p22'],
      },
    })
  })

  it('includes all parent sets, spouses and children of a person', () => {
    const ivan = data.find((datum) => datum.id === 'p05')
    expect(ivan).toEqual({
      id: 'p05',
      data: {
        gender: 'M',
        name: 'Іван Шевченко',
        years: '1955–',
        birthLabel: '10.02.1955',
      },
      rels: {
        parents: ['p01', 'p02'],
        spouses: ['p07', 'p09'],
        children: ['p13', 'p14', 'p15', 'p23'],
      },
    })
  })

  it('includes formatted death data for deceased persons', () => {
    const peter = data.find((datum) => datum.id === 'p01')
    expect(peter?.data).toEqual({
      gender: 'M',
      name: 'Петро Шевченко',
      years: '1928–2005',
      birthLabel: '1928',
      deathLabel: '30.08.2005',
    })
  })

  it('falls back to F for unknown sex', () => {
    const withUnknown = visible('p06', 0, 1)
    const unknownData = toFamilyChartData(withUnknown, SAMPLE_EVENTS)
    expect(unknownData.find((datum) => datum.id === 'p19')?.data.gender).toBe('F')
    expect(unknownData.find((datum) => datum.id === 'p20')?.data.gender).toBe('M')
  })

  it('has symmetric relations with visible ids only', () => {
    const visibleIds = new Set(sample.persons.map((person) => person.id))
    const byId = new Map(data.map((datum) => [datum.id, datum]))
    for (const datum of data) {
      expect(['M', 'F']).toContain(datum.data.gender)
      for (const parentId of datum.rels.parents) {
        expect(visibleIds.has(parentId)).toBe(true)
        expect(byId.get(parentId)?.rels.children).toContain(datum.id)
      }
      for (const childId of datum.rels.children) {
        expect(visibleIds.has(childId)).toBe(true)
        expect(byId.get(childId)?.rels.parents).toContain(datum.id)
      }
      for (const spouseId of datum.rels.spouses) {
        expect(visibleIds.has(spouseId)).toBe(true)
        expect(byId.get(spouseId)?.rels.spouses).toContain(datum.id)
      }
      expect(datum.rels.spouses).not.toContain(datum.id)
    }
  })
})
