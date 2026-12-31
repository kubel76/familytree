import type { Id, ParentLink } from './types.ts'

export function collectAncestors(personId: Id, links: readonly ParentLink[]): Set<Id> {
  const ancestors = new Set<Id>()
  const queue: Id[] = [personId]
  while (queue.length > 0) {
    const current = queue.pop()!
    for (const link of links) {
      if (link.childId === current && !ancestors.has(link.parentId)) {
        ancestors.add(link.parentId)
        queue.push(link.parentId)
      }
    }
  }
  return ancestors
}

export function isAncestor(
  ancestorId: Id,
  descendantId: Id,
  links: readonly ParentLink[],
): boolean {
  if (ancestorId === descendantId) return false
  return collectAncestors(descendantId, links).has(ancestorId)
}

export function wouldCreateCycle(
  parentId: Id,
  childId: Id,
  links: readonly ParentLink[],
): boolean {
  if (parentId === childId) return true
  return isAncestor(childId, parentId, links)
}
