import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRepository } from './create-repository.ts'
import { isDomainError } from './errors.ts'
import { MemoryRepository } from './memory-repository.ts'
import { SqliteRepository } from './sqlite-repository.ts'

const { invokeMock } = vi.hoisted(() => ({ invokeMock: vi.fn() }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: invokeMock }))

describe('createRepository', () => {
  beforeEach(() => {
    invokeMock.mockReset()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('uses the in-memory repository outside Tauri', async () => {
    vi.stubGlobal('window', undefined)
    const repository = await createRepository()
    expect(repository).toBeInstanceOf(MemoryRepository)
    expect(invokeMock).not.toHaveBeenCalled()
  })

  it('uses SqliteRepository in Tauri when the database opens', async () => {
    vi.stubGlobal('window', { __TAURI_INTERNALS__: {} })
    invokeMock.mockResolvedValue({ path: 'C:/data/familytree.sqlite3' })
    const repository = await createRepository()
    expect(repository).toBeInstanceOf(SqliteRepository)
    expect(invokeMock).toHaveBeenCalledWith('database_status')
  })

  it('does not silently fall back to memory when the database cannot be opened', async () => {
    vi.stubGlobal('window', { __TAURI_INTERNALS__: {} })
    invokeMock.mockRejectedValue({
      code: 'database-open-failed',
      message: 'sqlite error: unable to open (C:/data/familytree.sqlite3)',
    })
    let caught: unknown
    try {
      await createRepository()
    } catch (error) {
      caught = error
    }
    expect(isDomainError(caught, 'database-open-failed')).toBe(true)
    expect(caught instanceof MemoryRepository).toBe(false)
  })
})
