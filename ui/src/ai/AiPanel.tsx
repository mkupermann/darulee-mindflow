// The chat with an AI assistant in the sidebar. What the user sees to the
// left goes along as context. The assistant only answers; changes it proposes
// are carried out by the app, at once ("Auto") or after approval ("Ask").

import { useEffect, useRef, useState } from 'react'
import { locale, t } from '../i18n'
import { Markdown } from '../knowledge/Markdown'
import { describeAction, needsApproval, parseReply, type AiAction, type AiMode } from './actions'
import { assist, staysLocal, type Provider } from './assist'
import type { Gathered } from './context'
import { buildPrompt, systemPrompt } from './prompt'

/** A question handed over from a menu ("Ask the AI"). */
export interface AiRequest {
  id: number
  question: string
  /** Send at once; otherwise the question is put into the input to be finished. */
  send: boolean
  /** A note or file the question is about, when it is not what is shown. */
  target?: AiTarget
}

export interface AiTarget {
  kind: 'note' | 'file'
  name: string
}

/** The chat outlives the sidebar being closed or showing another tab. */
let kept: unknown[] = []

interface Proposal {
  action: AiAction
  label: string
  state: 'pending' | 'applied' | 'discarded' | 'failed'
  error?: string
}

interface Message {
  role: 'user' | 'assistant'
  /** The answer as it arrived, with the blocks of changes. */
  raw: string
  /** What the user was looking at when they asked (user messages). */
  about?: string
  running?: boolean
  error?: string
  proposals?: Proposal[]
  problems?: string[]
  /** The context the question was asked with; its short names give the proposals their targets. */
  context?: Gathered
}

interface Props {
  /** What is on screen now, for the line above the input. */
  summary: { kind: Gathered['kind']; title: string; count: number; unreadable?: boolean }
  /** Gathers the context when a question is sent: what is shown, or the target of a request. */
  gather: (target?: AiTarget) => Promise<Gathered>
  /** Whether there is something the assistant could change (a map, or a note folder). */
  canChange: boolean
  /** Carries out one action; resolves to an error text, or null when done. */
  apply: (action: AiAction, context: Gathered) => Promise<string | null>
  request: AiRequest | null
}

const remembered = (key: string, fallback: string) => {
  try {
    return localStorage.getItem(key) ?? fallback
  } catch {
    return fallback
  }
}
const remember = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Without storage the choice lasts for this session.
  }
}

export function AiPanel({ summary, gather, canChange, apply, request }: Props) {
  const [providers, setProviders] = useState<Provider[] | null>(null)
  const [provider, setProviderState] = useState(() => remembered('ai.provider', ''))
  const [models, setModels] = useState<{ for: string; list: string[] } | null>(null)
  const [model, setModelState] = useState('')
  const [mode, setModeState] = useState<AiMode>(() => (remembered('ai.mode', 'ask') === 'auto' ? 'auto' : 'ask'))
  const [withContext, setWithContext] = useState(true)
  const [messages, setMessages] = useState<Message[]>(() => (kept as Message[]).map((m) => (m.running ? { ...m, running: false, error: t('ai.stopped') } : m)))
  const [input, setInput] = useState('')
  const job = useRef<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const running = messages.some((m) => m.running)

  useEffect(() => {
    let cancelled = false
    assist
      .providers()
      .then((list) => {
        if (cancelled) return
        setProviders(list)
        // The assistant used last, if it is still there; otherwise the first one installed.
        setProviderState((now) => (list.some((p) => p.id === now && p.installed) ? now : (list.find((p) => p.installed)?.id ?? '')))
      })
      .catch(() => !cancelled && setProviders([]))
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!provider) return
    let cancelled = false
    assist
      .models(provider)
      .then((list) => {
        if (cancelled) return
        setModels({ for: provider, list })
        const last = remembered(`ai.model.${provider}`, '')
        setModelState(list.includes(last) ? last : (list[0] ?? ''))
      })
      .catch(() => !cancelled && setModels({ for: provider, list: [''] }))
    return () => {
      cancelled = true
    }
  }, [provider])

  // The newest message stays in view while an answer arrives.
  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages])

  const setProvider = (id: string) => {
    setProviderState(id)
    remember('ai.provider', id)
  }
  const setModel = (name: string) => {
    setModelState(name)
    remember(`ai.model.${provider}`, name)
  }
  const setMode = (next: AiMode) => {
    setModeState(next)
    remember('ai.mode', next)
  }

  // Changes are carried out with the document as it is then, not as it was when the question was asked.
  const applyRef = useRef(apply)
  useEffect(() => {
    applyRef.current = apply
  })

  const patchLast = (change: (m: Message) => Message) => setMessages((list) => list.map((m, i) => (i === list.length - 1 ? change(m) : m)))

  /** Carries out the proposals of a message that are marked to go; the others stay as they are. */
  const carryOut = async (index: number, which: (p: Proposal) => boolean) => {
    const message = messagesRef.current[index]
    if (!message?.proposals || !message.context) return
    const next = [...message.proposals]
    for (let i = 0; i < next.length; i++) {
      if (next[i].state !== 'pending' || !which(next[i])) continue
      const failed = await applyRef.current(next[i].action, message.context)
      // Let the app take in the change before the next one builds on it.
      await new Promise((r) => setTimeout(r, 40))
      next[i] = failed ? { ...next[i], state: 'failed', error: failed } : { ...next[i], state: 'applied' }
      setMessages((list) => list.map((m, k) => (k === index ? { ...m, proposals: [...next] } : m)))
    }
  }
  // The messages as they are now, for work that outlives a render.
  const messagesRef = useRef(messages)
  useEffect(() => {
    messagesRef.current = messages
    kept = messages
  }, [messages])
  // Going away ends a running question.
  useEffect(
    () => () => {
      if (job.current) void assist.cancel(job.current)
    },
    [],
  )

  const send = async (question: string, target?: AiTarget) => {
    const q = question.trim()
    const chosen = providers?.find((p) => p.id === provider)
    if (!q || running || !chosen?.installed) return
    setInput('')
    let context: Gathered
    try {
      context = await gather(target)
    } catch (e) {
      setMessages((list) => [...list, { role: 'user', raw: q }, { role: 'assistant', raw: '', error: String(e) }])
      return
    }
    const sent = withContext && context.kind !== 'none'
    const history = messages.filter((m) => !m.error && m.raw.trim()).map((m) => ({ role: m.role, text: m.role === 'assistant' ? parseReply(m.raw).text : m.raw }))
    setMessages((list) => [...list, { role: 'user', raw: q, about: sent ? context.title : undefined }, { role: 'assistant', raw: '', running: true, context }])
    try {
      const { id } = await assist.start(provider, model, systemPrompt(locale, canChange), buildPrompt({ context: sent ? context.text : null, history, question: q }))
      job.current = id
      for (;;) {
        await new Promise((r) => setTimeout(r, 150))
        const state = await assist.poll(id)
        patchLast((m) => ({ ...m, raw: state.text }))
        if (!state.done) continue
        job.current = null
        const parsed = parseReply(state.text)
        const names = new Map([...context.refs].map(([short, node]) => [short, nodeTitles.current(node) ?? short]))
        const proposals: Proposal[] = state.cancelled ? [] : parsed.actions.map((action) => ({ action, label: describeAction(action, names, locale), state: 'pending' }))
        const index = messagesRef.current.length - 1
        const done: Message = { role: 'assistant', raw: state.text, context, proposals, problems: parsed.problems, error: state.error ?? (state.cancelled ? t('ai.stopped') : !state.text.trim() ? t('ai.empty') : undefined) }
        messagesRef.current = messagesRef.current.map((m, k) => (k === index ? done : m))
        setMessages(messagesRef.current)
        if (proposals.length) await carryOut(index, (p) => !needsApproval(p.action, mode))
        break
      }
    } catch (e) {
      job.current = null
      const message = e instanceof Error ? e.message : String(e)
      patchLast((m) => ({ ...m, running: false, error: message }))
    }
  }
  // Topic texts for the labels come from the context of the question: `[t3] Budget`.
  const nodeTitles = useRef<(node: string) => string | null>(() => null)
  nodeTitles.current = (node) => {
    const ctx = messagesRef.current[messagesRef.current.length - 1]?.context
    if (!ctx) return null
    const short = [...ctx.refs].find(([, id]) => id === node)?.[0]
    const line = short ? ctx.text.split('\n').find((l) => l.includes(`[${short}] `)) : null
    return line ? line.slice(line.indexOf('] ') + 2).replace(/ \{.*\}$/, '') : null
  }

  // A question from a menu: sent at once, or put into the input.
  const handled = useRef(0)
  useEffect(() => {
    if (!request || request.id === handled.current || !providers) return
    handled.current = request.id
    if (request.send) void send(request.question, request.target)
    else {
      setInput(request.question)
      inputRef.current?.focus()
    }
    // Only a new request counts; `send` reads the state of the moment.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [request, providers])

  const stop = () => {
    if (job.current) void assist.cancel(job.current)
  }

  const chosen = providers?.find((p) => p.id === provider)
  const installed = providers?.filter((p) => p.installed) ?? []
  const local = staysLocal(chosen, model)
  const modelList = models?.for === provider ? models.list : []

  if (providers && installed.length === 0) {
    return (
      <div className="ai-panel">
        <div className="ai-none">
          <p>
            <strong>{t('ai.noneTitle')}</strong>
          </p>
          <p className="muted">{t('ai.noneText')}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="ai-panel">
      <div className="ai-head">
        <div className="ai-row">
          <select aria-label={t('ai.provider')} value={provider} onChange={(e) => setProvider(e.target.value)} disabled={running}>
            {(providers ?? []).map((p) => (
              <option key={p.id} value={p.id} disabled={!p.installed}>
                {p.installed ? p.name : `${p.name} – ${t('ai.notInstalled')}`}
              </option>
            ))}
          </select>
          <select aria-label={t('ai.model')} value={model} onChange={(e) => setModel(e.target.value)} disabled={running || modelList.length < 2}>
            {modelList.map((m) => (
              <option key={m} value={m}>
                {m || t('ai.modelDefault')}
              </option>
            ))}
          </select>
        </div>
        <div className="ai-row">
          <div className="segmented" role="group" aria-label={t('ai.mode')}>
            {(['ask', 'auto'] as const).map((m) => (
              <button key={m} className={mode === m ? 'on' : ''} aria-pressed={mode === m} title={t(`ai.mode.${m}.hint`)} onClick={() => setMode(m)}>
                {t(`ai.mode.${m}`)}
              </button>
            ))}
          </div>
          <button className="mini" onClick={() => setMessages([])} disabled={running || messages.length === 0}>
            {t('ai.newChat')}
          </button>
        </div>
        <p className="muted small ai-modehint">{t(`ai.mode.${mode}.hint`)}</p>
      </div>

      <div className="ai-messages" ref={listRef} aria-live="polite">
        {messages.length === 0 && <p className="muted ai-hello">{t('ai.hello')}</p>}
        {messages.map((m, i) => {
          if (m.role === 'user')
            return (
              <div key={i} className="ai-msg user">
                <div className="ai-bubble">{m.raw}</div>
                {m.about && (
                  <div className="muted small ai-about">
                    {t('ai.sentWith')} {m.about}
                  </div>
                )}
              </div>
            )
          const shown = parseReply(m.raw)
          return (
            <div key={i} className="ai-msg assistant">
              {shown.text && <Markdown source={shown.text} />}
              {m.running && <p className="muted small ai-typing">{shown.pending ? t('ai.preparing') : shown.text ? '…' : t('ai.thinking')}</p>}
              {m.error && (
                <p className="ai-error" role="alert">
                  {m.error}
                </p>
              )}
              {(m.problems?.length ?? 0) > 0 && <p className="muted small">{t('ai.unreadable')}</p>}
              {m.proposals?.map((p, k) => (
                <div key={k} className={`ai-proposal ${p.state}`}>
                  <div className="ai-proposal-text">
                    <span>{p.label}</span>
                    {p.state === 'applied' && <span className="ai-state">{t('ai.applied')}</span>}
                    {p.state === 'discarded' && <span className="ai-state">{t('ai.discarded')}</span>}
                    {p.state === 'failed' && <span className="ai-state failed">{p.error}</span>}
                  </div>
                  {p.state === 'pending' && (
                    <div className="ai-proposal-buttons">
                      <button className="mini primary" onClick={() => void carryOut(i, (x) => x === p)}>
                        {t('ai.apply')}
                      </button>
                      <button className="mini" onClick={() => setMessages((list) => list.map((x, j) => (j === i ? { ...x, proposals: x.proposals?.map((y) => (y === p ? { ...y, state: 'discarded' } : y)) } : x)))}>
                        {t('ai.discard')}
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {!m.running && shown.text && (
                <button className="mini ai-copy" onClick={() => void navigator.clipboard?.writeText(shown.text)}>
                  {t('ai.copy')}
                </button>
              )}
            </div>
          )
        })}
      </div>

      <div className="ai-foot">
        <label className="ai-context" title={t('ai.contextHint')}>
          <input type="checkbox" checked={withContext && summary.kind !== 'none'} disabled={summary.kind === 'none'} onChange={(e) => setWithContext(e.target.checked)} />
          <span>
            {summary.kind === 'none'
              ? t('ai.context.none')
              : `${t(`ai.context.${summary.kind}`)} ${summary.title}${summary.kind === 'map' ? ` · ${summary.count} ${t(summary.count === 1 ? 'ai.topic' : 'ai.topics')}` : ''}${summary.unreadable ? ` · ${t('ai.context.nameOnly')}` : ''}`}
          </span>
        </label>
        <textarea
          ref={inputRef}
          aria-label={t('ai.input')}
          placeholder={t('ai.placeholder')}
          value={input}
          rows={3}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              void send(input)
            }
          }}
        />
        <div className="ai-row">
          <span className={`small ai-where ${local ? 'local' : ''}`}>{local ? t('ai.staysLocal') : `${t('ai.goesTo')} ${chosen?.name ?? ''}`}</span>
          {running ? (
            <button className="mini" onClick={stop}>
              {t('ai.stop')}
            </button>
          ) : (
            <button className="mini primary" onClick={() => void send(input)} disabled={!input.trim() || !chosen?.installed}>
              {t('ai.send')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
