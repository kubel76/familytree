import type { Event, Id } from '../core/types.ts'
import { summarizePersons } from './card-summary.ts'
import type { VisibleFamily } from './select-visible.ts'

export interface FamilyChartDatum {
  id: Id
  data: {
    gender: 'M' | 'F'
    name: string
    years: string
    birthLabel?: string
    deathLabel?: string
  }
  rels: {
    parents: Id[]
    spouses: Id[]
    children: Id[]
  }
}

function addUnique(list: Id[], id: Id): void {
  if (!list.includes(id)) list.push(id)
}

export function toFamilyChartData(
  visible: VisibleFamily,
  events: readonly Event[],
): FamilyChartDatum[] {
  const summaries = summarizePersons(visible.persons, events)
  const visibleIds = new Set<Id>(visible.persons.map((person) => person.id))
  const datumById = new Map<Id, FamilyChartDatum>()

  for (const person of visible.persons) {
    const summary = summaries.get(person.id)
    datumById.set(person.id, {
      id: person.id,
      data: {
        gender: person.sex === 'male' ? 'M' : 'F',
        name: summary?.name ?? `${person.firstName} ${person.lastName}`.trim(),
        years: summary?.years ?? '',
        ...(summary?.birthLabel !== undefined ? { birthLabel: summary.birthLabel } : {}),
        ...(summary?.deathLabel !== undefined ? { deathLabel: summary.deathLabel } : {}),
      },
      rels: { parents: [], spouses: [], children: [] },
    })
  }

  for (const link of visible.parentLinks) {
    if (!visibleIds.has(link.parentId) || !visibleIds.has(link.childId)) continue
    const parent = datumById.get(link.parentId)
    const child = datumById.get(link.childId)
    if (parent === undefined || child === undefined) continue
    addUnique(parent.rels.children, child.id)
    addUnique(child.rels.parents, parent.id)
  }

  const membersByUnion = new Map<Id, Id[]>()
  for (const member of visible.unionMembers) {
    if (!visibleIds.has(member.personId)) continue
    const list = membersByUnion.get(member.unionId)
    if (list === undefined) membersByUnion.set(member.unionId, [member.personId])
    else addUnique(list, member.personId)
  }
  for (const union of visible.unions) {
    const memberIds = membersByUnion.get(union.id) ?? []
    for (const memberId of memberIds) {
      const datum = datumById.get(memberId)
      if (datum === undefined) continue
      for (const otherId of memberIds) {
        if (otherId !== memberId) addUnique(datum.rels.spouses, otherId)
      }
    }
  }

  for (const datum of datumById.values()) {
    datum.rels.parents.sort()
    datum.rels.spouses.sort()
    datum.rels.children.sort()
  }

  return visible.persons.map((person) => datumById.get(person.id)!)
}
