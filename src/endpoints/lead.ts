import type { Request } from '../client'
import type { LeadAuditInput, LeadAuditData } from '../types'

export function leadResource(request: Request) {
  return {
    audit: (input: LeadAuditInput) => request<LeadAuditData>('/lead/audit', input),
  }
}
