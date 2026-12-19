# @datalinkapis/sdk

TypeScript SDK for [DataLink APIs](https://www.datalinkapis.com): email, phone, domain and IP intelligence, and lead audit. No runtime dependencies. Needs Node 18 or later (or any runtime with `fetch`).

## Quickstart

```bash
npm install @datalinkapis/sdk
```

```ts
import { DataLinkClient } from '@datalinkapis/sdk'

const client = new DataLinkClient({ apiKey: process.env.DATALINK_API_KEY! })
const { data } = await client.email.verify({ email: 'hello@example.com' })
console.log(data.deliverable)
```

Use it on the server only. An API key shipped to a browser can be copied and spent by anyone.

## Methods

| Method | Input | Returns in `data` |
|---|---|---|
| `client.email.verify` | `{ email }` | Deliverability, mailbox and domain flags |
| `client.phone.lookup` | `{ phone }` | Carrier, line type, reachability |
| `client.domain.enrich` | `{ domain }` | Registration, DNS and safety score |
| `client.ip.enrich` | `{ ip }` | Location, network and VPN/proxy/Tor flags |
| `client.lead.audit` | at least two of `{ email, phone, domain, ip }` | Lead quality score and recommended action |

Every method resolves to `{ success, endpoint, credits_used, credits_remaining, data, meta }`. See [the docs](https://docs.datalinkapis.com) for credit costs.

## TypeScript

Inputs and responses are fully typed.

```ts
import type { LeadAuditData } from '@datalinkapis/sdk'

const { data } = await client.lead.audit({ email: 'hello@example.com', ip: '198.51.100.1' })

function shouldAccept(lead: LeadAuditData): boolean {
  return lead.score_computed && lead.recommended_action === 'approve'
}
```

## Credits

After each successful call, `client.credits` holds what the API reported:

```ts
await client.email.verify({ email: 'hello@example.com' })
console.log(client.credits) // { remaining: 190, limit: 200, planTier: 'free', overageCredits: null }
```

## Caching

Repeat lookups are served from your private cache at no cost (`meta.cached` is `true`). Results are kept for 24 hours (email), 6 hours (domain), 1 hour (IP) and 30 minutes (lead audit). Pass `no_cache: true` to force a fresh, charged lookup.

Email results include `catch_all`. When it is `true` the domain accepts mail for any address, so `deliverable` is `false` even though the address may be real. Treat it as unverified rather than invalid.

`client.phone.lookup` is always live. A phone number sent to `client.lead.audit` is cached with that audit result.

## Unknown values

When something cannot be determined, expect `-1` for `age_days`, empty strings for text fields and `0` for coordinates.

## Errors

| Error | When | Extra |
|---|---|---|
| `QuotaExceededError` | Out of credits (402) | `upgradeUrl` |
| `RateLimitError` | Still rate limited after 3 retries (429) | `retryAfter` |
| `DataLinkError` | Anything else; base class of both above | `status`, `code` |

```ts
import { QuotaExceededError } from '@datalinkapis/sdk'

try {
  await client.email.verify({ email: 'hello@example.com' })
} catch (error) {
  if (error instanceof QuotaExceededError) console.log(`Add credits: ${error.upgradeUrl}`)
  else throw error
}
```

Rate limited calls are retried automatically with exponential backoff (a wait of more than 30 seconds is not slept through; you get `RateLimitError` straight away). Nothing else is retried, so a call is never charged twice by the SDK. A call that times out (30 seconds by default, `timeoutMs` to change it) may still have been charged.

## Support and license

We support the official releases of `@datalinkapis/sdk` published on npm. Modified or forked versions are not supported and may not work, including after changes to the API.

The SDK is released under the [MIT license](LICENSE), without warranty. The license covers the SDK code only; use of DataLink APIs is governed by our [Terms of Service](https://www.datalinkapis.com/legal/terms).
