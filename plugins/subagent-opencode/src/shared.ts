export const channel = '/onyou-opencode'
export interface Config {
  executable?: string
  model?: string
  agent?: string
  maxConcurrent?: number
  timeoutMs?: number
}
export interface Status {
  version: string
  path: string
  running: number
  updating: boolean
  update?: { latest: string; available: boolean; majorChange: boolean; confirmation?: string }
}
export type Reply = { ok: true; value: Status } | { ok: false; error: { code: string; message: string; details: object } }
export interface Launch { path: string; agent?: string; model?: string }
