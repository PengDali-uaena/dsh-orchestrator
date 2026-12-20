/**
 * Handoff tools for the Antigravity-style Orchestrator loop.
 *
 * Uses `orchestrator_exit_plan_mode` and `orchestrator_hand_back_to_planner`
 * to avoid colliding with DSH's built-in `@deepseek-ai/dsh-plan-mode` tool.
 */
import { formatModelTarget } from './config.js'
import { createPluginUserMessage } from './messages.js'
import {
  EXIT_PLAN_MODE_TOOL,
  HAND_BACK_TOOL,
  buildHandoffToExecutorMessage,
  buildPlanReviewMessage,
} from './prompts.js'

export function registerOrchestratorTools({
  ctx,
  getConfig,
  stateStore,
  isOrchestratorActive,
}) {
  const disposeExit = ctx.tools.register(
    {
      name: EXIT_PLAN_MODE_TOOL,
      description: 'Finish the read-only planning phase and hand off the approved plan to the Executor model for implementation.',
      parameters: {
        type: 'object',
        properties: {
          plan: {
            type: 'string',
            description: 'Complete, self-contained execution plan including exact file paths, ordered steps, verification commands, and a "Re-plan if:" section.',
          },
        },
        required: ['plan'],
        additionalProperties: false,
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            handedOff: { type: 'boolean' },
            executor: { type: 'string' },
          },
          required: ['handedOff', 'executor'],
          additionalProperties: false,
        },
        render(out) {
          return [{
            type: 'text',
            text: `Handed off execution plan to Executor (${out.executor}).`,
          }]
        },
      },
      async execute(args, exec) {
        const cfg = getConfig()
        const executor = formatModelTarget(cfg.executorProvider, cfg.executorModel, cfg.executorReasoningEffort)
        const plan = String(args?.plan ?? '').trim()
        if (!plan) {
          throw new Error(`${EXIT_PLAN_MODE_TOOL} requires a non-empty plan.`)
        }
        stateStore.enterExecuting(exec.agent, plan)
        exec.concludeTurn()
        exec.agent.followup(createPluginUserMessage(buildHandoffToExecutorMessage(plan)))
        return { handedOff: true, executor }
      },
    },
    {
      when: ({ agent, modelSelection }) =>
        isOrchestratorActive(agent, modelSelection) && stateStore.get(agent).phase === 'planning',
    },
  )

  const disposeHandBack = ctx.tools.register(
    {
      name: HAND_BACK_TOOL,
      description: 'Hand control back from the Executor model to the Orchestrator (Planner) model when blocked, encountering a plan mismatch, needing a design decision, or when a review checkpoint / reviewOnComplete explicitly requires review.',
      parameters: {
        type: 'object',
        properties: {
          reason: {
            type: 'string',
            enum: ['needs_decision', 'plan_mismatch', 'blocked', 'review_ready'],
            description: 'Why control is being handed back to the planner. Do not use "review_ready" on clean completion unless reviewOnComplete or a periodic checkpoint requested review.',
          },
          report: {
            type: 'string',
            description: 'Concise factual status report: what is done, what was verified, what failed or needs a decision, and what remains.',
          },
        },
        required: ['reason', 'report'],
        additionalProperties: false,
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            handedBack: { type: 'boolean' },
            planner: { type: 'string' },
          },
          required: ['handedBack', 'planner'],
          additionalProperties: false,
        },
        render(out) {
          return [{
            type: 'text',
            text: out.handedBack
              ? `Handed control back to Orchestrator (${out.planner}) for plan review.`
              : 'Review hand-back skipped because reviewOnComplete is disabled. Deliver your concise final summary of changes and verification directly to the user in this turn.',
          }]
        },
      },
      async execute(args, exec) {
        const cfg = getConfig()
        const planner = formatModelTarget(cfg.plannerProvider, cfg.plannerModel, cfg.plannerReasoningEffort)
        const prevState = stateStore.get(exec.agent)
        const currentPlan = prevState.currentPlan
        const reason = String(args?.reason ?? 'review_ready')
        const report = String(args?.report ?? '').trim()

        if (reason === 'review_ready' && !cfg.reviewOnComplete && !prevState.reviewNoticeSent) {
          return { handedBack: false, planner }
        }

        const state = stateStore.enterPlanning(exec.agent, { reviewPending: true })
        state.handoffQueued = true
        exec.concludeTurn()
        exec.agent.followup(createPluginUserMessage(buildPlanReviewMessage({ reason, report, currentPlan })))
        return { handedBack: true, planner }
      },
    },
    {
      when: ({ agent, modelSelection }) =>
        isOrchestratorActive(agent, modelSelection) && stateStore.get(agent).phase === 'executing',
    },
  )

  return () => {
    disposeExit?.()
    disposeHandBack?.()
  }
}
