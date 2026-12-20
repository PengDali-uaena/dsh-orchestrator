/**
 * dsh-orchestrator — client half: Plugins configuration page.
 *
 * Reads active providers & models from `ctx.remote.session.modelCatalog()`,
 * filters out `dsh-orchestrator` itself to prevent self-routing loops, and
 * persists volatile config fields through `ctx.configForms`.
 */
window.__ModuleLoader__.load({
  id: 'dsh-orchestrator',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const PKG = 'dsh-orchestrator'
    const ENTRY_ID = 'dsh-orchestrator'
    const NS = 'dsh-orchestrator'
    const STYLE_ID = 'dsh-orchestrator/settings.css'

    const inject = ['slots', 'locale', 'remote', 'remote.models']

    const zh = {
      'title': 'Orchestrator 编排器',
      'subtitle': '仿 Antigravity 的双阶段模型调度：规划阶段（只读）使用 Orchestrator Model，执行阶段使用 Executor Model。在聊天框模型选择器中选中 “Orchestrator (Plan + Execute)” 即可启用。',
      'refresh': '刷新模型列表',
      'refreshing': '刷新中…',
      'planner.title': 'Orchestrator Model（规划模型）',
      'planner.desc': '负责分析需求、只读调研代码、制定执行计划以及复盘执行结果。建议选择推理能力更强的模型。',
      'executor.title': 'Executor Model（执行模型）',
      'executor.desc': '负责按计划改写代码、运行命令与验证，遇阻或需决策时回退给规划模型。建议选择速度快、性价比高的模型。',
      'field.provider': '供应商',
      'field.model': '模型',
      'field.effort': '推理强度',
      'option.none': '请选择',
      'option.default': '默认（不指定）',
      'options.title': '编排行为',
      'option.allowReadOnlyShell': '规划阶段允许只读 Shell 命令',
      'option.allowReadOnlyShell.desc': '开启后规划模型可执行 ls / grep / git status 等只读命令，仍会拦截写入与修改命令。',
      'option.reviewOnComplete': '执行完成后自动交回规划模型复盘',
      'option.reviewOnComplete.desc': '关闭后执行模型干净完成时直接向你汇报，不触发 review_ready 回交（仅遇阻/偏离/需决策时才回交）。',
      'option.fastTrackRoutineTurns': '常规提交与继续确认直通执行模型',
      'option.fastTrackRoutineTurns.desc': '开启后纯「提交/推送」与已有计划时的纯「继续/执行吧」直接由执行模型处理，跳过规划轮以节省费用。',
      'option.planRemindAfterSteps': '规划多少步后提醒尽快收口交接',
      'option.planRemindAfterSteps.desc': '设为 0 表示关闭规划步数提醒（默认 8 步）。',
      'option.reviewEverySteps': '执行多少步后提醒复盘',
      'option.reviewEverySteps.desc': '设为 0 表示关闭周期提醒（默认 12 步）。',
      'save': '保存配置',
      'saving': '保存中…',
      'saved': '已保存并即时生效',
      'readonly': '当前配置为只读，无法从界面保存。',
      'loading': '正在读取已生效的供应商与模型…',
      'emptyCatalog': '暂未检测到已生效的模型，请先在「模型」设置中配置供应商 API Key 或登录账号。',
      'selfWarn': '不能选择 Orchestrator 自身作为目标模型。',
      'error.catalog': '读取模型列表失败：{error}',
      'error.save': '保存失败：{error}',
      'error.config': '读取插件配置失败：{error}',
      'status.unconfigured': '未配置',
      'status.ready': '已就绪',
    }

    const en = {
      'title': 'Orchestrator',
      'subtitle': 'Antigravity-style two-phase model orchestration: planning turns (read-only) run on the Orchestrator Model, execution turns run on the Executor Model. Select "Orchestrator (Plan + Execute)" in the chat model picker to use it.',
      'refresh': 'Refresh models',
      'refreshing': 'Refreshing…',
      'planner.title': 'Orchestrator Model (Planner)',
      'planner.desc': 'Handles read-only investigation, planning, and plan reviews. Best paired with a strong reasoning model.',
      'executor.title': 'Executor Model (Executor)',
      'executor.desc': 'Carries out approved plans and hands back when blocked or needing a decision. Best paired with a fast, cost-effective model.',
      'field.provider': 'Provider',
      'field.model': 'Model',
      'field.effort': 'Reasoning effort',
      'option.none': 'Select…',
      'option.default': 'Default (unspecified)',
      'options.title': 'Behavior',
      'option.allowReadOnlyShell': 'Allow read-only shell commands in planning phase',
      'option.allowReadOnlyShell.desc': 'Permits read-only commands like ls / grep / git status while still blocking mutating commands.',
      'option.reviewOnComplete': 'Review with planner on clean completion',
      'option.reviewOnComplete.desc': 'When off, clean execution turns report directly to you and skip review_ready hand-backs (still hands back on blockers or decisions).',
      'option.fastTrackRoutineTurns': 'Fast-track routine commit/push & continue turns',
      'option.fastTrackRoutineTurns.desc': 'Routes pure commit/push commands and plan continuation confirmations straight to the Executor model without a planning turn.',
      'option.planRemindAfterSteps': 'Planning wrap-up reminder (steps)',
      'option.planRemindAfterSteps.desc': 'Reminds the planner to finish and hand off after this many steps (0 disables, default 8).',
      'option.reviewEverySteps': 'Plan review checkpoint (steps)',
      'option.reviewEverySteps.desc': 'Reminds the executor to hand back after this many steps (0 disables, default 12).',
      'save': 'Save',
      'saving': 'Saving…',
      'saved': 'Saved and active immediately',
      'readonly': 'Configuration is read-only and cannot be edited from here.',
      'loading': 'Loading active providers and models…',
      'emptyCatalog': 'No active models found. Configure a provider API key or account in Models settings first.',
      'selfWarn': 'Orchestrator cannot target itself.',
      'error.catalog': 'Failed to load models: {error}',
      'error.save': 'Failed to save: {error}',
      'error.config': 'Failed to read config: {error}',
      'status.unconfigured': 'Unconfigured',
      'status.ready': 'Ready',
    }

    const CSS = [
      '.dsh-orch{display:flex;flex-direction:column;gap:16px;padding:4px 0;color:var(--dsw-alias-label-primary,inherit);font-size:13px;line-height:1.5}',
      '.dsh-orch__header{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}',
      '.dsh-orch__title{font-size:15px;font-weight:600;margin:0 0 4px}',
      '.dsh-orch__sub{margin:0;color:var(--dsw-alias-label-secondary,#6b7280);font-size:12.5px;max-width:680px}',
      '.dsh-orch__card{border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,0.22));border-radius:10px;padding:14px 16px;background:var(--dsw-alias-bg-layer-2,rgba(128,128,128,0.04));display:flex;flex-direction:column;gap:10px}',
      '.dsh-orch__card-head{display:flex;justify-content:space-between;align-items:center;gap:8px}',
      '.dsh-orch__card-title{font-weight:600;font-size:13.5px;margin:0}',
      '.dsh-orch__card-desc{font-size:12px;color:var(--dsw-alias-label-secondary,#6b7280);margin:0}',
      '.dsh-orch__badge{font-size:11px;padding:2px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,0.25));color:var(--dsw-alias-label-secondary,#6b7280)}',
      '.dsh-orch__badge--ok{color:#15803d;border-color:rgba(21,128,61,0.35);background:rgba(21,128,61,0.08)}',
      '.dsh-orch__grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px}',
      '.dsh-orch__field{display:flex;flex-direction:column;gap:4px}',
      '.dsh-orch__label{font-size:12px;font-weight:500;color:var(--dsw-alias-label-secondary,#6b7280)}',
      '.dsh-orch__select,.dsh-orch__input{box-sizing:border-box;width:100%;height:34px;padding:0 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,0.3));background:var(--dsw-alias-bg-layer-1,transparent);color:var(--dsw-alias-label-primary,inherit);font-size:13px}',
      '.dsh-orch__select:disabled,.dsh-orch__input:disabled{opacity:0.6;cursor:not-allowed}',
      '.dsh-orch__toggle{display:flex;align-items:flex-start;gap:10px;cursor:pointer}',
      '.dsh-orch__toggle input{margin-top:3px}',
      '.dsh-orch__toggle-text{display:flex;flex-direction:column;gap:2px}',
      '.dsh-orch__toggle-title{font-size:13px;font-weight:500}',
      '.dsh-orch__toggle-desc{font-size:12px;color:var(--dsw-alias-label-secondary,#6b7280)}',
      '.dsh-orch__actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}',
      '.dsh-orch__btn{height:34px;padding:0 14px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,0.3));background:var(--dsw-alias-bg-layer-1,transparent);color:var(--dsw-alias-label-primary,inherit);font-size:13px;font-weight:500;cursor:pointer}',
      '.dsh-orch__btn:disabled{opacity:0.55;cursor:not-allowed}',
      '.dsh-orch__btn--primary{background:var(--dsw-alias-button-primary-fill,#2563eb);border-color:transparent;color:var(--dsw-alias-label-primary-foreground,#fff)}',
      '.dsh-orch__btn--primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover,#1d4ed8)}',
      '.dsh-orch__msg{font-size:12.5px;color:var(--dsw-alias-label-secondary,#6b7280)}',
      '.dsh-orch__msg--ok{color:#15803d}',
      '.dsh-orch__msg--err{color:#dc2626}',
    ].join('\n')

    const DEFAULTS = {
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
    }

    function describeError(err) {
      if (!err) return 'unknown error'
      if (typeof err === 'string') return err
      if (typeof err.message === 'string' && err.message) return err.message
      try { return JSON.stringify(err) } catch { return String(err) }
    }

    function unwrapRemote(res) {
      if (!res || typeof res !== 'object') return { ok: false, error: 'empty response' }
      if ('ok' in res) {
        if (res.ok) return { ok: true, value: res.value }
        return { ok: false, error: describeError(res.error) }
      }
      return { ok: true, value: res }
    }

    function normalizeDraft(raw) {
      const src = raw && typeof raw === 'object' ? raw : {}
      return {
        plannerProvider: typeof src.plannerProvider === 'string' ? src.plannerProvider : '',
        plannerModel: typeof src.plannerModel === 'string' ? src.plannerModel : '',
        plannerReasoningEffort: typeof src.plannerReasoningEffort === 'string' ? src.plannerReasoningEffort : '',
        executorProvider: typeof src.executorProvider === 'string' ? src.executorProvider : '',
        executorModel: typeof src.executorModel === 'string' ? src.executorModel : '',
        executorReasoningEffort: typeof src.executorReasoningEffort === 'string' ? src.executorReasoningEffort : '',
        allowReadOnlyShell: typeof src.allowReadOnlyShell === 'boolean' ? src.allowReadOnlyShell : DEFAULTS.allowReadOnlyShell,
        planRemindAfterSteps: Number.isFinite(Number(src.planRemindAfterSteps)) ? Math.max(0, Math.min(200, Math.floor(Number(src.planRemindAfterSteps)))) : DEFAULTS.planRemindAfterSteps,
        reviewEverySteps: Number.isFinite(Number(src.reviewEverySteps)) ? Math.max(0, Math.min(200, Math.floor(Number(src.reviewEverySteps)))) : DEFAULTS.reviewEverySteps,
        reviewOnComplete: typeof src.reviewOnComplete === 'boolean' ? src.reviewOnComplete : DEFAULTS.reviewOnComplete,
        fastTrackRoutineTurns: typeof src.fastTrackRoutineTurns === 'boolean' ? src.fastTrackRoutineTurns : DEFAULTS.fastTrackRoutineTurns,
      }
    }

    function extractEfforts(model) {
      const list = model && model.reasoning && Array.isArray(model.reasoning.efforts)
        ? model.reasoning.efforts
        : []
      return list
        .map((item) => {
          if (typeof item === 'string') return { id: item, label: item }
          if (item && typeof item.id === 'string') return { id: item.id, label: item.name || item.label || item.id }
          return null
        })
        .filter(Boolean)
    }

    function formatText(template, params) {
      if (!params) return template
      return String(template).replace(/\{(\w+)\}/g, (_m, k) => (k in params ? String(params[k]) : ''))
    }

    function ModelCard(props) {
      const {
        t,
        title,
        desc,
        groups,
        provider,
        model,
        effort,
        disabled,
        onChange,
      } = props

      const selectedGroup = useMemo(
        () => groups.find((g) => g.id === provider) || null,
        [groups, provider],
      )
      const models = selectedGroup ? selectedGroup.models : []
      const selectedModel = useMemo(
        () => models.find((m) => m.id === model) || null,
        [models, model],
      )
      const efforts = useMemo(() => extractEfforts(selectedModel), [selectedModel])
      const isReady = Boolean(provider && model && provider !== PKG)

      const handleProviderChange = (e) => {
        const nextProvider = e.target.value
        const nextGroup = groups.find((g) => g.id === nextProvider)
        const firstModel = nextGroup && nextGroup.models && nextGroup.models[0] ? nextGroup.models[0].id : ''
        onChange({ provider: nextProvider, model: firstModel, effort: '' })
      }

      const handleModelChange = (e) => {
        onChange({ provider, model: e.target.value, effort: '' })
      }

      const handleEffortChange = (e) => {
        onChange({ provider, model, effort: e.target.value })
      }

      return h('div', { className: 'dsh-orch__card' },
        h('div', { className: 'dsh-orch__card-head' },
          h('div', null,
            h('h4', { className: 'dsh-orch__card-title' }, title),
            h('p', { className: 'dsh-orch__card-desc' }, desc),
          ),
          h('span', { className: 'dsh-orch__badge' + (isReady ? ' dsh-orch__badge--ok' : '') },
            isReady ? t('status.ready') : t('status.unconfigured'),
          ),
        ),
        h('div', { className: 'dsh-orch__grid' },
          h('label', { className: 'dsh-orch__field' },
            h('span', { className: 'dsh-orch__label' }, t('field.provider')),
            h('select', {
              className: 'dsh-orch__select',
              value: provider,
              disabled: disabled || groups.length === 0,
              onChange: handleProviderChange,
            },
              h('option', { value: '' }, t('option.none')),
              groups.map((g) => h('option', { key: g.id, value: g.id }, g.name || g.id)),
              provider && !selectedGroup ? h('option', { value: provider }, provider) : null,
            ),
          ),
          h('label', { className: 'dsh-orch__field' },
            h('span', { className: 'dsh-orch__label' }, t('field.model')),
            h('select', {
              className: 'dsh-orch__select',
              value: model,
              disabled: disabled || !provider,
              onChange: handleModelChange,
            },
              h('option', { value: '' }, t('option.none')),
              models.map((m) => h('option', { key: m.id, value: m.id }, m.name ? `${m.name} (${m.id})` : m.id)),
              model && !selectedModel ? h('option', { value: model }, model) : null,
            ),
          ),
          efforts.length > 0
            ? h('label', { className: 'dsh-orch__field' },
                h('span', { className: 'dsh-orch__label' }, t('field.effort')),
                h('select', {
                  className: 'dsh-orch__select',
                  value: effort,
                  disabled,
                  onChange: handleEffortChange,
                },
                  h('option', { value: '' }, t('option.default')),
                  efforts.map((item) => h('option', { key: item.id, value: item.id }, item.label)),
                ),
              )
            : null,
        ),
        provider === PKG
          ? h('div', { className: 'dsh-orch__msg dsh-orch__msg--err' }, t('selfWarn'))
          : null,
      )
    }

    function SettingsPage({ ctx, t }) {
      const [groups, setGroups] = useState([])
      const [loadingCatalog, setLoadingCatalog] = useState(true)
      const [catalogError, setCatalogError] = useState('')
      const [draft, setDraft] = useState(DEFAULTS)
      const [baseline, setBaseline] = useState(DEFAULTS)
      const [writable, setWritable] = useState(true)
      const [revision, setRevision] = useState(undefined)
      const [saving, setSaving] = useState(false)
      const [notice, setNotice] = useState(null) // { kind: 'ok'|'err', text: string }
      const formRef = useRef(null)

      const loadCatalog = useCallback(async () => {
        setLoadingCatalog(true)
        setCatalogError('')
        try {
          const fetchCatalog =
            (ctx.remote && ctx.remote.models && typeof ctx.remote.models.catalog === 'function'
              && (() => ctx.remote.models.catalog()))
            || (ctx.remote && ctx.remote.session && typeof ctx.remote.session.modelCatalog === 'function'
              && (() => ctx.remote.session.modelCatalog()))
          if (!fetchCatalog) {
            setCatalogError(formatText(t('error.catalog'), { error: 'neither remote.models.catalog() nor remote.session.modelCatalog() is available' }))
            return
          }
          const raw = await fetchCatalog()
          const res = unwrapRemote(raw)
          if (!res.ok) {
            setCatalogError(formatText(t('error.catalog'), { error: res.error }))
            return
          }
          const rawGroups = Array.isArray(res.value?.groups) ? res.value.groups : []
          const filtered = rawGroups
            .filter((g) => g && g.id && g.id !== PKG && Array.isArray(g.models) && g.models.length > 0)
            .map((g) => ({
              id: g.id,
              name: g.name || g.id,
              models: g.models,
            }))
          setGroups(filtered)
        } catch (err) {
          setCatalogError(formatText(t('error.catalog'), { error: describeError(err) }))
        } finally {
          setLoadingCatalog(false)
        }
      }, [ctx, t])

      useEffect(() => {
        let disposed = false
        let unsubscribe = null
        let form = null
        try {
          form = ctx.configForms && typeof ctx.configForms.get === 'function'
            ? ctx.configForms.get(ENTRY_ID)
            : null
          formRef.current = form
        } catch (err) {
          setNotice({ kind: 'err', text: formatText(t('error.config'), { error: describeError(err) }) })
        }

        const applySnap = (snap) => {
          if (disposed || !snap) return
          const normalized = normalizeDraft(snap.value)
          setBaseline(normalized)
          setDraft(normalized)
          setRevision(snap.revision)
          setWritable(snap.writable !== false)
        }

        if (form) {
          if (typeof form.getSnapshot === 'function') {
            applySnap(form.getSnapshot())
          }
          if (typeof form.subscribe === 'function') {
            unsubscribe = form.subscribe(() => {
              if (typeof form.getSnapshot === 'function') {
                applySnap(form.getSnapshot())
              }
            })
          }
          if (typeof form.ensure === 'function') {
            Promise.resolve(form.ensure()).then(() => {
              if (typeof form.getSnapshot === 'function') applySnap(form.getSnapshot())
            }).catch((err) => {
              if (!disposed) {
                setNotice({ kind: 'err', text: formatText(t('error.config'), { error: describeError(err) }) })
              }
            })
          }
        }

        loadCatalog()

        const disposers = []
        const listen = (eventName, fn) => {
          try {
            if (ctx.remote && typeof ctx.remote.$on === 'function') {
              const d = ctx.remote.$on(eventName, fn)
              if (typeof d === 'function') disposers.push(d)
            }
          } catch {}
        }
        const refresh = () => { void loadCatalog() }
        listen('llm/adapters-updated', refresh)
        listen('llm/models-updated', refresh)
        listen('settings/document-updated', refresh)
        listen('credentials/record-updated', refresh)
        try {
          if (typeof ctx.on === 'function') {
            const d = ctx.on('connection/reset', refresh)
            if (typeof d === 'function') disposers.push(d)
          }
        } catch {}

        return () => {
          disposed = true
          if (typeof unsubscribe === 'function') unsubscribe()
          for (const d of disposers) {
            try { d() } catch {}
          }
        }
      }, [ctx, loadCatalog, t])

      const isDirty = useMemo(() => {
        return Object.keys(DEFAULTS).some((k) => draft[k] !== baseline[k])
      }, [draft, baseline])

      const hasSelfRoute = draft.plannerProvider === PKG || draft.executorProvider === PKG

      const handleSave = async () => {
        const form = formRef.current
        if (!form || !writable || saving || hasSelfRoute) return
        const ops = []
        for (const key of Object.keys(DEFAULTS)) {
          if (draft[key] !== baseline[key]) {
            ops.push({ op: 'set', path: [key], value: draft[key] })
          }
        }
        if (ops.length === 0) return

        setSaving(true)
        setNotice(null)
        try {
          if (typeof form.mutate === 'function') {
            const res = await form.mutate(ops, revision)
            if (res && res.ok === false) {
              throw new Error(describeError(res.error))
            }
          } else if (typeof form.set === 'function') {
            for (const item of ops) {
              const res = await form.set(item.path[0], item.value)
              if (res && res.ok === false) {
                throw new Error(describeError(res.error))
              }
            }
          } else {
            throw new Error('configForms handle has no mutate/set method')
          }
          setBaseline({ ...draft })
          setNotice({ kind: 'ok', text: t('saved') })
        } catch (err) {
          setNotice({ kind: 'err', text: formatText(t('error.save'), { error: describeError(err) }) })
        } finally {
          setSaving(false)
        }
      }

      const controlsDisabled = !writable || saving

      return h('div', { className: 'dsh-orch' },
        h('div', { className: 'dsh-orch__header' },
          h('div', null,
            h('h3', { className: 'dsh-orch__title' }, t('title')),
            h('p', { className: 'dsh-orch__sub' }, t('subtitle')),
          ),
          h('button', {
            type: 'button',
            className: 'dsh-orch__btn',
            disabled: loadingCatalog,
            onClick: loadCatalog,
          }, loadingCatalog ? t('refreshing') : t('refresh')),
        ),
        loadingCatalog && groups.length === 0
          ? h('div', { className: 'dsh-orch__msg' }, t('loading'))
          : null,
        catalogError
          ? h('div', { className: 'dsh-orch__msg dsh-orch__msg--err' }, catalogError)
          : null,
        !loadingCatalog && !catalogError && groups.length === 0
          ? h('div', { className: 'dsh-orch__msg' }, t('emptyCatalog'))
          : null,
        h(ModelCard, {
          t,
          title: t('planner.title'),
          desc: t('planner.desc'),
          groups,
          provider: draft.plannerProvider,
          model: draft.plannerModel,
          effort: draft.plannerReasoningEffort,
          disabled: controlsDisabled,
          onChange: (next) => setDraft((prev) => ({
            ...prev,
            plannerProvider: next.provider,
            plannerModel: next.model,
            plannerReasoningEffort: next.effort,
          })),
        }),
        h(ModelCard, {
          t,
          title: t('executor.title'),
          desc: t('executor.desc'),
          groups,
          provider: draft.executorProvider,
          model: draft.executorModel,
          effort: draft.executorReasoningEffort,
          disabled: controlsDisabled,
          onChange: (next) => setDraft((prev) => ({
            ...prev,
            executorProvider: next.provider,
            executorModel: next.model,
            executorReasoningEffort: next.effort,
          })),
        }),
        h('div', { className: 'dsh-orch__card' },
          h('h4', { className: 'dsh-orch__card-title' }, t('options.title')),
          h('label', { className: 'dsh-orch__toggle' },
            h('input', {
              type: 'checkbox',
              checked: draft.allowReadOnlyShell,
              disabled: controlsDisabled,
              onChange: (e) => setDraft((prev) => ({ ...prev, allowReadOnlyShell: e.target.checked })),
            }),
            h('span', { className: 'dsh-orch__toggle-text' },
              h('span', { className: 'dsh-orch__toggle-title' }, t('option.allowReadOnlyShell')),
              h('span', { className: 'dsh-orch__toggle-desc' }, t('option.allowReadOnlyShell.desc')),
            ),
          ),
          h('label', { className: 'dsh-orch__toggle' },
            h('input', {
              type: 'checkbox',
              checked: draft.reviewOnComplete,
              disabled: controlsDisabled,
              onChange: (e) => setDraft((prev) => ({ ...prev, reviewOnComplete: e.target.checked })),
            }),
            h('span', { className: 'dsh-orch__toggle-text' },
              h('span', { className: 'dsh-orch__toggle-title' }, t('option.reviewOnComplete')),
              h('span', { className: 'dsh-orch__toggle-desc' }, t('option.reviewOnComplete.desc')),
            ),
          ),
          h('label', { className: 'dsh-orch__toggle' },
            h('input', {
              type: 'checkbox',
              checked: draft.fastTrackRoutineTurns,
              disabled: controlsDisabled,
              onChange: (e) => setDraft((prev) => ({ ...prev, fastTrackRoutineTurns: e.target.checked })),
            }),
            h('span', { className: 'dsh-orch__toggle-text' },
              h('span', { className: 'dsh-orch__toggle-title' }, t('option.fastTrackRoutineTurns')),
              h('span', { className: 'dsh-orch__toggle-desc' }, t('option.fastTrackRoutineTurns.desc')),
            ),
          ),
          h('div', { className: 'dsh-orch__grid' },
            h('label', { className: 'dsh-orch__field' },
              h('span', { className: 'dsh-orch__label' }, t('option.planRemindAfterSteps')),
              h('input', {
                type: 'number',
                min: 0,
                max: 200,
                step: 1,
                className: 'dsh-orch__input',
                value: draft.planRemindAfterSteps,
                disabled: controlsDisabled,
                onChange: (e) => {
                  const rawVal = Number(e.target.value)
                  const nextVal = Number.isFinite(rawVal) ? Math.max(0, Math.min(200, Math.floor(rawVal))) : 0
                  setDraft((prev) => ({ ...prev, planRemindAfterSteps: nextVal }))
                },
              }),
              h('span', { className: 'dsh-orch__toggle-desc' }, t('option.planRemindAfterSteps.desc')),
            ),
            h('label', { className: 'dsh-orch__field' },
              h('span', { className: 'dsh-orch__label' }, t('option.reviewEverySteps')),
              h('input', {
                type: 'number',
                min: 0,
                max: 200,
                step: 1,
                className: 'dsh-orch__input',
                value: draft.reviewEverySteps,
                disabled: controlsDisabled,
                onChange: (e) => {
                  const rawVal = Number(e.target.value)
                  const nextVal = Number.isFinite(rawVal) ? Math.max(0, Math.min(200, Math.floor(rawVal))) : 0
                  setDraft((prev) => ({ ...prev, reviewEverySteps: nextVal }))
                },
              }),
              h('span', { className: 'dsh-orch__toggle-desc' }, t('option.reviewEverySteps.desc')),
            ),
          ),
        ),
        !writable
          ? h('div', { className: 'dsh-orch__msg' }, t('readonly'))
          : null,
        h('div', { className: 'dsh-orch__actions' },
          h('button', {
            type: 'button',
            className: 'dsh-orch__btn dsh-orch__btn--primary',
            disabled: !writable || saving || !isDirty || hasSelfRoute,
            onClick: handleSave,
          }, saving ? t('saving') : t('save')),
          notice
            ? h('span', { className: 'dsh-orch__msg ' + (notice.kind === 'ok' ? 'dsh-orch__msg--ok' : 'dsh-orch__msg--err') }, notice.text)
            : null,
        ),
      )
    }

    function apply(ctx) {
      ctx.effect(
        () => ctx.locale.register(NS, { en, zh, 'zh-CN': zh }),
        'dsh-orchestrator: locale dictionaries',
      )
      ctx.effect(() => {
        if (typeof document === 'undefined') return undefined
        if (document.querySelector(`style[data-plugin-css=${JSON.stringify(STYLE_ID)}]`) !== null) return undefined
        const tag = document.createElement('style')
        tag.dataset.plugin = PKG
        tag.dataset.pluginCss = STYLE_ID
        tag.textContent = CSS
        document.head.appendChild(tag)
        return () => tag.remove()
      }, 'dsh-orchestrator: styles')

      const t = ctx.locale.bind(NS)
      ctx.inject(['configForms'], (child) => {
        child.slots.inject('plugins.bundle.config', () =>
          child.slots.register(
            { name: 'plugins.bundle.config', key: PKG, locale: NS },
            () => h(SettingsPage, { ctx: child, t }),
          ),
        )
      })
    }

    return { inject, apply }
  },
})
