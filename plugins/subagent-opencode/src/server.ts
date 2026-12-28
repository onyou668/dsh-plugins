import { listen } from '@onyou668/a2a-runner'
import { execute } from '@onyou668/agent-opencode'
import type { Launch } from './shared.js'

// The parent grants one working directory via fork cwd and one executable over IPC.
process.once('message', async ({ path, agent, model }: Launch) => {
  const server = await listen('OpenCode', (prompt, signal) =>
    execute(path, { prompt, signal, cwd: process.cwd(), agent, model }))
  if (!process.connected) return server.close()
  process.once('disconnect', () => void server.close())
  process.send!(server.address)
})
