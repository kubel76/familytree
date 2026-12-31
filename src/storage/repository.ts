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

export interface Repository {
  createPerson(input: NewPerson): Promise<Person>
  updatePerson(person: Person): Promise<Person>
  deletePerson(id: Id): Promise<void>
  getPerson(id: Id): Promise<Person | null>
  listPersons(): Promise<Person[]>

  createPlace(input: NewPlace): Promise<Place>
  updatePlace(place: Place): Promise<Place>
  deletePlace(id: Id): Promise<void>
  getPlace(id: Id): Promise<Place | null>
  listPlaces(): Promise<Place[]>

  createUnion(input: NewUnion): Promise<Union>
  updateUnion(union: Union): Promise<Union>
  deleteUnion(id: Id): Promise<void>
  getUnion(id: Id): Promise<Union | null>
  listUnions(): Promise<Union[]>

  addUnionMember(unionId: Id, personId: Id): Promise<void>
  removeUnionMember(unionId: Id, personId: Id): Promise<void>
  listUnionMembers(unionId: Id): Promise<UnionMember[]>

  addParentLink(link: ParentLink): Promise<ParentLink>
  removeParentLink(parentId: Id, childId: Id): Promise<void>
  listParentLinks(): Promise<ParentLink[]>

  createEvent(input: NewEvent): Promise<Event>
  updateEvent(event: Event): Promise<Event>
  deleteEvent(id: Id): Promise<void>
  getEvent(id: Id): Promise<Event | null>
  listEvents(): Promise<Event[]>
}
