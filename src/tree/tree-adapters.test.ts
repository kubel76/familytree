import { describe, expect, it } from 'vitest'
import { toFamilyChartData } from './family-chart-adapter.ts'
import { toRelativesTreeNodes, type RelativesTreeNode } from './relatives-adapter.ts'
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

function nodeById(nodes: RelativesTreeNode[], id: string): RelativesTreeNode {
  const node = nodes.find((item) => item.id === id)
  if (node === undefined) throw new Error(`Missing node ${id}`)
  return node
}

function idsOf(relations: { id: string }[]): string[] {
  return relations.map((relation) => relation.id).sort()
}

describe('toRelativesTreeNodes', () => {
  const sample = visible(FOCUS_PERSON_ID, 2, 2)
  const nodes = toRelativesTreeNodes(sample, SAMPLE_EVENTS)

  it('creates one node per visible person', () => {
    expect(nodes.map((node) => node.id).sort()).toEqual(sample.persons.map((person) => person.id).sort())
    expect(nodes).toHaveLength(20)
  })

  it('maps sex to relatives-tree genders and falls back to female for unknown', () => {
    expect(nodeById(nodes, 'p13').gender).toBe('female')
    expect(nodeById(nodes, 'p05').gender).toBe('male')

    const withUnknown = visible('p06', 0, 1)
    const nodesWithUnknown = toRelativesTreeNodes(withUnknown, SAMPLE_EVENTS)
    expect(nodeById(nodesWithUnknown, 'p19').gender).toBe('female')
    expect(nodeById(nodesWithUnknown, 'p20').gender).toBe('male')
  })

  it('encodes both parent sets with biological and adopted relation types', () => {
    const focus = nodeById(nodes, 'p13')
    expect(focus.parents).toEqual([
      { id: 'p05', type: 'blood' },
      { id: 'p07', type: 'blood' },
      { id: 'p11', type: 'adopted' },
      { id: 'p12', type: 'adopted' },
    ])
    expect(focus.children).toEqual([
      { id: 'p21', type: 'blood' },
      { id: 'p22', type: 'blood' },
    ])
  })

  it('distinguishes full, half and adopted siblings', () => {
    const focus = nodeById(nodes, 'p13')
    expect(focus.siblings).toEqual([
      { id: 'p14', type: 'blood' },
      { id: 'p15', type: 'half' },
      { id: 'p16', type: 'half' },
      { id: 'p17', type: 'blood' },
      { id: 'p23', type: 'half' },
      { id: 'p24', type: 'half' },
    ])
  })

  it('encodes spouses and marks divorced unions', () => {
    expect(nodeById(nodes, 'p05').spouses).toEqual([
      { id: 'p07', type: 'divorced' },
      { id: 'p09', type: 'married' },
    ])
    expect(nodeById(nodes, 'p13').spouses).toEqual([{ id: 'p18', type: 'married' }])
    expect(nodeById(nodes, 'p09').spouses).toEqual([{ id: 'p05', type: 'married' }])
  })

  it('keeps a single-member union without a spouse edge', () => {
    const solo = visible('p06', 0, 1)
    const soloNodes = toRelativesTreeNodes(solo, SAMPLE_EVENTS)
    expect(nodeById(soloNodes, 'p06').spouses).toEqual([])
    expect(idsOf(nodeById(soloNodes, 'p06').children)).toEqual(['p19', 'p20'])
    expect(nodeById(soloNodes, 'p19').parents).toEqual([{ id: 'p06', type: 'blood' }])
    expect(nodeById(soloNodes, 'p19').siblings).toEqual([{ id: 'p20', type: 'blood' }])
  })

  it('has symmetric parent-child, spouse and sibling edges with visible ids only', () => {
    const visibleIds = new Set(sample.persons.map((person) => person.id))
    const byId = new Map(nodes.map((node) => [node.id, node]))
    for (const node of nodes) {
      for (const parent of node.parents) {
        expect(visibleIds.has(parent.id)).toBe(true)
        expect(byId.get(parent.id)?.children).toContainEqual({ id: node.id, type: parent.type })
      }
      for (const child of node.children) {
        expect(visibleIds.has(child.id)).toBe(true)
        expect(byId.get(child.id)?.parents).toContainEqual({ id: node.id, type: child.type })
      }
      for (const spouse of node.spouses) {
        expect(visibleIds.has(spouse.id)).toBe(true)
        expect(byId.get(spouse.id)?.spouses).toContainEqual({ id: node.id, type: spouse.type })
      }
      for (const sibling of node.siblings) {
        expect(visibleIds.has(sibling.id)).toBe(true)
        expect(sibling.id).not.toBe(node.id)
        expect(byId.get(sibling.id)?.siblings).toContainEqual({ id: node.id, type: sibling.type })
      }
    }
  })
})

describe('toFamilyChartData', () => {
  const sample = visible(FOCUS_PERSON_ID, 2, 2)
  const data = toFamilyChartData(sample, SAMPLE_EVENTS)

  it('creates one datum per visible person with card data', () => {
    expect(data.map((datum) => datum.id).sort()).toEqual(sample.persons.map((person) => person.id).sort())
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
