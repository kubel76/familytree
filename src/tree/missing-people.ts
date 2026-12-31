import type { Id, ParentLink, Person, Union } from '../core/types.ts'
import type { PersonSummary } from './card-summary.ts'
import type { VisibleFamily } from './select-visible.ts'

export interface MissingPerson {
  readonly id: Id
  readonly name: string
  readonly relationship?: string
}

const FEMININE_ORDINALS = ['перша', 'друга', 'третя', 'четверта', 'п’ята'] as const
const MASCULINE_ORDINALS = ['перший', 'другий', 'третій', 'четвертий', 'п’ятий'] as const

function addToMapList<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key)
  if (list === undefined) map.set(key, [value])
  else list.push(value)
}

function siblingLabel(sex: Person['sex'], byAdoption: boolean): string {
  if (byAdoption) {
    if (sex === 'male') return 'брат по усиновлювачах'
    if (sex === 'female') return 'сестра по усиновлювачах'
    return 'брат/сестра по усиновлювачах'
  }
  if (sex === 'male') return 'брат'
  if (sex === 'female') return 'сестра'
  return 'брат/сестра'
}

function spouseLabel(
  parent: Person,
  spouse: Person,
  union: Union | undefined,
  unionIndex: number,
): string {
  const parentRole =
    parent.sex === 'male'
      ? 'батька'
      : parent.sex === 'female'
        ? 'матері'
        : 'одного з батьків'

  if (spouse.sex === 'unknown') return `партнер(ка) ${parentRole}`

  const isMarriage = union?.type === 'marriage'
  const noun = isMarriage
    ? spouse.sex === 'female'
      ? 'дружина'
      : 'чоловік'
    : spouse.sex === 'female'
      ? 'партнерка'
      : 'партнер'
  const ordinals = spouse.sex === 'female' ? FEMININE_ORDINALS : MASCULINE_ORDINALS
  const ordinal =
    ordinals[unionIndex] ??
    (spouse.sex === 'female' ? 'інша' : 'інший')
  return `${ordinal} ${noun} ${parentRole}`
}

function relationFor(
  missingId: Id,
  focusId: Id,
  personById: ReadonlyMap<Id, Person>,
  linksByChild: ReadonlyMap<Id, readonly ParentLink[]>,
  membersByUnion: ReadonlyMap<Id, readonly Id[]>,
  unionsByPerson: ReadonlyMap<Id, readonly Id[]>,
  unionOrder: ReadonlyMap<Id, number>,
  unionById: ReadonlyMap<Id, Union>,
): string | undefined {
  if (missingId === focusId) return undefined
  const missing = personById.get(missingId)
  const focus = personById.get(focusId)
  if (missing === undefined || focus === undefined) return undefined

  const focusParentLinks = linksByChild.get(focusId) ?? []
  const missingParentLinks = linksByChild.get(missingId) ?? []
  const missingLinksByParent = new Map<Id, ParentLink[]>()
  for (const link of missingParentLinks) addToMapList(missingLinksByParent, link.parentId, link)

  const sharedParents = new Map<Id, { focus: ParentLink[]; missing: ParentLink[] }>()
  for (const focusLink of focusParentLinks) {
    const missingLinks = missingLinksByParent.get(focusLink.parentId)
    if (missingLinks === undefined) continue
    const entry = sharedParents.get(focusLink.parentId)
    if (entry === undefined) {
      sharedParents.set(focusLink.parentId, { focus: [focusLink], missing: missingLinks })
    } else {
      entry.focus.push(focusLink)
    }
  }

  if (sharedParents.size > 0) {
    const byAdoption = [...sharedParents.values()].some(
      ({ focus: focusLinks, missing: missingLinks }) =>
        focusLinks.some((link) => link.type === 'adoption') ||
        missingLinks.some((link) => link.type === 'adoption'),
    )
    return siblingLabel(missing.sex, byAdoption)
  }

  const focusParentIds = new Set(focusParentLinks.map((link) => link.parentId))
  if (focusParentIds.has(missingId)) return undefined
  const focusParentUnionIds = new Set(
    focusParentLinks.flatMap((link) => (link.unionId === undefined ? [] : [link.unionId])),
  )
  const missingUnions = new Set(unionsByPerson.get(missingId) ?? [])

  for (const parentId of focusParentIds) {
    const parent = personById.get(parentId)
    if (parent === undefined) continue
    const parentUnions = [...new Set(unionsByPerson.get(parentId) ?? [])].sort(
      (left, right) => (unionOrder.get(left) ?? Number.MAX_SAFE_INTEGER) - (unionOrder.get(right) ?? Number.MAX_SAFE_INTEGER),
    )
    const sharedUnionId = parentUnions.find(
      (unionId) => missingUnions.has(unionId) && !focusParentUnionIds.has(unionId),
    )
    if (sharedUnionId === undefined) continue
    const members = membersByUnion.get(sharedUnionId) ?? []
    if (!members.includes(parentId) || !members.includes(missingId)) continue
    const union = unionById.get(sharedUnionId)
    return spouseLabel(parent, missing, union, parentUnions.indexOf(sharedUnionId))
  }

  return undefined
}

export function listMissingPeople(
  visible: VisibleFamily,
  renderedIds: ReadonlySet<Id>,
  focusId: Id,
  summaries: ReadonlyMap<Id, PersonSummary>,
): MissingPerson[] {
  const personById = new Map<Id, Person>()
  for (const person of visible.persons) personById.set(person.id, person)

  const linksByChild = new Map<Id, ParentLink[]>()
  for (const link of visible.parentLinks) addToMapList(linksByChild, link.childId, link)

  const membersByUnion = new Map<Id, Id[]>()
  const unionsByPerson = new Map<Id, Id[]>()
  for (const member of visible.unionMembers) {
    addToMapList(membersByUnion, member.unionId, member.personId)
    addToMapList(unionsByPerson, member.personId, member.unionId)
  }

  const unionOrder = new Map<Id, number>()
  const unionById = new Map<Id, Union>()
  visible.unions.forEach((union, index) => {
    unionOrder.set(union.id, index)
    unionById.set(union.id, union)
  })

  return visible.persons
    .filter((person) => !renderedIds.has(person.id))
    .map((person): MissingPerson => {
      const relationship = relationFor(
        person.id,
        focusId,
        personById,
        linksByChild,
        membersByUnion,
        unionsByPerson,
        unionOrder,
        unionById,
      )
      return {
        id: person.id,
        name: summaries.get(person.id)?.name ?? person.id,
        ...(relationship !== undefined ? { relationship } : {}),
      }
    })
    .sort((left, right) => left.name.localeCompare(right.name, 'uk'))
}
