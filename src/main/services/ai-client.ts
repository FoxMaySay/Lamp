/**
 * Streaming chat client for the user-configured AI endpoint: OpenAI-compatible, Anthropic Messages and Gemini.
 *
 * Written against plain HTTP and SSE so no vendor SDK is needed; every provider is normalized into
 * text deltas and tool-call deltas, which the caller accumulates into one proposal. The timeout is
 * an idle timeout reset on every network read, and abort signals cancel the upstream call at once.
 */

import type { AiConfigDto } from '@shared/types'
import { DomainError } from './errors'

export interface AiChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface AiToolDefinition {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
}

export type AiStreamChunk
  = | { type: 'text', text: string }
    | { type: 'tool-call', index: number, id?: string, name?: string, argumentsDelta?: string }

export interface AiStreamRequest {
  messages: AiChatMessage[]
  tools?: AiToolDefinition[]
  signal: AbortSignal
}

const IDLE_TIMEOUT_MS = 120_000
const MAX_OUTPUT_TOKENS = 8192
const TEMPERATURE = 0.8
const ANTHROPIC_VERSION = '2023-06-01'

interface IdleTimer {
  signal: AbortSignal
  touch: () => void
  clear: () => void
}

function createIdleTimer(ms: number): IdleTimer {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | null = null
  const touch = (): void => {
    if (timer)
      clearTimeout(timer)
    timer = setTimeout(() => controller.abort(), ms)
  }
  touch()
  return {
    signal: controller.signal,
    touch,
    clear() {
      if (timer) {
        clearTimeout(timer)
        timer = null
      }
    },
  }
}

function upstreamError(status: number): DomainError {
  if (status === 429)
    return new DomainError('AI_RATE_LIMITED', { status })
  return new DomainError('AI_UPSTREAM_ERROR', { status })
}

function networkError(cause: unknown): DomainError {
  return new DomainError('AI_UPSTREAM_ERROR', {
    reason: 'network',
    cause: cause instanceof Error
      ? cause.message
      : String(cause),
  })
}

async function openStream(
  url: string,
  init: RequestInit,
  request: AiStreamRequest,
  timer: IdleTimer,
): Promise<Response> {
  let response: Response
  try {
    response = await fetch(url, {
      ...init,
      signal: AbortSignal.any([request.signal, timer.signal]),
    })
  }
  catch (cause) {
    if (request.signal.aborted)
      throw cause
    if (timer.signal.aborted)
      throw new DomainError('AI_TIMEOUT')
    throw networkError(cause)
  }
  timer.touch()

  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    throw upstreamError(response.status)
  }
  if (!response.body)
    throw new DomainError('AI_UPSTREAM_ERROR', { reason: 'empty-body' })
  return response
}

function framePayload(frame: string): string | null {
  const data: string[] = []
  for (const line of frame.split('\n')) {
    if (line.startsWith('data:'))
      data.push(line.slice(5).trimStart())
  }
  return data.length > 0
    ? data.join('\n')
    : null
}

async function* readSsePayloads(response: Response, request: AiStreamRequest, timer: IdleTimer): AsyncGenerator<string> {
  const body = response.body
  if (!body)
    return
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done)
        break
      timer.touch()
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n?/gu, '\n')

      let boundary = buffer.indexOf('\n\n')
      while (boundary >= 0) {
        const payload = framePayload(buffer.slice(0, boundary))
        buffer = buffer.slice(boundary + 2)
        boundary = buffer.indexOf('\n\n')
        if (payload !== null)
          yield payload
      }
    }
    const rest = framePayload(buffer)
    if (rest !== null)
      yield rest
  }
  catch (cause) {
    if (request.signal.aborted)
      throw cause
    if (timer.signal.aborted)
      throw new DomainError('AI_TIMEOUT')
    throw new DomainError('AI_UPSTREAM_ERROR', {
      reason: 'stream',
      cause: cause instanceof Error
        ? cause.message
        : String(cause),
    })
  }
  finally {
    await reader.cancel().catch(() => {})
  }
}

function parseJsonObject(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null
  }
  catch {
    return null
  }
}

function extractSystemPrompt(messages: AiChatMessage[]): string {
  return messages
    .filter(message => message.role === 'system')
    .map(message => message.content)
    .join('\n\n')
}

function openAiEndpoint(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/+$/u, '')
  return trimmed.endsWith('/chat/completions')
    ? trimmed
    : `${trimmed}/chat/completions`
}

function anthropicEndpoint(baseUrl: string): string {
  const trimmed = baseUrl.replace(/\/+$/u, '')
  if (trimmed.endsWith('/messages'))
    return trimmed
  if (trimmed.endsWith('/v1'))
    return `${trimmed}/messages`
  return `${trimmed}/v1/messages`
}

function geminiEndpoint(baseUrl: string, model: string): string {
  const trimmed = baseUrl.replace(/\/+$/u, '')
  if (trimmed.includes(':streamGenerateContent')) {
    return trimmed.includes('?')
      ? trimmed
      : `${trimmed}?alt=sse`
  }
  const tail = `/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`
  if (/\/v1(?:beta)?$/u.test(trimmed))
    return `${trimmed}${tail}`
  if (/\/v1(?:beta)?\//u.test(trimmed))
    return `${trimmed}${tail}`
  return `${trimmed}/v1beta${tail}`
}

interface OpenAiDelta {
  content?: unknown
  tool_calls?: Array<{
    index?: unknown
    id?: unknown
    function?: { name?: unknown, arguments?: unknown }
  }>
}

async function* streamOpenAi(
  config: AiConfigDto,
  request: AiStreamRequest,
  timer: IdleTimer,
): AsyncGenerator<AiStreamChunk> {
  const body: Record<string, unknown> = {
    model: config.model,
    messages: request.messages,
    stream: true,
    max_tokens: MAX_OUTPUT_TOKENS,
    temperature: TEMPERATURE,
  }
  if (request.tools && request.tools.length > 0) {
    body.tools = request.tools
    body.tool_choice = 'auto'
  }

  const response = await openStream(openAiEndpoint(config.baseUrl), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'authorization': `Bearer ${config.apiKey}`,
      'accept': 'text/event-stream',
    },
    body: JSON.stringify(body),
  }, request, timer)

  for await (const payload of readSsePayloads(response, request, timer)) {
    if (payload === '[DONE]')
      return
    const chunk = parseJsonObject(payload)
    if (!chunk)
      continue
    const choices = Array.isArray(chunk.choices)
      ? chunk.choices
      : []
    const first = choices[0]
    const delta = first && typeof first === 'object'
      ? (first as { delta?: OpenAiDelta }).delta
      : undefined
    if (!delta)
      continue

    if (typeof delta.content === 'string' && delta.content !== '')
      yield { type: 'text', text: delta.content }

    if (Array.isArray(delta.tool_calls)) {
      for (const call of delta.tool_calls) {
        yield {
          type: 'tool-call',
          index: typeof call.index === 'number'
            ? call.index
            : 0,
          ...(typeof call.id === 'string'
            ? { id: call.id }
            : {}),
          ...(typeof call.function?.name === 'string'
            ? { name: call.function.name }
            : {}),
          ...(typeof call.function?.arguments === 'string'
            ? { argumentsDelta: call.function.arguments }
            : {}),
        }
      }
    }
  }
}

interface AnthropicContentDelta {
  type?: unknown
  text?: unknown
  partial_json?: unknown
}

async function* streamAnthropic(
  config: AiConfigDto,
  request: AiStreamRequest,
  timer: IdleTimer,
): AsyncGenerator<AiStreamChunk> {
  const system = extractSystemPrompt(request.messages)
  const conversation: Array<{ role: 'user' | 'assistant', content: string }> = []
  for (const message of request.messages) {
    if (message.role === 'system')
      continue
    const last = conversation[conversation.length - 1]
    if (last && last.role === message.role)
      last.content = `${last.content}\n\n${message.content}`
    else
      conversation.push({ role: message.role, content: message.content })
  }
  while (conversation[0]?.role === 'assistant')
    conversation.shift()

  const body: Record<string, unknown> = {
    model: config.model,
    max_tokens: MAX_OUTPUT_TOKENS,
    stream: true,
    temperature: TEMPERATURE,
    messages: conversation,
  }
  if (system)
    body.system = system
  if (request.tools && request.tools.length > 0) {
    body.tools = request.tools.map(tool => ({
      name: tool.function.name,
      description: tool.function.description,
      input_schema: tool.function.parameters,
    }))
  }

  const response = await openStream(anthropicEndpoint(config.baseUrl), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': config.apiKey,
      'anthropic-version': ANTHROPIC_VERSION,
      'accept': 'text/event-stream',
    },
    body: JSON.stringify(body),
  }, request, timer)

  for await (const payload of readSsePayloads(response, request, timer)) {
    const data = parseJsonObject(payload)
    if (!data)
      continue
    const type = data.type
    if (type === 'error')
      throw new DomainError('AI_UPSTREAM_ERROR', { reason: 'stream-error' })

    if (type === 'content_block_start') {
      const block = data.content_block
      if (block && typeof block === 'object' && (block as { type?: unknown }).type === 'tool_use') {
        const tool = block as { id?: unknown, name?: unknown }
        yield {
          type: 'tool-call',
          index: typeof data.index === 'number'
            ? data.index
            : 0,
          ...(typeof tool.id === 'string'
            ? { id: tool.id }
            : {}),
          ...(typeof tool.name === 'string'
            ? { name: tool.name }
            : {}),
        }
      }
      continue
    }
    if (type === 'content_block_delta') {
      const delta = data.delta
      if (!delta || typeof delta !== 'object')
        continue
      const content = delta as AnthropicContentDelta
      if (content.type === 'text_delta' && typeof content.text === 'string' && content.text !== '') {
        yield { type: 'text', text: content.text }
        continue
      }
      if (content.type === 'input_json_delta' && typeof content.partial_json === 'string') {
        yield {
          type: 'tool-call',
          index: typeof data.index === 'number'
            ? data.index
            : 0,
          argumentsDelta: content.partial_json,
        }
      }
    }
  }
}

function sanitizeGeminiSchema(value: unknown): unknown {
  if (Array.isArray(value))
    return value.map(sanitizeGeminiSchema)
  if (!value || typeof value !== 'object')
    return value
  const output: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (key === 'additionalProperties' || key === '$schema' || key === 'minItems' || key === 'maxItems' || key === 'default')
      continue
    output[key] = sanitizeGeminiSchema(entry)
  }
  return output
}

interface GeminiContent {
  role: 'user' | 'model'
  parts: Array<{ text: string }>
}

async function* streamGemini(
  config: AiConfigDto,
  request: AiStreamRequest,
  timer: IdleTimer,
): AsyncGenerator<AiStreamChunk> {
  const system = extractSystemPrompt(request.messages)
  const contents: GeminiContent[] = []
  for (const message of request.messages) {
    if (message.role === 'system')
      continue
    const role: GeminiContent['role'] = message.role === 'assistant'
      ? 'model'
      : 'user'
    const last = contents[contents.length - 1]
    const lastPart = last?.parts[0]
    if (last && lastPart && last.role === role) {
      lastPart.text = `${lastPart.text}\n\n${message.content}`
      continue
    }
    contents.push({
      role,
      parts: [
        { text: message.content },
      ],
    })
  }
  while (contents[0]?.role === 'model')
    contents.shift()

  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      temperature: TEMPERATURE,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
    },
  }
  if (system) {
    body.systemInstruction = {
      parts: [
        { text: system },
      ],
    }
  }
  if (request.tools && request.tools.length > 0) {
    body.tools = [
      {
        functionDeclarations: request.tools.map(tool => ({
          name: tool.function.name,
          description: tool.function.description,
          parameters: sanitizeGeminiSchema(tool.function.parameters),
        })),
      },
    ]
  }

  const response = await openStream(geminiEndpoint(config.baseUrl, config.model), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-goog-api-key': config.apiKey,
      'accept': 'text/event-stream',
    },
    body: JSON.stringify(body),
  }, request, timer)

  for await (const payload of readSsePayloads(response, request, timer)) {
    const data = parseJsonObject(payload)
    if (!data)
      continue
    if (data.error && typeof data.error === 'object')
      throw new DomainError('AI_UPSTREAM_ERROR', { reason: 'stream-error' })
    const candidates = Array.isArray(data.candidates)
      ? data.candidates
      : []
    const first = candidates[0] as { content?: { parts?: unknown } } | undefined
    const parts = Array.isArray(first?.content?.parts)
      ? first.content.parts
      : []
    for (const part of parts) {
      if (!part || typeof part !== 'object')
        continue
      const record = part as { text?: unknown, functionCall?: { name?: unknown, args?: unknown } }
      if (typeof record.text === 'string' && record.text !== '')
        yield { type: 'text', text: record.text }
      if (record.functionCall && typeof record.functionCall.name === 'string') {
        yield {
          type: 'tool-call',
          index: 0,
          name: record.functionCall.name,
          argumentsDelta: JSON.stringify(record.functionCall.args ?? {}),
        }
      }
    }
  }
}

export async function* streamAiChat(
  config: AiConfigDto,
  request: AiStreamRequest,
): AsyncGenerator<AiStreamChunk> {
  const timer = createIdleTimer(IDLE_TIMEOUT_MS)
  try {
    if (config.provider === 'anthropic') {
      yield* streamAnthropic(config, request, timer)
      return
    }
    if (config.provider === 'gemini') {
      yield* streamGemini(config, request, timer)
      return
    }
    yield* streamOpenAi(config, request, timer)
  }
  finally {
    timer.clear()
  }
}
