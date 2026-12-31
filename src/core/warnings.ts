import { dateToInterval, shiftDayByYears, type DateInterval, type GenealogyDate } from './dates.ts'
import type { Event, Id, ParentLink, Person } from './types.ts'

export type WarningCode =
  | 'death-before-birth'
  | 'age-over-120'
  | 'parent-too-young'
  | 'parent-too-old'
  | 'birth-after-mother-death'
  | 'birth-after-father-death'

export interface DateWarning {
  code: WarningCode
  personId: Id
  parentId?: Id
}

export interface WarningsInput {
  persons: readonly Person[]
  events: readonly Event[]
  parentLinks: readonly ParentLink[]
}

interface PersonDateIntervals {
  birth?: DateInterval
  death?: DateInterval
}

function intervalOf(date: GenealogyDate | undefined): DateInterval | undefined {
  return date === undefined ? undefined : dateToInterval(date)
}

function collectPrimaryDates(events: readonly Event[]): Map<Id, PersonDateIntervals> {
  const result = new Map<Id, PersonDateIntervals>()
  for (const event of events) {
    if (!event.isPrimary || event.personId === undefined || event.date === undefined) continue
    if (event.type !== 'birth' && event.type !== 'death') continue
    const entry = result.get(event.personId) ?? {}
    if (event.type === 'birth' && entry.birth === undefined) {
      entry.birth = intervalOf(event.date)
    }
    if (event.type === 'death' && entry.death === undefined) {
      entry.death = intervalOf(event.date)
    }
    result.set(event.personId, entry)
  }
  return result
}

function deathBeforeBirth(birth: DateInterval, death: DateInterval): boolean {
  return death.latest < birth.earliest
}

function ageOver120(birth: DateInterval, death: DateInterval): boolean {
  return death.earliest > shiftDayByYears(birth.latest, 120)
}

function parentTooYoung(parentBirth: DateInterval, childBirth: DateInterval): boolean {
  return childBirth.latest < shiftDayByYears(parentBirth.earliest, 12)
}

function parentTooOld(parentBirth: DateInterval, childBirth: DateInterval): boolean {
  return childBirth.earliest > shiftDayByYears(parentBirth.latest, 70)
}

function birthAfterMotherDeath(childBirth: DateInterval, motherDeath: DateInterval): boolean {
  return childBirth.earliest > motherDeath.latest
}

function birthAfterFatherDeath(childBirth: DateInterval, fatherDeath: DateInterval): boolean {
  return childBirth.earliest > shiftDayByYears(fatherDeath.latest, 1)
}

export function findDateWarnings(input: WarningsInput): DateWarning[] {
  const warnings: DateWarning[] = []
  const datesByPerson = collectPrimaryDates(input.events)
  const sexById = new Map<Id, Person['sex']>(input.persons.map((person) => [person.id, person.sex]))

  for (const person of input.persons) {
    const dates = datesByPerson.get(person.id)
    if (dates?.birth === undefined || dates.death === undefined) continue
    if (deathBeforeBirth(dates.birth, dates.death)) {
      warnings.push({ code: 'death-before-birth', personId: person.id })
    }
    if (ageOver120(dates.birth, dates.death)) {
      warnings.push({ code: 'age-over-120', personId: person.id })
    }
  }

  for (const link of input.parentLinks) {
    const childBirth = datesByPerson.get(link.childId)?.birth
    if (childBirth === undefined) continue
    const parentDates = datesByPerson.get(link.parentId)
    const parentBirth = parentDates?.birth
    if (parentBirth !== undefined) {
      if (parentTooYoung(parentBirth, childBirth)) {
        warnings.push({ code: 'parent-too-young', personId: link.childId, parentId: link.parentId })
      }
      if (parentTooOld(parentBirth, childBirth)) {
        warnings.push({ code: 'parent-too-old', personId: link.childId, parentId: link.parentId })
      }
    }
    const parentDeath = parentDates?.death
    if (parentDeath !== undefined) {
      const sex = sexById.get(link.parentId) ?? 'unknown'
      if (sex === 'male') {
        if (birthAfterFatherDeath(childBirth, parentDeath)) {
          warnings.push({
            code: 'birth-after-father-death',
            personId: link.childId,
            parentId: link.parentId,
          })
        }
      } else if (birthAfterMotherDeath(childBirth, parentDeath)) {
        warnings.push({
          code: 'birth-after-mother-death',
          personId: link.childId,
          parentId: link.parentId,
        })
      }
    }
  }

  return warnings
}
