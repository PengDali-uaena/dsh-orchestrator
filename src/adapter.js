/**
 * Virtual LLM adapter for `dsh-orchestrator`.
 *
 * Exposes a single virtual model (`dsh-orchestrator` / `orchestrator`) in
 * DSH's model selector. At stream time, routes each request to the configured
 * Orchestrator (planning) or Executor (execution) model according to the
 * session's current phase.
 */
import {
  VIRTUAL_MODEL_ID,
  VIRTUAL_MODEL_NAME,
  VIRTUAL_PROVIDER_ID,
  VIRTUAL_PROVIDER_NAME,
  formatModelTarget,
} from './config.js'

const FALLBACK_MODEL_INFO = Object.freeze({
  provider: VIRTUAL_PROVIDER_ID,
  id: VIRTUAL_MODEL_ID,
  name: VIRTUAL_MODEL_NAME,
  context: { contextWindow: 128_000 },
  defaultMaxTokens: 8_192,
  inputModalities: ['text'],
})

function errorStream(code, message) {
  return {
    async *[Symbol.asyncIterator]() {
      yield {
        type: 'finish',
        finish: {
          kind: 'error',
          failure: { code, message },
        },
      }
    },
  }
}

function pickTarget(cfg, phase) {
  if (phase === 'executing') {
    return {
      role: 'Executor',
      provider: cfg.executorProvider,
      model: cfg.executorModel,
      reasoningEffort: cfg.executorReasoningEffort,
    }
  }
  return {
    role: 'Orchestrator',
    provider: cfg.plannerProvider,
    model: cfg.plannerModel,
    reasoningEffort: cfg.plannerReasoningEffort,
  }
}

function mergeResolvedInfo(plannerInfo, executorInfo) {
  if (!plannerInfo && !executorInfo) return { ...FALLBACK_MODEL_INFO }
  if (plannerInfo && !executorInfo) {
    return {
      ...plannerInfo,
      provider: VIRTUAL_PROVIDER_ID,
      id: VIRTUAL_MODEL_ID,
      name: VIRTUAL_MODEL_NAME,
    }
  }
  if (!plannerInfo && executorInfo) {
    return {
      ...executorInfo,
      provider: VIRTUAL_PROVIDER_ID,
      id: VIRTUAL_MODEL_ID,
      name: VIRTUAL_MODEL_NAME,
    }
  }

  const pWin = plannerInfo.context?.contextWindow
  const eWin = executorInfo.context?.contextWindow
  const contextWindow = typeof pWin === 'number' && typeof eWin === 'number'
    ? Math.min(pWin, eWin)
    : (pWin ?? eWin ?? FALLBACK_MODEL_INFO.context.contextWindow)

  const pMax = plannerInfo.defaultMaxTokens
  const eMax = executorInfo.defaultMaxTokens
  const defaultMaxTokens = typeof pMax === 'number' && typeof eMax === 'number'
    ? Math.min(pMax, eMax)
    : (pMax ?? eMax ?? FALLBACK_MODEL_INFO.defaultMaxTokens)

  let inputModalities = ['text']
  if (Array.isArray(plannerInfo.inputModalities) && Array.isArray(executorInfo.inputModalities)) {
    const eSet = new Set(executorInfo.inputModalities)
    const shared = plannerInfo.inputModalities.filter((m) => eSet.has(m))
    inputModalities = shared.length > 0 ? shared : ['text']
  }

  const merged = {
    provider: VIRTUAL_PROVIDER_ID,
    id: VIRTUAL_MODEL_ID,
    name: VIRTUAL_MODEL_NAME,
    context: { contextWindow },
    defaultMaxTokens,
    inputModalities,
  }
  if (plannerInfo.systemPromptUpdate === 'in-history' && executorInfo.systemPromptUpdate === 'in-history') {
    merged.systemPromptUpdate = 'in-history'
  }
  return merged
}

async function safeResolveTarget(ctx, provider, model, signal) {
  if (!provider || !model || provider === VIRTUAL_PROVIDER_ID) return null
  try {
    return await ctx.llm.resolveModelInfo(provider, model, signal)
  } catch {
    return null
  }
}

export function createOrchestratorAdapter({ ctx, getConfig, getSessionState }) {
  return {
    providerInfo(provider) {
      return { id: provider, name: VIRTUAL_PROVIDER_NAME }
    },

    providerRetryPolicy() {
      return undefined
    },

    imageRequestPricing() {
      return undefined
    },

    imageRequestTarget(_provider, _model, image) {
      return { width: image.width, height: image.height, maxBytes: image.bytes }
    },

    async listModels() {
      const cfg = getConfig()
      const plannerLabel = formatModelTarget(cfg.plannerProvider, cfg.plannerModel, cfg.plannerReasoningEffort)
      const executorLabel = formatModelTarget(cfg.executorProvider, cfg.executorModel, cfg.executorReasoningEffort)
      return [
        {
          provider: VIRTUAL_PROVIDER_ID,
          id: VIRTUAL_MODEL_ID,
          name: VIRTUAL_MODEL_NAME,
          description: `Plan: ${plannerLabel} · Exec: ${executorLabel}`,
          badge: {
            text: { en: 'Dual', zh: '双模型' },
            tone: 'info',
          },
        },
      ]
    },

    async resolveModel(_provider, _model, signal) {
      const cfg = getConfig()
      const [plannerInfo, executorInfo] = await Promise.all([
        safeResolveTarget(ctx, cfg.plannerProvider, cfg.plannerModel, signal),
        safeResolveTarget(ctx, cfg.executorProvider, cfg.executorModel, signal),
      ])
      return mergeResolvedInfo(plannerInfo, executorInfo)
    },

    async prepareCall(provider, model, signal) {
      const resolvedModel = await this.resolveModel(provider, model, signal)
      return {
        model: resolvedModel,
        stream: (options) => this.stream(options),
      }
    },

    stream(options) {
      const cfg = getConfig()
      const sessionId = String(options?.sessionId ?? '')
      const state = getSessionState(sessionId)
      const target = pickTarget(cfg, state.phase)

      if (!target.provider || !target.model) {
        return errorStream(
          'INVALID_CONFIG',
          `[dsh-orchestrator] ${target.role} model is not configured. Open Plugins → Orchestrator (dsh-orchestrator) and select active Orchestrator and Executor models.`,
        )
      }

      if (target.provider === VIRTUAL_PROVIDER_ID) {
        return errorStream(
          'INVALID_CONFIG',
          `[dsh-orchestrator] ${target.role} model cannot point to "${VIRTUAL_PROVIDER_ID}" itself. Select a concrete provider and model in Plugins → Orchestrator.`,
        )
      }

      const forwarded = {
        ...options,
        provider: target.provider,
        model: target.model,
      }
      if (target.reasoningEffort) {
        forwarded.reasoningEffort = target.reasoningEffort
      } else {
        delete forwarded.reasoningEffort
      }

      return ctx.llm.stream(forwarded)
    },
  }
}
