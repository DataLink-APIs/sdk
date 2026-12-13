/** Base class for every error the SDK throws. */
export class DataLinkError extends Error {
  /** HTTP status, or 0 when no response was received (network failure or timeout). */
  readonly status: number
  /** API error code such as `INVALID_API_KEY`, or `NETWORK_ERROR`, `TIMEOUT`, `INVALID_RESPONSE`. */
  readonly code: string

  constructor(message: string, status: number, code: string) {
    super(message)
    this.name = 'DataLinkError'
    this.status = status
    this.code = code
  }
}

/** HTTP 402: the account is out of credits. */
export class QuotaExceededError extends DataLinkError {
  /** Page where the account holder can add credits or change plan. */
  readonly upgradeUrl: string

  constructor(message: string, code: string, upgradeUrl: string) {
    super(message, 402, code)
    this.name = 'QuotaExceededError'
    this.upgradeUrl = upgradeUrl
  }
}

/** HTTP 429: still rate limited after all retries. */
export class RateLimitError extends DataLinkError {
  /** Seconds the API asked the caller to wait, when it said. */
  readonly retryAfter: number | undefined

  constructor(message: string, code: string, retryAfter: number | undefined) {
    super(message, 429, code)
    this.name = 'RateLimitError'
    this.retryAfter = retryAfter
  }
}
