/**
 * Durable message helpers compliant with DSH Session Format v4.
 *
 * Messages emitted by plugins must carry a producer-owned `source.kind`
 * (`plugin:dsh-orchestrator`, never bare `plugin`), a UUID `id`, and be
 * deeply frozen before entering the session log.
 */
import { randomUUID } from 'node:crypto'
import { PLUGIN_SOURCE } from './config.js'

function deepFreeze(value) {
  if (value === null || typeof value !== 'object') return value
  if (!Object.isFrozen(value)) Object.freeze(value)
  for (const key of Object.keys(value)) {
    deepFreeze(value[key])
  }
  return value
}

/**
 * Build a deep-frozen UserMessage tagged with `plugin:dsh-orchestrator`.
 */
export function createPluginUserMessage(text) {
  return deepFreeze({
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text: String(text) }],
    source: { ...PLUGIN_SOURCE },
  })
}

/**
 * Return true for genuine user-authored messages (not plugin handoff messages).
 */
export function isRealUserMessage(msg) {
  if (!msg || typeof msg !== 'object') return false
  if (msg.role !== 'user') return false
  return msg.source?.kind !== PLUGIN_SOURCE.kind
}

/**
 * Return true when a user message consists solely of text blocks (no images or attachments).
 */
export function isTextOnlyUserMessage(msg) {
  if (!isRealUserMessage(msg)) return false
  if (typeof msg.content === 'string') return true
  if (!Array.isArray(msg.content) || msg.content.length === 0) return false
  return msg.content.every((block) => block && block.type === 'text' && typeof block.text === 'string')
}

/**
 * Extract trimmed plain text from a user message's content blocks.
 */
export function extractUserMessageText(msg) {
  if (!msg || typeof msg !== 'object') return ''
  if (typeof msg.content === 'string') return msg.content.trim()
  if (!Array.isArray(msg.content)) return ''
  return msg.content
    .filter((block) => block && block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join('\n')
    .trim()
}

const PURE_COMMIT_PUSH_RE = /^(?:(?:请|帮我|直接|先|顺便|帮忙|麻烦)\s*)*(?:(?:提交(?:一下|代码|改动|并推送|推送|且推送)?|推送(?:一下|代码|上去)?|git\s+(?:commit|push)(?:\s+[^\n]{0,60})?|commit(?:\s*(?:&|and|\+|\/)\s*push)?|push(?:\s+(?:it|now|changes))?))[\s!！。.,，?？]*$/i

const PURE_CONTINUE_RE = /^(?:(?:好的?|行|可以|嗯|ok|yes|yep|sure)[,，!！。.\s]*)?(?:继续(?:执行|改|实现|完成)?|执行吧?|开始(?:执行|实现|改代码|动手)?|按(?:这个|上面|计划|方案)(?:来|做|执行|改)|动手吧?|continue|proceed|go\s+ahead|do\s+it|carry\s+on|execute(?:\s+the\s+plan)?)[\s!！。.,，]*$/i

/**
 * Classify short, unambiguous routine user messages that can skip the Planner
 * and run directly on the Executor model without losing plan quality.
 *
 * Returns `'commit_push'`, `'continue_plan'`, or `null`.
 */
export function classifyFastTrackIntent(text, { hasActivePlan = false } = {}) {
  const trimmed = String(text ?? '').trim()
  if (!trimmed || trimmed.length > 80 || trimmed.includes('\n')) return null
  if (PURE_COMMIT_PUSH_RE.test(trimmed)) return 'commit_push'
  if (hasActivePlan && PURE_CONTINUE_RE.test(trimmed)) return 'continue_plan'
  return null
}
