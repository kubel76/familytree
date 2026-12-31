import { useState } from 'react'
import type { GenealogyDate } from '../core/dates.ts'
import type { NewPerson, Sex } from '../core/types.ts'
import { uk } from '../i18n/uk.ts'
import { DateField } from './date-field.tsx'

interface PersonFormProps {
  initialValues?: {
    lastName?: string
    firstName?: string
    middleName?: string
    birthLastName?: string
    sex?: Sex
    biography?: string
    birthDate?: GenealogyDate
    deathDate?: GenealogyDate
  }
  submitLabel: string
  onSave: (input: NewPerson, birthDate?: GenealogyDate, deathDate?: GenealogyDate) => Promise<void>
  onCancel: () => void
}

export function PersonForm({
  initialValues,
  submitLabel,
  onSave,
  onCancel,
}: PersonFormProps) {
  const [lastName, setLastName] = useState(initialValues?.lastName ?? '')
  const [firstName, setFirstName] = useState(initialValues?.firstName ?? '')
  const [middleName, setMiddleName] = useState(initialValues?.middleName ?? '')
  const [birthLastName, setBirthLastName] = useState(initialValues?.birthLastName ?? '')
  const [sex, setSex] = useState<Sex>(initialValues?.sex ?? 'unknown')
  const [biography, setBiography] = useState(initialValues?.biography ?? '')
  const [birthDate, setBirthDate] = useState<GenealogyDate | undefined>(initialValues?.birthDate)
  const [deathDate, setDeathDate] = useState<GenealogyDate | undefined>(initialValues?.deathDate)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (lastName.trim() === '' && firstName.trim() === '') {
      setError(uk.personNameRequired)
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      await onSave(
        {
          lastName: lastName.trim(),
          firstName: firstName.trim(),
          middleName: middleName.trim() !== '' ? middleName.trim() : undefined,
          birthLastName: birthLastName.trim() !== '' ? birthLastName.trim() : undefined,
          sex,
          biography: biography.trim() !== '' ? biography.trim() : undefined,
        },
        birthDate,
        deathDate,
      )
    } catch (err: unknown) {
      const code = err instanceof Error && 'code' in err ? (err as { code: string }).code : ''
      if (code === 'person-name-required') {
        setError(uk.personNameRequired)
      } else {
        setError(err instanceof Error ? err.message : String(err))
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="person-form" onSubmit={(e) => void handleSubmit(e)}>
      <h3 className="person-form__title">{submitLabel}</h3>
      {error !== null && <p className="person-form__error">{error}</p>}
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
          onChange={(e) => setFirstName(e.target.value)}
        />
      </label>
      <label className="control">
        <span className="control__label">{uk.middleName}</span>
        <input
          type="text"
          className="control__input"
          value={middleName}
          onChange={(e) => setMiddleName(e.target.value)}
        />
      </label>
      <label className="control">
        <span className="control__label">{uk.birthLastName}</span>
        <input
          type="text"
          className="control__input"
          value={birthLastName}
          onChange={(e) => setBirthLastName(e.target.value)}
        />
      </label>
      <label className="control">
        <span className="control__label">{uk.sex}</span>
        <select
          className="control__select"
          value={sex}
          onChange={(e) => setSex(e.target.value as Sex)}
        >
          <option value="male">{uk.male}</option>
          <option value="female">{uk.female}</option>
          <option value="unknown">{uk.sexUnknown}</option>
        </select>
      </label>
      <DateField label={uk.birth} value={birthDate} onChange={setBirthDate} />
      <DateField label={uk.death} value={deathDate} onChange={setDeathDate} />
      <label className="control">
        <span className="control__label">{uk.biography}</span>
        <textarea
          className="control__textarea"
          value={biography}
          onChange={(e) => setBiography(e.target.value)}
          rows={3}
        />
      </label>
      <div className="person-form__actions">
        <button type="submit" className="button button--primary" disabled={submitting}>
          {submitLabel}
        </button>
        <button type="button" className="button button--secondary" onClick={onCancel} disabled={submitting}>
          {uk.cancel}
        </button>
      </div>
    </form>
  )
}

