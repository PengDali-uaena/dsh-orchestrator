/**
 * Configuration schema and shared identifiers for dsh-orchestrator.
 *
 * Every editable field is marked `.volatile()` so DSH's settings service
 * projects it into `settings.describe()` and accepts live edits from the
 * Plugins configuration page without restarting or remounting.
 */
import z from '@deepseek-ai/schemastery'

export const PLUGIN_NAME = 'dsh-orchestrator'
export const VIRTUAL_PROVIDER_ID = 'dsh-orchestrator'
export const VIRTUAL_PROVIDER_NAME = 'Orchestrator'
export const VIRTUAL_MODEL_ID = 'orchestrator'
export const VIRTUAL_MODEL_NAME = 'Orchestrator (Plan + Execute)'
export const PLUGIN_SOURCE = Object.freeze({ kind: 'plugin:dsh-orchestrator' })

export const DEFAULT_CONFIG = Object.freeze({
  plannerProvider: '',
  plannerModel: '',
  plannerReasoningEffort: '',
  executorProvider: '',
  executorModel: '',
  executorReasoningEffort: '',
  allowReadOnlyShell: true,
  planRemindAfterSteps: 8,
  reviewEverySteps: 12,
  reviewOnComplete: false,
  fastTrackRoutineTurns: true,
})

export const Config = z.object({
  plannerProvider: z.string()
    .default(DEFAULT_CONFIG.plannerProvider)
    .description('Active provider ID used for the Orchestrator (planning) model.')
    .volatile(),
  plannerModel: z.string()
    .default(DEFAULT_CONFIG.plannerModel)
    .description('Model ID used for the Orchestrator (planning) phase.')
    .volatile(),
  plannerReasoningEffort: z.string()
    .default(DEFAULT_CONFIG.plannerReasoningEffort)
    .description('Optional reasoning effort for the Orchestrator model.')
    .volatile(),
  executorProvider: z.string()
    .default(DEFAULT_CONFIG.executorProvider)
    .description('Active provider ID used for the Executor (execution) model.')
    .volatile(),
  executorModel: z.string()
    .default(DEFAULT_CONFIG.executorModel)
    .description('Model ID used for the Executor (execution) phase.')
    .volatile(),
  executorReasoningEffort: z.string()
    .default(DEFAULT_CONFIG.executorReasoningEffort)
    .description('Optional reasoning effort for the Executor model.')
    .volatile(),
  allowReadOnlyShell: z.boolean()
    .default(DEFAULT_CONFIG.allowReadOnlyShell)
    .description('Allow read-only shell commands during the planning phase while blocking mutating commands.')
    .volatile(),
  planRemindAfterSteps: z.number()
    .min(0)
    .max(200)
    .step(1)
    .default(DEFAULT_CONFIG.planRemindAfterSteps)
    .description('Remind the planner to wrap up and call orchestrator_exit_plan_mode after this many planning steps (0 disables).')
    .volatile(),
  reviewEverySteps: z.number()
    .min(0)
    .max(200)
    .step(1)
    .default(DEFAULT_CONFIG.reviewEverySteps)
    .description('Remind the executor to hand back for a plan review after this many execution steps (0 disables).')
    .volatile(),
  reviewOnComplete: z.boolean()
    .default(DEFAULT_CONFIG.reviewOnComplete)
    .description('Automatically trigger a planner review turn when an execution turn completes naturally.')
    .volatile(),
  fastTrackRoutineTurns: z.boolean()
    .default(DEFAULT_CONFIG.fastTrackRoutineTurns)
    .description('Route pure commit/push commands and plan continuation confirmations directly to the Executor model without a planning turn.')
    .volatile(),
})

const VOLATILE_WRITE = Symbol.for('cosmokit.volatile.write')

function unwrapVolatile(value) {
  if (value && typeof value === 'object' && VOLATILE_WRITE in value && typeof value.get === 'function') {
    return value.get()
  }
  return value
}

function readString(value) {
  const raw = unwrapVolatile(value)
  return typeof raw === 'string' ? raw.trim() : ''
}

function readBoolean(value, fallback) {
  const raw = unwrapVolatile(value)
  return typeof raw === 'boolean' ? raw : fallback
}

function readNonNegativeInt(value, fallback) {
  const raw = unwrapVolatile(value)
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0) return fallback
  return Math.min(200, Math.floor(n))
}

/**
 * Normalize a raw config object (or volatile reference) into a clean snapshot.
 */
export function resolveConfig(raw) {
  const cfg = raw && typeof raw === 'object' ? raw : {}
  return {
    plannerProvider: readString(cfg.plannerProvider),
    plannerModel: readString(cfg.plannerModel),
    plannerReasoningEffort: readString(cfg.plannerReasoningEffort),
    executorProvider: readString(cfg.executorProvider),
    executorModel: readString(cfg.executorModel),
    executorReasoningEffort: readString(cfg.executorReasoningEffort),
    allowReadOnlyShell: readBoolean(cfg.allowReadOnlyShell, DEFAULT_CONFIG.allowReadOnlyShell),
    planRemindAfterSteps: readNonNegativeInt(cfg.planRemindAfterSteps, DEFAULT_CONFIG.planRemindAfterSteps),
    reviewEverySteps: readNonNegativeInt(cfg.reviewEverySteps, DEFAULT_CONFIG.reviewEverySteps),
    reviewOnComplete: readBoolean(cfg.reviewOnComplete, DEFAULT_CONFIG.reviewOnComplete),
    fastTrackRoutineTurns: readBoolean(cfg.fastTrackRoutineTurns, DEFAULT_CONFIG.fastTrackRoutineTurns),
  }
}

export function formatModelTarget(provider, model, reasoningEffort) {
  if (!provider || !model) return '(unconfigured)'
  return reasoningEffort ? `${provider}/${model} (${reasoningEffort})` : `${provider}/${model}`
}
