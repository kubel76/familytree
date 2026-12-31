import { formatGenealogyDate, type GenealogyDate } from '../core/dates.ts'
import type { Event, Id, Person } from '../core/types.ts'

export interface PersonSummary {
  id: Id
  name: string
  years: string
  birthLabel?: string
  deathLabel?: string
}

function displayName(person: Person): string {
  return [person.firstName, person.lastName]
    .filter((part) => part.trim() !== '')
    .join(' ')
}

function primaryDate(
  events: readonly Event[],
  personId: Id,
  type: 'birth' | 'death',
): GenealogyDate | undefined {
  for (const event of events) {
    if (!event.isPrimary || event.personId !== personId || event.type !== type) continue
    if (event.date !== undefined) return event.date
  }
  return undefined
}

function formatYears(birth: GenealogyDate | undefined, death: GenealogyDate | undefined): string {
  const birthYear = birth?.value.slice(0, 4)
  const deathYear = death?.value.slice(0, 4)
  if (birthYear !== undefined && deathYear !== undefined) return `${birthYear}–${deathYear}`
  if (birthYear !== undefined) return `${birthYear}–`
  if (deathYear !== undefined) return `† ${deathYear}`
  return ''
}

export function summarizePersons(
  persons: readonly Person[],
  events: readonly Event[],
): Map<Id, PersonSummary> {
  const summaries = new Map<Id, PersonSummary>()
  for (const person of persons) {
    const birth = primaryDate(events, person.id, 'birth')
    const death = primaryDate(events, person.id, 'death')
    summaries.set(person.id, {
      id: person.id,
      name: displayName(person),
      years: formatYears(birth, death),
      ...(birth !== undefined ? { birthLabel: formatGenealogyDate(birth) } : {}),
      ...(death !== undefined ? { deathLabel: formatGenealogyDate(death) } : {}),
    })
  }
  return summaries
}
