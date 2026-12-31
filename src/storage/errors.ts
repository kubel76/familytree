export type DomainErrorCode =
  | 'invalid-id'
  | 'duplicate-id'
  | 'person-not-found'
  | 'person-name-required'
  | 'union-not-found'
  | 'place-not-found'
  | 'place-name-required'
  | 'event-not-found'
  | 'event-target-required'
  | 'event-target-conflict'
  | 'invalid-date'
  | 'union-member-exists'
  | 'union-member-not-found'
  | 'parent-link-exists'
  | 'parent-link-not-found'
  | 'cycle-detected'
  | 'parent-not-in-union'

export class DomainError extends Error {
  readonly code: DomainErrorCode

  constructor(code: DomainErrorCode, message?: string) {
    super(message ?? code)
    this.name = 'DomainError'
    this.code = code
  }
}

export function isDomainError(error: unknown, code?: DomainErrorCode): error is DomainError {
  return error instanceof DomainError && (code === undefined || error.code === code)
}
