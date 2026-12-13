import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { DataLinkClient, DataLinkError, QuotaExceededError, RateLimitError } from '../dist/index.mjs'

const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers })

function client(responses, extra = {}) {
  const calls = []
  const fetch = async (url, init) => {
    calls.push({ url, init })
    return responses[Math.min(calls.length, responses.length) - 1]()
  }
  return { dl: new DataLinkClient({ apiKey: 'dl_test_key', fetch, ...extra }), calls }
}

// Run timers immediately and record the delays asked for
function fastTimers(t) {
  const delays = []
  const real = globalThis.setTimeout
  t.mock.method(globalThis, 'setTimeout', (fn, ms) => {
    if (ms === 30000) return real(fn, ms)
    delays.push(ms)
    return real(fn, 0)
  })
  return delays
}

test('all five methods post to their endpoint with the key', async () => {
  const { dl, calls } = client([() => json(200, { success: true, data: {} })])
  await dl.email.verify({ email: 'a@b.co', no_cache: true })
  await dl.phone.lookup({ phone: '+447700900000' })
  await dl.domain.enrich({ domain: 'b.co' })
  await dl.ip.enrich({ ip: '198.51.100.1' })
  await dl.lead.audit({ email: 'a@b.co', ip: '198.51.100.1' })
  assert.deepEqual(calls.map((c) => c.url.replace('https://api.datalinkapis.com/v1', '')), ['/email', '/phone', '/domain', '/ip', '/lead/audit'])
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.headers.Authorization, 'Bearer dl_test_key')
  assert.deepEqual(JSON.parse(calls[0].init.body), { email: 'a@b.co', no_cache: true })
})

test('credits come from the response headers', async () => {
  const headers = { 'X-Credits-Remaining': '653', 'X-Credits-Limit': '200', 'X-Plan-Tier': 'free' }
  const { dl } = client([() => json(200, { success: true }, headers)])
  assert.equal(dl.credits, null)
  await dl.email.verify({ email: 'a@b.co' })
  assert.deepEqual(dl.credits, { remaining: 653, limit: 200, planTier: 'free', overageCredits: null })
})

test('402 throws QuotaExceededError with upgradeUrl', async () => {
  const { dl, calls } = client([() => json(402, { error: 'INSUFFICIENT_CREDITS', message: 'No credits', upgrade_url: 'https://x.test/billing' })])
  await assert.rejects(dl.email.verify({ email: 'a@b.co' }), (e) => e instanceof QuotaExceededError && e.upgradeUrl === 'https://x.test/billing' && e.status === 402)
  assert.equal(calls.length, 1)
})

test('429 retries three times with backoff, then throws RateLimitError', async (t) => {
  const delays = fastTimers(t)
  const { dl, calls } = client([() => json(429, { error: 'RATE_LIMIT_EXCEEDED', message: 'slow down' }, { 'Retry-After': '1' })])
  await assert.rejects(dl.email.verify({ email: 'a@b.co' }), (e) => e instanceof RateLimitError && e.retryAfter === 1)
  assert.equal(calls.length, 4)
  assert.equal(delays.length, 3)
  delays.forEach((ms, i) => assert.ok(ms >= 1000 * 2 ** i * 0.8 && ms <= 1000 * 2 ** i * 1.2, `delay ${i} was ${ms}`))
})

test('429 then success returns the result', async (t) => {
  fastTimers(t)
  const { dl, calls } = client([() => json(429, {}), () => json(200, { success: true })])
  assert.equal((await dl.ip.enrich({ ip: '198.51.100.1' })).success, true)
  assert.equal(calls.length, 2)
})

test('other errors throw DataLinkError and are not retried', async () => {
  for (const [status, code] of [[401, 'INVALID_API_KEY'], [422, 'INVALID_REQUEST'], [503, 'UPSTREAM_ERROR']]) {
    const { dl, calls } = client([() => json(status, { error: code, message: 'm' })])
    await assert.rejects(dl.email.verify({ email: 'a@b.co' }), (e) => e instanceof DataLinkError && e.status === status && e.code === code && e.message === 'm')
    assert.equal(calls.length, 1)
  }
})

test('non-JSON, network failure and timeout become DataLinkError', async () => {
  const html = client([() => new Response('<html>Bad gateway</html>', { status: 502 })])
  await assert.rejects(html.dl.email.verify({ email: 'a@b.co' }), { name: 'DataLinkError', status: 502 })

  const down = new DataLinkClient({ apiKey: 'k', fetch: async () => { throw new Error('ECONNRESET') } })
  await assert.rejects(down.email.verify({ email: 'a@b.co' }), { code: 'NETWORK_ERROR', status: 0 })

  const slow = new DataLinkClient({
    apiKey: 'k',
    timeoutMs: 10,
    fetch: (_url, init) => new Promise((_res, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted')))),
  })
  await assert.rejects(slow.email.verify({ email: 'a@b.co' }), { code: 'TIMEOUT' })
})

test('the key is required and never printed', () => {
  assert.throws(() => new DataLinkClient({ apiKey: '' }), TypeError)
  assert.ok(!JSON.stringify(new DataLinkClient({ apiKey: 'dl_secret' })).includes('dl_secret'))
})

test('the CommonJS build works too', () => {
  const cjs = createRequire(import.meta.url)('../dist/index.js')
  assert.equal(typeof new cjs.DataLinkClient({ apiKey: 'k' }).lead.audit, 'function')
})

test('a malformed key is rejected without being echoed', () => {
  assert.throws(() => new DataLinkClient({ apiKey: 'dl_live_SECRET\nX' }), (e) => e instanceof TypeError && !e.message.includes('SECRET'))
  assert.doesNotThrow(() => new DataLinkClient({ apiKey: 'dl_live_ok\n' }))
})

test('timeoutMs values a timer cannot honour are rejected', () => {
  for (const timeoutMs of [0, -1, NaN, Infinity, 2 ** 31]) {
    assert.throws(() => new DataLinkClient({ apiKey: 'k', timeoutMs }), TypeError)
  }
})

test('a long Retry-After is not slept through', async () => {
  const { dl, calls } = client([() => json(429, {}, { 'Retry-After': '86400' })])
  await assert.rejects(dl.email.verify({ email: 'a@b.co' }), (e) => e instanceof RateLimitError && e.retryAfter === 86400)
  assert.equal(calls.length, 1)
})

test('network errors keep their cause', async () => {
  const cause = new Error('ENOTFOUND')
  const dl = new DataLinkClient({ apiKey: 'k', fetch: async () => { throw cause } })
  await assert.rejects(dl.email.verify({ email: 'a@b.co' }), (e) => e.cause === cause)
})
