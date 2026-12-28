import { createServer } from 'node:http'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import {
  AgentCard, AGENT_CARD_PATH, CancelTaskRequest, GetTaskRequest, SendMessageRequest, SubscribeToTaskRequest,
  Task, TaskArtifactUpdateEvent, TaskState, TaskStatusUpdateEvent, formatSSEEvent,
} from '@a2a-js/sdk'
import { ClientFactory } from '@a2a-js/sdk/client'
import {
  AgentEvent, DefaultRequestHandler, InMemoryTaskStore, JsonRpcTransportHandler,
  ServerCallContext, type AgentExecutor,
} from '@a2a-js/sdk/server'

export type TextAgent = (prompt: string, signal: AbortSignal) => Promise<string>
export interface Address { port: number; token: string }
const base = (port: number) => 'http://127.0.0.1:' + port

// One lifetime per delegation. No workspace, executable or privileges come from the wire.
export async function listen(name: string, run: TextAgent) {
  const controller = new AbortController()
  let work: Promise<void> | undefined
  let activeId: string | undefined
  const executor: AgentExecutor = {
    async execute({ taskId, contextId, userMessage }, bus) {
      if (activeId) throw new Error('This runner accepts one delegation')
      activeId = taskId
      const part = userMessage.parts[0]?.content
      const stamp = () => new Date().toISOString()
      const finish = (state: string, error?: string) => {
        const message = error ? { role: 'ROLE_AGENT', messageId: randomUUID(), taskId, contextId, parts: [{ text: error }] } : undefined
        bus.publish(AgentEvent.statusUpdate(TaskStatusUpdateEvent.fromJSON({
          taskId, contextId, status: { state, message, timestamp: stamp() },
        })))
      }
      bus.publish(AgentEvent.task(Task.fromJSON({ id: taskId, contextId,
        status: { state: 'TASK_STATE_WORKING', timestamp: stamp() } })))
      work = (async () => {
        try {
          if (part?.$case !== 'text' || userMessage.parts.length !== 1) throw new Error('Expected one text part')
          const text = await run(part.value, controller.signal)
          controller.signal.throwIfAborted()
          bus.publish(AgentEvent.artifactUpdate(TaskArtifactUpdateEvent.fromJSON({
            taskId, contextId, lastChunk: true, artifact: { artifactId: randomUUID(), parts: [{ text }] },
          })))
          finish('TASK_STATE_COMPLETED')
        } catch (error) {
          if (controller.signal.aborted) finish('TASK_STATE_CANCELED')
          else finish('TASK_STATE_FAILED', error instanceof Error ? error.message : 'Agent failed')
        }
      })()
      await work
    },
    async cancelTask(id) {
      if (id === activeId) controller.abort()
      await work
    },
  }
  const token = randomBytes(32).toString('hex')
  const server = createServer(async (req, res) => {
    try {
      if (req.method === 'GET' && req.url === '/' + AGENT_CARD_PATH) {
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(AgentCard.toJSON(card)))
        return
      }
      if (req.method !== 'POST' || req.url !== '/rpc' || req.headers.authorization !== 'Bearer ' + token) {
        res.writeHead(403).end()
        return
      }
      const chunks: Buffer[] = []
      let size = 0
      for await (const chunk of req) {
        size += chunk.length
        if (size > 1024 * 1024) { res.writeHead(413).end(); return }
        chunks.push(chunk)
      }
      const reply = await rpc.handle(Buffer.concat(chunks).toString(), new ServerCallContext({ requestedVersion: '1.0' }))
      if (Symbol.asyncIterator in reply) {
        res.writeHead(200, { 'content-type': 'text/event-stream' })
        for await (const event of reply) res.write(formatSSEEvent(event))
        res.end()
      } else res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(reply))
    } catch {
      if (!res.headersSent) res.writeHead(500)
      res.end()
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No loopback address')
  const port = address.port
  const card = AgentCard.fromJSON({
    name, description: name + ' local text worker', version: '1.0.0',
    supportedInterfaces: [{ url: base(port) + '/rpc', protocolBinding: 'JSONRPC', protocolVersion: '1.0' }],
    capabilities: { streaming: true }, defaultInputModes: ['text/plain'], defaultOutputModes: ['text/plain'],
    skills: [{ id: 'delegate', name, description: 'Run one text task', tags: ['text'] }],
  })
  const rpc = new JsonRpcTransportHandler(new DefaultRequestHandler(card, new InMemoryTaskStore(), executor))
  return {
    address: { port, token },
    async close() {
      controller.abort()
      server.close()
      server.closeAllConnections()
      await work
    },
  }
}

export async function delegate({ port, token }: Address, prompt: string, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted()
  const url = base(port)
  const response = await fetch(url + '/' + AGENT_CARD_PATH, { signal, redirect: 'error' })
  if (!response.ok) throw new Error('Agent Card unavailable')
  const card = AgentCard.fromJSON(await response.json())
  if (card.supportedInterfaces.some(item => item.url !== url + '/rpc')) throw new Error('Unexpected A2A endpoint')
  const client = await new ClientFactory().createFromAgentCard(card)
  const serviceParameters = { Authorization: 'Bearer ' + token }
  const options = { signal, serviceParameters }
  signal.throwIfAborted()
  // Once submitted we need the receipt even if the caller cancels in-flight.
  // Otherwise CancelTask has no id and the admitted executor keeps running.
  const initial = await client.sendMessage(SendMessageRequest.fromJSON({
    message: { messageId: randomUUID(), role: 'ROLE_USER', parts: [{ text: prompt }] },
    configuration: { returnImmediately: true },
  }), { serviceParameters, signal: AbortSignal.timeout(4000) })
  if (!('id' in initial)) throw new Error('Expected A2A task')
  const id = initial.id
  let task = initial
  let subscribe = card.capabilities?.streaming
  try {
    for (;;) {
      signal.throwIfAborted()
      switch (task.status?.state) {
        case TaskState.TASK_STATE_COMPLETED: {
          const text = task.artifacts.flatMap(a => a.parts.map(p => p.content?.$case === 'text' ? p.content.value : '')).join('')
          if (!text) throw new Error('Empty A2A result')
          return text
        }
        case TaskState.TASK_STATE_WORKING:
        case TaskState.TASK_STATE_SUBMITTED:
          if (subscribe) {
            subscribe = false
            try {
              // The final snapshot below includes all artifacts, including fast completions
              // that raced with subscription or were missed during a stream disconnect.
              for await (const _ of client.resubscribeTask(SubscribeToTaskRequest.fromJSON({ id }), options)) {}
            } catch { signal.throwIfAborted() }
          } else await sleep(1000, undefined, { signal })
          task = await client.getTask(GetTaskRequest.fromJSON({ id }), options)
          break
        default: {
          const failure = task.status?.message?.parts[0]?.content
          throw new Error(failure?.$case === 'text' ? failure.value : 'A2A task stopped')
        }
      }
    }
  } finally {
    if (signal.aborted) await client.cancelTask(CancelTaskRequest.fromJSON({ id }), {
      signal: AbortSignal.timeout(4000), serviceParameters,
    }).catch(() => undefined) // Owner shutdown also aborts the executor.
  }
}
