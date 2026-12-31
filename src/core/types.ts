import type { GenealogyDate } from './dates.ts'

export type Id = string

export type Sex = 'male' | 'female' | 'unknown'

export interface Person {
  id: Id
  lastName: string
  firstName: string
  middleName?: string
  birthLastName?: string
  sex: Sex
  biography?: string
}

export type UnionType = 'marriage' | 'partnership' | 'unknown'

export interface Union {
  id: Id
  type: UnionType
}

export interface UnionMember {
  unionId: Id
  personId: Id
}

export type ParentLinkType = 'biological' | 'adoption' | 'unknown'

export interface ParentLink {
  parentId: Id
  childId: Id
  type: ParentLinkType
  unionId?: Id
}

export type EventType =
  | 'birth'
  | 'death'
  | 'marriage'
  | 'divorce'
  | 'residence'
  | 'burial'
  | 'other'

export interface Event {
  id: Id
  personId?: Id
  unionId?: Id
  type: EventType
  date?: GenealogyDate
  placeId?: Id
  description?: string
  isPrimary: boolean
}

export interface Place {
  id: Id
  name: string
}

export type NewPerson = Omit<Person, 'id'> & { id?: Id }
export type NewUnion = Omit<Union, 'id'> & { id?: Id }
export type NewEvent = Omit<Event, 'id'> & { id?: Id }
export type NewPlace = Omit<Place, 'id'> & { id?: Id }
