# dsh-orchestrator

Antigravity-style two-phase **Orchestrator (Plan ↔ Execute ↔ Plan Review)** plugin for [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness).

## Features

- **Virtual model in DSH's model selector**: Registers `Orchestrator (Plan + Execute)` (`dsh-orchestrator` / `orchestrator`) directly in the chat model picker and `/model` popup.
- **Dynamic active provider & model picker**: In **Plugins → Orchestrator**, reads currently active providers and models from `remote.session.modelCatalog()` (automatically filtering out `dsh-orchestrator` itself) so you can configure:
  - **Orchestrator Model** (planning, read-only investigation, plan reviews)
  - **Executor Model** (plan execution, edits, command verification)
  - Optional per-model **reasoning effort** when advertised by the provider.
- **Antigravity Plan ↔ Execute ↔ Review loop**:
  - Every real user message starts in **planning mode (read-only)**: write/edit tools and mutating shell commands are blocked via `ctx.tools.guard(...)`.
  - Pure questions are answered directly in planning mode without handing off.
  - Actionable tasks produce a structured plan (with a `Re-plan if:` list) and call `orchestrator_exit_plan_mode`, automatically ending the planning turn and starting an execution turn on the **Executor Model**.
  - On blockers, unassumed behavior, design decisions, or plan checkpoints, the Executor calls `orchestrator_hand_back_to_planner`, returning control to the **Orchestrator Model** for a `[plan review]` turn.
  - Tool names are prefixed with `orchestrator_` so they never collide with DSH's built-in `@deepseek-ai/dsh-plan-mode`.

## Local Installation

In DeepSeek Harness:

1. Open **Plugins** in the sidebar.
2. Click **Add plugin** and enter the absolute path:
   ```
   /Users/pengdali/dsh-orchestrator
   ```
3. Click **Install**, then **Enable now**.
4. Open **Plugins → Orchestrator**, select your **Orchestrator Model** and **Executor Model**, and click **Save**.
5. In any conversation, select **Orchestrator (Plan + Execute)** from the model selector.

## Configuration Fields

All fields are declared `.volatile()` so edits apply immediately without restart:

| Field | Default | Description |
|---|---|---|
| `plannerProvider` | `""` | Active provider ID for the Orchestrator Model |
| `plannerModel` | `""` | Model ID for the Orchestrator Model |
| `plannerReasoningEffort` | `""` | Optional reasoning effort for the Orchestrator Model |
| `executorProvider` | `""` | Active provider ID for the Executor Model |
| `executorModel` | `""` | Model ID for the Executor Model |
| `executorReasoningEffort` | `""` | Optional reasoning effort for the Executor Model |
| `allowReadOnlyShell` | `true` | Allow read-only shell commands during planning |
| `planRemindAfterSteps` | `8` | Planning steps before reminding planner to wrap up and hand off (`0` disables) |
| `reviewEverySteps` | `12` | Execution steps before reminding executor to hand back (`0` disables) |
| `reviewOnComplete` | `false` | Allow/trigger a planner review when an execution turn completes cleanly |
| `fastTrackRoutineTurns` | `true` | Route pure commit/push commands and active-plan continuations directly to Executor |

## Structure

- `index.js` — Host Cordis plugin wiring adapter, tools, guard, prompt section, and turn hooks.
- `client.js` — Web client half registering the `plugins.bundle.config` configuration page.
- `src/config.js` — Schemastery `Config` schema (`.volatile()`) and normalization helpers.
- `src/adapter.js` — Virtual `LlmAdapter` routing requests by session phase.
- `src/state.js` — Per-session phase & plan state machine.
- `src/prompts.js` — Antigravity-style planning/execution protocols and handoff templates.
- `src/guard.js` — Read-only tool and shell mutation guard for planning mode.
- `src/tools.js` — `orchestrator_exit_plan_mode` and `orchestrator_hand_back_to_planner`.
- `src/messages.js` — DSH Session Format v4-compliant frozen plugin messages (`plugin:dsh-orchestrator`).
