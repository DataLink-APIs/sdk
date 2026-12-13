import type { Request } from '../client'
import type { EmailInput, EmailData } from '../types'

export function emailResource(request: Request) {
  return {
    verify: (input: EmailInput) => request<EmailData>('/email', input),
  }
}
