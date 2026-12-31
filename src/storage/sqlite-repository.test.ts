import { beforeEach, describe, expect, it, vi } from 'vitest'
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
} from '../core/types.ts'
import { DomainError } from './errors.ts'
import { MemoryRepository } from './memory-repository.ts'
import { runRepositoryContractTests } from './repository.contract.ts'
import { getDatabaseStatus, SqliteRepository } from './sqlite-repository.ts'

const { invokeMock } = vi.hoisted(() => ({ invokeMock: vi.fn() }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: invokeMock }))

const arg = (args: Record<string, unknown> | undefined, key: string): unknown => args?.[key]

function dispatch(repo: MemoryRepository) {
  return async (command: string, args?: Record<string, unknown>): Promise<unknown> => {
    try {
      switch (command) {
        case 'database_status':
          return { path: 'C:/data/familytree.sqlite3' }
        case 'create_person':
          return await repo.createPerson(arg(args, 'input') as NewPerson)
        case 'update_person':
          return await repo.updatePerson(arg(args, 'person') as Person)
        case 'delete_person':
          return await repo.deletePerson(arg(args, 'id') as Id)
        case 'get_person':
          return await repo.getPerson(arg(args, 'id') as Id)
        case 'list_persons':
          return await repo.listPersons()
        case 'create_place':
          return await repo.createPlace(arg(args, 'input') as NewPlace)
        case 'update_place':
          return await repo.updatePlace(arg(args, 'place') as Place)
        case 'delete_place':
          return await repo.deletePlace(arg(args, 'id') as Id)
        case 'get_place':
          return await repo.getPlace(arg(args, 'id') as Id)
        case 'list_places':
          return await repo.listPlaces()
        case 'create_union':
          return await repo.createUnion(arg(args, 'input') as NewUnion)
        case 'update_union':
          return await repo.updateUnion(arg(args, 'union') as Union)
        case 'delete_union':
          return await repo.deleteUnion(arg(args, 'id') as Id)
        case 'get_union':
          return await repo.getUnion(arg(args, 'id') as Id)
        case 'list_unions':
          return await repo.listUnions()
        case 'add_union_member':
          return await repo.addUnionMember(
            arg(args, 'unionId') as Id,
            arg(args, 'personId') as Id,
          )
        case 'remove_union_member':
          return await repo.removeUnionMember(
            arg(args, 'unionId') as Id,
            arg(args, 'personId') as Id,
          )
        case 'list_union_members':
          return await repo.listUnionMembers(arg(args, 'unionId') as Id)
        case 'add_parent_link':
          return await repo.addParentLink(arg(args, 'link') as ParentLink)
        case 'remove_parent_link':
          return await repo.removeParentLink(
            arg(args, 'parentId') as Id,
            arg(args, 'childId') as Id,
          )
        case 'list_parent_links':
          return await repo.listParentLinks()
        case 'create_event':
          return await repo.createEvent(arg(args, 'input') as NewEvent)
        case 'update_event':
          return await repo.updateEvent(arg(args, 'event') as Event)
        case 'delete_event':
          return await repo.deleteEvent(arg(args, 'id') as Id)
        case 'get_event':
          return await repo.getEvent(arg(args, 'id') as Id)
        case 'list_events':
          return await repo.listEvents()
        default:
          throw new Error(`Unknown command: ${command}`)
      }
    } catch (error) {
      if (error instanceof DomainError) {
        throw { code: error.code, message: error.message }
      }
      throw error
    }
  }
}

runRepositoryContractTests('sqlite over mocked invoke', () => {
  const repo = new MemoryRepository()
  invokeMock.mockReset()
  invokeMock.mockImplementation(dispatch(repo))
  return new SqliteRepository()
})

describe('SqliteRepository command plumbing', () => {
  beforeEach(() => {
    invokeMock.mockReset()
  })

  it('sends command names and camelCase payloads expected by the Rust commands', async () => {
    invokeMock.mockResolvedValue({ id: 'p1', firstName: 'A', lastName: '', sex: 'unknown' })
    const repo = new SqliteRepository()
    await repo.createPerson({ id: 'p1', firstName: 'A', lastName: '', sex: 'unknown' })
    expect(invokeMock).toHaveBeenCalledWith('create_person', {
      input: { id: 'p1', firstName: 'A', lastName: '', sex: 'unknown' },
    })

    invokeMock.mockResolvedValue({ id: 'u1', type: 'marriage' })
    await repo.updateUnion({ id: 'u1', type: 'marriage' })
    expect(invokeMock).toHaveBeenCalledWith('update_union', {
      union: { id: 'u1', type: 'marriage' },
    })

    invokeMock.mockResolvedValue(undefined)
    await repo.addUnionMember('u1', 'p1')
    expect(invokeMock).toHaveBeenCalledWith('add_union_member', {
      unionId: 'u1',
      personId: 'p1',
    })

    invokeMock.mockResolvedValue(undefined)
    await repo.removeParentLink('p1', 'c1')
    expect(invokeMock).toHaveBeenCalledWith('remove_parent_link', {
      parentId: 'p1',
      childId: 'c1',
    })

    invokeMock.mockResolvedValue([])
    await repo.listEvents()
    expect(invokeMock).toHaveBeenCalledWith('list_events')
  })

  it('maps serialized command errors to DomainError with the same code and message', async () => {
    invokeMock.mockRejectedValue({ code: 'cycle-detected', message: 'cycle-detected' })
    const repo = new SqliteRepository()
    await expect(
      repo.addParentLink({ parentId: 'a', childId: 'b', type: 'biological' }),
    ).rejects.toMatchObject({ name: 'DomainError', code: 'cycle-detected', message: 'cycle-detected' })
  })

  it('maps unknown codes and plain strings to internal errors', async () => {
    const repo = new SqliteRepository()
    invokeMock.mockRejectedValue({ code: 'something-else', message: 'boom' })
    await expect(repo.listPersons()).rejects.toMatchObject({ code: 'internal', message: 'boom' })

    invokeMock.mockRejectedValue('plain failure')
    await expect(repo.listPersons()).rejects.toMatchObject({
      code: 'internal',
      message: 'plain failure',
    })

    invokeMock.mockRejectedValue({ code: 'database-open-failed', message: 'cannot open' })
    await expect(repo.listPersons()).rejects.toMatchObject({
      code: 'database-open-failed',
      message: 'cannot open',
    })
  })

  it('reads the database status path and propagates open failures', async () => {
    invokeMock.mockResolvedValue({ path: 'C:/data/familytree.sqlite3' })
    expect(await getDatabaseStatus()).toEqual({ path: 'C:/data/familytree.sqlite3' })

    invokeMock.mockRejectedValue({ code: 'database-open-failed', message: 'cannot open (C:/x)' })
    await expect(getDatabaseStatus()).rejects.toBeInstanceOf(DomainError)
  })

  it('throws DomainError instances, never raw invoke failures', async () => {
    invokeMock.mockRejectedValue({ code: 'person-not-found', message: 'person-not-found' })
    const repo = new SqliteRepository()
    await expect(repo.deletePerson('missing')).rejects.toBeInstanceOf(DomainError)
  })
})
