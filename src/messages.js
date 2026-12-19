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
