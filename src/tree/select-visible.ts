import type {
  Id,
  ParentLink,
  Person,
  Union,
  UnionMember,
} from '../core/types.ts'

export interface FamilySnapshot {
  readonly persons: readonly Person[]
  readonly unions: readonly Union[]
  readonly unionMembers: readonly UnionMember[]
  readonly parentLinks: readonly ParentLink[]
}

export interface VisibleFamily {
  persons: Person[]
  unions: Union[]
  unionMembers: UnionMember[]
  parentLinks: ParentLink[]
}

function normalizeDepth(depth: number): number {
  if (!Number.isFinite(depth)) return 0
  return Math.max(0, Math.trunc(depth))
}

function addToMapList<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key)
  if (list === undefined) map.set(key, [value])
  else list.push(value)
}

export function selectVisibleFamily(
  family: FamilySnapshot,
  focusId: Id,
  ancestorsDepth: number,
  descendantsDepth: number,
): VisibleFamily {
  const up = normalizeDepth(ancestorsDepth)
  const down = normalizeDepth(descendantsDepth)

  const personById = new Map<Id, Person>()
  for (const person of family.persons) personById.set(person.id, person)
  if (!personById.has(focusId)) throw new Error(`Unknown focus person: ${focusId}`)

  const unionIds = new Set<Id>(family.unions.map((union) => union.id))
  const linksByChild = new Map<Id, ParentLink[]>()
  const linksByParent = new Map<Id, ParentLink[]>()
  for (const link of family.parentLinks) {
    if (!personById.has(link.parentId) || !personById.has(link.childId)) continue
    addToMapList(linksByChild, link.childId, link)
    addToMapList(linksByParent, link.parentId, link)
  }

  const membersByUnion = new Map<Id, Id[]>()
  const unionsByPerson = new Map<Id, Id[]>()
  for (const member of family.unionMembers) {
    if (!unionIds.has(member.unionId) || !personById.has(member.personId)) continue
    addToMapList(membersByUnion, member.unionId, member.personId)
    addToMapList(unionsByPerson, member.personId, member.unionId)
  }

  const coreGeneration = new Map<Id, number>()
  coreGeneration.set(focusId, 0)

  let frontier = new Set<Id>([focusId])
  for (let depth = 1; depth <= up && frontier.size > 0; depth += 1) {
    const next = new Set<Id>()
    for (const personId of frontier) {
      for (const link of linksByChild.get(personId) ?? []) {
        if (coreGeneration.has(link.parentId)) continue
        coreGeneration.set(link.parentId, -depth)
        next.add(link.parentId)
      }
    }
    frontier = next
  }

  frontier = new Set<Id>([focusId])
  for (let depth = 1; depth <= down && frontier.size > 0; depth += 1) {
    const next = new Set<Id>()
    for (const personId of frontier) {
      for (const link of linksByParent.get(personId) ?? []) {
        if (coreGeneration.has(link.childId)) continue
        coreGeneration.set(link.childId, depth)
        next.add(link.childId)
      }
    }
    frontier = next
  }

  if (up >= 1) {
    for (const parentLink of linksByChild.get(focusId) ?? []) {
      for (const siblingLink of linksByParent.get(parentLink.parentId) ?? []) {
        if (coreGeneration.has(siblingLink.childId)) continue
        coreGeneration.set(siblingLink.childId, 0)
      }
    }
  }

  const visibleIds = new Set<Id>(coreGeneration.keys())
  const includedUnionIds = new Set<Id>()
  for (const personId of coreGeneration.keys()) {
    for (const unionId of unionsByPerson.get(personId) ?? []) {
      includedUnionIds.add(unionId)
      for (const memberId of membersByUnion.get(unionId) ?? []) visibleIds.add(memberId)
    }
  }

  const persons = family.persons.filter((person) => visibleIds.has(person.id))
  const unions = family.unions.filter((union) => includedUnionIds.has(union.id))
  const unionMembers = family.unionMembers.filter(
    (member) => includedUnionIds.has(member.unionId) && visibleIds.has(member.personId),
  )
  const parentLinks: ParentLink[] = []
  for (const link of family.parentLinks) {
    if (!visibleIds.has(link.parentId) || !visibleIds.has(link.childId)) continue
    if (link.unionId !== undefined && !includedUnionIds.has(link.unionId)) {
      parentLinks.push({
        parentId: link.parentId,
        childId: link.childId,
        type: link.type,
      })
    } else {
      parentLinks.push({ ...link })
    }
  }

  return { persons, unions, unionMembers, parentLinks }
}
