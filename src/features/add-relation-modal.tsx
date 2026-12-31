import { useState } from 'react'
import type { ParentLinkType, Person, Union } from '../core/types.ts'
import { uk } from '../i18n/uk.ts'
import { searchPersons } from './relation-helpers.ts'

interface AddRelationModalProps {
  title: string
  persons: readonly Person[]
  unions?: readonly Union[]
  allowUnionSelect?: boolean
  onSave: (
    target: { type: 'new'; person: { firstName: string; lastName: string; sex: Person['sex'] } } | { type: 'existing'; personId: string },
    linkType: ParentLinkType,
    unionId?: string,
  ) => Promise<void>
  onCancel: () => void
}

export function AddRelationModal({
  title,
  persons,
  unions,
  allowUnionSelect,
  onSave,
  onCancel,
}: AddRelationModalProps) {
  const [mode, setMode] = useState<'new' | 'existing'>('new')
  const [query, setQuery] = useState('')
  const [selectedExistingId, setSelectedExistingId] = useState<string>('')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [sex, setSex] = useState<Person['sex']>('unknown')
  const [linkType, setLinkType] = useState<ParentLinkType>('biological')
  const [unionId, setUnionId] = useState<string>('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const searchResults = searchPersons(persons, query)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (mode === 'new') {
      if (firstName.trim() === '' && lastName.trim() === '') {
        setError(uk.personNameRequired)
        return
      }
    } else {
      if (selectedExistingId === '') {
        setError(uk.selectExistingPerson)
        return
      }
    }

    setError(null)
    setSubmitting(true)
    try {
      if (mode === 'new') {
        await onSave(
          {
            type: 'new',
            person: {
              firstName: firstName.trim(),
              lastName: lastName.trim(),
              sex,
            },
          },
          linkType,
          unionId !== '' ? unionId : undefined,
        )
      } else {
        await onSave(
          { type: 'existing', personId: selectedExistingId },
          linkType,
          unionId !== '' ? unionId : undefined,
        )
      }
    } catch (err: unknown) {
      const code = err instanceof Error && 'code' in err ? (err as { code: string }).code : ''
      if (code === 'cycle-detected') {
        setError(uk.cycleDetected)
      } else if (code === 'parent-link-exists') {
        setError(uk.parentLinkExists)
      } else {
        setError(err instanceof Error ? err.message : String(err))
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="modal-backdrop">
      <form className="person-form" onSubmit={(e) => void handleSubmit(e)}>
        <h3 className="person-form__title">{title}</h3>
        {error !== null && <p className="person-form__error">{error}</p>}

        <div className="control">
          <div style={{ display: 'flex', gap: '12px', marginBottom: '8px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
              <input
                type="radio"
                name="relMode"
                checked={mode === 'new'}
                onChange={() => setMode('new')}
              />
              {uk.createNewPerson}
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
              <input
                type="radio"
                name="relMode"
                checked={mode === 'existing'}
                onChange={() => setMode('existing')}
              />
              {uk.selectExistingPerson}
            </label>
          </div>
        </div>

        {mode === 'new' ? (
          <>
            <label className="control">
              <span className="control__label">{uk.lastName}</span>
              <input
                type="text"
                className="control__input"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
              />
            </label>
            <label className="control">
              <span className="control__label">{uk.firstName}</span>
              <input
                type="text"
                className="control__input"
                value={firstName}
                onChange={(e) => {
                  const val = e.target.value
                  setFirstName(val)
                  setQuery(val)
                }}
              />
            </label>
            <label className="control">
              <span className="control__label">{uk.sex}</span>
              <select
                className="control__select"
                value={sex}
                onChange={(e) => setSex(e.target.value as Person['sex'])}
              >
                <option value="male">{uk.male}</option>
                <option value="female">{uk.female}</option>
                <option value="unknown">{uk.sexUnknown}</option>
              </select>
            </label>

            {query.trim() !== '' && searchResults.length > 0 && (
              <div className="relation-suggestions">
                <span className="control__label">{uk.similarPersons}:</span>
                <ul className="relation-suggestions__list">
                  {searchResults.slice(0, 5).map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        className="person-card__link"
                        onClick={() => {
                          setMode('existing')
                          setSelectedExistingId(p.id)
                        }}
                      >
                        {p.lastName} {p.firstName}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : (
          <label className="control">
            <span className="control__label">{uk.selectExistingPerson}</span>
            <select
              className="control__select"
              value={selectedExistingId}
              onChange={(e) => setSelectedExistingId(e.target.value)}
            >
              <option value="">{uk.choosePerson}</option>
              {persons.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.lastName} {p.firstName} ({p.id})
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="control">
          <span className="control__label">{uk.linkType}</span>
          <select
            className="control__select"
            value={linkType}
            onChange={(e) => setLinkType(e.target.value as ParentLinkType)}
          >
            <option value="biological">{uk.biological}</option>
            <option value="adoption">{uk.adoption}</option>
            <option value="unknown">{uk.linkTypeUnknown}</option>
          </select>
        </label>

        {allowUnionSelect === true && unions !== undefined && unions.length > 0 && (
          <label className="control">
            <span className="control__label">{uk.union}</span>
            <select
              className="control__select"
              value={unionId}
              onChange={(e) => setUnionId(e.target.value)}
            >
              <option value="">{uk.noUnion}</option>
              {unions.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.type} ({u.id})
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="person-form__actions">
          <button type="submit" className="button button--primary" disabled={submitting}>
            {uk.save}
          </button>
          <button type="button" className="button button--secondary" onClick={onCancel} disabled={submitting}>
            {uk.cancel}
          </button>
        </div>
      </form>
    </div>
  )
}
