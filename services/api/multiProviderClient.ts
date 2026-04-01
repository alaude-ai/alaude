/**
 * Multi-provider adapter: wraps OpenAI and Gemini APIs behind an Anthropic-compatible interface.
 * Set PROVIDER_API_KEY and the model prefix routes automatically:
 *   gpt-*     → OpenAI
 *   gemini-*  → Google Gemini
 *   o1-*, o3-*, o4-* → OpenAI
 */

import type Anthropic from '@anthropic-ai/sdk'

// ─── Type helpers ─────────────────────────────────────────────────────────────

type AnthropicMessage = Anthropic.MessageParam
type AnthropicContent = Anthropic.ContentBlock
type CreateParams = Anthropic.MessageCreateParamsNonStreaming
type StreamParams = Anthropic.MessageCreateParamsStreaming

// ─── Model routing ─────────────────────────────────────────────────────────────

export function detectProvider(model: string): 'openai' | 'gemini' | 'anthropic' {
  const m = model.toLowerCase()
  if (m.startsWith('gpt-') || m.startsWith('o1') || m.startsWith('o3') || m.startsWith('o4')) return 'openai'
  if (m.startsWith('gemini')) return 'gemini'
  return 'anthropic'
}

/** True for OpenAI o-series models that accept reasoning_effort. */
function isOSeries(model: string): boolean {
  const m = model.toLowerCase()
  return m.startsWith('o1') || m.startsWith('o3') || m.startsWith('o4')
}

/**
 * Map Claude's effortValue + thinkingConfig to OpenAI's reasoning_effort.
 * Returns undefined when reasoning_effort should be omitted (gpt-* models,
 * or when no effort signal is present).
 *
 * Priority: effortValue > thinkingConfig fallback
 */
function resolveReasoningEffort(
  model: string,
  effortValue?: string | number,
  thinkingConfig?: { type: string; budgetTokens?: number },
): 'low' | 'medium' | 'high' | undefined {
  // reasoning_effort is only valid on o-series models
  if (!isOSeries(model)) return undefined

  // effortValue wins when present
  if (effortValue !== undefined) {
    if (effortValue === 'low') return 'low'
    if (effortValue === 'medium') return 'medium'
    if (effortValue === 'high' || effortValue === 'max') return 'high'
    // numeric (ant-only): mirrors convertEffortValueToLevel thresholds
    if (typeof effortValue === 'number') {
      if (effortValue <= 50) return 'low'
      if (effortValue <= 85) return 'medium'
      return 'high'
    }
  }

  // thinkingConfig fallback when effortValue is not set
  if (thinkingConfig) {
    if (thinkingConfig.type === 'disabled') return 'low'
    if (thinkingConfig.type === 'adaptive') return undefined // let model decide
    if (thinkingConfig.type === 'enabled' && thinkingConfig.budgetTokens !== undefined) {
      const b = thinkingConfig.budgetTokens
      if (b < 5000) return 'low'
      if (b < 15000) return 'medium'
      return 'high'
    }
  }

  return undefined // omit — OpenAI defaults to high
}

// ─── Tool conversion: Anthropic → OpenAI ──────────────────────────────────────

/**
 * Convert Anthropic tool definitions to OpenAI function tool format.
 * Skips server-side tools (computer_use, bash, text_editor) that have no
 * OpenAI equivalent — those have a `type` field set to the tool variant.
 */
function anthropicToolsToOpenAI(tools: any[]): any[] {
  if (!tools || tools.length === 0) return []
  return tools
    .filter(t => !t.type || t.type === 'custom') // skip server tools like computer_20241022
    .map(t => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description ?? '',
        parameters: t.input_schema ?? { type: 'object', properties: {} },
      },
    }))
}

// ─── Message conversion: Anthropic → OpenAI ───────────────────────────────────

type OpenAIMessage = { role: string; content: string | null; tool_calls?: any[]; tool_call_id?: string; name?: string }

/**
 * Extract plain text from an Anthropic content array or string.
 */
function contentToString(content: AnthropicMessage['content']): string {
  if (typeof content === 'string') return content
  return (content as any[])
    .filter((b: any) => b.type === 'text')
    .map((b: any) => b.text)
    .join('\n')
}

/**
 * Convert an Anthropic content block array to OpenAI tool_result content string.
 */
function toolResultContentToString(content: any): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .filter((b: any) => b.type === 'text')
      .map((b: any) => b.text)
      .join('\n')
  }
  return String(content ?? '')
}

/**
 * Convert Anthropic messages to OpenAI chat messages, handling:
 * - tool_use blocks in assistant messages → tool_calls
 * - tool_result blocks in user messages → role: "tool" messages
 * - mixed user messages (text + tool_results) → split into separate messages
 */
function anthropicMessagesToOpenAI(
  system: string | undefined,
  messages: AnthropicMessage[],
): OpenAIMessage[] {
  const result: OpenAIMessage[] = []

  if (system) {
    result.push({ role: 'system', content: system })
  }

  for (const msg of messages) {
    if (typeof msg.content === 'string') {
      result.push({ role: msg.role, content: msg.content })
      continue
    }

    const blocks = msg.content as any[]

    if (msg.role === 'assistant') {
      // Collect text and tool_use blocks
      const textParts: string[] = []
      const toolCalls: any[] = []

      for (const block of blocks) {
        if (block.type === 'text') {
          if (block.text) textParts.push(block.text)
        } else if (block.type === 'tool_use') {
          toolCalls.push({
            id: block.id,
            type: 'function',
            function: {
              name: block.name,
              arguments: typeof block.input === 'string'
                ? block.input
                : JSON.stringify(block.input ?? {}),
            },
          })
        }
        // skip thinking blocks etc.
      }

      const assistantMsg: OpenAIMessage = {
        role: 'assistant',
        content: textParts.join('\n') || null,
      }
      if (toolCalls.length > 0) {
        assistantMsg.tool_calls = toolCalls
      }
      result.push(assistantMsg)

    } else if (msg.role === 'user') {
      // Split into tool results (→ role: "tool") and regular text (→ role: "user")
      const toolResults: any[] = []
      const textParts: string[] = []

      for (const block of blocks) {
        if (block.type === 'tool_result') {
          toolResults.push({
            role: 'tool',
            tool_call_id: block.tool_use_id,
            content: toolResultContentToString(block.content),
          })
        } else if (block.type === 'text') {
          if (block.text) textParts.push(block.text)
        }
      }

      // Tool results come first (they follow the assistant's tool_calls)
      for (const tr of toolResults) {
        result.push(tr)
      }
      // Then any additional user text
      if (textParts.length > 0) {
        result.push({ role: 'user', content: textParts.join('\n') })
      }
    }
  }

  return result
}

// ─── Fake Anthropic response builder ──────────────────────────────────────────

function buildAnthropicResponse(
  model: string,
  text: string,
  inputTokens = 0,
  outputTokens = 0,
  toolUseBlocks: any[] = [],
): Anthropic.Message {
  const content: any[] = []
  if (text) content.push({ type: 'text', text })
  for (const t of toolUseBlocks) content.push(t)

  return {
    id: `msg_${Date.now()}`,
    type: 'message',
    role: 'assistant',
    model,
    content: content.length > 0 ? content : [{ type: 'text', text: '' }],
    stop_reason: toolUseBlocks.length > 0 ? 'tool_use' : 'end_turn',
    stop_sequence: null,
    usage: {
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 0,
    },
  } as Anthropic.Message
}

// ─── Streaming helper ──────────────────────────────────────────────────────────

/**
 * Wraps an async text generator into an Anthropic-compatible stream.
 * Supports both plain text chunks and tool_call objects emitted from the generator.
 */
function makeStream(model: string, asyncIterable: AsyncIterable<string | { type: 'tool_call_start'; index: number; id: string; name: string } | { type: 'tool_call_delta'; index: number; arguments: string } | { type: 'tool_call_end'; index: number } | { type: 'finish'; stop_reason: string } | { type: 'usage'; input_tokens: number; output_tokens: number; reasoning_tokens?: number }>) {
  let fullText = ''
  // Track tool calls: index → { id, name, arguments }
  const toolCallsMap: Record<number, { id: string; name: string; arguments: string }> = {}
  let stopReason = 'end_turn'
  // Real token counts from stream_options: {include_usage: true}
  let realInputTokens = 0
  let realOutputTokens = 0
  let realReasoningTokens = 0

  const stream = (async function* () {
    yield {
      type: 'message_start',
      message: buildAnthropicResponse(model, '', 0, 0),
    } as Anthropic.MessageStreamEvent

    // content_block index 0 is reserved for text; tool_use blocks start at 1+
    let textBlockStarted = false
    let nextBlockIndex = 0

    for await (const chunk of asyncIterable) {
      if (typeof chunk === 'string') {
        // Plain text delta
        if (!textBlockStarted) {
          yield {
            type: 'content_block_start',
            index: nextBlockIndex,
            content_block: { type: 'text', text: '' },
          } as Anthropic.MessageStreamEvent
          textBlockStarted = true
          nextBlockIndex++
        }
        fullText += chunk
        yield {
          type: 'content_block_delta',
          index: 0,
          delta: { type: 'text_delta', text: chunk },
        } as Anthropic.MessageStreamEvent
      } else if (chunk.type === 'tool_call_start') {
        // Start a new tool_use content block
        toolCallsMap[chunk.index] = { id: chunk.id, name: chunk.name, arguments: '' }
        const blockIndex = nextBlockIndex++
        // Store block index mapping
        toolCallsMap[chunk.index] = { ...toolCallsMap[chunk.index], ...(blockIndex as any) }
        yield {
          type: 'content_block_start',
          index: blockIndex,
          content_block: { type: 'tool_use', id: chunk.id, name: chunk.name, input: {} },
        } as Anthropic.MessageStreamEvent
        // Store blockIndex alongside
        ;(toolCallsMap[chunk.index] as any)._blockIndex = blockIndex
      } else if (chunk.type === 'tool_call_delta') {
        const tc = toolCallsMap[chunk.index]
        if (tc) {
          tc.arguments += chunk.arguments
          yield {
            type: 'content_block_delta',
            index: (tc as any)._blockIndex,
            delta: { type: 'input_json_delta', partial_json: chunk.arguments },
          } as Anthropic.MessageStreamEvent
        }
      } else if (chunk.type === 'tool_call_end') {
        const tc = toolCallsMap[chunk.index]
        if (tc) {
          yield {
            type: 'content_block_stop',
            index: (tc as any)._blockIndex,
          } as Anthropic.MessageStreamEvent
        }
      } else if (chunk.type === 'finish') {
        stopReason = chunk.stop_reason
      } else if (chunk.type === 'usage') {
        // Real token counts from stream_options: {include_usage: true}
        realInputTokens = chunk.input_tokens
        realOutputTokens = chunk.output_tokens
        realReasoningTokens = chunk.reasoning_tokens ?? 0
      }
    }

    // Close text block if it was opened
    if (textBlockStarted) {
      yield { type: 'content_block_stop', index: 0 } as Anthropic.MessageStreamEvent
    }

    const hasToolCalls = Object.keys(toolCallsMap).length > 0
    // Use real token counts when available, fall back to estimate
    const outputTokens = realOutputTokens > 0
      ? realOutputTokens
      : Math.ceil(fullText.length / 4)
    yield {
      type: 'message_delta',
      delta: {
        stop_reason: hasToolCalls ? 'tool_use' : stopReason,
        stop_sequence: null,
      },
      usage: { output_tokens: outputTokens },
    } as Anthropic.MessageStreamEvent
    yield { type: 'message_stop' } as Anthropic.MessageStreamEvent
  })()

  const fakeResponse = new Response(null, {
    status: 200,
    headers: { 'content-type': 'text/event-stream', 'x-request-id': `multi-${Date.now()}` },
  })

  const fakeController = {}

  return Object.assign(stream, {
    controller: fakeController,
    finalMessage: async () => {
      const toolUseBlocks = Object.values(toolCallsMap).map(tc => ({
        type: 'tool_use',
        id: tc.id,
        name: tc.name,
        input: (() => { try { return JSON.parse(tc.arguments) } catch { return {} } })(),
      }))
      return buildAnthropicResponse(model, fullText, realInputTokens, realOutputTokens, toolUseBlocks)
    },
    withResponse: () => Promise.resolve({
      data: Object.assign(stream, { controller: fakeController }),
      response: fakeResponse,
      request_id: `multi-${Date.now()}`,
    }),
  })
}

// ─── OpenAI adapter ────────────────────────────────────────────────────────────

function capMaxTokens(model: string, requested: number): number {
  const m = model.toLowerCase()
  if (m.startsWith('gpt-4o') || m.startsWith('gpt-4-turbo')) return Math.min(requested, 16384)
  if (m.startsWith('gpt-4.1') || m.startsWith('gpt-4.5')) return Math.min(requested, 32768)
  if (m.startsWith('gpt-5') || m.startsWith('o1') || m.startsWith('o3') || m.startsWith('o4')) return Math.min(requested, 32768)
  return Math.min(requested, 16384)
}

function useCompletionTokens(model: string): boolean {
  const m = model.toLowerCase()
  return m.startsWith('gpt-5') || m.startsWith('o1') || m.startsWith('o3') || m.startsWith('o4')
}

async function openAICreate(params: CreateParams): Promise<Anthropic.Message> {
  const { OpenAI } = await import('openai')
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })

  const messages = anthropicMessagesToOpenAI(
    typeof params.system === 'string' ? params.system : undefined,
    params.messages as AnthropicMessage[],
  )

  const tokenParam = useCompletionTokens(params.model)
    ? { max_completion_tokens: capMaxTokens(params.model, params.max_tokens ?? 4096) }
    : { max_tokens: capMaxTokens(params.model, params.max_tokens ?? 4096) }

  const openAITools = anthropicToolsToOpenAI((params as any).tools ?? [])
  const reasoningEffort = resolveReasoningEffort(
    params.model,
    (params as any).effortValue,
    (params as any).thinkingConfig,
  )

  const res = await client.chat.completions.create({
    model: params.model,
    messages: messages as any,
    ...tokenParam,
    temperature: (params as any).temperature ?? 1,
    ...(openAITools.length > 0 ? { tools: openAITools, tool_choice: 'auto' } : {}),
    ...(reasoningEffort !== undefined ? { reasoning_effort: reasoningEffort } : {}),
  } as any)

  const choice = res.choices[0]
  const text = choice?.message?.content ?? ''
  const toolCalls = choice?.message?.tool_calls ?? []

  // Convert OpenAI tool_calls back to Anthropic tool_use blocks
  const toolUseBlocks = toolCalls.map((tc: any) => ({
    type: 'tool_use',
    id: tc.id,
    name: tc.function.name,
    input: (() => { try { return JSON.parse(tc.function.arguments) } catch { return {} } })(),
  }))

  return buildAnthropicResponse(
    params.model,
    text,
    res.usage?.prompt_tokens ?? 0,
    res.usage?.completion_tokens ?? 0,
    toolUseBlocks,
  )
}

function openAIStream(params: StreamParams) {
  type StreamChunk =
    | string
    | { type: 'tool_call_start'; index: number; id: string; name: string }
    | { type: 'tool_call_delta'; index: number; arguments: string }
    | { type: 'tool_call_end'; index: number }
    | { type: 'finish'; stop_reason: string }
    | { type: 'usage'; input_tokens: number; output_tokens: number; reasoning_tokens?: number }

  async function* gen(): AsyncIterable<StreamChunk> {
    const { OpenAI } = await import('openai')
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })

    const messages = anthropicMessagesToOpenAI(
      typeof params.system === 'string' ? params.system : undefined,
      params.messages as AnthropicMessage[],
    )

    const tokenParam = useCompletionTokens(params.model)
      ? { max_completion_tokens: capMaxTokens(params.model, params.max_tokens ?? 4096) }
      : { max_tokens: capMaxTokens(params.model, params.max_tokens ?? 4096) }

    const openAITools = anthropicToolsToOpenAI((params as any).tools ?? [])
    const reasoningEffort = resolveReasoningEffort(
      params.model,
      (params as any).effortValue,
      (params as any).thinkingConfig,
    )

    const stream = await client.chat.completions.create({
      model: params.model,
      messages: messages as any,
      ...tokenParam,
      stream: true,
      stream_options: { include_usage: true },
      ...(openAITools.length > 0 ? { tools: openAITools, tool_choice: 'auto' } : {}),
      ...(reasoningEffort !== undefined ? { reasoning_effort: reasoningEffort } : {}),
    } as any)

    // Track which tool_call indices we've already started
    const startedToolCalls = new Set<number>()

    for await (const chunk of stream) {
      // Usage chunk arrives as a final chunk with choices: [] when
      // stream_options: {include_usage: true} is set
      if (chunk.usage && (!chunk.choices || chunk.choices.length === 0)) {
        yield {
          type: 'usage',
          input_tokens: chunk.usage.prompt_tokens ?? 0,
          output_tokens: chunk.usage.completion_tokens ?? 0,
          reasoning_tokens: (chunk.usage as any).completion_tokens_details?.reasoning_tokens ?? 0,
        }
        continue
      }

      const choice = chunk.choices?.[0]
      if (!choice) continue

      const delta = choice.delta

      // Text delta
      if (delta?.content) {
        yield delta.content
      }

      // Tool call deltas
      if (delta?.tool_calls) {
        for (const tc of delta.tool_calls) {
          const idx = tc.index ?? 0

          // First time we see this index → emit start event
          if (!startedToolCalls.has(idx)) {
            startedToolCalls.add(idx)
            yield {
              type: 'tool_call_start',
              index: idx,
              id: tc.id ?? `call_${Date.now()}_${idx}`,
              name: tc.function?.name ?? '',
            }
          }

          // Argument delta
          if (tc.function?.arguments) {
            yield {
              type: 'tool_call_delta',
              index: idx,
              arguments: tc.function.arguments,
            }
          }
        }
      }

      // Finish reason
      if (choice.finish_reason) {
        // Close all open tool call blocks
        for (const idx of startedToolCalls) {
          yield { type: 'tool_call_end', index: idx }
        }
        const stopReason = choice.finish_reason === 'tool_calls' ? 'tool_use' : 'end_turn'
        yield { type: 'finish', stop_reason: stopReason }
      }
    }
  }

  return makeStream(params.model, gen())
}

// ─── Gemini adapter ────────────────────────────────────────────────────────────

async function geminiCreate(params: CreateParams): Promise<Anthropic.Message> {
  const { GoogleGenAI } = await import('@google/genai')
  const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY })

  const messages = anthropicMessagesToOpenAI(
    typeof params.system === 'string' ? params.system : undefined,
    params.messages as AnthropicMessage[],
  )

  const systemMsg = messages.find(m => m.role === 'system')?.content
  const chatMessages = messages
    .filter(m => m.role !== 'system')
    .map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }))

  const res = await client.models.generateContent({
    model: params.model,
    contents: chatMessages as any,
    ...(systemMsg ? { systemInstruction: systemMsg } : {}),
    generationConfig: { maxOutputTokens: params.max_tokens ?? 4096 },
  })

  const text = res.text ?? ''
  return buildAnthropicResponse(params.model, text)
}

function geminiStream(params: StreamParams) {
  async function* gen() {
    const { GoogleGenAI } = await import('@google/genai')
    const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY })

    const messages = anthropicMessagesToOpenAI(
      typeof params.system === 'string' ? params.system : undefined,
      params.messages as AnthropicMessage[],
    )
    const systemMsg = messages.find(m => m.role === 'system')?.content
    const chatMessages = messages
      .filter(m => m.role !== 'system')
      .map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }))

    const stream = await client.models.generateContentStream({
      model: params.model,
      contents: chatMessages as any,
      ...(systemMsg ? { systemInstruction: systemMsg } : {}),
      generationConfig: { maxOutputTokens: params.max_tokens ?? 4096 },
    })

    for await (const chunk of stream) {
      const text = chunk.text ?? ''
      if (text) yield text
    }
  }
  return makeStream(params.model, gen())
}

// ─── Proxy client factory ──────────────────────────────────────────────────────

export function createMultiProviderProxy(anthropicClient: Anthropic): Anthropic {
  const originalCreate = anthropicClient.messages.create.bind(anthropicClient.messages)
  const originalBetaCreate = (anthropicClient as any).beta.messages.create.bind((anthropicClient as any).beta.messages)

  function makeProxiedCreate(fallback: (params: any, options?: any) => any) {
    return (params: any, options?: any): any => {
      const provider = detectProvider(params.model ?? '')

      if (provider === 'openai' || provider === 'gemini') {
        if (params.stream) {
          const streamResult = provider === 'openai' ? openAIStream(params) : geminiStream(params)
          const fakeResponse = new Response(null, {
            status: 200,
            headers: { 'content-type': 'text/event-stream', 'x-request-id': `multi-${Date.now()}` },
          })
          const thenable = {
            then: (resolve: any, reject: any) => Promise.resolve(streamResult).then(resolve, reject),
            catch: (reject: any) => Promise.resolve(streamResult).catch(reject),
            withResponse: () => Promise.resolve({
              data: streamResult,
              response: fakeResponse,
              request_id: `multi-${Date.now()}`,
            }),
            finalMessage: streamResult.finalMessage,
          }
          return thenable
        }
        return provider === 'openai' ? openAICreate(params) : geminiCreate(params)
      }

      return fallback(params, options)
    }
  }

  const proxiedCreate = makeProxiedCreate(originalCreate)
  const proxiedBetaCreate = makeProxiedCreate(originalBetaCreate)

  const makeMessagesProxy = (msgTarget: any, createFn: (params: any, options?: any) => any) =>
    new Proxy(msgTarget, {
      get(m, msgProp) {
        if (msgProp === 'create') return createFn
        return (m as any)[msgProp]
      },
    })

  return new Proxy(anthropicClient, {
    get(target, prop) {
      if (prop === 'messages') return makeMessagesProxy(target.messages, proxiedCreate)
      if (prop === 'beta') {
        return new Proxy((target as any).beta, {
          get(betaTarget, betaProp) {
            if (betaProp === 'messages') return makeMessagesProxy(betaTarget.messages, proxiedBetaCreate)
            return (betaTarget as any)[betaProp]
          },
        })
      }
      return (target as any)[prop]
    },
  })
}
