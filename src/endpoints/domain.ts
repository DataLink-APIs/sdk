import type { Request } from '../client'
import type { DomainInput, DomainData } from '../types'

export function domainResource(request: Request) {
  return {
    enrich: (input: DomainInput) => request<DomainData>('/domain', input),
  }
}
