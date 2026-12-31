import { calculateTree } from 'family-chart'
import { describe, expect, it } from 'vitest'
import { toFamilyChartData, type FamilyChartDatum } from './family-chart-adapter.ts'
import {
  FOCUS_PERSON_ID,
  SAMPLE_EVENTS,
  SAMPLE_PARENT_LINKS,
  SAMPLE_PERSONS,
  SAMPLE_UNION_MEMBERS,
  SAMPLE_UNIONS,
} from './sample-family.ts'
import { selectVisibleFamily, type FamilySnapshot } from './select-visible.ts'

const family: FamilySnapshot = {
  persons: SAMPLE_PERSONS,
  unions: SAMPLE_UNIONS,
  unionMembers: SAMPLE_UNION_MEMBERS,
  parentLinks: SAMPLE_PARENT_LINKS,
}

function layoutFor(focusId: string, ancestorsDepth: number, descendantsDepth: number) {
  const visible = selectVisibleFamily(family, focusId, ancestorsDepth, descendantsDepth)
  const data = structuredClone(toFamilyChartData(visible, SAMPLE_EVENTS))
  const tree = calculateTree(data as FamilyChartDatum[], {
    main_id: focusId,
    show_siblings_of_main: true,
    single_parent_empty_card: false,
  })
  return { visible, tree }
}

describe('family-chart layout integration', () => {
  it('lays out every focus person and depth without errors or foreign nodes', () => {
    for (const person of SAMPLE_PERSONS) {
      for (let ancestorsDepth = 0; ancestorsDepth <= 2; ancestorsDepth += 1) {
        for (let descendantsDepth = 0; descendantsDepth <= 2; descendantsDepth += 1) {
          const { visible, tree } = layoutFor(person.id, ancestorsDepth, descendantsDepth)
          const visibleIds = new Set(visible.persons.map((item) => item.id))
          const renderedIds = tree.data.map((datum) => datum.data.id)
          expect(
            renderedIds,
            `${person.id} ${ancestorsDepth}/${descendantsDepth}`,
          ).toContain(person.id)
          expect(
            renderedIds.every((id) => visibleIds.has(id)),
            `${person.id} ${ancestorsDepth}/${descendantsDepth}`,
          ).toBe(true)
        }
      }
    }
  })

  it('shows all four parents and half-siblings but omits other parents spouses and one adoptive sibling', () => {
    const { visible, tree } = layoutFor(FOCUS_PERSON_ID, 2, 2)
    const renderedIds = [...new Set(tree.data.map((datum) => datum.data.id))].sort()
    const renderedSet = new Set(renderedIds)
    const hiddenIds = visible.persons
      .map((person) => person.id)
      .filter((id) => !renderedSet.has(id))
      .sort()
    expect(renderedIds).toHaveLength(17)
    expect(renderedIds).toContain('p11')
    expect(renderedIds).toContain('p12')
    expect(renderedIds).toContain('p15')
    expect(renderedIds).toContain('p16')
    expect(hiddenIds).toEqual(['p09', 'p10', 'p17'])
  })

  it('shows a single-parent union and unknown sex fallback', () => {
    const { tree } = layoutFor('p06', 0, 1)
    const rendered = tree.data.map((datum) => datum.data.id).sort()
    expect(rendered).toEqual(['p06', 'p19', 'p20'])
    expect(tree.data.find((datum) => datum.data.id === 'p19')?.data.data.gender).toBe('F')
  })
})
