import type { Event, Id } from '../core/types.ts'
import type { VisibleFamily } from './select-visible.ts'

export type RelativesRelationType = 'blood' | 'married' | 'divorced' | 'adopted' | 'half'

export interface RelativesRelation {
  id: Id
  type: RelativesRelationType
}

export interface RelativesTreeNode {
  id: Id
  gender: 'male' | 'female'
  parents: RelativesRelation[]
  children: RelativesRelation[]
  siblings: RelativesRelation[]
  spouses: RelativesRelation[]
}

function addRelation(list: RelativesRelation[], relation: RelativesRelation): void {
  const existing = list.find((item) => item.id === relation.id)
  if (existing === undefined) {
    list.push({ id: relation.id, type: relation.type })
  } else if (relation.type === 'divorced') {
    existing.type = 'divorced'
  }
}

function addSibling(
  a: RelativesTreeNode,
  b: RelativesTreeNode,
  type: 'blood' | 'half',
): void {
  if (a.id === b.id) return
  addRelation(a.siblings, { id: b.id, type })
  addRelation(b.siblings, { id: a.id, type })
  if (type === 'blood') {
    const aExisting = a.siblings.find((item) => item.id === b.id)
    const bExisting = b.siblings.find((item) => item.id === a.id)
    if (aExisting !== undefined) aExisting.type = 'blood'
    if (bExisting !== undefined) bExisting.type = 'blood'
  }
}

function addToSetMap<K, V>(map: Map<K, Set<V>>, key: K, value: V): void {
  const set = map.get(key)
  if (set === undefined) map.set(key, new Set([value]))
  else set.add(value)
}

function sortNodeRelations(node: RelativesTreeNode): void {
  const compare = (a: RelativesRelation, b: RelativesRelation) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  node.parents.sort(compare)
  node.children.sort(compare)
  node.siblings.sort(compare)
  node.spouses.sort(compare)
}

export function toRelativesTreeNodes(
  visible: VisibleFamily,
  events: readonly Event[],
): RelativesTreeNode[] {
  const nodes: RelativesTreeNode[] = visible.persons.map((person) => ({
    id: person.id,
    gender: person.sex === 'male' ? 'male' : 'female',
    parents: [],
    children: [],
    siblings: [],
    spouses: [],
  }))
  const byId = new Map<Id, RelativesTreeNode>(nodes.map((node) => [node.id, node]))

  for (const link of visible.parentLinks) {
    const parent = byId.get(link.parentId)
    const child = byId.get(link.childId)
    if (parent === undefined || child === undefined) continue
    const type: RelativesRelationType = link.type === 'adoption' ? 'adopted' : 'blood'
    addRelation(parent.children, { id: child.id, type })
    addRelation(child.parents, { id: parent.id, type })
  }

  const divorcedUnions = new Set<Id>()
  for (const event of events) {
    if (event.isPrimary && event.type === 'divorce' && event.unionId !== undefined) {
      divorcedUnions.add(event.unionId)
    }
  }

  const membersByUnion = new Map<Id, Set<Id>>()
  for (const member of visible.unionMembers) {
    if (!byId.has(member.personId)) continue
    addToSetMap(membersByUnion, member.unionId, member.personId)
  }
  for (const union of visible.unions) {
    const memberIds = [...(membersByUnion.get(union.id) ?? [])]
    const type: RelativesRelationType = divorcedUnions.has(union.id) ? 'divorced' : 'married'
    for (let i = 0; i < memberIds.length; i += 1) {
      for (let j = i + 1; j < memberIds.length; j += 1) {
        const a = byId.get(memberIds[i]!)
        const b = byId.get(memberIds[j]!)
        if (a === undefined || b === undefined) continue
        addRelation(a.spouses, { id: b.id, type })
        addRelation(b.spouses, { id: a.id, type })
      }
    }
  }

  const childrenByUnion = new Map<Id, Set<Id>>()
  const childrenByParent = new Map<Id, Set<Id>>()
  const parentIdsByChild = new Map<Id, Set<Id>>()
  for (const link of visible.parentLinks) {
    if (!byId.has(link.parentId) || !byId.has(link.childId)) continue
    addToSetMap(childrenByParent, link.parentId, link.childId)
    addToSetMap(parentIdsByChild, link.childId, link.parentId)
    if (link.unionId !== undefined) {
      addToSetMap(childrenByUnion, link.unionId, link.childId)
    }
  }

  for (const childIds of childrenByUnion.values()) {
    const ids = [...childIds]
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const a = byId.get(ids[i]!)
        const b = byId.get(ids[j]!)
        if (a !== undefined && b !== undefined) addSibling(a, b, 'blood')
      }
    }
  }

  for (const childIds of childrenByParent.values()) {
    const ids = [...childIds]
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const a = byId.get(ids[i]!)
        const b = byId.get(ids[j]!)
        if (a === undefined || b === undefined) continue
        const aParents = parentIdsByChild.get(a.id) ?? new Set<Id>()
        const bParents = parentIdsByChild.get(b.id) ?? new Set<Id>()
        const sameParents =
          aParents.size > 0 &&
          aParents.size === bParents.size &&
          [...aParents].every((id) => bParents.has(id))
        addSibling(a, b, sameParents ? 'blood' : 'half')
      }
    }
  }

  for (const node of nodes) sortNodeRelations(node)
  return nodes
}
