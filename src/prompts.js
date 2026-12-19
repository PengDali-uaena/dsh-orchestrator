/**
 * Antigravity-style Plan/Execute system prompt protocols and handoff messages.
 *
 * Tool names use the `orchestrator_` prefix so they never collide with DSH's
 * built-in `@deepseek-ai/dsh-plan-mode` (`exit_plan_mode`).
 */

export const EXIT_PLAN_MODE_TOOL = 'orchestrator_exit_plan_mode'
export const HAND_BACK_TOOL = 'orchestrator_hand_back_to_planner'

export function buildPlanningPrompt({ plannerLabel, executorLabel, reviewPending, planRemindAfterSteps = 8 }) {
  const reviewNote = reviewPending
    ? [
        '',
        '## Current Turn: Plan Review',
        'The execution model just handed control back with a status report. Review what was done against the plan and user request:',
        '- If the task is complete and verified, present the final concise answer directly to the user.',
        `- If more edits or verification steps are needed, write the updated continuation plan and call \`${EXIT_PLAN_MODE_TOOL}\`.`,
      ].join('\n')
    : ''

  const budgetLine = planRemindAfterSteps > 0
    ? `- Keep planning bounded (aim to answer or hand off within ~${planRemindAfterSteps} steps); avoid exhaustive audits or long reasoning before acting.`
    : '- Keep planning bounded; stop reading once the fix path is clear.'

  return [
    '<plan_execute_protocol>',
    `You are the **Orchestrator (Planner)** model (${plannerLabel}).`,
    `Your paired **Executor** model is ${executorLabel}.`,
    '',
    'This turn is in **plan mode (read-only)**:',
    '- You may inspect files, search the codebase, and run read-only commands.',
    '- Write/edit tools and mutating shell commands are blocked in this phase.',
    budgetLine,
    '',
    '## Deciding Whether to Hand Off',
    '- **Pure question / explanation / read-only analysis**: Answer directly in this turn. Do NOT call `' + EXIT_PLAN_MODE_TOOL + '`.',
    '- **Actionable change / file edit / command execution**:',
    '  1. Read only the files and symbols needed to identify the exact target paths and edits, then stop inspecting.',
    `  2. Write a concise, self-contained execution plan and call \`${EXIT_PLAN_MODE_TOOL}\` with \`{ plan }\`.`,
    '  3. Make sure the plan includes:',
    '     - Exact file paths and changes to make',
    '     - Ordered steps and concrete verification commands',
    '     - A **Re-plan if:** list for unverified edge cases or assumptions instead of proving every corner up front',
    '',
    'Do not tell the user you are "switching models" — focus on delivering either the answer or a crisp handoff plan.',
    reviewNote,
    '</plan_execute_protocol>',
  ].filter(Boolean).join('\n')
}

export function buildExecutionPrompt({ plannerLabel, executorLabel, reviewEverySteps }) {
  const cadenceLine = reviewEverySteps > 0
    ? `- A soft review checkpoint triggers after ${reviewEverySteps} execution steps so the planner can verify progress.`
    : '- Periodic step checkpoints are disabled; hand back when blocked, needing a decision, or when review is warranted.'

  return [
    '<plan_execute_protocol>',
    `You are the **Executor** model (${executorLabel}).`,
    `Your paired **Orchestrator (Planner)** model is ${plannerLabel}.`,
    '',
    'This turn is in **execution mode** carrying out the approved plan:',
    '- Carry out the plan faithfully, in order, and verify exactly as it specifies.',
    '- Handle small deviations yourself (a moved path, a missing import, a minor typo). Do not hand back for trivial fixes.',
    `- Hand back immediately by calling \`${HAND_BACK_TOOL}\` (with \`reason\` and a concise factual \`report\`) when any of these holds:`,
    '  - A planned verification fails twice',
    '  - Something the plan assumed is missing or behaves differently',
    '  - You must choose between design approaches the plan did not specify',
    '  - You need to edit files or perform work outside the plan',
    '  - Any condition in the plan\'s **Re-plan if:** list has occurred',
    cadenceLine,
    `- When you finish all planned steps and checks cleanly, either call \`${HAND_BACK_TOOL}\` with \`reason: "review_ready"\` or report concisely what you changed and verified.`,
    '</plan_execute_protocol>',
  ].join('\n')
}

export function buildPlanningBudgetNudge(planningSteps) {
  return [
    `[planning budget reached: step ${planningSteps}] Stop reading additional files and stop prolonged reasoning.`,
    `You already have enough context to act: if this is a pure question, answer the user directly now; otherwise write a concise execution plan using the verified paths (move any unverified edge cases into **Re-plan if:**) and call \`${EXIT_PLAN_MODE_TOOL}\` in this step.`,
  ].join(' ')
}

export function buildHandoffToExecutorMessage(plan) {
  return [
    'Plan mode is off: this turn runs on the Executor model.',
    'Carry out the approved plan below in order. Hand back with `' + HAND_BACK_TOOL + '` if you hit any blocker, unassumed behavior, design decision, or `Re-plan if:` trigger.',
    '',
    '<plan>',
    String(plan).trim(),
    '</plan>',
  ].join('\n')
}

export function buildPlanReviewMessage({ reason, report, currentPlan }) {
  const lines = [
    '[plan review]',
    `Reason: ${reason || 'review_ready'}`,
    '',
    '## Executor Report',
    String(report || '(no report provided)').trim(),
  ]
  if (currentPlan && currentPlan.trim()) {
    lines.push('', '## Active Plan', currentPlan.trim())
  }
  lines.push(
    '',
    `Review the status above. If everything is complete, answer the user directly. Otherwise call \`${EXIT_PLAN_MODE_TOOL}\` with an updated continuation plan.`,
  )
  return lines.join('\n')
}
