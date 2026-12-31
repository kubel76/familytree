import { useState } from 'react'
import type { Person, UnionType } from '../core/types.ts'
import { uk } from '../i18n/uk.ts'
import { searchPersons } from './relation-helpers.ts'

interface AddUnionModalProps {
  persons: readonly Person[]
  onSave: (
    unionType: UnionType,
    partnerTarget: { type: 'new'; person: { firstName: string; lastName: string; sex: Person['sex'] } } | { type: 'existing'; personId: string },
  ) => Promise<void>
  onCancel: () => void
}

export function AddUnionModal({ persons, onSave, onCancel }: AddUnionModalProps) {
  const [unionType, setUnionType] = useState<UnionType>('marriage')
  const [mode, setMode] = useState<'new' | 'existing'>('new')
  const [query, setQuery] = useState('')
  const [selectedExistingId, setSelectedExistingId] = useState<string>('')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [sex, setSex] = useState<Person['sex']>('unknown')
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
        await onSave(unionType, {
          type: 'new',
          person: {
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            sex,
          },
        })
      } else {
        await onSave(unionType, { type: 'existing', personId: selectedExistingId })
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="modal-backdrop">
      <form className="person-form" onSubmit={(e) => void handleSubmit(e)}>
        <h3 className="person-form__title">{uk.addUnion}</h3>
        {error !== null && <p className="person-form__error">{error}</p>}

        <label className="control">
          <span className="control__label">{uk.unionType}</span>
          <select
            className="control__select"
            value={unionType}
            onChange={(e) => setUnionType(e.target.value as UnionType)}
          >
            <option value="marriage">{uk.unionMarriage}</option>
            <option value="partnership">{uk.unionPartnership}</option>
            <option value="unknown">{uk.unionUnknown}</option>
          </select>
        </label>

        <div className="control">
          <div style={{ display: 'flex', gap: '12px', margin: '8px 0' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
              <input
                type="radio"
                name="unionPartnerMode"
                checked={mode === 'new'}
                onChange={() => setMode('new')}
              />
              {uk.createNewPartner}
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
              <input
                type="radio"
                name="unionPartnerMode"
                checked={mode === 'existing'}
                onChange={() => setMode('existing')}
              />
              {uk.selectExistingPartner}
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
            <span className="control__label">{uk.selectExistingPartner}</span>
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
