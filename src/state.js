/**
 * Per-session state machine for the Antigravity-style Orchestrator loop.
 *
 * Each session starts in `planning` phase. Calling `orchestrator_exit_plan_mode`
 * transitions to `executing` and records the active plan; calling
 * `orchestrator_hand_back_to_planner` (or receiving a real user message)
 * transitions back to `planning`.
 */

function createInitialState() {
  return {
    phase: 'planning',
    currentPlan: '',
    planningSteps: 0,
    lastPlanNudgeStep: 0,
    executionSteps: 0,
    reviewPending: false,
    handoffQueued: false,
    reviewNoticeSent: false,
    fastTracked: false,
  }
}

export function createSessionStateStore() {
  const states = new Map()

  function keyOf(agentOrSessionId) {
    if (typeof agentOrSessionId === 'string') return agentOrSessionId
    return agentOrSessionId?.session?.id
      ?? agentOrSessionId?.sessionId
      ?? agentOrSessionId?.id
      ?? ''
  }

  function get(agentOrSessionId) {
    const key = keyOf(agentOrSessionId)
    if (!key) return createInitialState()
    let state = states.get(key)
    if (!state) {
      state = createInitialState()
      states.set(key, state)
    }
    return state
  }

  function enterPlanning(agentOrSessionId, { reviewPending = false } = {}) {
    const state = get(agentOrSessionId)
    state.phase = 'planning'
    state.reviewPending = reviewPending
    state.planningSteps = 0
    state.lastPlanNudgeStep = 0
    state.executionSteps = 0
    state.handoffQueued = false
    state.reviewNoticeSent = false
    state.fastTracked = false
    return state
  }

  function enterExecuting(agentOrSessionId, plan, { handoffQueued = true, fastTracked = false } = {}) {
    const state = get(agentOrSessionId)
    state.phase = 'executing'
    state.currentPlan = typeof plan === 'string' ? plan : state.currentPlan
    state.planningSteps = 0
    state.lastPlanNudgeStep = 0
    state.executionSteps = 0
    state.reviewPending = false
    state.handoffQueued = handoffQueued
    state.reviewNoticeSent = false
    state.fastTracked = fastTracked
    return state
  }

  function remove(agentOrSessionId) {
    const key = keyOf(agentOrSessionId)
    if (key) states.delete(key)
  }

  function clear() {
    states.clear()
  }

  return {
    get,
    enterPlanning,
    enterExecuting,
    remove,
    clear,
  }
}
