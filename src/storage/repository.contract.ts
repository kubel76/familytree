import { beforeEach, describe, expect, it } from 'vitest'
import type { GenealogyDate } from '../core/dates.ts'
import type { Event, ParentLink, Person, Union, UnionMember } from '../core/types.ts'
import { DomainError, type DomainErrorCode } from './errors.ts'
import type { Repository } from './repository.ts'

export type RepositoryFactory = () => Repository | Promise<Repository>

async function expectDomainError(
  action: () => Promise<unknown>,
  code: DomainErrorCode,
): Promise<void> {
  try {
    await action()
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError)
    expect((error as DomainError).code).toBe(code)
    return
  }
  throw new Error(`Expected DomainError with code ${code}`)
}

function exact(value: string): GenealogyDate {
  return { qualifier: 'exact', value }
}

async function seedPerson(
  repo: Repository,
  id: string,
  sex: Person['sex'] = 'unknown',
): Promise<Person> {
  return repo.createPerson({ id, firstName: id, lastName: '', sex })
}

async function seedUnion(repo: Repository, id: string): Promise<Union> {
  return repo.createUnion({ id, type: 'marriage' })
}

function personIds(persons: Person[]): string[] {
  return persons.map((person) => person.id).sort()
}

function memberIds(members: UnionMember[]): string[] {
  return members.map((member) => member.personId).sort()
}

function linkKeys(links: ParentLink[]): string[] {
  return links.map((link) => `${link.parentId}>${link.childId}`).sort()
}

function eventIds(events: Event[]): string[] {
  return events.map((event) => event.id).sort()
}

export function runRepositoryContractTests(name: string, createRepository: RepositoryFactory): void {
  describe(`Repository contract: ${name}`, () => {
    let repo: Repository

    beforeEach(async () => {
      repo = await createRepository()
    })

    describe('persons', () => {
      it('creates a person with a generated id and returns stored fields', async () => {
        const created = await repo.createPerson({
          firstName: 'Тарас',
          lastName: 'Шевченко',
          middleName: 'Григорович',
          birthLastName: 'Шевченко',
          sex: 'male',
          biography: 'Поет',
        })
        expect(typeof created.id).toBe('string')
        expect(created.id.length).toBeGreaterThan(0)
        expect(created).toEqual({
          id: created.id,
          firstName: 'Тарас',
          lastName: 'Шевченко',
          middleName: 'Григорович',
          birthLastName: 'Шевченко',
          sex: 'male',
          biography: 'Поет',
        })
        expect(await repo.getPerson(created.id)).toEqual(created)

        const second = await seedPerson(repo, 'other')
        expect(second.id).not.toBe(created.id)
      })

      it('accepts an explicit id and rejects duplicate or blank ids', async () => {
        const created = await repo.createPerson({
          id: 'p1',
          firstName: 'Іван',
          lastName: '',
          sex: 'unknown',
        })
        expect(created.id).toBe('p1')
        await expectDomainError(
          () => repo.createPerson({ id: 'p1', firstName: 'Інший', lastName: '', sex: 'unknown' }),
          'duplicate-id',
        )
        await expectDomainError(
          () => repo.createPerson({ id: '   ', firstName: 'Інший', lastName: '', sex: 'unknown' }),
          'invalid-id',
        )
      })

      it('requires at least a first name or a last name', async () => {
        await expectDomainError(
          () => repo.createPerson({ firstName: '', lastName: '', sex: 'unknown' }),
          'person-name-required',
        )
        await expectDomainError(
          () => repo.createPerson({ firstName: '   ', lastName: '  ', sex: 'unknown' }),
          'person-name-required',
        )
        const surnameOnly = await repo.createPerson({
          firstName: '',
          lastName: 'Шевченко',
          sex: 'unknown',
        })
        expect(surnameOnly.lastName).toBe('Шевченко')
        const nameOnly = await repo.createPerson({ firstName: 'Тарас', lastName: '', sex: 'male' })
        expect(nameOnly.firstName).toBe('Тарас')
      })

      it('returns null for a missing person and lists all persons', async () => {
        expect(await repo.getPerson('missing')).toBeNull()
        await seedPerson(repo, 'a')
        await seedPerson(repo, 'b')
        expect(personIds(await repo.listPersons())).toEqual(['a', 'b'])
      })

      it('scopes getPerson and listPersons results from external mutation', async () => {
        const input = { id: 'p1', firstName: 'A', lastName: '', sex: 'female' as const }
        const created = await repo.createPerson(input)
        input.firstName = 'ChangedInput'
        created.firstName = 'ChangedReturn'
        expect((await repo.getPerson('p1'))?.firstName).toBe('A')

        const loaded = await repo.getPerson('p1')
        expect(loaded).not.toBeNull()
        loaded!.firstName = 'ChangedGet'
        expect((await repo.getPerson('p1'))?.firstName).toBe('A')

        const listed = await repo.listPersons()
        expect(listed).toHaveLength(1)
        listed[0]!.firstName = 'ChangedList'
        expect((await repo.getPerson('p1'))?.firstName).toBe('A')
      })

      it('updates an existing person and validates the name', async () => {
        await expectDomainError(
          () => repo.updatePerson({ id: 'missing', firstName: 'A', lastName: '', sex: 'unknown' }),
          'person-not-found',
        )
        const created = await seedPerson(repo, 'p1')
        const updated = await repo.updatePerson({
          ...created,
          firstName: 'Олена',
          lastName: 'Коваль',
          middleName: 'Іванівна',
          sex: 'female',
          biography: 'Лікар',
        })
        expect(updated.firstName).toBe('Олена')
        expect(updated.biography).toBe('Лікар')
        expect(await repo.getPerson('p1')).toEqual(updated)

        await expectDomainError(
          () => repo.updatePerson({ ...created, firstName: '', lastName: ' ' }),
          'person-name-required',
        )
        expect((await repo.getPerson('p1'))?.firstName).toBe('Олена')
      })

      it('deletes a person and reports missing persons', async () => {
        await expectDomainError(() => repo.deletePerson('missing'), 'person-not-found')
        await seedPerson(repo, 'p1')
        await repo.deletePerson('p1')
        expect(await repo.getPerson('p1')).toBeNull()
        expect(await repo.listPersons()).toEqual([])
      })
    })

    describe('places', () => {
      it('creates, reads, updates and lists places', async () => {
        const created = await repo.createPlace({ name: 'Київ' })
        expect(typeof created.id).toBe('string')
        expect(created.name).toBe('Київ')
        expect(await repo.getPlace(created.id)).toEqual(created)

        const explicit = await repo.createPlace({ id: 'pl', name: 'Львів' })
        expect(explicit.id).toBe('pl')
        expect(await repo.getPlace('missing')).toBeNull()
        expect((await repo.listPlaces()).map((place) => place.id).sort()).toEqual(
          [created.id, 'pl'].sort(),
        )

        const updated = await repo.updatePlace({ id: created.id, name: 'Київська губернія' })
        expect(updated.name).toBe('Київська губернія')
        expect((await repo.getPlace(created.id))?.name).toBe('Київська губернія')
      })

      it('rejects missing and blank ids and names', async () => {
        await expectDomainError(() => repo.createPlace({ name: '' }), 'place-name-required')
        await expectDomainError(() => repo.createPlace({ name: '  ' }), 'place-name-required')
        await expectDomainError(() => repo.createPlace({ id: ' ', name: 'Київ' }), 'invalid-id')
        const place = await repo.createPlace({ id: 'pl', name: 'Київ' })
        await expectDomainError(
          () => repo.createPlace({ id: 'pl', name: 'Інше' }),
          'duplicate-id',
        )
        await expectDomainError(
          () => repo.updatePlace({ id: 'missing', name: 'Інше' }),
          'place-not-found',
        )
        await expectDomainError(
          () => repo.updatePlace({ ...place, name: ' ' }),
          'place-name-required',
        )
        expect((await repo.getPlace('pl'))?.name).toBe('Київ')
      })

      it('scopes places and clears placeId from events on delete', async () => {
        const place = await repo.createPlace({ id: 'pl', name: 'Київ' })
        const person = await seedPerson(repo, 'p1')
        const event = await repo.createEvent({
          personId: person.id,
          type: 'birth',
          placeId: place.id,
          isPrimary: true,
        })
        const created = await repo.createPlace({ name: 'Львів' })
        created.name = 'Changed'
        expect((await repo.getPlace(created.id))?.name).toBe('Львів')

        await expectDomainError(() => repo.deletePlace('missing'), 'place-not-found')
        await repo.deletePlace(place.id)
        expect(await repo.getPlace(place.id)).toBeNull()
        const storedEvent = await repo.getEvent(event.id)
        expect(storedEvent).not.toBeNull()
        expect(storedEvent).not.toHaveProperty('placeId')
      })
    })

    describe('unions and members', () => {
      it('creates, updates, reads and lists unions', async () => {
        const created = await repo.createUnion({ type: 'marriage' })
        expect(typeof created.id).toBe('string')
        expect(await repo.getUnion(created.id)).toEqual(created)
        const explicit = await repo.createUnion({ id: 'u1', type: 'partnership' })
        expect(explicit).toEqual({ id: 'u1', type: 'partnership' })
        const unknown = await repo.createUnion({ type: 'unknown' })
        expect(unknown.type).toBe('unknown')
        expect(await repo.getUnion('missing')).toBeNull()
        expect((await repo.listUnions()).map((union) => union.id).sort()).toEqual(
          [created.id, 'u1', unknown.id].sort(),
        )

        const updated = await repo.updateUnion({ id: 'u1', type: 'marriage' })
        expect(updated.type).toBe('marriage')
        await expectDomainError(
          () => repo.updateUnion({ id: 'missing', type: 'marriage' }),
          'union-not-found',
        )
        await expectDomainError(
          () => repo.createUnion({ id: 'u1', type: 'unknown' }),
          'duplicate-id',
        )
      })

      it('adds, lists and removes union members', async () => {
        const union = await seedUnion(repo, 'u1')
        const a = await seedPerson(repo, 'a')
        const b = await seedPerson(repo, 'b')
        expect(await repo.listUnionMembers(union.id)).toEqual([])

        await expectDomainError(
          () => repo.addUnionMember('missing', a.id),
          'union-not-found',
        )
        await expectDomainError(
          () => repo.addUnionMember(union.id, 'missing'),
          'person-not-found',
        )
        await repo.addUnionMember(union.id, a.id)
        await expectDomainError(
          () => repo.addUnionMember(union.id, a.id),
          'union-member-exists',
        )
        await repo.addUnionMember(union.id, b.id)
        expect(memberIds(await repo.listUnionMembers(union.id))).toEqual(['a', 'b'])

        const listed = await repo.listUnionMembers(union.id)
        listed[0]!.personId = 'mutated'
        expect(memberIds(await repo.listUnionMembers(union.id))).toEqual(['a', 'b'])

        await expectDomainError(
          () => repo.removeUnionMember('missing', a.id),
          'union-not-found',
        )
        await expectDomainError(
          () => repo.removeUnionMember(union.id, 'missing'),
          'union-member-not-found',
        )
        await repo.removeUnionMember(union.id, a.id)
        expect(memberIds(await repo.listUnionMembers(union.id))).toEqual(['b'])
        expect(await repo.getUnion(union.id)).not.toBeNull()
        expect(await repo.getPerson(a.id)).not.toBeNull()
      })

      it('allows a union with a single known member', async () => {
        const union = await seedUnion(repo, 'u1')
        const a = await seedPerson(repo, 'a')
        await repo.addUnionMember(union.id, a.id)
        expect(memberIds(await repo.listUnionMembers(union.id))).toEqual(['a'])
      })

      it('lists members only for existing unions', async () => {
        await expectDomainError(() => repo.listUnionMembers('missing'), 'union-not-found')
      })

      it('deletes an empty union after its last member is removed', async () => {
        const union = await seedUnion(repo, 'u1')
        const a = await seedPerson(repo, 'a')
        const child = await seedPerson(repo, 'c')
        await repo.addUnionMember(union.id, a.id)
        await repo.addParentLink({ parentId: a.id, childId: child.id, type: 'biological', unionId: union.id })
        const unionEvent = await repo.createEvent({
          unionId: union.id,
          type: 'marriage',
          isPrimary: true,
        })

        await repo.removeUnionMember(union.id, a.id)
        expect(await repo.getUnion(union.id)).toBeNull()
        expect(await repo.getEvent(unionEvent.id)).toBeNull()
        await expect(repo.listUnionMembers(union.id)).rejects.toMatchObject({
          code: 'union-not-found',
        })
        const links = await repo.listParentLinks()
        expect(linkKeys(links)).toEqual(['a>c'])
        expect(links[0]).not.toHaveProperty('unionId')
      })

      it('clears unionId only for links of the removed parent', async () => {
        const union = await seedUnion(repo, 'u1')
        const a = await seedPerson(repo, 'a')
        const b = await seedPerson(repo, 'b')
        const c = await seedPerson(repo, 'c')
        const d = await seedPerson(repo, 'd')
        await repo.addUnionMember(union.id, a.id)
        await repo.addUnionMember(union.id, b.id)
        await repo.addParentLink({ parentId: a.id, childId: c.id, type: 'biological', unionId: union.id })
        await repo.addParentLink({ parentId: b.id, childId: d.id, type: 'biological', unionId: union.id })

        await repo.removeUnionMember(union.id, a.id)
        expect(await repo.getUnion(union.id)).not.toBeNull()
        const links = await repo.listParentLinks()
        const linkA = links.find((link) => link.parentId === 'a')
        const linkB = links.find((link) => link.parentId === 'b')
        expect(linkA).toBeDefined()
        expect(linkA).not.toHaveProperty('unionId')
        expect(linkB?.unionId).toBe(union.id)
      })

      it('deletes a union with memberships, union events and link references', async () => {
        const union = await seedUnion(repo, 'u1')
        const a = await seedPerson(repo, 'a')
        const b = await seedPerson(repo, 'b')
        const c = await seedPerson(repo, 'c')
        await repo.addUnionMember(union.id, a.id)
        await repo.addUnionMember(union.id, b.id)
        await repo.addParentLink({ parentId: a.id, childId: c.id, type: 'biological', unionId: union.id })
        const unionEvent = await repo.createEvent({
          unionId: union.id,
          type: 'marriage',
          isPrimary: true,
        })
        const personEvent = await repo.createEvent({
          personId: a.id,
          type: 'birth',
          isPrimary: true,
        })

        await expectDomainError(() => repo.deleteUnion('missing'), 'union-not-found')
        await repo.deleteUnion(union.id)
        expect(await repo.getUnion(union.id)).toBeNull()
        await expect(repo.listUnionMembers(union.id)).rejects.toMatchObject({
          code: 'union-not-found',
        })
        expect(await repo.getEvent(unionEvent.id)).toBeNull()
        expect(await repo.getEvent(personEvent.id)).not.toBeNull()
        expect(personIds(await repo.listPersons())).toEqual(['a', 'b', 'c'])
        const links = await repo.listParentLinks()
        expect(linkKeys(links)).toEqual(['a>c'])
        expect(links[0]).not.toHaveProperty('unionId')
      })

      it('scopes getUnion and listUnions results from external mutation', async () => {
        const union = await repo.createUnion({ id: 'u1', type: 'marriage' })
        union.type = 'partnership'
        expect((await repo.getUnion('u1'))?.type).toBe('marriage')
        const loaded = await repo.getUnion('u1')
        loaded!.type = 'unknown'
        expect((await repo.getUnion('u1'))?.type).toBe('marriage')
        const listed = await repo.listUnions()
        listed[0]!.type = 'partnership'
        expect((await repo.getUnion('u1'))?.type).toBe('marriage')
      })
    })

    describe('parent links', () => {
      it('adds, lists and removes links of all parentage types', async () => {
        const parent = await seedPerson(repo, 'parent')
        const c1 = await seedPerson(repo, 'c1')
        const c2 = await seedPerson(repo, 'c2')
        const c3 = await seedPerson(repo, 'c3')

        const l1 = await repo.addParentLink({ parentId: parent.id, childId: c1.id, type: 'biological' })
        const l2 = await repo.addParentLink({ parentId: parent.id, childId: c2.id, type: 'adoption' })
        const l3 = await repo.addParentLink({ parentId: parent.id, childId: c3.id, type: 'unknown' })
        expect(l1).toEqual({ parentId: 'parent', childId: 'c1', type: 'biological' })
        expect(l2.type).toBe('adoption')
        expect(l3.type).toBe('unknown')

        const links = await repo.listParentLinks()
        expect(linkKeys(links)).toEqual(['parent>c1', 'parent>c2', 'parent>c3'])
        expect(links.map((link) => link.type).sort()).toEqual(['adoption', 'biological', 'unknown'])

        await expectDomainError(() => repo.removeParentLink('parent', 'c1x'), 'parent-link-not-found')
        await repo.removeParentLink('parent', 'c1')
        expect(linkKeys(await repo.listParentLinks())).toEqual(['parent>c2', 'parent>c3'])
        await repo.removeParentLink('parent', 'c2')
        await repo.removeParentLink('parent', 'c3')
        expect(await repo.listParentLinks()).toEqual([])
        await expectDomainError(() => repo.removeParentLink('missing', 'x'), 'parent-link-not-found')
      })

      it('requires existing parent and child', async () => {
        const a = await seedPerson(repo, 'a')
        await expectDomainError(
          () => repo.addParentLink({ parentId: 'missing', childId: a.id, type: 'biological' }),
          'person-not-found',
        )
        await expectDomainError(
          () => repo.addParentLink({ parentId: a.id, childId: 'missing', type: 'biological' }),
          'person-not-found',
        )
      })

      it('rejects duplicate links', async () => {
        const a = await seedPerson(repo, 'a')
        const b = await seedPerson(repo, 'b')
        await repo.addParentLink({ parentId: a.id, childId: b.id, type: 'biological' })
        await expectDomainError(
          () => repo.addParentLink({ parentId: a.id, childId: b.id, type: 'adoption' }),
          'parent-link-exists',
        )
        expect(await repo.listParentLinks()).toHaveLength(1)
      })

      it('forbids self links and cycles through any parentage type', async () => {
        const a = await seedPerson(repo, 'a')
        const b = await seedPerson(repo, 'b')
        const c = await seedPerson(repo, 'c')
        await expectDomainError(
          () => repo.addParentLink({ parentId: a.id, childId: a.id, type: 'biological' }),
          'cycle-detected',
        )
        await repo.addParentLink({ parentId: a.id, childId: b.id, type: 'biological' })
        await expectDomainError(
          () => repo.addParentLink({ parentId: b.id, childId: a.id, type: 'biological' }),
          'cycle-detected',
        )
        await repo.addParentLink({ parentId: b.id, childId: c.id, type: 'adoption' })
        await expectDomainError(
          () => repo.addParentLink({ parentId: c.id, childId: a.id, type: 'unknown' }),
          'cycle-detected',
        )
        expect(linkKeys(await repo.listParentLinks())).toEqual(['a>b', 'b>c'])
      })

      it('validates unionId against the parent membership', async () => {
        const parent = await seedPerson(repo, 'parent')
        const other = await seedPerson(repo, 'other')
        const child = await seedPerson(repo, 'child')
        const union = await seedUnion(repo, 'u1')

        await expectDomainError(
          () =>
            repo.addParentLink({
              parentId: parent.id,
              childId: child.id,
              type: 'biological',
              unionId: 'missing',
            }),
          'union-not-found',
        )
        await expectDomainError(
          () =>
            repo.addParentLink({
              parentId: parent.id,
              childId: child.id,
              type: 'biological',
              unionId: union.id,
            }),
          'parent-not-in-union',
        )
        await repo.addUnionMember(union.id, other.id)
        await expectDomainError(
          () =>
            repo.addParentLink({
              parentId: parent.id,
              childId: child.id,
              type: 'biological',
              unionId: union.id,
            }),
          'parent-not-in-union',
        )

        await repo.addUnionMember(union.id, parent.id)
        const added = await repo.addParentLink({
          parentId: parent.id,
          childId: child.id,
          type: 'biological',
          unionId: union.id,
        })
        expect(added.unionId).toBe(union.id)
        expect((await repo.listParentLinks())[0]?.unionId).toBe(union.id)
      })

      it('scopes returned links from external mutation', async () => {
        const a = await seedPerson(repo, 'a')
        const b = await seedPerson(repo, 'b')
        const added = await repo.addParentLink({ parentId: a.id, childId: b.id, type: 'biological' })
        added.type = 'adoption'
        expect((await repo.listParentLinks())[0]?.type).toBe('biological')
        const listed = await repo.listParentLinks()
        listed[0]!.childId = 'mutated'
        expect((await repo.listParentLinks())[0]?.childId).toBe('b')
      })
    })

    describe('events', () => {
      it('creates and reads person and union events with generated ids', async () => {
        const person = await seedPerson(repo, 'p1')
        const place = await repo.createPlace({ id: 'pl', name: 'Київ' })
        const created = await repo.createEvent({
          personId: person.id,
          type: 'birth',
          date: exact('1850-03-12'),
          placeId: place.id,
          description: 'запис у метриці',
          isPrimary: true,
        })
        expect(typeof created.id).toBe('string')
        expect(created).toEqual({
          id: created.id,
          personId: 'p1',
          type: 'birth',
          date: { qualifier: 'exact', value: '1850-03-12' },
          placeId: 'pl',
          description: 'запис у метриці',
          isPrimary: true,
        })
        expect(await repo.getEvent(created.id)).toEqual(created)

        const union = await seedUnion(repo, 'u1')
        const unionEvent = await repo.createEvent({
          unionId: union.id,
          type: 'marriage',
          date: exact('1875'),
          isPrimary: true,
        })
        expect(unionEvent.unionId).toBe('u1')
        expect(await repo.getEvent(unionEvent.id)).toEqual(unionEvent)
        expect(await repo.getEvent('missing')).toBeNull()
      })

      it('accepts explicit and duplicate event ids', async () => {
        const person = await seedPerson(repo, 'p1')
        const created = await repo.createEvent({
          id: 'e1',
          personId: person.id,
          type: 'birth',
          isPrimary: true,
        })
        expect(created.id).toBe('e1')
        await expectDomainError(
          () =>
            repo.createEvent({
              id: 'e1',
              personId: person.id,
              type: 'death',
              isPrimary: true,
            }),
          'duplicate-id',
        )
      })

      it('requires exactly one existing target and an existing place', async () => {
        const person = await seedPerson(repo, 'p1')
        const union = await seedUnion(repo, 'u1')
        await expectDomainError(
          () => repo.createEvent({ type: 'birth', isPrimary: true }),
          'event-target-required',
        )
        await expectDomainError(
          () => repo.createEvent({ personId: person.id, unionId: union.id, type: 'birth', isPrimary: true }),
          'event-target-conflict',
        )
        await expectDomainError(
          () => repo.createEvent({ personId: 'missing', type: 'birth', isPrimary: true }),
          'person-not-found',
        )
        await expectDomainError(
          () => repo.createEvent({ unionId: 'missing', type: 'marriage', isPrimary: true }),
          'union-not-found',
        )
        await expectDomainError(
          () => repo.createEvent({ personId: person.id, type: 'birth', placeId: 'missing', isPrimary: true }),
          'place-not-found',
        )
        expect(await repo.listEvents()).toEqual([])
      })

      it('rejects invalid dates on create and update', async () => {
        const person = await seedPerson(repo, 'p1')
        for (const date of [
          { qualifier: 'exact' as const, value: '2023-02-29' },
          { qualifier: 'between' as const, value: '1850' },
          { qualifier: 'between' as const, value: '1852', dateTo: '1850' },
          { qualifier: 'about' as const, value: '1850', dateTo: '1851' },
        ]) {
          await expectDomainError(
            () => repo.createEvent({ personId: person.id, type: 'birth', date, isPrimary: true }),
            'invalid-date',
          )
        }
        const valid = await repo.createEvent({
          personId: person.id,
          type: 'birth',
          date: exact('1850'),
          isPrimary: true,
        })
        await expectDomainError(
          () => repo.updateEvent({ ...valid, date: { qualifier: 'exact', value: '2023-02-29' } }),
          'invalid-date',
        )
        expect((await repo.getEvent(valid.id))?.date).toEqual(exact('1850'))
      })

      it('keeps one primary event per target and type', async () => {
        const person = await seedPerson(repo, 'p1')
        const other = await seedPerson(repo, 'p2')
        const first = await repo.createEvent({
          personId: person.id,
          type: 'birth',
          date: exact('1850'),
          isPrimary: true,
        })
        const nonPrimary = await repo.createEvent({
          personId: person.id,
          type: 'birth',
          date: exact('1851'),
          isPrimary: false,
        })
        expect((await repo.getEvent(first.id))?.isPrimary).toBe(true)

        const second = await repo.createEvent({
          personId: person.id,
          type: 'birth',
          date: exact('1852'),
          isPrimary: true,
        })
        expect((await repo.getEvent(first.id))?.isPrimary).toBe(false)
        expect((await repo.getEvent(nonPrimary.id))?.isPrimary).toBe(false)
        expect((await repo.getEvent(second.id))?.isPrimary).toBe(true)

        const death = await repo.createEvent({
          personId: person.id,
          type: 'death',
          date: exact('1920'),
          isPrimary: true,
        })
        expect((await repo.getEvent(second.id))?.isPrimary).toBe(true)
        expect((await repo.getEvent(death.id))?.isPrimary).toBe(true)

        const otherBirth = await repo.createEvent({
          personId: other.id,
          type: 'birth',
          date: exact('1860'),
          isPrimary: true,
        })
        expect((await repo.getEvent(second.id))?.isPrimary).toBe(true)
        expect((await repo.getEvent(otherBirth.id))?.isPrimary).toBe(true)
      })

      it('demotes primary events separately for union targets and on update', async () => {
        const person = await seedPerson(repo, 'p1')
        const union = await seedUnion(repo, 'u1')
        const personMarriage = await repo.createEvent({
          personId: person.id,
          type: 'marriage',
          isPrimary: true,
        })
        const unionFirst = await repo.createEvent({
          unionId: union.id,
          type: 'marriage',
          isPrimary: true,
        })
        expect((await repo.getEvent(personMarriage.id))?.isPrimary).toBe(true)
        expect((await repo.getEvent(unionFirst.id))?.isPrimary).toBe(true)

        const unionSecond = await repo.createEvent({
          unionId: union.id,
          type: 'marriage',
          isPrimary: true,
        })
        expect((await repo.getEvent(unionFirst.id))?.isPrimary).toBe(false)
        expect((await repo.getEvent(unionSecond.id))?.isPrimary).toBe(true)

        const birthFirst = await repo.createEvent({
          personId: person.id,
          type: 'birth',
          isPrimary: true,
        })
        const birthSecond = await repo.createEvent({
          personId: person.id,
          type: 'birth',
          isPrimary: false,
        })
        const promoted = await repo.updateEvent({ ...birthSecond, isPrimary: true })
        expect(promoted.isPrimary).toBe(true)
        expect((await repo.getEvent(birthFirst.id))?.isPrimary).toBe(false)
        expect((await repo.getEvent(promoted.id))?.isPrimary).toBe(true)
      })

      it('updates events and validates targets', async () => {
        const person = await seedPerson(repo, 'p1')
        const union = await seedUnion(repo, 'u1')
        const place = await repo.createPlace({ id: 'pl', name: 'Київ' })
        const created = await repo.createEvent({
          personId: person.id,
          type: 'birth',
          isPrimary: true,
        })

        await expectDomainError(
          () => repo.updateEvent({ ...created, id: 'missing' }),
          'event-not-found',
        )
        await expectDomainError(
          () => repo.updateEvent({ id: created.id, type: 'birth', isPrimary: true }),
          'event-target-required',
        )
        await expectDomainError(
          () => repo.updateEvent({ ...created, unionId: union.id }),
          'event-target-conflict',
        )
        await expectDomainError(
          () => repo.updateEvent({ ...created, personId: 'missing' }),
          'person-not-found',
        )
        await expectDomainError(
          () => repo.updateEvent({ ...created, placeId: 'missing' }),
          'place-not-found',
        )

        const updated = await repo.updateEvent({
          id: created.id,
          unionId: union.id,
          type: 'marriage',
          date: { qualifier: 'about', value: '1875-06' },
          placeId: place.id,
          description: 'вінчання',
          isPrimary: true,
        })
        expect(updated).toEqual({
          id: created.id,
          unionId: union.id,
          type: 'marriage',
          date: { qualifier: 'about', value: '1875-06' },
          placeId: place.id,
          description: 'вінчання',
          isPrimary: true,
        })
        expect(updated).not.toHaveProperty('personId')
        expect(await repo.getEvent(created.id)).toEqual(updated)

        const cleared = await repo.updateEvent({ ...updated, placeId: undefined })
        expect(cleared).not.toHaveProperty('placeId')
        expect((await repo.getEvent(created.id))).not.toHaveProperty('placeId')
      })

      it('scopes stored events and nested dates from external mutation', async () => {
        const person = await seedPerson(repo, 'p1')
        const date = exact('1850-03-12')
        const input = {
          personId: person.id,
          type: 'birth' as const,
          date,
          description: 'original',
          isPrimary: true,
        }
        const created = await repo.createEvent(input)
        input.description = 'changed input'
        input.date.value = '1900-01-01'
        created.date!.value = '1901-01-01'
        created.description = 'changed return'

        const loaded = await repo.getEvent(created.id)
        expect(loaded?.date).toEqual(exact('1850-03-12'))
        expect(loaded?.description).toBe('original')

        loaded!.date!.value = '1902-01-01'
        expect((await repo.getEvent(created.id))?.date).toEqual(exact('1850-03-12'))

        const listed = await repo.listEvents()
        listed[0]!.date!.value = '1903-01-01'
        expect((await repo.getEvent(created.id))?.date).toEqual(exact('1850-03-12'))
      })

      it('deletes events and lists them', async () => {
        const person = await seedPerson(repo, 'p1')
        const birth = await repo.createEvent({
          personId: person.id,
          type: 'birth',
          isPrimary: true,
        })
        const death = await repo.createEvent({
          personId: person.id,
          type: 'death',
          isPrimary: true,
        })
        expect(eventIds(await repo.listEvents())).toEqual([birth.id, death.id].sort())

        await expectDomainError(() => repo.deleteEvent('missing'), 'event-not-found')
        await repo.deleteEvent(birth.id)
        expect(await repo.getEvent(birth.id)).toBeNull()
        expect(eventIds(await repo.listEvents())).toEqual([death.id])
      })
    })

    describe('cascading deletes', () => {
      it('removes person links, memberships and events, and drops emptied unions', async () => {
        const a = await seedPerson(repo, 'a')
        const b = await seedPerson(repo, 'b')
        const c = await seedPerson(repo, 'c')
        const d = await seedPerson(repo, 'd')
        const e = await seedPerson(repo, 'e')
        await repo.createPlace({ id: 'pl', name: 'Київ' })
        const shared = await seedUnion(repo, 'shared')
        const solo = await seedUnion(repo, 'solo')
        await repo.addUnionMember(shared.id, a.id)
        await repo.addUnionMember(shared.id, b.id)
        await repo.addUnionMember(solo.id, a.id)

        await repo.addParentLink({ parentId: a.id, childId: c.id, type: 'biological', unionId: shared.id })
        await repo.addParentLink({ parentId: b.id, childId: d.id, type: 'biological', unionId: shared.id })
        await repo.addParentLink({ parentId: a.id, childId: d.id, type: 'biological', unionId: solo.id })
        await repo.addParentLink({ parentId: e.id, childId: a.id, type: 'biological' })

        const aBirth = await repo.createEvent({ personId: a.id, type: 'birth', isPrimary: true })
        const bBirth = await repo.createEvent({ personId: b.id, type: 'birth', isPrimary: true })
        const sharedEvent = await repo.createEvent({ unionId: shared.id, type: 'marriage', isPrimary: true })
        const soloEvent = await repo.createEvent({ unionId: solo.id, type: 'residence', isPrimary: true })

        await repo.deletePerson(a.id)

        expect(await repo.getPerson(a.id)).toBeNull()
        expect(personIds(await repo.listPersons())).toEqual(['b', 'c', 'd', 'e'])
        expect(await repo.getEvent(aBirth.id)).toBeNull()
        expect(await repo.getEvent(bBirth.id)).not.toBeNull()
        expect(await repo.getEvent(sharedEvent.id)).not.toBeNull()
        expect(await repo.getEvent(soloEvent.id)).toBeNull()
        expect(await repo.getUnion(shared.id)).not.toBeNull()
        expect(await repo.getUnion(solo.id)).toBeNull()
        expect(memberIds(await repo.listUnionMembers(shared.id))).toEqual(['b'])
        await expect(repo.listUnionMembers(solo.id)).rejects.toMatchObject({
          code: 'union-not-found',
        })

        const links = await repo.listParentLinks()
        expect(linkKeys(links)).toEqual(['b>d'])
        expect(links[0]?.unionId).toBe(shared.id)
        expect((await repo.getPlace('pl'))?.name).toBe('Київ')
      })
    })
  })
}
