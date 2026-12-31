import { invoke } from '@tauri-apps/api/core'
import type {
  Event,
  Id,
  NewEvent,
  NewPerson,
  NewPlace,
  NewUnion,
  ParentLink,
  Person,
  Place,
  Union,
  UnionMember,
} from '../core/types.ts'
import { DomainError, isDomainErrorCode } from './errors.ts'
import type { Repository } from './repository.ts'

interface CommandFailure {
  code?: unknown
  message?: unknown
}

function toDomainError(error: unknown): DomainError {
  if (error instanceof DomainError) return error
  if (typeof error === 'string') return new DomainError('internal', error)
  if (error !== null && typeof error === 'object') {
    const candidate = error as CommandFailure
    const message = typeof candidate.message === 'string' ? candidate.message : undefined
    if (isDomainErrorCode(candidate.code)) return new DomainError(candidate.code, message)
    if (typeof candidate.code === 'string') {
      return new DomainError('internal', message ?? candidate.code)
    }
    if (error instanceof Error) return new DomainError('internal', error.message)
  }
  return new DomainError('internal', String(error))
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return args === undefined ? await invoke<T>(command) : await invoke<T>(command, args)
  } catch (error) {
    throw toDomainError(error)
  }
}

function mapPerson(raw: Person): Person {
  return {
    id: raw.id,
    lastName: raw.lastName,
    firstName: raw.firstName,
    sex: raw.sex,
    ...(raw.middleName !== undefined ? { middleName: raw.middleName } : {}),
    ...(raw.birthLastName !== undefined ? { birthLastName: raw.birthLastName } : {}),
    ...(raw.biography !== undefined ? { biography: raw.biography } : {}),
  }
}

function mapPlace(raw: Place): Place {
  return { id: raw.id, name: raw.name }
}

function mapUnion(raw: Union): Union {
  return { id: raw.id, type: raw.type }
}

function mapUnionMember(raw: UnionMember): UnionMember {
  return { unionId: raw.unionId, personId: raw.personId }
}

function mapParentLink(raw: ParentLink): ParentLink {
  return {
    parentId: raw.parentId,
    childId: raw.childId,
    type: raw.type,
    ...(raw.unionId !== undefined ? { unionId: raw.unionId } : {}),
  }
}

function mapEvent(raw: Event): Event {
  return {
    id: raw.id,
    type: raw.type,
    isPrimary: raw.isPrimary,
    ...(raw.personId !== undefined ? { personId: raw.personId } : {}),
    ...(raw.unionId !== undefined ? { unionId: raw.unionId } : {}),
    ...(raw.date !== undefined
      ? {
          date: {
            qualifier: raw.date.qualifier,
            value: raw.date.value,
            ...(raw.date.dateTo !== undefined ? { dateTo: raw.date.dateTo } : {}),
          },
        }
      : {}),
    ...(raw.placeId !== undefined ? { placeId: raw.placeId } : {}),
    ...(raw.description !== undefined ? { description: raw.description } : {}),
  }
}

function mapOptional<T>(raw: T | null | undefined, map: (value: T) => T): T | null {
  return raw === null || raw === undefined ? null : map(raw)
}

export async function getDatabaseStatus(): Promise<{ path: string }> {
  const status = await call<{ path: string }>('database_status')
  return { path: status.path }
}

export class SqliteRepository implements Repository {
  async createPerson(input: NewPerson): Promise<Person> {
    return mapPerson(await call<Person>('create_person', { input }))
  }

  async updatePerson(person: Person): Promise<Person> {
    return mapPerson(await call<Person>('update_person', { person }))
  }

  async deletePerson(id: Id): Promise<void> {
    await call<void>('delete_person', { id })
  }

  async getPerson(id: Id): Promise<Person | null> {
    return mapOptional(await call<Person | null>('get_person', { id }), mapPerson)
  }

  async listPersons(): Promise<Person[]> {
    return (await call<Person[]>('list_persons')).map(mapPerson)
  }

  async createPlace(input: NewPlace): Promise<Place> {
    return mapPlace(await call<Place>('create_place', { input }))
  }

  async updatePlace(place: Place): Promise<Place> {
    return mapPlace(await call<Place>('update_place', { place }))
  }

  async deletePlace(id: Id): Promise<void> {
    await call<void>('delete_place', { id })
  }

  async getPlace(id: Id): Promise<Place | null> {
    return mapOptional(await call<Place | null>('get_place', { id }), mapPlace)
  }

  async listPlaces(): Promise<Place[]> {
    return (await call<Place[]>('list_places')).map(mapPlace)
  }

  async createUnion(input: NewUnion): Promise<Union> {
    return mapUnion(await call<Union>('create_union', { input }))
  }

  async updateUnion(union: Union): Promise<Union> {
    return mapUnion(await call<Union>('update_union', { union }))
  }

  async deleteUnion(id: Id): Promise<void> {
    await call<void>('delete_union', { id })
  }

  async getUnion(id: Id): Promise<Union | null> {
    return mapOptional(await call<Union | null>('get_union', { id }), mapUnion)
  }

  async listUnions(): Promise<Union[]> {
    return (await call<Union[]>('list_unions')).map(mapUnion)
  }

  async addUnionMember(unionId: Id, personId: Id): Promise<void> {
    await call<void>('add_union_member', { unionId, personId })
  }

  async removeUnionMember(unionId: Id, personId: Id): Promise<void> {
    await call<void>('remove_union_member', { unionId, personId })
  }

  async listUnionMembers(unionId: Id): Promise<UnionMember[]> {
    return (await call<UnionMember[]>('list_union_members', { unionId })).map(
      mapUnionMember,
    )
  }

  async addParentLink(link: ParentLink): Promise<ParentLink> {
    return mapParentLink(await call<ParentLink>('add_parent_link', { link }))
  }

  async removeParentLink(parentId: Id, childId: Id): Promise<void> {
    await call<void>('remove_parent_link', { parentId, childId })
  }

  async listParentLinks(): Promise<ParentLink[]> {
    return (await call<ParentLink[]>('list_parent_links')).map(mapParentLink)
  }

  async createEvent(input: NewEvent): Promise<Event> {
    return mapEvent(await call<Event>('create_event', { input }))
  }

  async updateEvent(event: Event): Promise<Event> {
    return mapEvent(await call<Event>('update_event', { event }))
  }

  async deleteEvent(id: Id): Promise<void> {
    await call<void>('delete_event', { id })
  }

  async getEvent(id: Id): Promise<Event | null> {
    return mapOptional(await call<Event | null>('get_event', { id }), mapEvent)
  }

  async listEvents(): Promise<Event[]> {
    return (await call<Event[]>('list_events')).map(mapEvent)
  }
}
