import { describe, expect, it } from 'vitest'
import {
  compareGenealogyDates,
  dateToInterval,
  formatGenealogyDate,
  getDatePrecision,
  isValidDateValue,
  parseGenealogyDate,
  shiftDayByYears,
  sortGenealogyDates,
  validateGenealogyDate,
  type GenealogyDate,
} from './dates.ts'

describe('isValidDateValue', () => {
  it('accepts year, month and day precision values', () => {
    expect(isValidDateValue('1850')).toBe(true)
    expect(isValidDateValue('1850-03')).toBe(true)
    expect(isValidDateValue('1850-03-12')).toBe(true)
    expect(isValidDateValue('0001')).toBe(true)
  })

  it('checks calendar days and leap years', () => {
    expect(isValidDateValue('2024-02-29')).toBe(true)
    expect(isValidDateValue('2000-02-29')).toBe(true)
    expect(isValidDateValue('2023-02-29')).toBe(false)
    expect(isValidDateValue('1900-02-29')).toBe(false)
    expect(isValidDateValue('1850-04-31')).toBe(false)
  })

  it('rejects malformed or out-of-range values', () => {
    for (const value of [
      '',
      '0000',
      '185',
      '18500',
      '1850-3',
      '1850-00',
      '1850-13',
      '1850-03-00',
      '1850-03-32',
      '1850/03/12',
      '1850-03-12T00:00',
    ]) {
      expect(isValidDateValue(value), value).toBe(false)
    }
  })
})

describe('getDatePrecision', () => {
  it('derives precision from the stored value', () => {
    expect(getDatePrecision('1850')).toBe('year')
    expect(getDatePrecision('1850-03')).toBe('month')
    expect(getDatePrecision('1850-03-12')).toBe('day')
  })
})

describe('validateGenealogyDate', () => {
  it('accepts exact, about, before and after dates', () => {
    expect(validateGenealogyDate({ qualifier: 'exact', value: '1850' })).toBeNull()
    expect(validateGenealogyDate({ qualifier: 'about', value: '1850-03' })).toBeNull()
    expect(validateGenealogyDate({ qualifier: 'before', value: '1850-03-12' })).toBeNull()
    expect(validateGenealogyDate({ qualifier: 'after', value: '1850' })).toBeNull()
  })

  it('rejects an invalid stored value', () => {
    expect(validateGenealogyDate({ qualifier: 'exact', value: '2023-02-29' })).toBe('invalid-value')
  })

  it('rejects dateTo for non-range qualifiers', () => {
    expect(
      validateGenealogyDate({ qualifier: 'exact', value: '1850', dateTo: '1851' }),
    ).toBe('unexpected-date-to')
  })

  it('requires a valid ordered dateTo for between', () => {
    expect(validateGenealogyDate({ qualifier: 'between', value: '1850' })).toBe('missing-date-to')
    expect(
      validateGenealogyDate({ qualifier: 'between', value: '1850', dateTo: '1850-13' }),
    ).toBe('invalid-value')
    expect(
      validateGenealogyDate({ qualifier: 'between', value: '1852', dateTo: '1850' }),
    ).toBe('invalid-range')
    expect(
      validateGenealogyDate({ qualifier: 'between', value: '1850', dateTo: '1850' }),
    ).toBeNull()
    expect(
      validateGenealogyDate({ qualifier: 'between', value: '1850', dateTo: '1852-03' }),
    ).toBeNull()
  })
})

describe('parseGenealogyDate', () => {
  it('parses Ukrainian exact dates into stored values', () => {
    expect(parseGenealogyDate('1850')).toEqual({
      ok: true,
      date: { qualifier: 'exact', value: '1850' },
    })
    expect(parseGenealogyDate('3.1850')).toEqual({
      ok: true,
      date: { qualifier: 'exact', value: '1850-03' },
    })
    expect(parseGenealogyDate('12.03.1850')).toEqual({
      ok: true,
      date: { qualifier: 'exact', value: '1850-03-12' },
    })
    expect(parseGenealogyDate('  5.3.1850  ')).toEqual({
      ok: true,
      date: { qualifier: 'exact', value: '1850-03-05' },
    })
  })

  it('parses qualifiers', () => {
    expect(parseGenealogyDate('бл. 1850')).toEqual({
      ok: true,
      date: { qualifier: 'about', value: '1850' },
    })
    expect(parseGenealogyDate('бл 12.03.1850')).toEqual({
      ok: true,
      date: { qualifier: 'about', value: '1850-03-12' },
    })
    expect(parseGenealogyDate('до 1850')).toEqual({
      ok: true,
      date: { qualifier: 'before', value: '1850' },
    })
    expect(parseGenealogyDate('після 03.1850')).toEqual({
      ok: true,
      date: { qualifier: 'after', value: '1850-03' },
    })
  })

  it('parses ranges with en dash or hyphen', () => {
    expect(parseGenealogyDate('1850–1852')).toEqual({
      ok: true,
      date: { qualifier: 'between', value: '1850', dateTo: '1852' },
    })
    expect(parseGenealogyDate('1850-1852')).toEqual({
      ok: true,
      date: { qualifier: 'between', value: '1850', dateTo: '1852' },
    })
    expect(parseGenealogyDate('1850 - 1852')).toEqual({
      ok: true,
      date: { qualifier: 'between', value: '1850', dateTo: '1852' },
    })
    expect(parseGenealogyDate('12.03.1850–15.04.1850')).toEqual({
      ok: true,
      date: { qualifier: 'between', value: '1850-03-12', dateTo: '1850-04-15' },
    })
  })

  it('reports unrecognized input', () => {
    for (const input of ['', '   ', 'abc', 'до', '1850–', '–1852', '1850-03', '1850.03']) {
      expect(parseGenealogyDate(input), input).toEqual({ ok: false, error: 'unrecognized' })
    }
  })

  it('reports invalid calendar dates', () => {
    expect(parseGenealogyDate('30.02.1850')).toEqual({ ok: false, error: 'invalid-value' })
    expect(parseGenealogyDate('32.13.1850')).toEqual({ ok: false, error: 'invalid-value' })
    expect(parseGenealogyDate('0000')).toEqual({ ok: false, error: 'invalid-value' })
  })

  it('rejects reversed ranges', () => {
    expect(parseGenealogyDate('1852–1850')).toEqual({ ok: false, error: 'invalid-range' })
  })
})

describe('formatGenealogyDate', () => {
  it('formats every qualifier in Ukrainian', () => {
    expect(formatGenealogyDate({ qualifier: 'exact', value: '1850' })).toBe('1850')
    expect(formatGenealogyDate({ qualifier: 'exact', value: '1850-03' })).toBe('03.1850')
    expect(formatGenealogyDate({ qualifier: 'exact', value: '1850-03-12' })).toBe('12.03.1850')
    expect(formatGenealogyDate({ qualifier: 'about', value: '1850' })).toBe('бл. 1850')
    expect(formatGenealogyDate({ qualifier: 'before', value: '1850-03' })).toBe('до 03.1850')
    expect(formatGenealogyDate({ qualifier: 'after', value: '1850-03-12' })).toBe(
      'після 12.03.1850',
    )
    expect(
      formatGenealogyDate({ qualifier: 'between', value: '1850', dateTo: '1852' }),
    ).toBe('1850–1852')
    expect(
      formatGenealogyDate({
        qualifier: 'between',
        value: '1850-03-12',
        dateTo: '1850-04-15',
      }),
    ).toBe('12.03.1850–15.04.1850')
  })

  it('round-trips with parseGenealogyDate', () => {
    const inputs = ['1850', '03.1850', '12.03.1850', 'бл. 1850', 'до 03.1850', 'після 1850', '1850–1852']
    for (const input of inputs) {
      const parsed = parseGenealogyDate(input)
      expect(parsed.ok, input).toBe(true)
      if (parsed.ok) expect(formatGenealogyDate(parsed.date)).toBe(input)
    }
  })

  it('throws on invalid dates', () => {
    expect(() => formatGenealogyDate({ qualifier: 'exact', value: '2023-02-29' })).toThrow()
  })
})

describe('dateToInterval', () => {
  const exact = (value: string): GenealogyDate => ({ qualifier: 'exact', value })

  it('expands partial exact dates to the whole period', () => {
    const year = dateToInterval(exact('1850'))
    expect(year.earliest).toBe(dateToInterval(exact('1850-01-01')).earliest)
    expect(year.latest).toBe(dateToInterval(exact('1850-12-31')).earliest)

    const month = dateToInterval(exact('1850-03'))
    expect(month.earliest).toBe(dateToInterval(exact('1850-03-01')).earliest)
    expect(month.latest).toBe(dateToInterval(exact('1850-03-31')).earliest)

    const day = dateToInterval(exact('1850-03-12'))
    expect(day.earliest).toBe(day.latest)
  })

  it('uses plus or minus five years for about', () => {
    const about = dateToInterval({ qualifier: 'about', value: '1860' })
    expect(about.earliest).toBe(dateToInterval(exact('1855-01-01')).earliest)
    expect(about.latest).toBe(dateToInterval(exact('1865-12-31')).earliest)
  })

  it('clamps leap day when shifting years', () => {
    const leapDay = dateToInterval(exact('1852-02-29')).earliest
    expect(shiftDayByYears(leapDay, 1)).toBe(dateToInterval(exact('1853-02-28')).earliest)
    expect(shiftDayByYears(leapDay, -5)).toBe(dateToInterval(exact('1847-02-28')).earliest)
  })

  it('models before and after as open intervals', () => {
    const before = dateToInterval({ qualifier: 'before', value: '1850' })
    expect(before.earliest).toBe(Number.NEGATIVE_INFINITY)
    expect(before.latest).toBe(dateToInterval(exact('1850')).earliest - 1)

    const after = dateToInterval({ qualifier: 'after', value: '1850-03' })
    expect(after.earliest).toBe(dateToInterval(exact('1850-03-31')).earliest + 1)
    expect(after.latest).toBe(Number.POSITIVE_INFINITY)
  })

  it('models between from start of first to end of second value', () => {
    const range = dateToInterval({ qualifier: 'between', value: '1850', dateTo: '1852-03' })
    expect(range.earliest).toBe(dateToInterval(exact('1850-01-01')).earliest)
    expect(range.latest).toBe(dateToInterval(exact('1852-03-31')).earliest)
  })

  it('throws on invalid dates', () => {
    expect(() => dateToInterval({ qualifier: 'exact', value: '2023-02-29' })).toThrow()
  })
})

describe('compareGenealogyDates and sortGenealogyDates', () => {
  it('orders by earliest then latest bound', () => {
    expect(compareGenealogyDates({ qualifier: 'exact', value: '1850' }, { qualifier: 'exact', value: '1850' })).toBe(0)
    expect(
      compareGenealogyDates(
        { qualifier: 'exact', value: '1850' },
        { qualifier: 'exact', value: '1850-03' },
      ),
    ).toBeLessThan(0)
    expect(
      compareGenealogyDates(
        { qualifier: 'exact', value: '1850' },
        { qualifier: 'about', value: '1850' },
      ),
    ).toBeGreaterThan(0)
    expect(
      compareGenealogyDates(
        { qualifier: 'before', value: '1850' },
        { qualifier: 'exact', value: '1850' },
      ),
    ).toBeLessThan(0)
    expect(
      compareGenealogyDates(
        { qualifier: 'after', value: '1850' },
        { qualifier: 'exact', value: '1850' },
      ),
    ).toBeGreaterThan(0)
  })

  it('sorts without mutating the source array', () => {
    const dates: GenealogyDate[] = [
      { qualifier: 'after', value: '1850' },
      { qualifier: 'exact', value: '1850' },
      { qualifier: 'about', value: '1860' },
      { qualifier: 'before', value: '1850' },
      { qualifier: 'exact', value: '1840' },
    ]
    const snapshot = [...dates]
    const sorted = sortGenealogyDates(dates)
    expect(dates).toEqual(snapshot)
    expect(sorted).toEqual([
      { qualifier: 'before', value: '1850' },
      { qualifier: 'exact', value: '1840' },
      { qualifier: 'exact', value: '1850' },
      { qualifier: 'after', value: '1850' },
      { qualifier: 'about', value: '1860' },
    ])
  })
})
