import { validateGenealogyDate, type GenealogyDate } from '../core/dates.ts'
import { wouldCreateCycle } from '../core/kinship.ts'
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
import { DomainError } from './errors.ts'
import type { Repository } from './repository.ts'

function cloneDate(date: GenealogyDate): GenealogyDate {
  return {
    qualifier: date.qualifier,
    value: date.value,
    ...(date.dateTo !== undefined ? { dateTo: date.dateTo } : {}),
  }
}

function clonePerson(person: Person): Person {
  return {
    id: person.id,
    lastName: person.lastName,
    firstName: person.firstName,
    sex: person.sex,
    ...(person.middleName !== undefined ? { middleName: person.middleName } : {}),
    ...(person.birthLastName !== undefined ? { birthLastName: person.birthLastName } : {}),
    ...(person.biography !== undefined ? { biography: person.biography } : {}),
  }
}

function cloneUnion(union: Union): Union {
  return { id: union.id, type: union.type }
}

function cloneUnionMember(member: UnionMember): UnionMember {
  return { unionId: member.unionId, personId: member.personId }
}

function clonePlace(place: Place): Place {
  return { id: place.id, name: place.name }
}

function cloneParentLink(link: ParentLink): ParentLink {
  return {
    parentId: link.parentId,
    childId: link.childId,
    type: link.type,
    ...(link.unionId !== undefined ? { unionId: link.unionId } : {}),
  }
}

function cloneEvent(event: Event): Event {
  return {
    id: event.id,
    type: event.type,
    isPrimary: event.isPrimary,
    ...(event.personId !== undefined ? { personId: event.personId } : {}),
    ...(event.unionId !== undefined ? { unionId: event.unionId } : {}),
    ...(event.date !== undefined ? { date: cloneDate(event.date) } : {}),
    ...(event.placeId !== undefined ? { placeId: event.placeId } : {}),
    ...(event.description !== undefined ? { description: event.description } : {}),
  }
}

export class MemoryRepository implements Repository {
  private readonly persons = new Map<Id, Person>()
  private readonly places = new Map<Id, Place>()
  private readonly unions = new Map<Id, Union>()
  private readonly events = new Map<Id, Event>()
  private unionMembers: UnionMember[] = []
  private parentLinks: ParentLink[] = []

  private resolveId<T>(store: Map<Id, T>, requested: Id | undefined): Id {
    if (requested !== undefined) {
      if (requested.trim() === '') throw new DomainError('invalid-id')
      if (store.has(requested)) throw new DomainError('duplicate-id')
      return requested
    }
    let id = crypto.randomUUID()
    while (store.has(id)) id = crypto.randomUUID()
    return id
  }

  private assertPersonName(person: Pick<Person, 'firstName' | 'lastName'>): void {
    if (person.firstName.trim() === '' && person.lastName.trim() === '') {
      throw new DomainError('person-name-required')
    }
  }

  private assertPlaceName(place: Pick<Place, 'name'>): void {
    if (place.name.trim() === '') throw new DomainError('place-name-required')
  }

  private validateEvent(event: Omit<Event, 'id'>): void {
    const hasPerson = event.personId !== undefined
    const hasUnion = event.unionId !== undefined
    if (!hasPerson && !hasUnion) throw new DomainError('event-target-required')
    if (hasPerson && hasUnion) throw new DomainError('event-target-conflict')
    if (event.personId !== undefined && !this.persons.has(event.personId)) {
      throw new DomainError('person-not-found')
    }
    if (event.unionId !== undefined && !this.unions.has(event.unionId)) {
      throw new DomainError('union-not-found')
    }
    if (event.placeId !== undefined && !this.places.has(event.placeId)) {
      throw new DomainError('place-not-found')
    }
    if (event.date !== undefined && validateGenealogyDate(event.date) !== null) {
      throw new DomainError('invalid-date')
    }
  }

  private demoteOtherPrimaryEvents(event: Event): void {
    if (!event.isPrimary) return
    for (const [id, existing] of this.events) {
      if (id === event.id) continue
      if (!existing.isPrimary || existing.type !== event.type) continue
      if (existing.personId !== event.personId || existing.unionId !== event.unionId) continue
      this.events.set(id, cloneEvent({ ...existing, isPrimary: false }))
    }
  }

  private deleteUnionInternal(unionId: Id): void {
    this.unions.delete(unionId)
    this.unionMembers = this.unionMembers.filter((member) => member.unionId !== unionId)
    for (const [eventId, event] of this.events) {
      if (event.unionId === unionId) this.events.delete(eventId)
    }
    this.parentLinks = this.parentLinks.map((link) =>
      link.unionId === unionId ? cloneParentLink({ ...link, unionId: undefined }) : link,
    )
  }

  private removeUnionIfEmpty(unionId: Id): void {
    if (!this.unions.has(unionId)) return
    if (this.unionMembers.some((member) => member.unionId === unionId)) return
    this.deleteUnionInternal(unionId)
  }

  async createPerson(input: NewPerson): Promise<Person> {
    this.assertPersonName(input)
    const id = this.resolveId(this.persons, input.id)
    const person = clonePerson({ ...input, id })
    this.persons.set(id, person)
    return clonePerson(person)
  }

  async updatePerson(person: Person): Promise<Person> {
    if (!this.persons.has(person.id)) throw new DomainError('person-not-found')
    this.assertPersonName(person)
    const stored = clonePerson(person)
    this.persons.set(person.id, stored)
    return clonePerson(stored)
  }

  async deletePerson(id: Id): Promise<void> {
    if (!this.persons.has(id)) throw new DomainError('person-not-found')
    this.persons.delete(id)
    for (const [eventId, event] of this.events) {
      if (event.personId === id) this.events.delete(eventId)
    }
    this.parentLinks = this.parentLinks.filter(
      (link) => link.parentId !== id && link.childId !== id,
    )
    const affectedUnions = new Set<Id>()
    this.unionMembers = this.unionMembers.filter((member) => {
      if (member.personId !== id) return true
      affectedUnions.add(member.unionId)
      return false
    })
    for (const unionId of affectedUnions) this.removeUnionIfEmpty(unionId)
  }

  async getPerson(id: Id): Promise<Person | null> {
    const person = this.persons.get(id)
    return person === undefined ? null : clonePerson(person)
  }

  async listPersons(): Promise<Person[]> {
    return [...this.persons.values()].map(clonePerson)
  }

  async createPlace(input: NewPlace): Promise<Place> {
    this.assertPlaceName(input)
    const id = this.resolveId(this.places, input.id)
    const place = clonePlace({ ...input, id })
    this.places.set(id, place)
    return clonePlace(place)
  }

  async updatePlace(place: Place): Promise<Place> {
    if (!this.places.has(place.id)) throw new DomainError('place-not-found')
    this.assertPlaceName(place)
    const stored = clonePlace(place)
    this.places.set(place.id, stored)
    return clonePlace(stored)
  }

  async deletePlace(id: Id): Promise<void> {
    if (!this.places.has(id)) throw new DomainError('place-not-found')
    this.places.delete(id)
    for (const [eventId, event] of this.events) {
      if (event.placeId === id) {
        this.events.set(eventId, cloneEvent({ ...event, placeId: undefined }))
      }
    }
  }

  async getPlace(id: Id): Promise<Place | null> {
    const place = this.places.get(id)
    return place === undefined ? null : clonePlace(place)
  }

  async listPlaces(): Promise<Place[]> {
    return [...this.places.values()].map(clonePlace)
  }

  async createUnion(input: NewUnion): Promise<Union> {
    const id = this.resolveId(this.unions, input.id)
    const union = cloneUnion({ ...input, id })
    this.unions.set(id, union)
    return cloneUnion(union)
  }

  async updateUnion(union: Union): Promise<Union> {
    if (!this.unions.has(union.id)) throw new DomainError('union-not-found')
    const stored = cloneUnion(union)
    this.unions.set(union.id, stored)
    return cloneUnion(stored)
  }

  async deleteUnion(id: Id): Promise<void> {
    if (!this.unions.has(id)) throw new DomainError('union-not-found')
    this.deleteUnionInternal(id)
  }

  async getUnion(id: Id): Promise<Union | null> {
    const union = this.unions.get(id)
    return union === undefined ? null : cloneUnion(union)
  }

  async listUnions(): Promise<Union[]> {
    return [...this.unions.values()].map(cloneUnion)
  }

  async addUnionMember(unionId: Id, personId: Id): Promise<void> {
    if (!this.unions.has(unionId)) throw new DomainError('union-not-found')
    if (!this.persons.has(personId)) throw new DomainError('person-not-found')
    const exists = this.unionMembers.some(
      (member) => member.unionId === unionId && member.personId === personId,
    )
    if (exists) throw new DomainError('union-member-exists')
    this.unionMembers.push({ unionId, personId })
  }

  async removeUnionMember(unionId: Id, personId: Id): Promise<void> {
    if (!this.unions.has(unionId)) throw new DomainError('union-not-found')
    const index = this.unionMembers.findIndex(
      (member) => member.unionId === unionId && member.personId === personId,
    )
    if (index === -1) throw new DomainError('union-member-not-found')
    this.unionMembers.splice(index, 1)
    this.parentLinks = this.parentLinks.map((link) =>
      link.unionId === unionId && link.parentId === personId
        ? cloneParentLink({ ...link, unionId: undefined })
        : link,
    )
    this.removeUnionIfEmpty(unionId)
  }

  async listUnionMembers(unionId: Id): Promise<UnionMember[]> {
    if (!this.unions.has(unionId)) throw new DomainError('union-not-found')
    return this.unionMembers
      .filter((member) => member.unionId === unionId)
      .map(cloneUnionMember)
  }

  async addParentLink(link: ParentLink): Promise<ParentLink> {
    if (!this.persons.has(link.parentId)) throw new DomainError('person-not-found')
    if (!this.persons.has(link.childId)) throw new DomainError('person-not-found')
    const exists = this.parentLinks.some(
      (existing) => existing.parentId === link.parentId && existing.childId === link.childId,
    )
    if (exists) throw new DomainError('parent-link-exists')
    if (wouldCreateCycle(link.parentId, link.childId, this.parentLinks)) {
      throw new DomainError('cycle-detected')
    }
    if (link.unionId !== undefined) {
      if (!this.unions.has(link.unionId)) throw new DomainError('union-not-found')
      const isMember = this.unionMembers.some(
        (member) => member.unionId === link.unionId && member.personId === link.parentId,
      )
      if (!isMember) throw new DomainError('parent-not-in-union')
    }
    const stored = cloneParentLink(link)
    this.parentLinks.push(stored)
    return cloneParentLink(stored)
  }

  async removeParentLink(parentId: Id, childId: Id): Promise<void> {
    const index = this.parentLinks.findIndex(
      (link) => link.parentId === parentId && link.childId === childId,
    )
    if (index === -1) throw new DomainError('parent-link-not-found')
    this.parentLinks.splice(index, 1)
  }

  async listParentLinks(): Promise<ParentLink[]> {
    return this.parentLinks.map(cloneParentLink)
  }

  async createEvent(input: NewEvent): Promise<Event> {
    this.validateEvent(input)
    const id = this.resolveId(this.events, input.id)
    const event = cloneEvent({ ...input, id })
    this.demoteOtherPrimaryEvents(event)
    this.events.set(id, event)
    return cloneEvent(event)
  }

  async updateEvent(event: Event): Promise<Event> {
    if (!this.events.has(event.id)) throw new DomainError('event-not-found')
    this.validateEvent(event)
    const stored = cloneEvent(event)
    this.demoteOtherPrimaryEvents(stored)
    this.events.set(event.id, stored)
    return cloneEvent(stored)
  }

  async deleteEvent(id: Id): Promise<void> {
    if (!this.events.has(id)) throw new DomainError('event-not-found')
    this.events.delete(id)
  }

  async getEvent(id: Id): Promise<Event | null> {
    const event = this.events.get(id)
    return event === undefined ? null : cloneEvent(event)
  }

  async listEvents(): Promise<Event[]> {
    return [...this.events.values()].map(cloneEvent)
  }
}
