/**
 * dsh-orchestrator — Antigravity-style two-phase Orchestrator plugin for DSH.
 *
 * Registers a virtual model (`dsh-orchestrator` / `orchestrator`) in DSH's
 * model selector. When selected in a session:
 *   - Every real user message starts a read-only planning turn routed to the
 *     configured Orchestrator Model.
 *   - Calling `orchestrator_exit_plan_mode` hands off the plan and starts an
 *     execution turn routed to the configured Executor Model.
 *   - Calling `orchestrator_hand_back_to_planner` (or natural completion when
 *     `reviewOnComplete` is enabled) hands back to the Orchestrator Model for
 *     a `[plan review]` turn.
 */
import {
  Config,
  PLUGIN_NAME,
  VIRTUAL_PROVIDER_ID,
  formatModelTarget,
  resolveConfig,
} from './src/config.js'
import { createOrchestratorAdapter } from './src/adapter.js'
import { createPlanModeGuard } from './src/guard.js'
import {
  classifyFastTrackIntent,
  createPluginUserMessage,
  extractUserMessageText,
  isRealUserMessage,
  isTextOnlyUserMessage,
} from './src/messages.js'
import {
  HAND_BACK_TOOL,
  buildExecutionPrompt,
  buildPlanReviewMessage,
  buildPlanningBudgetNudge,
  buildPlanningPrompt,
} from './src/prompts.js'
import { createSessionStateStore } from './src/state.js'
import { registerOrchestratorTools } from './src/tools.js'

export const name = PLUGIN_NAME
export const inject = ['llm', 'tools', 'systemPrompt', 'agents']
export { Config }

const SECTION_ORDER_ORCHESTRATOR = 490

export function apply(ctx, rawConfig) {
  const getConfig = () => resolveConfig(rawConfig)
  const stateStore = createSessionStateStore()

  function isOrchestratorActive(agent, modelSelection) {
    const selection = modelSelection ?? agent?.model?.current?.()
    return selection?.provider === VIRTUAL_PROVIDER_ID
  }

  // 1. Register virtual provider & model so it appears in DSH's model selector.
  const adapter = createOrchestratorAdapter({
    ctx,
    getConfig,
    getSessionState: (sessionId) => stateStore.get(sessionId),
  })
  ctx.llm.registerAdapter([VIRTUAL_PROVIDER_ID], adapter)

  // 2. Register handoff tools (only visible in their respective phase).
  ctx.effect(
    () => registerOrchestratorTools({ ctx, getConfig, stateStore, isOrchestratorActive }),
    'dsh-orchestrator: handoff tools',
  )

  // 3. Enforce read-only tool access during the planning phase.
  ctx.tools.guard(
    createPlanModeGuard({
      getConfig,
      isOrchestratorActive,
      getSessionState: (agent) => stateStore.get(agent),
    }),
  )

  // 4. Inject dynamic Antigravity plan/execute protocol section per step.
  ctx.systemPrompt.section({
    name: 'orchestrator:protocol',
    order: SECTION_ORDER_ORCHESTRATOR,
    text(context) {
      if (!isOrchestratorActive(context?.agent, context?.modelSelection)) return ''
      const cfg = getConfig()
      const state = stateStore.get(context?.agent)
      const plannerLabel = formatModelTarget(cfg.plannerProvider, cfg.plannerModel, cfg.plannerReasoningEffort)
      const executorLabel = formatModelTarget(cfg.executorProvider, cfg.executorModel, cfg.executorReasoningEffort)
      if (state.phase === 'executing') {
        return buildExecutionPrompt({
          plannerLabel,
          executorLabel,
          reviewEverySteps: cfg.reviewEverySteps,
          reviewOnComplete: cfg.reviewOnComplete,
          fastTracked: state.fastTracked,
        })
      }
      return buildPlanningPrompt({
        plannerLabel,
        executorLabel,
        reviewPending: state.reviewPending,
        planRemindAfterSteps: cfg.planRemindAfterSteps,
      })
    },
  })

  // 5. Intercept each step before LLM call:
  //    - Real user messages always enter planning mode.
  //    - Executing sessions track step count and surface a soft review reminder.
  ctx.on('agent/pre-step', async (payload, next) => {
    const agent = payload?.agent
    if (!isOrchestratorActive(agent, payload?.modelSelection)) {
      return next()
    }

    const incomingMessages = Array.isArray(payload?.messages) ? payload.messages : []
    const hasRealUserMsg = incomingMessages.some(isRealUserMessage)
    const state = stateStore.get(agent)

    if (hasRealUserMsg) {
      const cfg = getConfig()
      if (cfg.fastTrackRoutineTurns) {
        const realUserMsgs = incomingMessages.filter(isRealUserMessage)
        if (realUserMsgs.length > 0 && realUserMsgs.every(isTextOnlyUserMessage)) {
          const combinedText = realUserMsgs.map(extractUserMessageText).join('\n').trim()
          const fastIntent = classifyFastTrackIntent(combinedText, {
            hasActivePlan: Boolean(state.currentPlan && state.currentPlan.trim()),
          })
          if (fastIntent === 'commit_push') {
            stateStore.enterExecuting(agent, '', { handoffQueued: false, fastTracked: true })
            return next()
          }
          if (fastIntent === 'continue_plan') {
            stateStore.enterExecuting(agent, state.currentPlan, { handoffQueued: false, fastTracked: true })
            return next()
          }
        }
      }
      const nextState = stateStore.enterPlanning(agent, { reviewPending: false })
      nextState.planningSteps = 1
      return next()
    }

    if (state.phase === 'executing') {
      state.handoffQueued = false
      const cfg = getConfig()
      if (cfg.reviewEverySteps > 0) {
        state.executionSteps += 1
        if (state.executionSteps >= cfg.reviewEverySteps && !state.reviewNoticeSent) {
          state.reviewNoticeSent = true
          return appendStepNotice(
            next,
            `[plan review due] You have executed ${state.executionSteps} steps since the last plan. Call \`${HAND_BACK_TOOL}\` with reason "review_ready" and a concise status report (what is done, what was verified, what remains) so the Orchestrator can review before continuing.`,
          )
        }
      }
    } else if (state.phase === 'planning') {
      state.handoffQueued = false
      const cfg = getConfig()
      if (cfg.planRemindAfterSteps > 0) {
        state.planningSteps += 1
        const shouldNudge = state.planningSteps >= cfg.planRemindAfterSteps
          && (state.lastPlanNudgeStep === 0 || state.planningSteps - state.lastPlanNudgeStep >= 4)
        if (shouldNudge) {
          state.lastPlanNudgeStep = state.planningSteps
          return appendStepNotice(next, buildPlanningBudgetNudge(state.planningSteps))
        }
      }
    }

    return next()
  })

  async function appendStepNotice(next, text) {
    const decision = await next()
    if (decision && decision.kind === 'enter' && Array.isArray(decision.messages)) {
      return {
        ...decision,
        messages: [...decision.messages, createPluginUserMessage(text)],
      }
    }
    return decision
  }

  // 6. Handle natural turn completion after an execution turn.
  ctx.on('agent/turn-stopping', async (payload) => {
    const agent = payload?.agent
    if (!isOrchestratorActive(agent)) return
    const state = stateStore.get(agent)
    if (state.phase !== 'executing') return

    if (state.handoffQueued) {
      state.handoffQueued = false
      return
    }

    const cfg = getConfig()
    if (cfg.reviewOnComplete) {
      const currentPlan = state.currentPlan
      stateStore.enterPlanning(agent, { reviewPending: true })
      agent.followup(
        createPluginUserMessage(
          buildPlanReviewMessage({
            reason: 'review_ready',
            report: 'The execution turn completed naturally. Verify all changes and requirements against the active plan.',
            currentPlan,
          }),
        ),
      )
    } else {
      stateStore.enterPlanning(agent, { reviewPending: false })
    }
  })

  // 7. Clean up per-session state when sessions dispose.
  ctx.on('session/disposed', (session) => {
    stateStore.remove(session)
  })

  // Opt out of any future generic schema-auto-generated page since we ship a custom config UI.
  ctx.inject(['settings'], (child) => {
    child.effect(() => {
      try {
        return child.settings?.configure?.({ auto: false }, ctx.fiber)
      } catch {
        return undefined
      }
    }, 'dsh-orchestrator: settings auto opt-out')
  })

  ctx.effect(() => () => stateStore.clear(), 'dsh-orchestrator: clear session state')

  try {
    const cfg = getConfig()
    ctx.logger?.info?.(
      '[dsh-orchestrator] loaded: planner=%s executor=%s',
      formatModelTarget(cfg.plannerProvider, cfg.plannerModel, cfg.plannerReasoningEffort),
      formatModelTarget(cfg.executorProvider, cfg.executorModel, cfg.executorReasoningEffort),
    )
  } catch {}
}

