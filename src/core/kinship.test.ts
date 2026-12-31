import { describe, expect, it } from 'vitest'
import { collectAncestors, isAncestor, wouldCreateCycle } from './kinship.ts'
import type { ParentLink } from './types.ts'

function link(parentId: string, childId: string, type: ParentLink['type'] = 'biological'): ParentLink {
  return { parentId, childId, type }
}

describe('collectAncestors', () => {
  it('returns an empty set for a person without parents', () => {
    expect(collectAncestors('a', [])).toEqual(new Set())
  })

  it('walks all branches and deduplicates shared ancestors', () => {
    const links = [link('a', 'b'), link('a', 'c'), link('b', 'd'), link('c', 'd'), link('e', 'a')]
    expect(collectAncestors('d', links)).toEqual(new Set(['b', 'c', 'a', 'e']))
    expect(collectAncestors('b', links)).toEqual(new Set(['a', 'e']))
  })
})

describe('isAncestor', () => {
  it('detects direct and transitive ancestors', () => {
    const links = [link('a', 'b'), link('b', 'c'), link('c', 'd')]
    expect(isAncestor('a', 'b', links)).toBe(true)
    expect(isAncestor('a', 'd', links)).toBe(true)
    expect(isAncestor('c', 'd', links)).toBe(true)
    expect(isAncestor('d', 'a', links)).toBe(false)
  })

  it('does not treat a person as their own ancestor', () => {
    const links = [link('a', 'b')]
    expect(isAncestor('a', 'a', links)).toBe(false)
    expect(isAncestor('b', 'b', links)).toBe(false)
  })

  it('returns false for unrelated people and siblings', () => {
    const links = [link('a', 'b'), link('a', 'c')]
    expect(isAncestor('b', 'c', links)).toBe(false)
    expect(isAncestor('c', 'b', links)).toBe(false)
    expect(isAncestor('x', 'a', links)).toBe(false)
  })
})

describe('wouldCreateCycle', () => {
  it('forbids self-parenting even without links', () => {
    expect(wouldCreateCycle('a', 'a', [])).toBe(true)
  })

  it('allows a normal parent-child link', () => {
    expect(wouldCreateCycle('a', 'b', [])).toBe(false)
    expect(wouldCreateCycle('b', 'c', [link('a', 'b')])).toBe(false)
  })

  it('forbids a direct two-person cycle', () => {
    const links = [link('a', 'b')]
    expect(wouldCreateCycle('b', 'a', links)).toBe(true)
  })

  it('forbids longer cycles', () => {
    const links = [link('a', 'b'), link('b', 'c')]
    expect(wouldCreateCycle('c', 'a', links)).toBe(true)
  })

  it('forbids cycles through branching paths', () => {
    const links = [link('a', 'b'), link('a', 'c'), link('b', 'd'), link('c', 'd')]
    expect(wouldCreateCycle('d', 'a', links)).toBe(true)
  })

  it('allows joining branches while keeping the graph acyclic', () => {
    const links = [link('a', 'b'), link('a', 'c'), link('b', 'd')]
    expect(wouldCreateCycle('c', 'd', links)).toBe(false)
    expect(wouldCreateCycle('a', 'b', links)).toBe(false)
    expect(wouldCreateCycle('x', 'a', links)).toBe(false)
  })

  it('counts adoption and unknown links as ancestry', () => {
    const links = [link('a', 'b', 'adoption'), link('b', 'c', 'unknown')]
    expect(wouldCreateCycle('c', 'a', links)).toBe(true)
    expect(isAncestor('a', 'c', links)).toBe(true)
  })
})
