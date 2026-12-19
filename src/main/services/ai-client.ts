/**
 * Streaming chat client for the user-configured AI endpoint: OpenAI-compatible and Anthropic Messages.
 *
 * Written against plain HTTP and SSE so no vendor SDK is needed; every provider is normalized into
 * text deltas and tool-call deltas, which the caller accumulates into one proposal. The timeout is
 * an idle timeout reset on every network read, and abort signals cancel the upstream call at once.
 * Also owns the one-shot endpoint check used before saving an AI config.
 */

import type { AiConfigDto, ScriptAiUsageDto } from '@shared/types'
import { resolveAiModelLimits } from '@shared/ai/tokens'
import { DomainError } from './errors'

export interface AiToolCall {
  id: string
  name: string
  arguments: string
}

export type AiChatMessage
  = | { role: 'system', content: string, cacheBreakpoint?: boolean }
    | { role: 'user', content: string, cacheBreakpoint?: boolean }
    | { role: 'assistant', content: string, toolCalls?: AiToolCall[], cacheBreakpoint?: boolean }
    | { role: 'tool', toolCallId: string, name?: string, content: string }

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
    | { type: 'usage', usage: ScriptAiUsageDto }

export interface AiStreamRequest {
  messages: AiChatMessage[]
  tools?: AiToolDefinition[]
  signal: AbortSignal
  /** Overrides the configured/model max output for one request (e.g. a compact summary). */
  maxOutputTokens?: number
}

const IDLE_TIMEOUT_MS = 120_000
const VERIFY_TIMEOUT_MS = 15_000
const TEMPERATURE = 0.8
const ANTHROPIC_VERSION = '2023-06-01'

function requestMaxOutputTokens(config: AiConfigDto, request: AiStreamRequest): number {
  return request.maxOutputTokens ?? config.maxOutputTokens ?? resolveAiModelLimits(config.model).maxOutputTokens
}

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

function upstreamError(status: number, retryAfterMs?: number): DomainError {
  const details: Record<string, unknown> = { status }
  if (retryAfterMs !== undefined)
    details.retryAfterMs = retryAfterMs
  if (status === 429)
    return new DomainError('AI_RATE_LIMITED', details)
  return new DomainError('AI_UPSTREAM_ERROR', details)
}

function isToolUnsupportedError(status: number, body: string): boolean {
  if (status !== 400 && status !== 404 && status !== 422 && status !== 501)
    return false
  const lower = body.toLowerCase()
  if (!lower.includes('tool') && !lower.includes('function'))
    return false
  return /not supported|unsupported|does not support|doesn't support|not allowed|not permitted|unrecognized|unknown|unexpected|extra inputs|invalid/u.test(lower)
}

const CONTEXT_OVERFLOW_PATTERN = /context[_\s-]?(?:length|window)|maximum context|prompt is too long|prompt too long|input is too long|input length|too many tokens|tokens? exceed|exceeds? (?:the )?(?:context|maximum|max)|reduce the length|request too large|context.*exceed|exceed.*context/iu

export function isContextOverflowError(status: number, body: string): boolean {
  if (status !== 400 && status !== 413 && status !== 422)
    return false
  return CONTEXT_OVERFLOW_PATTERN.test(body)
}

function networkError(cause: unknown): DomainError {
  return new DomainError('AI_UPSTREAM_ERROR', {
    reason: 'network',
    cause: cause instanceof Error
      ? cause.message
      : String(cause),
  })
}

const ERROR_BODY_LIMIT = 2048

function parseRetryAfter(value: unknown, now = Date.now()): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0)
    return Math.ceil(value * 1000)
  if (typeof value !== 'string')
    return undefined
  const trimmed = value.trim()
  if (trimmed === '')
    return undefined
  const seconds = Number(trimmed)
  if (Number.isFinite(seconds) && seconds >= 0)
    return Math.ceil(seconds * 1000)
  const timestamp = Date.parse(trimmed)
  if (Number.isFinite(timestamp))
    return Math.max(0, timestamp - now)
  return undefined
}

function retryAfterFromBody(body: string): number | undefined {
  const parsed = parseJsonObject(body)
  if (!parsed)
    return undefined
  const candidates: unknown[] = [
    parsed.retry_after,
    parsed.retryAfter,
  ]
  const nested = parsed.error
  if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
    const record = nested as Record<string, unknown>
    candidates.push(record.retry_after, record.retryAfter)
  }
  for (const candidate of candidates) {
    const parsedMs = parseRetryAfter(candidate)
    if (parsedMs !== undefined)
      return parsedMs
  }
  return undefined
}

async function readErrorBody(response: Response): Promise<string> {
  const body = response.body
  if (!body)
    return ''
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  try {
    while (text.length < ERROR_BODY_LIMIT) {
      const { value, done } = await reader.read()
      if (done)
        break
      text += decoder.decode(value, { stream: true })
    }
  }
  catch {
  }
  finally {
    await reader.cancel().catch(() => {})
  }
  return text.slice(0, ERROR_BODY_LIMIT)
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
    const headerDelay = parseRetryAfter(response.headers.get('retry-after'))
    const body = await readErrorBody(response)
    const retryAfterMs = headerDelay ?? retryAfterFromBody(body)
    if (isContextOverflowError(response.status, body)) {
      throw new DomainError('AI_CONTEXT_OVERFLOW', {
        status: response.status,
        ...(retryAfterMs !== undefined
          ? { retryAfterMs }
          : {}),
      })
    }
    if (request.tools && request.tools.length > 0 && isToolUnsupportedError(response.status, body)) {
      throw new DomainError('AI_UPSTREAM_ERROR', {
        status: response.status,
        reason: 'tools-unsupported',
        ...(retryAfterMs !== undefined
          ? { retryAfterMs }
          : {}),
      })
    }
    if ((response.status === 400 || response.status === 422)
      && /stream[_-]?options|include[_-]?usage/iu.test(body)) {
      throw new DomainError('AI_UPSTREAM_ERROR', {
        status: response.status,
        reason: 'stream-options-unsupported',
      })
    }
    throw upstreamError(response.status, retryAfterMs)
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

function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined
}

function parseOpenAiUsage(value: unknown): ScriptAiUsageDto | null {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return null
  const record = value as Record<string, unknown>
  const usage: ScriptAiUsageDto = {}
  const inputTokens = finiteNumber(record.prompt_tokens)
  const outputTokens = finiteNumber(record.completion_tokens)
  const totalTokens = finiteNumber(record.total_tokens)
  if (inputTokens !== undefined) {
    usage.inputTokens = inputTokens
    usage.promptTokens = inputTokens
  }
  if (outputTokens !== undefined)
    usage.outputTokens = outputTokens
  if (totalTokens !== undefined)
    usage.totalTokens = totalTokens
  const details = record.prompt_tokens_details
  let cached: number | undefined
  if (details && typeof details === 'object' && !Array.isArray(details))
    cached = finiteNumber((details as Record<string, unknown>).cached_tokens)
  if (cached === undefined)
    cached = finiteNumber(record.prompt_cache_hit_tokens)
  if (cached !== undefined)
    usage.cachedTokens = cached
  if (usage.totalTokens === undefined && usage.inputTokens !== undefined && usage.outputTokens !== undefined)
    usage.totalTokens = usage.inputTokens + usage.outputTokens
  return Object.keys(usage).length > 0
    ? usage
    : null
}

function toOpenAiMessages(messages: AiChatMessage[]): Record<string, unknown>[] {
  const result: Record<string, unknown>[] = []
  const systemParts: string[] = []
  const flushSystem = (): void => {
    if (systemParts.length === 0)
      return
    result.push({
      role: 'system',
      content: systemParts.join('\n\n'),
    })
    systemParts.length = 0
  }
  for (const message of messages) {
    if (message.role === 'system') {
      systemParts.push(message.content)
      continue
    }
    flushSystem()
    if (message.role === 'assistant') {
      if (message.toolCalls && message.toolCalls.length > 0) {
        result.push({
          role: 'assistant',
          content: message.content === ''
            ? null
            : message.content,
          tool_calls: message.toolCalls.map(call => ({
            id: call.id,
            type: 'function',
            function: {
              name: call.name,
              arguments: call.arguments,
            },
          })),
        })
      }
      else {
        result.push({ role: 'assistant', content: message.content })
      }
      continue
    }
    if (message.role === 'tool') {
      result.push({
        role: 'tool',
        tool_call_id: message.toolCallId,
        content: message.content,
      })
      continue
    }
    result.push({ role: message.role, content: message.content })
  }
  flushSystem()
  return result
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
    messages: toOpenAiMessages(request.messages),
    stream: true,
    stream_options: { include_usage: true },
    max_tokens: requestMaxOutputTokens(config, request),
    temperature: TEMPERATURE,
  }
  if (request.tools && request.tools.length > 0) {
    body.tools = request.tools
    body.tool_choice = 'auto'
  }

  const headers = {
    'content-type': 'application/json',
    'authorization': `Bearer ${config.apiKey}`,
    'accept': 'text/event-stream',
  }
  let response: Response
  try {
    response = await openStream(openAiEndpoint(config.baseUrl), {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    }, request, timer)
  }
  catch (cause) {
    if (!(cause instanceof DomainError)
      || cause.apiName !== 'AI_UPSTREAM_ERROR'
      || cause.details.reason !== 'stream-options-unsupported') {
      throw cause
    }
    delete body.stream_options
    response = await openStream(openAiEndpoint(config.baseUrl), {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    }, request, timer)
  }

  for await (const payload of readSsePayloads(response, request, timer)) {
    if (payload === '[DONE]')
      return
    const chunk = parseJsonObject(payload)
    if (!chunk)
      continue
    const usage = parseOpenAiUsage(chunk.usage)
    if (usage)
      yield { type: 'usage', usage }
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

interface AnthropicConversationEntry {
  role: 'user' | 'assistant'
  content: Record<string, unknown>[]
}

function parseAnthropicToolInput(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : {}
  }
  catch {
    return {}
  }
}

function markCacheBreakpoint(blocks: Record<string, unknown>[]): void {
  const last = blocks[blocks.length - 1]
  if (last)
    last.cache_control = { type: 'ephemeral' }
}

function toAnthropicMessages(messages: AiChatMessage[]): AnthropicConversationEntry[] {
  const conversation: AnthropicConversationEntry[] = []
  function pushBlocks(role: 'user' | 'assistant', blocks: Record<string, unknown>[]): void {
    if (blocks.length === 0)
      return
    const last = conversation[conversation.length - 1]
    if (last && last.role === role) {
      last.content.push(...blocks)
    }
    else {
      conversation.push({
        role,
        content: [...blocks],
      })
    }
  }

  for (const message of messages) {
    if (message.role === 'system')
      continue
    if (message.role === 'user') {
      const blocks: Record<string, unknown>[] = [
        {
          type: 'text',
          text: message.content,
        },
      ]
      if (message.cacheBreakpoint)
        markCacheBreakpoint(blocks)
      pushBlocks('user', blocks)
      continue
    }
    if (message.role === 'assistant') {
      const blocks: Record<string, unknown>[] = []
      if (message.content !== '')
        blocks.push({ type: 'text', text: message.content })
      for (const call of message.toolCalls ?? []) {
        blocks.push({
          type: 'tool_use',
          id: call.id,
          name: call.name,
          input: parseAnthropicToolInput(call.arguments),
        })
      }
      if (message.cacheBreakpoint)
        markCacheBreakpoint(blocks)
      pushBlocks('assistant', blocks)
      continue
    }
    pushBlocks('user', [
      {
        type: 'tool_result',
        tool_use_id: message.toolCallId,
        content: message.content,
      },
    ])
  }
  while (conversation[0]?.role === 'assistant')
    conversation.shift()
  return conversation
}

function buildAnthropicSystem(messages: AiChatMessage[]): Record<string, unknown>[] {
  const blocks: Record<string, unknown>[] = []
  for (const message of messages) {
    if (message.role !== 'system' || message.content === '')
      continue
    blocks.push({
      type: 'text',
      text: message.content,
      ...(message.cacheBreakpoint
        ? {
            cache_control: { type: 'ephemeral' },
          }
        : {}),
    })
  }
  return blocks
}

async function* streamAnthropic(
  config: AiConfigDto,
  request: AiStreamRequest,
  timer: IdleTimer,
): AsyncGenerator<AiStreamChunk> {
  const system = buildAnthropicSystem(request.messages)
  const conversation = toAnthropicMessages(request.messages)

  const body: Record<string, unknown> = {
    model: config.model,
    max_tokens: requestMaxOutputTokens(config, request),
    stream: true,
    temperature: TEMPERATURE,
    messages: conversation,
  }
  if (system.length > 0)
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

  const usage: ScriptAiUsageDto = {}
  const applyUsage = (value: unknown): boolean => {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return false
    const record = value as Record<string, unknown>
    let changed = false
    const input = finiteNumber(record.input_tokens)
    if (input !== undefined) {
      usage.inputTokens = input
      changed = true
    }
    const output = finiteNumber(record.output_tokens)
    if (output !== undefined) {
      usage.outputTokens = output
      changed = true
    }
    const cached = finiteNumber(record.cache_read_input_tokens)
    if (cached !== undefined) {
      usage.cachedTokens = cached
      changed = true
    }
    const cacheCreation = finiteNumber(record.cache_creation_input_tokens)
    if (cacheCreation !== undefined) {
      usage.cacheCreationTokens = cacheCreation
      changed = true
    }
    if (changed) {
      const prompt = (usage.inputTokens ?? 0) + (usage.cachedTokens ?? 0) + (usage.cacheCreationTokens ?? 0)
      usage.promptTokens = prompt
      const total = prompt + (usage.outputTokens ?? 0)
      if (total > 0)
        usage.totalTokens = total
    }
    return changed
  }

  for await (const payload of readSsePayloads(response, request, timer)) {
    const data = parseJsonObject(payload)
    if (!data)
      continue
    const type = data.type
    if (type === 'error')
      throw new DomainError('AI_UPSTREAM_ERROR', { reason: 'stream-error' })

    if (type === 'message_start') {
      const message = data.message
      if (message && typeof message === 'object' && !Array.isArray(message)
        && applyUsage((message as Record<string, unknown>).usage)) {
        yield {
          type: 'usage',
          usage: { ...usage },
        }
      }
      continue
    }
    if (type === 'message_delta') {
      if (applyUsage(data.usage)) {
        yield {
          type: 'usage',
          usage: { ...usage },
        }
      }
      continue
    }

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
    yield* streamOpenAi(config, request, timer)
  }
  finally {
    timer.clear()
  }
}

const RETRYABLE_STATUSES = new Set([
  408,
  409,
  425,
  429,
  500,
  502,
  503,
  504,
  529,
])

export interface AiRetryAdvice {
  retryable: boolean
  retryAfterMs?: number
  timeout?: boolean
}

export function aiRetryAdvice(cause: unknown): AiRetryAdvice {
  if (!(cause instanceof DomainError))
    return { retryable: false }
  const retryAfterMs = typeof cause.details.retryAfterMs === 'number' && Number.isFinite(cause.details.retryAfterMs)
    ? Math.max(0, cause.details.retryAfterMs)
    : undefined
  const withDelay = retryAfterMs !== undefined
    ? { retryAfterMs }
    : {}
  if (cause.apiName === 'AI_TIMEOUT')
    return { retryable: true, timeout: true, ...withDelay }
  if (cause.apiName === 'AI_RATE_LIMITED')
    return { retryable: true, ...withDelay }
  if (cause.apiName !== 'AI_UPSTREAM_ERROR')
    return { retryable: false }
  const status = typeof cause.details.status === 'number'
    ? cause.details.status
    : undefined
  const reason = typeof cause.details.reason === 'string'
    ? cause.details.reason
    : undefined
  const retryable = (status !== undefined && RETRYABLE_STATUSES.has(status))
    || reason === 'network'
    || reason === 'stream'
    || reason === 'empty-body'
  return { retryable, ...withDelay }
}

interface AiVerifyRequest {
  url: string
  headers: Record<string, string>
  body: Record<string, unknown>
}

function buildVerifyRequest(config: AiConfigDto): AiVerifyRequest {
  if (config.provider === 'anthropic') {
    return {
      url: anthropicEndpoint(config.baseUrl),
      headers: {
        'content-type': 'application/json',
        'x-api-key': config.apiKey,
        'anthropic-version': ANTHROPIC_VERSION,
      },
      body: {
        model: config.model,
        max_tokens: 1,
        messages: [
          { role: 'user', content: 'ping' },
        ],
      },
    }
  }
  return {
    url: openAiEndpoint(config.baseUrl),
    headers: {
      'content-type': 'application/json',
      'authorization': `Bearer ${config.apiKey}`,
    },
    body: {
      model: config.model,
      messages: [
        { role: 'user', content: 'ping' },
      ],
      stream: false,
    },
  }
}

function verifyFailure(field: 'baseUrl' | 'apiKey' | 'model', reason: string): DomainError {
  return new DomainError('INVALID_AI_CONFIG', { field, reason })
}

function classifyVerifyFailure(status: number, body: string): DomainError {
  if (status === 429)
    return new DomainError('AI_RATE_LIMITED', { status })
  if (status >= 500)
    return new DomainError('AI_UPSTREAM_ERROR', { status })
  if (status === 401 || status === 403)
    return verifyFailure('apiKey', 'unauthorized')

  const lower = body.toLowerCase()
  if (lower.includes('api key') || lower.includes('api_key') || lower.includes('api-key'))
    return verifyFailure('apiKey', 'unauthorized')
  if (status === 404) {
    return lower.includes('model')
      ? verifyFailure('model', 'not-found')
      : verifyFailure('baseUrl', 'not-found')
  }
  if (status === 400)
    return verifyFailure('model', 'invalid')
  return new DomainError('AI_UPSTREAM_ERROR', { status })
}

/**
 * Sends one minimal completion request to prove the URL, key and model all work.
 *
 * Failures carry the offending field in `details.field`; network and timeout errors point at
 * `baseUrl` because the endpoint could not be reached at all.
 */
export async function verifyAiConfig(config: AiConfigDto): Promise<void> {
  const request = buildVerifyRequest(config)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), VERIFY_TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch(request.url, {
      method: 'POST',
      headers: request.headers,
      body: JSON.stringify(request.body),
      signal: controller.signal,
    })
  }
  catch {
    throw controller.signal.aborted
      ? verifyFailure('baseUrl', 'timeout')
      : verifyFailure('baseUrl', 'network')
  }
  finally {
    clearTimeout(timer)
  }

  if (!response.ok) {
    const body = await response.text().catch(() => '')
    throw classifyVerifyFailure(response.status, body)
  }
  await response.body?.cancel().catch(() => {})
}
