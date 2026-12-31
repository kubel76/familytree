import { MemoryRepository } from './memory-repository.ts'
import type { Repository } from './repository.ts'
import { getDatabaseStatus, SqliteRepository } from './sqlite-repository.ts'

function hasTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false
  return (window as Window & { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ !== undefined
}

export async function createRepository(): Promise<Repository> {
  if (!hasTauriRuntime()) return new MemoryRepository()
  await getDatabaseStatus()
  return new SqliteRepository()
}
