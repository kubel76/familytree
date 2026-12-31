export const DOMAIN_ERROR_CODES = [
  'invalid-id',
  'duplicate-id',
  'person-not-found',
  'person-name-required',
  'union-not-found',
  'place-not-found',
  'place-name-required',
  'event-not-found',
  'event-target-required',
  'event-target-conflict',
  'invalid-date',
  'union-member-exists',
  'union-member-not-found',
  'parent-link-exists',
  'parent-link-not-found',
  'cycle-detected',
  'parent-not-in-union',
  'internal',
  'database-open-failed',
] as const

export type DomainErrorCode = (typeof DOMAIN_ERROR_CODES)[number]

export function isDomainErrorCode(value: unknown): value is DomainErrorCode {
  return (
    typeof value === 'string' && (DOMAIN_ERROR_CODES as readonly string[]).includes(value)
  )
}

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
