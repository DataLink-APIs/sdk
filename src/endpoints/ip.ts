import type { Request } from '../client'
import type { IpInput, IpData } from '../types'

export function ipResource(request: Request) {
  return {
    enrich: (input: IpInput) => request<IpData>('/ip', input),
  }
}
