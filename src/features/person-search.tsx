import { useState, useRef, useEffect } from 'react'
import type { Person } from '../core/types.ts'
import { uk } from '../i18n/uk.ts'
import { searchPersons } from './relation-helpers.ts'

interface PersonSearchProps {
  persons: readonly Person[]
  onSelect: (personId: string) => void
}

export function PersonSearch({ persons, onSelect }: PersonSearchProps) {
  const [query, setQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  const results = searchPersons(persons, query)

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current !== null && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [])

  return (
    <div className="person-search" ref={containerRef}>
      <input
        type="text"
        className="control__input person-search__input"
        placeholder={uk.searchPlaceholder}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setIsOpen(true)
        }}
        onFocus={() => setIsOpen(true)}
      />
      {isOpen && query.trim() !== '' && (
        <div className="person-search__dropdown">
          {results.length === 0 ? (
            <div className="person-search__empty">{uk.searchNoResults}</div>
          ) : (
            <ul className="person-search__list">
              {results.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className="person-search__item"
                    onClick={() => {
                      onSelect(p.id)
                      setQuery('')
                      setIsOpen(false)
                    }}
                  >
                    <span className="person-search__name">
                      {p.lastName} {p.firstName} {p.middleName ?? ''}
                    </span>
                    <span className="person-search__id">({p.id})</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
