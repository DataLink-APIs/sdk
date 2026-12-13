import { emailResource } from './endpoints/email'
import { phoneResource } from './endpoints/phone'
import { domainResource } from './endpoints/domain'
import { ipResource } from './endpoints/ip'
import { leadResource } from './endpoints/lead'
import { DataLinkError, QuotaExceededError, RateLimitError } from './errors'
import type { ApiResponse, Credits, PlanTier } from './types'

const DEFAULT_BASE_URL = 'https://api.datalinkapis.com/v1'
const DEFAULT_TIMEOUT_MS = 30_000
const MAX_RETRIES = 3
const BASE_DELAY_MS = 1_000
// A longer Retry-After is handed to the caller instead of being slept through
const MAX_RETRY_AFTER_S = 30
// Largest delay setTimeout accepts; anything bigger fires immediately
const MAX_TIMER_MS = 2_147_483_647

export interface DataLinkClientOptions {
  /** Your API key (`dl_...`). Keep it on the server; never ship it to a browser. */
  apiKey: string
  /** Override the API address. */
  baseUrl?: string
  /** How long to wait for a response before giving up. Default 30000. */
  timeoutMs?: number
  /** Supply your own fetch implementation. */
  fetch?: typeof fetch
}

export type Request = <T>(path: string, body: object) => Promise<ApiResponse<T>>

export class DataLinkClient {
  /** Credit state from the last successful call; null before the first one. */
  credits: Credits | null = null

  readonly email: ReturnType<typeof emailResource>
  readonly phone: ReturnType<typeof phoneResource>
  readonly domain: ReturnType<typeof domainResource>
  readonly ip: ReturnType<typeof ipResource>
  readonly lead: ReturnType<typeof leadResource>

  // Private fields keep the key out of console.log and JSON.stringify output
  readonly #apiKey: string
  readonly #baseUrl: string
  readonly #timeoutMs: number
  readonly #fetch: typeof fetch

  constructor(options: DataLinkClientOptions) {
    const apiKey = options?.apiKey?.trim()
    if (!apiKey) throw new TypeError('DataLinkClient: apiKey is required')
    // Never echo the key: a malformed one would otherwise surface in fetch's header error
    if (!/^[\x21-\x7e]+$/.test(apiKey)) {
      throw new TypeError('DataLinkClient: apiKey contains spaces, line breaks or other invalid characters')
    }
    const { timeoutMs = DEFAULT_TIMEOUT_MS } = options
    if (!(timeoutMs > 0 && timeoutMs <= MAX_TIMER_MS)) {
      throw new TypeError(`DataLinkClient: timeoutMs must be between 1 and ${MAX_TIMER_MS}`)
    }
    this.#apiKey = apiKey
    this.#baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '')
    this.#timeoutMs = timeoutMs
    this.#fetch = options.fetch ?? ((input, init) => fetch(input, init))

    const request: Request = (path, body) => this.#request(path, body)
    this.email = emailResource(request)
    this.phone = phoneResource(request)
    this.domain = domainResource(request)
    this.ip = ipResource(request)
    this.lead = leadResource(request)
  }

  async #request<T>(path: string, body: object): Promise<ApiResponse<T>> {
    // Only 429 is retried: a rate-limited call never ran, so repeating it cannot charge twice
    for (let attempt = 0; ; attempt++) {
      const { status, headers, payload } = await this.#send(path, body)

      if (status >= 200 && status < 300) {
        if (!payload) throw new DataLinkError('The API returned a response that was not JSON.', status, 'INVALID_RESPONSE')
        this.#readCredits(headers)
        return payload as unknown as ApiResponse<T>
      }

      const code = typeof payload?.error === 'string' ? payload.error : 'UNKNOWN_ERROR'
      const message = typeof payload?.message === 'string' ? payload.message : `Request failed with status ${status}.`

      if (status === 402) {
        const upgradeUrl = typeof payload?.upgrade_url === 'string' ? payload.upgrade_url : ''
        throw new QuotaExceededError(message, code, upgradeUrl)
      }

      if (status === 429) {
        const seconds = toNumber(headers.get('retry-after'))
        const retryAfter = seconds !== null && seconds >= 0 ? seconds : undefined
        if (attempt >= MAX_RETRIES || (retryAfter ?? 0) > MAX_RETRY_AFTER_S) {
          throw new RateLimitError(message, code, retryAfter)
        }
        const jitter = 0.8 + Math.random() * 0.4
        const backoff = BASE_DELAY_MS * 2 ** attempt * jitter
        await sleep(Math.max(backoff, (retryAfter ?? 0) * 1000))
        continue
      }

      throw new DataLinkError(message, status, code)
    }
  }

  async #send(path: string, body: object) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.#timeoutMs)
    try {
      const response = await this.#fetch(`${this.#baseUrl}${path}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.#apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
      const text = await response.text()
      let payload: Record<string, unknown> | null = null
      try {
        const parsed: unknown = JSON.parse(text)
        if (parsed && typeof parsed === 'object') payload = parsed as Record<string, unknown>
      } catch {
        // Non-JSON body, for example a gateway error page
      }
      return { status: response.status, headers: response.headers, payload }
    } catch (error) {
      if (controller.signal.aborted) {
        throw new DataLinkError(`No response within ${this.#timeoutMs} ms. The call may still have been charged.`, 0, 'TIMEOUT')
      }
      const failure = new DataLinkError(error instanceof Error ? error.message : String(error), 0, 'NETWORK_ERROR')
      // Keeps the DNS, TLS or connection detail that "fetch failed" hides
      ;(failure as { cause?: unknown }).cause = error
      throw failure
    } finally {
      clearTimeout(timer)
    }
  }

  #readCredits(headers: Headers): void {
    const remaining = toNumber(headers.get('x-credits-remaining'))
    const planTier = headers.get('x-plan-tier') as PlanTier | null
    if (remaining === null || !planTier) return
    this.credits = {
      remaining,
      limit: toNumber(headers.get('x-credits-limit')),
      planTier,
      overageCredits: toNumber(headers.get('x-overage-credits')),
    }
  }
}

function toNumber(value: string | null): number | null {
  if (value === null || value.trim() === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
