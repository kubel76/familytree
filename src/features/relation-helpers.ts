import type { ParentLinkType, Person, Union } from '../core/types.ts'

export function searchPersons(persons: readonly Person[], query: string): readonly Person[] {
  const text = query.trim().toLowerCase()
  if (text === '') return []
  return persons.filter((person) => {
    const full = [
      person.lastName,
      person.firstName,
      person.middleName ?? '',
      person.birthLastName ?? '',
    ]
      .join(' ')
      .toLowerCase()
    return full.includes(text)
  })
}

export function validateParentLinkParams(
  parentId: string,
  childId: string,
  _linkType: ParentLinkType,
): string | null {
  if (parentId === childId) return 'cycle-detected'
  return null
}

export function validateUnionParams(
  type: Union['type'],
): string | null {
  if (!['marriage', 'partnership', 'unknown'].includes(type)) return 'invalid-type'
  return null
}
