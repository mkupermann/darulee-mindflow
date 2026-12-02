import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, isTauri, newId, RpcError } from './api'
import { Canvas } from './canvas/Canvas'
import { EMPTY_SELECTION, type Selection } from './canvas/selection'
import { crossEdge } from './canvas/geometry'
import { Icon } from './canvas/Icons'
import type { IconName } from './canvas/iconPaths'
import { InlineEditor, type AfterCommit, type TextFormatKey } from './canvas/InlineEditor'
import { neighbour, placeChild, placeSiblingBelow, SIBLING_GAP_Y, type Direction } from './canvas/navigation'
import { buildScene, contentBounds, estimateSize, FALLBACK_STYLE, nodeRect, nodeSizes, withDescendants } from './canvas/scene'
import { clearMeasureCache, measureWithCanvas } from './canvas/text'
import {
  fitTo,
  intersects,
  toScreen,
  visibleWorld,
  zoomAt,
  type Vec,
  type Viewport,
} from './canvas/viewport'
import { FormatPanel } from './format/FormatPanel'
import { copyFormat, pasteFormat, patchStyle, targetsFor, toggleSpanPatch, type CopiedFormat } from './format/formatting'
import type { AppCatalog } from './generated/AppCatalog'
import type { Command } from './generated/Command'
import type { LayoutKind } from './generated/LayoutKind'
import type { Point } from './generated/Point'
import type { DocState } from './generated/DocState'
import type { Node } from './generated/Node'
import type { Sheet } from './generated/Sheet'
import { createStore, useStore } from './store'
import { locale, translate, type MessageKey } from './i18n'
import { deleteSelection, indexAfter, moveNodes, previewAddNode, reorder, reparentOnly, selectionAfterDelete, withPreviews, type AddNodeCommand } from './ops'

const t = (key: MessageKey) => translate(locale, key)

type Editing =
  | { kind: 'node'; id: string; draft: string; original: string; selectAll: boolean; mergeKey: string | null }
  | { kind: 'edge'; id: string; draft: string }

interface Toast {
  id: number
  message: string
  detail?: string
}

const isMod = (e: KeyboardEvent) => e.metaKey || e.ctrlKey
const ZOOM_STEP = 1.25

export default function App() {
  const [doc, setDoc] = useState<DocState | null>(null)
  const [backendMissing, setBackendMissing] = useState(false)
  const [sheetId, setSheetId] = useState<string | null>(null)
  const [viewport, setViewport] = useState<Viewport>({ cx: 0, cy: 0, zoom: 1, width: 800, height: 600 })
  const [rawSelection, setSelection] = useState<Selection>(EMPTY_SELECTION)
  // Key handlers read `editingStore.get()`: it changes immediately, React state only after a render.
  const [editingStore] = useState(() => createStore<Editing | null>(null))
  const editing = useStore(editingStore)
  const setEditing = editingStore.set
  const [panMode, setPanMode] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [fontsReady, setFontsReady] = useState(0)
  const stageRef = useRef<HTMLDivElement>(null)
  const [fitPending, setFitPending] = useState(true)
  const [catalog, setCatalog] = useState<AppCatalog | null>(null)
  const [panelOpen, setPanelOpen] = useState(true)
  const [copied, setCopied] = useState<CopiedFormat | null>(null)
  const [newMenu, setNewMenu] = useState(false)
  const [routes, setRoutes] = useState<Record<string, Point[]>>({})

  const sheet: Sheet | null = doc?.document.sheets.find((s) => s.id === sheetId) ?? doc?.document.sheets[0] ?? null

  // Build the scene with the editing draft so the node grows while typing.
  const scene = useMemo(() => {
    if (!sheet) return null
    const resolved = doc?.resolved[sheet.id]
    if (editing?.kind !== 'node' || !sheet.nodes[editing.id]) return buildScene(sheet, resolved, measureWithCanvas)
    const node: Node = { ...sheet.nodes[editing.id], text: editing.draft }
    return buildScene({ ...sheet, nodes: { ...sheet.nodes, [editing.id]: node } }, resolved, measureWithCanvas)
    // fontsReady forces re-measuring once the web font is available.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet, doc, editing, fontsReady])

  // Ignore selected ids that no longer exist (after undo, delete, sheet switch).
  const selection = useMemo<Selection>(() => {
    if (!sheet) return EMPTY_SELECTION
    const nodes = rawSelection.nodes.filter((id) => sheet.nodes[id])
    const edges = rawSelection.edges.filter((id) => sheet.edges[id])
    return nodes.length === rawSelection.nodes.length && edges.length === rawSelection.edges.length
      ? rawSelection
      : { nodes, edges }
  }, [sheet, rawSelection])

  const toast = useCallback((message: string, detail?: string) => {
    const id = Date.now() + Math.random()
    setToasts((ts) => [...ts, { id, message, detail }])
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), 7000)
  }, [])

  const report = useCallback(
    (error: unknown) => {
      if (error instanceof RpcError) {
        const key = `error.${error.code}` as MessageKey
        const known = translate('en', key) !== undefined
        toast(known ? t(key) : t('error.generic'), error.detail)
      } else {
        toast(t('error.generic'), String(error))
      }
    },
    [toast],
  )

  // Topics shown before the core confirmed them. Answers to earlier commands
  // do not contain them yet, so they are laid over every answer until confirmed.
  const [pendingAdds] = useState(() => new Map<string, AddNodeCommand>())

  const apply = useCallback(
    async (call: () => Promise<DocState>): Promise<DocState | null> => {
      try {
        const next = await call()
        setDoc(withPreviews(next, pendingAdds.values()))
        return next
      } catch (error) {
        report(error)
        return null
      }
    },
    [report, pendingAdds],
  )

  /**
   * Re-arranges the sheet after a change when it uses an automatic layout.
   * The moves join the change's undo step. Sizes are measured from the new
   * state exactly as it will be drawn.
   */
  const relayout = useCallback(
    async (state: DocState | null, sheetToArrange: string | null): Promise<DocState | null> => {
      const target = state?.document.sheets.find((x) => x.id === sheetToArrange) ?? state?.document.sheets[0]
      if (!state || !target || target.layout === 'free') return state
      const arranged = buildScene(withPreviews(state, pendingAdds.values()).document.sheets.find((x) => x.id === target.id) ?? target, state.resolved[target.id], measureWithCanvas)
      return (await apply(() => api.layout(target.id, nodeSizes(arranged), { amend: true }))) ?? state
    },
    [apply, pendingAdds],
  )

  const exec = useCallback(
    async (command: Command, mergeKey?: string) => relayout(await apply(() => api.execute(command, mergeKey)), sheetId),
    [apply, relayout, sheetId],
  )

  // Startup: a fresh document with localized names.
  useEffect(() => {
    api.catalog().then(setCatalog).catch(() => setBackendMissing(true))
    api
      .newDocument('', `${t('sheet.default')} 1`, t('node.centralTopic'), 'blank', locale)
      .then((d) => {
        setDoc(d)
        setSheetId(d.document.sheets[0].id)
      })
      .catch(() => setBackendMissing(true))
    document.fonts?.ready.then(() => {
      clearMeasureCache()
      setFontsReady((n) => n + 1)
    })
  }, [])

  const loaded = doc !== null
  // Track the stage size.
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setViewport((vp) => ({ ...vp, width, height }))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [loaded])

  // Fit content when a document or sheet is first shown.
  useEffect(() => {
    if (!scene || !fitPending || viewport.width < 50) return
    const b = contentBounds(scene)
    // Fitting needs the measured stage size, so it cannot be derived during render.
    // oxlint-disable-next-line react/set-state-in-effect
    setViewport((vp) => (b ? fitTo(vp, b) : { ...vp, cx: 0, cy: 0, zoom: 1 }))
    setFitPending(false)
  }, [scene, viewport.width, fitPending])


  // Routes for orthogonal cross-links, recomputed after every change.
  const needsRoutes = !!sheet && !!doc && Object.values(doc.resolved[sheet.id]?.edges ?? {}).some((e) => e.line_shape === 'orthogonal')
  useEffect(() => {
    if (!needsRoutes || !sheet || !scene || editing) return
    let cancelled = false
    api
      .routes(sheet.id, nodeSizes(scene))
      .then((r) => !cancelled && setRoutes(r))
      .catch(() => {})
    return () => {
      cancelled = true
    }
    // Only the stored document matters, not the editing draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, sheet?.id, needsRoutes, fontsReady])

  // Window title with unsaved marker.
  useEffect(() => {
    if (!doc) return
    const name = doc.document.title || doc.path?.split(/[\\/]/).pop()?.replace(/\.mindmap$/, '') || t('app.untitled')
    const title = `${doc.dirty ? '• ' : ''}${name} — ${t('app.title')}`
    document.title = title
    if (isTauri) {
      import('@tauri-apps/api/window').then(({ getCurrentWindow }) => getCurrentWindow().setTitle(title)).catch(() => {})
    }
  }, [doc])

  const focused = selection.nodes[selection.nodes.length - 1] ?? null

  // ----- topic creation and editing -----

  /** Size of a new topic, styled like its future siblings. */
  const sizeOf = (text: string, parentId: string | null) => {
    if (!scene || !sheet) return { w: 120, h: 32 }
    const siblings = parentId ? sheet.nodes[parentId]?.children ?? [] : sheet.roots
    const sibling = siblings.map((id) => scene.nodes.get(id)).find(Boolean)
    const parent = parentId ? scene.nodes.get(parentId) : undefined
    const style = sibling?.style ?? (parent && !parent.isCentral ? parent.style : FALLBACK_STYLE)
    return estimateSize(text, style, measureWithCanvas)
  }

  const startEdit = useCallback(
    (id: string, opts: { replace?: string; selectAll?: boolean; mergeKey?: string | null } = {}) => {
      if (!sheet?.nodes[id]) return
      const original = sheet.nodes[id].text
      setSelection({ nodes: [id], edges: [] })
      setEditing({
        kind: 'node',
        id,
        draft: opts.replace ?? original,
        original,
        selectAll: opts.selectAll ?? false,
        mergeKey: opts.mergeKey ?? null,
      })
    },
    [sheet, setEditing],
  )

  const addTopic = useCallback(
    async (parent: string | null, index: number, position: Vec, text: string) => {
      if (!sheet) return
      const id = newId()
      const mergeKey = `new:${id}`
      const command = { type: 'add_node' as const, sheet: sheet.id, node: id, parent, index, text, position }
      // Show the topic and its editor at once; the core's answer replaces the preview.
      pendingAdds.set(id, command)
      setDoc((d) => d && previewAddNode(d, command))
      setSelection({ nodes: [id], edges: [] })
      setEditing({ kind: 'node', id, draft: text, original: text, selectAll: true, mergeKey })
      const confirmed = api.execute(command, mergeKey).finally(() => pendingAdds.delete(id))
      const next = await apply(() => confirmed)
      if (next) await relayout(next, sheet.id)
      if (!next) {
        setEditing(null)
        apply(api.state)
      }
    },
    [sheet, apply, relayout, setEditing, pendingAdds],
  )

  const addChild = useCallback(
    (parentId: string | null = focused) => {
      if (!sheet || !scene || !parentId) return
      const parent = scene.nodes.get(parentId)
      if (!parent) return
      if (sheet.nodes[parentId].collapsed) exec({ type: 'set_collapsed', sheet: sheet.id, node: parentId, collapsed: false })
      const text = t('node.newTopic')
      const size = sizeOf(text, parentId)
      addTopic(parentId, sheet.nodes[parentId].children.length, placeChild(scene, sheet, parentId, size), text)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sheet, scene, focused, exec, addTopic],
  )

  const addSibling = useCallback(
    (id: string | null = focused) => {
      if (!sheet || !scene || !id) return
      const n = scene.nodes.get(id)
      if (!n) return
      if (!n.node.parent) return addChild(id)
      const { parent, index } = indexAfter(sheet, id)
      const text = t('node.newTopic')
      addTopic(parent, index, placeSiblingBelow(scene, id, sizeOf(text, parent)), text)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sheet, scene, focused, addTopic, addChild],
  )

  const commitEdit = useCallback(
    async (then: AfterCommit) => {
      const current = editingStore.get()
      if (!sheet || !current) return
      setEditing(null)
      if (current.kind === 'node') {
        if (current.draft !== current.original && sheet.nodes[current.id]) {
          await exec(
            { type: 'set_node_text', sheet: sheet.id, node: current.id, text: current.draft },
            current.mergeKey ?? undefined,
          )
        }
        // No explicit seal: every new topic has its own merge key, and a different
        // key always starts a new undo step. A separate seal call could arrive after
        // the next topic was created and split it into two undo steps.
        if (then === 'child') addChild(current.id)
        if (then === 'sibling') addSibling(current.id)
      } else if (sheet.edges[current.id] && sheet.edges[current.id].label !== current.draft) {
        await exec({ type: 'set_edge_label', sheet: sheet.id, edge: current.id, label: current.draft })
      }
    },
    [sheet, setEditing, editingStore, exec, addChild, addSibling],
  )

  // ----- other actions -----

  const removeSelected = useCallback(async () => {
    if (!sheet) return
    const command = deleteSelection(sheet, selection.nodes, selection.edges)
    if (!command) return
    const next = selectionAfterDelete(sheet, selection.nodes)
    if (await exec(command)) setSelection({ nodes: next ? [next] : [], edges: [] })
  }, [sheet, selection, exec])

  const connect = useCallback(() => {
    if (!sheet || selection.nodes.length !== 2) return
    const [source, target] = selection.nodes
    const id = newId()
    exec({ type: 'add_edge', sheet: sheet.id, edge: { id, source, target, label: '', template: null, style: {} } }).then((d) => {
      if (d) setSelection({ nodes: [], edges: [id] })
    })
  }, [sheet, selection, exec])

  const toggleCollapse = useCallback(
    (id: string) => {
      if (!sheet?.nodes[id] || sheet.nodes[id].children.length === 0) return
      exec({ type: 'set_collapsed', sheet: sheet.id, node: id, collapsed: !sheet.nodes[id].collapsed })
    },
    [sheet, exec],
  )

  const fit = useCallback(() => {
    const b = scene && contentBounds(scene)
    if (b) setViewport((vp) => fitTo(vp, b))
  }, [scene])

  const zoomBy = (factor: number) =>
    setViewport((vp) => zoomAt(vp, { x: vp.width / 2, y: vp.height / 2 }, factor))

  const confirmDiscard = async () => {
    if (!doc?.dirty) return true
    if (isTauri) {
      const { ask } = await import('@tauri-apps/plugin-dialog')
      return ask(t('confirm.discard'), { kind: 'warning' })
    }
    return window.confirm(t('confirm.discard'))
  }

  const showDocument = (d: DocState | null) => {
    if (!d) return
    setFitPending(true)
    setSheetId(d.document.sheets[0].id)
    setSelection(EMPTY_SELECTION)
  }

  const newDocument = async (template = 'blank') => {
    setNewMenu(false)
    if (!(await confirmDiscard())) return
    showDocument(await apply(() => api.newDocument('', `${t('sheet.default')} 1`, t('node.centralTopic'), template, locale)))
  }

  // ----- formatting -----

  const formatTargets = () => (sheet ? targetsFor(sheet, selection.nodes, selection.edges) : [])

  const copyFormatNow = () => {
    const [first] = formatTargets()
    if (sheet && first && first.type !== 'sheet') setCopied(copyFormat(sheet, first))
  }

  const pasteFormatNow = () => {
    const command = copied && pasteFormat(formatTargets(), copied)
    if (command) exec(command)
  }

  /** Toggles bold/italic/… for whole topics (outside text editing). */
  const toggleTopicStyle = (key: 'bold' | 'italic' | 'underline' | 'strike') => {
    if (!sheet || !doc || selection.nodes.length === 0) return
    const targets = formatTargets()
    const resolved = doc.resolved[sheet.id]
    const styles = selection.nodes.map((id) => resolved?.nodes[id]?.style)
    if (key === 'bold') {
      const allBold = styles.every((st) => (st?.font_weight ?? 400) >= 600)
      exec(patchStyle(sheet, targets, { font_weight: allBold ? 400 : 700 }))
    } else {
      const allOn = styles.every((st) => st?.[key] === true)
      exec(patchStyle(sheet, targets, { [key]: !allOn }))
    }
  }

  /** Formats a character range of the topic being edited. */
  const formatText = async (start: number, end: number, key: TextFormatKey) => {
    const current = editingStore.get()
    if (!sheet || current?.kind !== 'node' || !sheet.nodes[current.id]) return
    let latest = doc
    if (current.draft !== sheet.nodes[current.id].text) {
      // Commit the draft first so the range refers to the stored text.
      latest = await exec({ type: 'set_node_text', sheet: sheet.id, node: current.id, text: current.draft }, current.mergeKey ?? undefined)
      setEditing({ ...current, original: current.draft })
    }
    const node = latest?.document.sheets.find((x) => x.id === sheet.id)?.nodes[current.id]
    const style = latest?.resolved[sheet.id]?.nodes[current.id]?.style
    if (!node || !style) return
    const base = key === 'bold' ? (style.font_weight ?? 400) >= 600 : !!style[key]
    const patch = toggleSpanPatch(node.spans, start, end, key, base)
    exec({ type: 'format_text', sheet: sheet.id, node: current.id, start, end, style: patch })
  }

  const openDocument = async () => {
    if (!(await confirmDiscard())) return
    let path: string | null
    if (isTauri) {
      const { open } = await import('@tauri-apps/plugin-dialog')
      const picked = await open({ multiple: false, filters: [{ name: t('file.filterName'), extensions: ['mindmap'] }] })
      path = typeof picked === 'string' ? picked : null
    } else {
      path = window.prompt(t('file.pathPrompt'))
    }
    if (path) showDocument(await apply(() => api.open(path)))
  }

  const saveDocument = async (saveAs = false) => {
    if (!doc) return
    let path: string | undefined
    if (saveAs || !doc.path) {
      const suggested = `${doc.document.title || t('app.untitled')}.mindmap`
      if (isTauri) {
        const { save } = await import('@tauri-apps/plugin-dialog')
        path = (await save({ defaultPath: suggested, filters: [{ name: t('file.filterName'), extensions: ['mindmap'] }] })) ?? undefined
      } else {
        path = window.prompt(t('file.pathPrompt'), suggested) ?? undefined
      }
      if (!path) return
    }
    await apply(() => api.save(path))
  }

  const addSheet = async () => {
    if (!doc) return
    const id = newId()
    const name = `${t('sheet.default')} ${doc.document.sheets.length + 1}`
    const sheetData: Sheet = { id, name, kind: 'mindmap', roots: [], nodes: {}, edges: {}, style: {}, layout: 'mindmap' }
    if (await exec({ type: 'add_sheet', sheet: sheetData, index: doc.document.sheets.length })) {
      setFitPending(true)
      setSheetId(id)
      setSelection(EMPTY_SELECTION)
    }
  }

  /**
   * After dropping onto a topic, the dragged subtrees are placed as its last
   * children (stacked below each other), not where the pointer was released.
   */
  const placeReparented = (reparent: { ids: string[]; parent: string }) => {
    const moves: { node: string; position: Vec }[] = []
    if (!scene || !sheet) return moves
    let below: { y: number } | null = null
    for (const id of reparent.ids) {
      const n = scene.nodes.get(id)!
      let target = placeChild(scene, sheet, reparent.parent, n)
      if (below) target = { ...target, y: below.y + SIBLING_GAP_Y + n.h / 2 }
      below = { y: target.y + n.h / 2 }
      const dx = target.x - n.node.position.x
      const dy = target.y - n.node.position.y
      for (const sub of withDescendants(sheet, [id])) {
        const p = sheet.nodes[sub].position
        moves.push({ node: sub, position: { x: p.x + dx, y: p.y + dy } })
      }
    }
    return moves
  }

  const createAt = (world: Vec) => {
    if (!sheet) return
    const central = sheet.roots.length === 0
    addTopic(null, sheet.roots.length, world, central ? t('node.centralTopic') : t('node.floatingTopic'))
  }

  // ----- keyboard -----

  useEffect(() => {
    const onKeyDown = async (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.closest('input, textarea, [contenteditable]')) return
      const editing = editingStore.get()
      if (editing) {
        // Keys typed before the editor has focus (it mounts a moment later) belong to it.
        if (editing.kind !== 'node' || isMod(e) || e.altKey) return
        if (e.key.length === 1) {
          e.preventDefault()
          setEditing({ ...editing, draft: editing.selectAll ? e.key : editing.draft + e.key, selectAll: false })
        } else if (e.key === 'Enter' || e.key === 'Tab') {
          e.preventDefault()
          commitEdit(e.key === 'Tab' ? 'child' : 'none')
        }
        return
      }
      if (!sheet || !scene) return

      if (e.key === ' ' && !e.repeat) {
        e.preventDefault()
        setPanMode(true)
        return
      }

      if (isMod(e)) {
        const k = e.key.toLowerCase()
        const handled = () => e.preventDefault()
        if (k === 'z' && !e.shiftKey) return handled(), apply(api.undo)
        if ((k === 'z' && e.shiftKey) || k === 'y') return handled(), apply(api.redo)
        if (k === 'f' && e.shiftKey) return handled(), setPanelOpen((o) => !o)
        if (e.altKey && (k === 'c' || e.code === 'KeyC')) return handled(), copyFormatNow()
        if (e.altKey && (k === 'v' || e.code === 'KeyV')) return handled(), pasteFormatNow()
        if (k === 'b') return handled(), toggleTopicStyle('bold')
        if (k === 'i') return handled(), toggleTopicStyle('italic')
        if (k === 'u') return handled(), toggleTopicStyle('underline')
        if (k === 's') return handled(), saveDocument(e.shiftKey)
        if (k === 'o') return handled(), openDocument()
        if (k === 'n') return handled(), newDocument()
        if (k === 'l') return handled(), connect()
        if (k === 'a') {
          handled()
          return setSelection({ nodes: scene.order.filter((n) => !n.hidden).map((n) => n.id), edges: [] })
        }
        if (k === '=' || k === '+') return handled(), zoomBy(ZOOM_STEP)
        if (k === '-') return handled(), zoomBy(1 / ZOOM_STEP)
        if (k === '0') return handled(), setViewport((vp) => ({ ...vp, zoom: 1 }))
        return
      }

      if (e.shiftKey && (e.code === 'Digit1' || e.key === '!')) return e.preventDefault(), fit()

      switch (e.key) {
        case 'Tab':
          e.preventDefault()
          return addChild()
        case 'Enter':
          e.preventDefault()
          return addSibling()
        case 'F2':
          e.preventDefault()
          if (focused) startEdit(focused)
          return
        case 'Delete':
        case 'Backspace':
          e.preventDefault()
          return removeSelected()
        case 'Escape':
          return setSelection(EMPTY_SELECTION)
        case '/':
          e.preventDefault()
          if (focused) toggleCollapse(focused)
          return
        case 'ArrowLeft':
        case 'ArrowRight':
        case 'ArrowUp':
        case 'ArrowDown': {
          e.preventDefault()
          const dir = e.key.slice(5).toLowerCase() as Direction
          const from = focused ?? sheet.roots[0]
          if (!from) return
          const next = focused ? neighbour(scene, from, dir) : from
          if (next) {
            setSelection({ nodes: [next], edges: [] })
            // Keep the focused node in view.
            const r = nodeRect(scene.nodes.get(next)!)
            if (!intersects(r, visibleWorld(viewport, -40))) setViewport((vp) => ({ ...vp, cx: r.x + r.w / 2, cy: r.y + r.h / 2 }))
          }
          return
        }
      }

      // Typing a character on a selected topic replaces its text.
      if (focused && e.key.length === 1 && !e.altKey) {
        e.preventDefault()
        startEdit(focused, { replace: e.key })
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ') setPanMode(false)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  })

  // ----- render -----

  if (backendMissing) {
    return <div className="fatal">{t('app.backendMissing')}</div>
  }
  if (!doc || !sheet || !scene) {
    return <div className="fatal">{t('app.loading')}</div>
  }

  const editingNode = editing?.kind === 'node' ? scene.nodes.get(editing.id) : undefined
  const editingEdge = editing?.kind === 'edge' ? sheet.edges[editing.id] : undefined
  const anyVisible = scene.order.some((n) => !n.hidden && intersects(nodeRect(n), visibleWorld(viewport)))

  let edgeLabelPos: Vec | null = null
  if (editingEdge) {
    const a = scene.nodes.get(editingEdge.source)
    const b = scene.nodes.get(editingEdge.target)
    if (a && b) {
      const sr = (r: ReturnType<typeof nodeRect>) => {
        const p = toScreen(viewport, r)
        return { x: p.x, y: p.y, w: r.w * viewport.zoom, h: r.h * viewport.zoom }
      }
      edgeLabelPos = crossEdge(sr(nodeRect(a)), sr(nodeRect(b))).mid
    }
  }

  const button = (icon: IconName, label: MessageKey, onClick: () => void, disabled = false) => (
    <button className="tool" title={t(label)} aria-label={t(label)} onClick={onClick} disabled={disabled}>
      <Icon name={icon} />
    </button>
  )

  return (
    <div className="app">
      <header className="toolbar">
        <div className="group new-group">
          {button('newDoc', 'toolbar.new', () => setNewMenu((o) => !o))}
          {newMenu && catalog && (
            <div className="menu" role="menu" onPointerLeave={() => setNewMenu(false)}>
              <div className="menu-title">{t('newDoc.title')}</div>
              {catalog.document_templates.map((d) => (
                <button key={d.id} role="menuitem" onClick={() => newDocument(d.id)}>
                  {locale === 'de' ? d.name_de : d.name_en}
                </button>
              ))}
            </div>
          )}
          {button('open', 'toolbar.open', openDocument)}
          {button('save', 'toolbar.save', () => saveDocument())}
        </div>
        <div className="group">
          {button('undo', 'toolbar.undo', () => apply(api.undo), !doc.can_undo)}
          {button('redo', 'toolbar.redo', () => apply(api.redo), !doc.can_redo)}
        </div>
        <div className="group">
          {button('child', 'toolbar.addChild', () => addChild(), !focused)}
          {button('sibling', 'toolbar.addSibling', () => addSibling(), !focused)}
          {button('connect', 'toolbar.connect', connect, selection.nodes.length !== 2)}
          {button('trash', 'toolbar.delete', removeSelected, selection.nodes.length + selection.edges.length === 0)}
        </div>
        <select
          className="layout-select"
          aria-label={t('layout.label')}
          title={t('layout.label')}
          value={sheet.layout}
          onChange={(e) => exec({ type: 'set_layout', sheet: sheet.id, layout: e.target.value as LayoutKind })}
        >
          {(['mindmap', 'radial', 'tree_right', 'tree_down', 'org_chart', 'fishbone', 'timeline', 'free'] as const).map((k) => (
            <option key={k} value={k}>
              {t(`layout.${k}`)}
            </option>
          ))}
        </select>
        <button
          className={`tool format-toggle ${panelOpen ? 'on' : ''}`}
          title={t('toolbar.format')}
          aria-label={t('toolbar.format')}
          aria-pressed={panelOpen}
          onClick={() => setPanelOpen((o) => !o)}
        >
          <Icon name="brush" />
        </button>
        <input
          className="doc-title"
          aria-label={t('toolbar.title')}
          placeholder={t('app.untitled')}
          defaultValue={doc.document.title}
          key={`${doc.path}-${doc.document.title}`}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          onBlur={(e) => {
            if (e.target.value !== doc.document.title) exec({ type: 'set_document_title', title: e.target.value })
          }}
        />
      </header>

      <div className="workspace">
      <main className="stage" ref={stageRef}>
        <Canvas
          sheet={sheet}
          scene={scene}
          edgeStyles={doc.resolved[sheet.id]?.edges ?? {}}
          layout={sheet.layout}
          routes={routes}
          viewport={viewport}
          onViewport={setViewport}
          selection={selection}
          onSelection={setSelection}
          panMode={panMode}
          editingId={editingNode?.id ?? null}
          onEditNode={(id) => startEdit(id)}
          onEditEdge={(id) => setEditing({ kind: 'edge', id, draft: sheet.edges[id].label })}
          onMove={(moves, ids, parent) => {
            const reparent = parent ? { ids, parent } : null
            if (sheet.layout === 'free') return exec(moveNodes(sheet, reparent ? placeReparented(reparent) : moves, reparent))
            // Automatic arrangements: dropping on a topic re-parents, elsewhere it re-orders.
            const dropped = moves.find((m) => m.node === ids[0])?.position
            const command = parent ? reparentOnly(sheet, ids, parent) : ids.length === 1 && dropped ? reorder(sheet, sheet.layout, ids[0], dropped) : null
            if (command) exec(command)
            else setDoc((d) => d && { ...d })
          }}
          onToggleCollapse={toggleCollapse}
          onCreateAt={createAt}
        >
          {editing?.kind === 'node' && editingNode && (
            <InlineEditor
              key={editing.id}
              n={editingNode}
              viewport={viewport}
              value={editing.draft}
              onChange={(draft) => setEditing((e) => e && { ...e, draft })}
              selectAll={editing.selectAll}
              onCommit={commitEdit}
              onCancel={() => setEditing(null)}
              onFormat={formatText}
            />
          )}
          {editing?.kind === 'edge' && edgeLabelPos && (
            <input
              className="edge-editor overlay"
              autoFocus
              value={editing.draft}
              placeholder={t('edge.labelPlaceholder')}
              style={{ left: edgeLabelPos.x, top: edgeLabelPos.y }}
              onChange={(e) => setEditing({ ...editing, draft: e.target.value })}
              onBlur={() => commitEdit('none')}
              onPointerDown={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === 'Enter') commitEdit('none')
                if (e.key === 'Escape') setEditing(null)
              }}
            />
          )}
        </Canvas>

        {scene.order.length === 0 && <div className="empty-hint">{t('canvas.emptySheet')}</div>}
        {scene.order.length > 0 && !anyVisible && (
          <button className="back-to-content" onClick={fit}>
            <Icon name="target" size={16} /> {t('canvas.backToContent')}
          </button>
        )}

        <div className="zoom-controls">
          {button('zoomOut', 'toolbar.zoomOut', () => zoomBy(1 / ZOOM_STEP))}
          <button className="zoom-value" title={t('toolbar.zoomReset')} onClick={() => setViewport((vp) => ({ ...vp, zoom: 1 }))}>
            {Math.round(viewport.zoom * 100)} %
          </button>
          {button('zoomIn', 'toolbar.zoomIn', () => zoomBy(ZOOM_STEP))}
          {button('fit', 'toolbar.fit', fit)}
        </div>

        <div className="toasts" role="status">
          {toasts.map((x) => (
            <div key={x.id} className="toast">
              <div>{x.message}</div>
              {x.detail && (
                <details>
                  <summary>{t('error.details')}</summary>
                  <code>{x.detail}</code>
                </details>
              )}
            </div>
          ))}
        </div>
      </main>
      {panelOpen && catalog && (
        <FormatPanel
          doc={doc.document}
          sheet={sheet}
          resolved={doc.resolved[sheet.id]}
          catalog={catalog}
          selection={selection}
          exec={exec}
          seal={() => apply(api.seal)}
          onCopy={copyFormatNow}
          onPaste={pasteFormatNow}
          canPaste={!!copied && formatTargets().some((x) => x.type === copied.kind)}
        />
      )}
      </div>

      <footer className="sheetbar">
        {doc.document.sheets.map((s) => (
          <button
            key={s.id}
            className={`sheet-tab ${s.id === sheet.id ? 'active' : ''}`}
            onClick={() => {
              if (s.id === sheet.id) return
              setFitPending(true)
              setSheetId(s.id)
              setSelection(EMPTY_SELECTION)
            }}
          >
            {s.name}
          </button>
        ))}
        <button className="sheet-tab add" title={t('sheet.add')} aria-label={t('sheet.add')} onClick={addSheet}>
          <Icon name="plus" size={14} />
        </button>
        <span className="hint">{t('canvas.hint')}</span>
      </footer>
    </div>
  )
}
