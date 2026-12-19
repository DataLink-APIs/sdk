// Hand-written from https://www.datalinkapis.com/openapi.json (version 1.5.0).

export type PlanTier = 'free' | 'starter' | 'pro'
export type LineType = 'mobile' | 'landline' | 'voip' | 'unknown'
export type LeadSignal = 'email' | 'phone' | 'domain' | 'ip'

export interface Meta {
  latency_ms: number
  /** true when served from your cache, at no cost. */
  cached: boolean
}

export interface ApiResponse<T> {
  success: boolean
  endpoint: string
  credits_used: number
  credits_remaining: number
  data: T
  meta: Meta
}

/** Credit state taken from the headers of the last successful response. */
export interface Credits {
  remaining: number
  /** Monthly plan allowance. null if the API did not send it. */
  limit: number | null
  planTier: PlanTier
  /** Credits used on pay per use this billing cycle. null unless this call added to it. */
  overageCredits: number | null
}

export interface CacheControl {
  /** Set to true to skip your cache and run a fresh lookup. Full credits are charged. */
  no_cache?: boolean
}

export interface EmailInput extends CacheControl {
  email: string
}

export interface EmailData {
  email: string
  valid: boolean
  deliverable: boolean
  syntax_valid: boolean
  mx_found: boolean
  smtp_valid: boolean
  /** The domain accepts any address, so this mailbox cannot be confirmed. Treat as unverified, not invalid. */
  catch_all: boolean
  disposable: boolean
  spam_trap: boolean
  role_account: boolean
  free_provider: boolean
  domain: string
}

/** Phone lookups are always live, so there is no `no_cache` option. */
export interface PhoneInput {
  phone: string
}

/** Text fields the lookup could not determine are empty strings. */
export interface PhoneData {
  phone: string
  valid: boolean
  reachable: boolean
  country?: string
  country_code: string
  national_format?: string
  line_type: LineType
  carrier: string
  carrier_country?: string
  ported: boolean
  roaming: boolean
}

export interface DomainInput extends CacheControl {
  domain: string
}

/** Unknown values come back as `age_days: -1` and empty strings, so check before comparing. */
export interface DomainData {
  domain: string
  valid: boolean
  registered: boolean
  registrar?: string
  created_date?: string
  expiry_date?: string
  age_days: number
  dns_healthy: boolean
  mx_found: boolean
  spf_found?: boolean
  dmarc_found?: boolean
  disposable: boolean
  parked?: boolean
  safety_score: number
}

export interface IpInput extends CacheControl {
  ip: string
}

/** Unknown text fields are empty strings and unknown coordinates are 0. */
export interface IpData {
  ip: string
  valid: boolean
  country?: string
  country_code: string
  region?: string
  city?: string
  latitude?: number
  longitude?: number
  timezone?: string
  isp?: string
  asn?: string
  is_vpn: boolean
  is_proxy: boolean
  is_tor: boolean
  is_datacenter: boolean
  threat_score: number
}

/** Send at least two of these to get a score. */
export interface LeadAuditInput extends CacheControl {
  email?: string
  phone?: string
  domain?: string
  ip?: string
}

export interface LeadAuditData {
  lead_quality_score: number | null
  recommended_action: 'approve' | 'review' | 'reject' | null
  score_computed: boolean
  reason?: 'insufficient_params' | 'insufficient_signals'
  message?: string
  signals_run: LeadSignal[]
  partial_results: boolean
  errors?: LeadSignal[]
  email_signals?: {
    address?: string
    valid?: boolean
    deliverable?: boolean
    disposable?: boolean
    role_account?: boolean
    mx_found?: boolean
    smtp_valid?: boolean
    catch_all?: boolean
  }
  phone_signals?: {
    number?: string
    valid?: boolean
    reachable?: boolean
    line_type?: LineType
    carrier?: string
    ported?: boolean
  }
  domain_signals?: {
    domain?: string
    registered?: boolean
    age_days?: number
    dns_healthy?: boolean
    disposable?: boolean
    safety_score?: number
  }
  ip_signals?: {
    address?: string
    country_code?: string
    is_vpn?: boolean
    is_proxy?: boolean
    is_tor?: boolean
    is_datacenter?: boolean
    threat_score?: number
  }
}
