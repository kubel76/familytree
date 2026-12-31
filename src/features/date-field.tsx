import { useState } from 'react'
import { parseGenealogyDate, validateGenealogyDate, type DateQualifier, type GenealogyDate } from '../core/dates.ts'
import { uk } from '../i18n/uk.ts'

interface DateFieldProps {
  label: string
  value?: GenealogyDate
  onChange: (date: GenealogyDate | undefined) => void
}

const QUALIFIERS: readonly { value: DateQualifier; label: string }[] = [
  { value: 'exact', label: 'точна' },
  { value: 'about', label: 'близько' },
  { value: 'before', label: 'до' },
  { value: 'after', label: 'після' },
  { value: 'between', label: 'між' },
]

export function DateField({ label, value, onChange }: DateFieldProps) {
  const [qualifier, setQualifier] = useState<DateQualifier>(value?.qualifier ?? 'exact')
  const [textValue, setTextValue] = useState(value?.value ?? '')
  const [textDateTo, setTextDateTo] = useState(value?.dateTo ?? '')
  const [error, setError] = useState<string | null>(null)

  const handleUpdate = (
    newQualifier: DateQualifier,
    newText: string,
    newDateTo: string,
  ) => {
    setQualifier(newQualifier)
    setTextValue(newText)
    setTextDateTo(newDateTo)

    if (newText.trim() === '') {
      setError(null)
      onChange(undefined)
      return
    }

    const parsed = parseGenealogyDate(
      newQualifier === 'about'
        ? `бл. ${newText}`
        : newQualifier === 'before'
        ? `до ${newText}`
        : newQualifier === 'after'
        ? `після ${newText}`
        : newQualifier === 'between'
        ? `${newText}–${newDateTo}`
        : newText,
    )

    if (!parsed.ok) {
      setError(uk.invalidDate)
      return
    }

    const validation = validateGenealogyDate(parsed.date)
    if (validation !== null) {
      setError(uk.invalidDate)
      return
    }

    setError(null)
    onChange(parsed.date)
  }

  return (
    <div className="control date-field">
      <span className="control__label">{label}</span>
      <div className="date-field__inputs">
        <select
          className="control__select date-field__qualifier"
          value={qualifier}
          onChange={(e) =>
            handleUpdate(e.target.value as DateQualifier, textValue, textDateTo)
          }
        >
          {QUALIFIERS.map((q) => (
            <option key={q.value} value={q.value}>
              {q.label}
            </option>
          ))}
        </select>
        <input
          type="text"
          className="control__input date-field__value"
          placeholder="РРРР або РРРР-ММ-ДД"
          value={textValue}
          onChange={(e) => handleUpdate(qualifier, e.target.value, textDateTo)}
        />
        {qualifier === 'between' && (
          <>
            <span className="date-field__separator">–</span>
            <input
              type="text"
              className="control__input date-field__value"
              placeholder="РРРР"
              value={textDateTo}
              onChange={(e) => handleUpdate(qualifier, textValue, e.target.value)}
            />
          </>
        )}
      </div>
      {error !== null && <span className="date-field__error">{error}</span>}
    </div>
  )
}
