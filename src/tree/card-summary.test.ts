import { describe, expect, it } from 'vitest'
import type { Event, Person } from '../core/types.ts'
import { summarizePersons } from './card-summary.ts'
import { SAMPLE_EVENTS, SAMPLE_PERSONS } from './sample-family.ts'

describe('summarizePersons', () => {
  it('builds a summary for every person', () => {
    const summaries = summarizePersons(SAMPLE_PERSONS, SAMPLE_EVENTS)
    expect(summaries.size).toBe(SAMPLE_PERSONS.length)
    for (const person of SAMPLE_PERSONS) expect(summaries.has(person.id)).toBe(true)
  })

  it('uses first and last name without the birth surname', () => {
    const summaries = summarizePersons(SAMPLE_PERSONS, SAMPLE_EVENTS)
    expect(summaries.get('p02')).toEqual({
      id: 'p02',
      name: 'Ольга Шевченко',
      years: '1930–2010',
      birthLabel: '07.1930',
      deathLabel: '2010',
    })
    expect(summaries.get('p13')?.name).toBe('Олена Шевченко')
  })

  it('formats years from partial dates and keeps full labels', () => {
    const summaries = summarizePersons(SAMPLE_PERSONS, SAMPLE_EVENTS)
    expect(summaries.get('p01')).toEqual({
      id: 'p01',
      name: 'Петро Шевченко',
      years: '1928–2005',
      birthLabel: '1928',
      deathLabel: '30.08.2005',
    })
    expect(summaries.get('p05')).toEqual({
      id: 'p05',
      name: 'Іван Шевченко',
      years: '1955–',
      birthLabel: '10.02.1955',
    })
    expect(summaries.get('p05')).not.toHaveProperty('deathLabel')
    expect(summaries.get('p08')).toEqual({
      id: 'p08',
      name: 'Олексій Бондаренко',
      years: '1961–',
      birthLabel: '1961',
    })
  })

  it('uses only primary birth and death events', () => {
    const person: Person = { id: 'x', firstName: 'Тест', lastName: '', sex: 'unknown' }
    const events: Event[] = [
      { id: 'e1', personId: 'x', type: 'birth', date: { qualifier: 'exact', value: '1900' }, isPrimary: false },
      { id: 'e2', personId: 'x', type: 'birth', date: { qualifier: 'exact', value: '1850' }, isPrimary: true },
      { id: 'e3', personId: 'x', type: 'death', date: { qualifier: 'exact', value: '1860' }, isPrimary: false },
      { id: 'e4', personId: 'x', type: 'death', date: { qualifier: 'exact', value: '1920' }, isPrimary: true },
    ]
    expect(summarizePersons([person], events).get('x')).toEqual({
      id: 'x',
      name: 'Тест',
      years: '1850–1920',
      birthLabel: '1850',
      deathLabel: '1920',
    })
  })

  it('handles a death-only record and a person without dates', () => {
    const people: Person[] = [
      { id: 'deathOnly', firstName: 'Без', lastName: 'Року', sex: 'unknown' },
      { id: 'none', firstName: 'Без', lastName: 'Дат', sex: 'unknown' },
    ]
    const events: Event[] = [
      {
        id: 'e1',
        personId: 'deathOnly',
        type: 'death',
        date: { qualifier: 'exact', value: '1900-05' },
        isPrimary: true,
      },
    ]
    const summaries = summarizePersons(people, events)
    expect(summaries.get('deathOnly')).toEqual({
      id: 'deathOnly',
      name: 'Без Року',
      years: '† 1900',
      deathLabel: '05.1900',
    })
    expect(summaries.get('deathOnly')).not.toHaveProperty('birthLabel')
    expect(summaries.get('none')).toEqual({ id: 'none', name: 'Без Дат', years: '' })
  })
})
