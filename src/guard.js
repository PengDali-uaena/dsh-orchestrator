/**
 * Read-only enforcement guard during the Orchestrator planning phase.
 *
 * Uses `ctx.tools.guard(...)` (monotonic denial) so mutating tools cannot run
 * during planning regardless of `tools/pre-execute` listener order.
 */

export const WRITE_TOOLS = new Set([
  'write',
  'edit',
  'apply_patch',
  'str_replace_editor',
  'terminal_open',
  'terminal_send',
  'terminal_close',
  'terminal_signal',
  'plugin_manager',
  'plugin_market',
  'create_goal',
  'update_goal',
  'propose_action',
  'stagehand_act',
])

const SHELL_TOOLS = new Set(['bash', 'pwsh'])

const MUTATING_SHELL_PATTERNS = [
  /(^|[;&|]\s*)(sudo\s+)?(rm|mv|cp|mkdir|rmdir|touch|chmod|chown|chgrp|ln|install|truncate|dd|tee)\b/i,
  /(^|[;&|]\s*)(sudo\s+)?sed\s+(-[a-z]*i|--in-place)/i,
  /(^|[;&|]\s*)(sudo\s+)?perl\s+(-[a-z]*i)/i,
  /(^|[;&|]\s*)git\s+(commit|push|reset|checkout|switch|merge|rebase|cherry-pick|revert|apply|am|clean|stash\s+(?!list|show)|branch\s+-[dDmM]|tag\s+-[da]|add)\b/i,
  /(^|[;&|]\s*)(npm|pnpm|yarn|bun)\s+(install|i|add|remove|uninstall|rm|update|up|publish|link)\b/i,
  /(^|[;&|]\s*)pip3?\s+(install|uninstall)\b/i,
  /(^|[;&|]\s*)(node|python3?|ruby|php)\s+-e\b.*(writeFile|unlink|rmdir|mkdir|open\s*\([^)]*['"][wa])/i,
  /(^|[;&|]\s*)(curl|wget)\b.*(\s-o\s|\s-O\b|\s--output\b|\s-X\s*(POST|PUT|PATCH|DELETE)\b)/i,
  /\bSet-Content\b|\bAdd-Content\b|\bOut-File\b|\bRemove-Item\b|\bNew-Item\b|\bMove-Item\b|\bCopy-Item\b/i,
]

function hasUnsafeRedirection(command) {
  // Strip safe stderr/devnull redirections like 2>&1, >/dev/null, 2>/dev/null
  const cleaned = command
    .replace(/\d*>&\d+/g, '')
    .replace(/\d*>{1,2}\s*\/dev\/null\b/g, '')
    .replace(/>>?\s*\$null\b/gi, '')
  // Match remaining output redirection outside single/double quotes (simple heuristic)
  let inSingle = false
  let inDouble = false
  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i]
    const prev = cleaned[i - 1]
    if (ch === "'" && !inDouble && prev !== '\\') {
      inSingle = !inSingle
      continue
    }
    if (ch === '"' && !inSingle && prev !== '\\') {
      inDouble = !inDouble
      continue
    }
    if (!inSingle && !inDouble && ch === '>') {
      return true
    }
  }
  return false
}

export function isMutatingShellCommand(command) {
  const cmd = String(command ?? '').trim()
  if (!cmd) return false
  if (hasUnsafeRedirection(cmd)) return true
  return MUTATING_SHELL_PATTERNS.some((pattern) => pattern.test(cmd))
}

function readShellCommand(args) {
  if (!args || typeof args !== 'object') return ''
  if (typeof args.command === 'string') return args.command
  if (typeof args.cmd === 'string') return args.cmd
  return ''
}

export function createPlanModeGuard({ getConfig, isOrchestratorActive, getSessionState }) {
  return function planModeGuard(exec) {
    const agent = exec?.agent
    if (!isOrchestratorActive(agent)) return undefined
    const state = getSessionState(agent)
    if (state.phase !== 'planning') return undefined

    const toolName = String(exec?.name ?? '')
    if (WRITE_TOOLS.has(toolName)) {
      return `Blocked in orchestrator planning phase (read-only): tool "${toolName}" mutates state. Put edits and write actions into your plan and call orchestrator_exit_plan_mode.`
    }

    if (SHELL_TOOLS.has(toolName)) {
      const cfg = getConfig()
      if (!cfg.allowReadOnlyShell) {
        return `Blocked in orchestrator planning phase (read-only): "${toolName}" is disabled while planning. Put shell commands into your plan and call orchestrator_exit_plan_mode.`
      }
      const command = readShellCommand(exec?.arguments)
      if (isMutatingShellCommand(command)) {
        return `Blocked in orchestrator planning phase (read-only): mutating shell command detected. Keep planning commands read-only, put write commands into your plan, and call orchestrator_exit_plan_mode.`
      }
    }

    return undefined
  }
}
