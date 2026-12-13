import type { Request } from '../client'
import type { PhoneInput, PhoneData } from '../types'

export function phoneResource(request: Request) {
  return {
    lookup: (input: PhoneInput) => request<PhoneData>('/phone', input),
  }
}
