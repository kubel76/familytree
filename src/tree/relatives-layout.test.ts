import calcTree from 'relatives-tree'
import type { Node } from 'relatives-tree/lib/types'
import { describe, expect, it } from 'vitest'
import { toRelativesTreeNodes } from './relatives-adapter.ts'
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
  const nodes = toRelativesTreeNodes(visible, SAMPLE_EVENTS)
  const layout = calcTree(nodes as unknown as Node[], { rootId: focusId })
  return { visible, layout }
}

describe('relatives-tree layout integration', () => {
  it('lays out every focus person and depth without duplicates or unknown nodes', () => {
    for (const person of SAMPLE_PERSONS) {
      for (let ancestorsDepth = 0; ancestorsDepth <= 2; ancestorsDepth += 1) {
        for (let descendantsDepth = 0; descendantsDepth <= 2; descendantsDepth += 1) {
          const { visible, layout } = layoutFor(person.id, ancestorsDepth, descendantsDepth)
          const visibleIds = new Set(visible.persons.map((item) => item.id))
          const renderedIds = layout.nodes.map((node) => node.id)
          expect(new Set(renderedIds).size, `${person.id} ${ancestorsDepth}/${descendantsDepth}`).toBe(
            renderedIds.length,
          )
          expect(renderedIds, `${person.id} ${ancestorsDepth}/${descendantsDepth}`).toContain(
            person.id,
          )
          expect(
            renderedIds.every((id) => visibleIds.has(id)),
            `${person.id} ${ancestorsDepth}/${descendantsDepth}`,
          ).toBe(true)
          expect(layout.canvas.width).toBeGreaterThan(0)
          expect(layout.canvas.height).toBeGreaterThan(0)
        }
      }
    }
  })

  it('omits half-siblings when the focus person has both biological and adoptive parents', () => {
    const { visible, layout } = layoutFor(FOCUS_PERSON_ID, 2, 2)
    const renderedIds = layout.nodes.map((node) => node.id).sort()
    const renderedSet = new Set(renderedIds)
    const hiddenIds = visible.persons
      .map((person) => person.id)
      .filter((id) => !renderedSet.has(id))
      .sort()
    expect(renderedIds).toEqual([
      'p01',
      'p02',
      'p03',
      'p04',
      'p05',
      'p07',
      'p11',
      'p12',
      'p13',
      'p14',
      'p17',
      'p18',
      'p21',
      'p22',
    ])
    expect(hiddenIds).toEqual(['p09', 'p10', 'p15', 'p16', 'p23', 'p24'])
  })
})
