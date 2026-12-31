export type DateQualifier = 'exact' | 'about' | 'before' | 'after' | 'between'

export type DatePrecision = 'year' | 'month' | 'day'

export interface GenealogyDate {
  qualifier: DateQualifier
  value: string
  dateTo?: string
}

export type DateValidationError =
  | 'invalid-value'
  | 'unexpected-date-to'
  | 'missing-date-to'
  | 'invalid-range'

export type DateParseError = DateValidationError | 'unrecognized'

export type DateParseResult =
  | { ok: true; date: GenealogyDate }
  | { ok: false; error: DateParseError }

export interface DateInterval {
  earliest: number
  latest: number
}

interface DateParts {
  year: number
  month?: number
  day?: number
  precision: DatePrecision
}

const MAX_YEAR = 9999

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30
  return 31
}

function daysFromCivil(year: number, month: number, day: number): number {
  const y = year - (month <= 2 ? 1 : 0)
  const era = Math.floor(y / 400)
  const yoe = y - era * 400
  const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy
  return era * 146097 + doe - 719468
}

function civilFromDays(days: number): { year: number; month: number; day: number } {
  const z = days + 719468
  const era = Math.floor(z / 146097)
  const doe = z - era * 146097
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
  )
  const y = yoe + era * 400
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100))
  const mp = Math.floor((5 * doy + 2) / 153)
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1
  const month = mp + (mp < 10 ? 3 : -9)
  return { year: y + (month <= 2 ? 1 : 0), month, day }
}

function parseDateParts(value: string): DateParts | null {
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(value)
  if (!match) return null
  const year = Number(match[1])
  if (year < 1 || year > MAX_YEAR) return null
  if (match[2] === undefined) {
    return { year, precision: 'year' }
  }
  const month = Number(match[2])
  if (month < 1 || month > 12) return null
  if (match[3] === undefined) {
    return { year, month, precision: 'month' }
  }
  const day = Number(match[3])
  if (day < 1 || day > daysInMonth(year, month)) return null
  return { year, month, day, precision: 'day' }
}

export function isValidDateValue(value: string): boolean {
  return parseDateParts(value) !== null
}

export function getDatePrecision(value: string): DatePrecision {
  const parts = parseDateParts(value)
  if (!parts) throw new Error(`Invalid date value: ${value}`)
  return parts.precision
}

export function validateGenealogyDate(date: GenealogyDate): DateValidationError | null {
  if (!isValidDateValue(date.value)) return 'invalid-value'
  switch (date.qualifier) {
    case 'between':
      if (date.dateTo === undefined) return 'missing-date-to'
      if (!isValidDateValue(date.dateTo)) return 'invalid-value'
      if (firstDayOfValue(date.dateTo) < firstDayOfValue(date.value)) return 'invalid-range'
      return null
    case 'exact':
    case 'about':
    case 'before':
    case 'after':
      if (date.dateTo !== undefined) return 'unexpected-date-to'
      return null
  }
}

function firstDayOfValue(value: string): number {
  const parts = parseDateParts(value)
  if (!parts) throw new Error(`Invalid date value: ${value}`)
  return daysFromCivil(parts.year, parts.month ?? 1, parts.day ?? 1)
}

function lastDayOfValue(value: string): number {
  const parts = parseDateParts(value)
  if (!parts) throw new Error(`Invalid date value: ${value}`)
  if (parts.precision === 'year') return daysFromCivil(parts.year, 12, 31)
  if (parts.precision === 'month') {
    const month = parts.month!
    return daysFromCivil(parts.year, month, daysInMonth(parts.year, month))
  }
  return daysFromCivil(parts.year, parts.month!, parts.day!)
}

export function shiftDayByYears(day: number, years: number): number {
  const civil = civilFromDays(day)
  const year = civil.year + years
  const dayOfMonth = Math.min(civil.day, daysInMonth(year, civil.month))
  return daysFromCivil(year, civil.month, dayOfMonth)
}

export function dateToInterval(date: GenealogyDate): DateInterval {
  const validation = validateGenealogyDate(date)
  if (validation !== null) throw new Error(`Invalid genealogy date: ${validation}`)
  const earliest = firstDayOfValue(date.value)
  const latest = lastDayOfValue(date.value)
  switch (date.qualifier) {
    case 'exact':
      return { earliest, latest }
    case 'about':
      return {
        earliest: shiftDayByYears(earliest, -5),
        latest: shiftDayByYears(latest, 5),
      }
    case 'before':
      return { earliest: Number.NEGATIVE_INFINITY, latest: earliest - 1 }
    case 'after':
      return { earliest: latest + 1, latest: Number.POSITIVE_INFINITY }
    case 'between':
      return {
        earliest,
        latest: lastDayOfValue(date.dateTo!),
      }
  }
}

export function compareGenealogyDates(a: GenealogyDate, b: GenealogyDate): number {
  const ia = dateToInterval(a)
  const ib = dateToInterval(b)
  if (ia.earliest !== ib.earliest) return ia.earliest < ib.earliest ? -1 : 1
  if (ia.latest !== ib.latest) return ia.latest < ib.latest ? -1 : 1
  return 0
}

export function sortGenealogyDates(dates: readonly GenealogyDate[]): GenealogyDate[] {
  return [...dates].sort(compareGenealogyDates)
}

function formatDateValue(value: string): string {
  const parts = parseDateParts(value)
  if (!parts) throw new Error(`Invalid date value: ${value}`)
  const year = String(parts.year).padStart(4, '0')
  if (parts.precision === 'year') return year
  const month = String(parts.month).padStart(2, '0')
  if (parts.precision === 'month') return `${month}.${year}`
  const day = String(parts.day).padStart(2, '0')
  return `${day}.${month}.${year}`
}

export function formatGenealogyDate(date: GenealogyDate): string {
  const validation = validateGenealogyDate(date)
  if (validation !== null) throw new Error(`Invalid genealogy date: ${validation}`)
  const value = formatDateValue(date.value)
  switch (date.qualifier) {
    case 'exact':
      return value
    case 'about':
      return `бл. ${value}`
    case 'before':
      return `до ${value}`
    case 'after':
      return `після ${value}`
    case 'between':
      return `${value}–${formatDateValue(date.dateTo!)}`
  }
}

function parseDateToken(raw: string): { ok: true; value: string } | { ok: false; error: DateParseError } {
  const token = raw.trim()
  let value: string | null = null
  const yearMatch = /^(\d{4})$/.exec(token)
  if (yearMatch) {
    value = yearMatch[1]!
  }
  const monthMatch = /^(\d{1,2})\.(\d{4})$/.exec(token)
  if (monthMatch) {
    value = `${monthMatch[2]}-${monthMatch[1]!.padStart(2, '0')}`
  }
  const dayMatch = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(token)
  if (dayMatch) {
    value = `${dayMatch[3]}-${dayMatch[2]!.padStart(2, '0')}-${dayMatch[1]!.padStart(2, '0')}`
  }
  if (value === null) return { ok: false, error: 'unrecognized' }
  if (!isValidDateValue(value)) return { ok: false, error: 'invalid-value' }
  return { ok: true, value }
}

export function parseGenealogyDate(input: string): DateParseResult {
  const text = input.trim()
  if (text === '') return { ok: false, error: 'unrecognized' }

  const aboutMatch = /^бл\.?\s*(.+)$/iu.exec(text)
  if (aboutMatch) {
    const token = parseDateToken(aboutMatch[1]!)
    if (!token.ok) return token
    return { ok: true, date: { qualifier: 'about', value: token.value } }
  }

  const beforeMatch = /^до\s+(.+)$/iu.exec(text)
  if (beforeMatch) {
    const token = parseDateToken(beforeMatch[1]!)
    if (!token.ok) return token
    return { ok: true, date: { qualifier: 'before', value: token.value } }
  }

  const afterMatch = /^після\s+(.+)$/iu.exec(text)
  if (afterMatch) {
    const token = parseDateToken(afterMatch[1]!)
    if (!token.ok) return token
    return { ok: true, date: { qualifier: 'after', value: token.value } }
  }

  const rangeMatch = /^(.+?)\s*[–—-]\s*(.+)$/.exec(text)
  if (rangeMatch) {
    const from = parseDateToken(rangeMatch[1]!)
    if (!from.ok) return from
    const to = parseDateToken(rangeMatch[2]!)
    if (!to.ok) return to
    const date: GenealogyDate = { qualifier: 'between', value: from.value, dateTo: to.value }
    const validation = validateGenealogyDate(date)
    if (validation !== null) return { ok: false, error: validation }
    return { ok: true, date }
  }

  const token = parseDateToken(text)
  if (!token.ok) return token
  return { ok: true, date: { qualifier: 'exact', value: token.value } }
}
