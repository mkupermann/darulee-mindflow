import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, assetUrl, isTauri, newId, RpcError } from './api'
import { Canvas } from './canvas/Canvas'
import { EMPTY_SELECTION, type Selection } from './canvas/selection'
import { crossEdge } from './canvas/geometry'
import { Icon } from './canvas/Icons'
import type { IconName } from './canvas/iconPaths'
import { InlineEditor, type AfterCommit, type TextFormatKey } from './canvas/InlineEditor'
import { neighbour, placeChild, placeSiblingBelow, SIBLING_GAP_Y, type Direction } from './canvas/navigation'
import { buildScene, contentBounds, estimateSize, FALLBACK_STYLE, nodeRect, nodeSizes, shapeSizes, STICKY, topmost, withContained, withDescendants } from './canvas/scene'
import { clearMeasureCache, measureWithCanvas } from './canvas/text'
import {
  fitTo,
  intersects,
  toScreen,
  toWorld,
  unionRects,
  visibleWorld,
  zoomAt,
  type Vec,
  type Viewport,
  type Rect,
} from './canvas/viewport'
import { FormatPanel } from './format/FormatPanel'
import type { KnowledgeCtx } from './knowledge/context'
import { inMovedFolder } from './notes/tree'
import { CommandPalette, ContextMenu, type MenuItem } from './commands/CommandPalette'
import type { Action } from './commands/palette'
import type { Attachment } from './generated/Attachment'
import { DetailsPanel, type DetailsFocus } from './knowledge/DetailsPanel'
import { prepareAttachment } from './media/attach'
import { canRecord, startRecording, type Recorder, type RecordKind } from './media/record'
import { RecordingBar } from './media/RecordingBar'
import { ExportDialog } from './export/ExportDialog'
import { LearnPanel, type LearnScope } from './learn/LearnPanel'
import { LearnSession } from './learn/LearnSession'
import { cardPages, learn, sessionCards } from './learn/learn'
import { finishPages } from './export/pages'
import type { Study } from './generated/Study'
import type { StudyCard } from './generated/StudyCard'
import { NotesView } from './notes/NotesView'
import { TabBar } from './tabs/TabBar'
import { TimeMachine } from './history/TimeMachine'
import { compareSheets, countMarks, timePoints, type TimePoint } from './history/compare'
import { afterClosing, parseNoteTabs, stepTab, tabKey, tabsFor, withNote, type Tab } from './tabs/tabs'
import { headingsOf, markdownLink, noteUrl, parsePlace, sheetUrl, topicUrl } from './knowledge/places'
import { folderNextTo, freeNoteName, noteSkeleton } from './notes/skeleton'
import { dailyName, noteNameFor, vault as vaultApi, VAULT_KEY, type VaultListing } from './notes/vault'
import { ALIGN_MODES, arrangeBoxes, type AlignMode } from './arrange'
import { NotationPanel } from './notation/NotationPanel'
import { touchedNodes } from './canvas/touched'
import { ZoomWriter } from './draw/ZoomWriter'
import { BoardBar } from './board/BoardBar'
import { STICKY_COLORS, type BoardTool } from './board/tools'
import type { ShapeKind } from './generated/ShapeKind'
import type { Style } from './generated/Style'
import { inkEmbed, inkSvg } from './draw/inkfile'
import type { NibShape } from './draw/strokes'
import { leafName } from './notes/vault'
import { firstBox, STRIP_HEIGHT, type ZoomBox } from './draw/zoombox'
import type { PageLines } from './generated/PageLines'
import { DrawBar } from './draw/DrawBar'
import { LayerPanel } from './draw/LayerPanel'
import { activeLayer, added, CONTENT, DRAWING, drawingBelow, editableStrokes, freeName, layerCommands, layerOfStroke, layersOf, patched, shifted, stored, strokesByLayer } from './draw/layers'
import type { Layer } from './generated/Layer'
import { currentPen, loadDraw, storeDraw, type DrawState, type DrawTool } from './draw/pens'
import { TOOLS } from './draw/strokes'
import type { Piece } from './draw/erase'
import type { Stroke } from './generated/Stroke'
import { addElement, defaultRelation, freeSpot, GAP } from './notation/notation'
import type { ElementInfo } from './generated/ElementInfo'
import type { Problem } from './generated/Problem'
import { RecoveryDialog } from './RecoveryDialog'
import { HelpDialog } from './HelpDialog'
import { fileLabel, recentFiles, storeRecent, withRecent } from './recent'
import { NativeMenu } from './NativeMenu'
import { newTable, writeCells } from './knowledge/table'
import { blankTask, makeTasks, setStatus, subtaskFor, withStatus } from './knowledge/tasks'
import { today } from './knowledge/query'
import { withBoardRule } from './board/kanban'
import { FilterBar } from './board/FilterBar'
import { activeChips, boardChips, clearChips, isBoard, toggleChip } from './board/filter'
import { ProjectDialog } from './project/ProjectDialog'
import { inFolder, PACKED_EXT, PROJECT_KEY, projects } from './project/project'
import type { ProjectInfo } from './generated/ProjectInfo'
import { QuickCapture } from './QuickCapture'
import { Minimap } from './canvas/Minimap'
import { applyAppearance, setAppearance, storedAppearance, type Appearance } from './appearance'
import type { RecoveryEntry } from './generated/RecoveryEntry'
import { McpDialog } from './assistants/McpDialog'
import { mcpStatus, watchExternalChanges, type McpStatus } from './assistants/mcp'
import { EXTENSIONS, runExport, type ExportFormat, type ExportSettings } from './export/exporter'
import { Outline } from './knowledge/Outline'
import { PeoplePanel } from './knowledge/PeoplePanel'
import { isEmpty, parseQuery, search, withAncestors, type Hit } from './knowledge/query'
import { SearchBar, type FilterMode } from './knowledge/SearchBar'
import { TasksPanel, type TaskScope } from './knowledge/TasksPanel'
import { copyFormat, pasteFormat, patchStyle, targetsFor, toggleSpanPatch, type CopiedFormat } from './format/formatting'
import type { AppCatalog } from './generated/AppCatalog'
import type { Command } from './generated/Command'
import type { LayoutKind } from './generated/LayoutKind'
import type { Point } from './generated/Point'
import type { DocState } from './generated/DocState'
import type { Node } from './generated/Node'
import type { Sheet } from './generated/Sheet'
import { createStore, useStore } from './store'
import { copyBranches, outlineToClip, parseOutline, pasteBranches, type Clip } from './clipboard'
import { LANGUAGE_KEY, locale, storedLanguage, translate, type MessageKey } from './i18n'
import { shortcutLabel } from './shortcutLabel'
import { AiPanel, type AiRequest, type AiTarget } from './ai/AiPanel'
import { CalendarView } from './calendar/CalendarView'
import type { NoteTask } from './generated/NoteTask'
import type { NoteTaskFields } from './generated/NoteTaskFields'
import { today as queryToday } from './knowledge/query'
import { topicsToClip, type AiAction } from './ai/actions'
import { fileContext, mapContext, noteContext, tasksContext, NO_CONTEXT, type Gathered } from './ai/context'
import { collectTasks, noteItems, noteWithStatus } from './calendar/calendar'
import { AI_PRESETS, askItems } from './ai/menu'
import type { NotesHandle, NotesShown } from './notes/NotesView'
import { vaultFileUrl } from './notes/vault'
import { deleteSelection, indexAfter, moveNodes, previewAddNode, reparentOnly, selectionAfterDelete, withPreviews, type AddNodeCommand } from './ops'

const t = (key: MessageKey) => shortcutLabel(translate(locale, key))

applyAppearance()

type Editing =
  | { kind: 'node'; id: string; draft: string; original: string; selectAll: boolean; mergeKey: string | null }
  | { kind: 'edge'; id: string; draft: string }

interface Toast {
  id: number
  kind: 'info' | 'error'
  message: string
  detail?: string
  /** One action, e.g. undo. */
  info?: { action: string; run: () => void }
}

/** What the core says when it refuses a change, and the message that explains it. */
const REJECTIONS: [RegExp, MessageKey][] = [
  [/start must not be after due/, 'reject.dateOrder'],
  [/dates must be/, 'reject.date'],
  [/priority must be/, 'reject.priority'],
  [/progress must be/, 'reject.progress'],
  [/tag/, 'reject.tags'],
  [/colour/, 'reject.colour'],
  [/table/, 'reject.table'],
  [/person .* listed twice|person listed twice/, 'reject.personTwice'],
  [/own subtree/, 'reject.ownSubtree'],
  [/last sheet/, 'reject.lastSheet'],
  [/to itself/, 'reject.selfEdge'],
  [/still referenced|still in use/, 'reject.inUse'],
  // The rest means the interface asked for something that no longer fits the document.
  [/does not exist|already exists|out of range|invalid subtree|mismatch|spans|text range|cards|review|needs an asset|finite|size|no template/, 'reject.stale'],
]

const isMod = (e: KeyboardEvent) => e.metaKey || e.ctrlKey
/** Set before the interface reloads itself; the open document is then kept. */
const RESUME_KEY = 'resumeDocument'
const ZOOM_STEP = 1.25

/** Fits `bounds` into the part of the view right of a panel `left` pixels wide. */
function fitBeside(vp: Viewport, bounds: Rect, left: number): Viewport {
  if (!left || vp.width - left < 200) return fitTo(vp, bounds)
  const f = fitTo({ ...vp, width: vp.width - left }, bounds)
  return { ...f, width: vp.width, cx: f.cx - left / 2 / f.zoom }
}

/** Like `fitBeside`, and when the content would lie under the overview map (lower right), fits it above the map. */
function fitClear(vp: Viewport, bounds: Rect, left: number, overview: boolean): Viewport {
  const f = fitBeside(vp, bounds, left)
  if (!overview || vp.width < 1000 || vp.height < 420) return f
  const corner = toScreen(f, { x: bounds.x + bounds.w, y: bounds.y + bounds.h })
  if (corner.x < vp.width - 210 || corner.y < vp.height - 190) return f
  const lift = 150
  const g = fitBeside({ ...vp, height: vp.height - lift }, bounds, left)
  return { ...g, height: vp.height, cy: g.cy + lift / 2 / g.zoom }
}

const SIDE_TABS = ['format', 'details', 'tasks', 'people', 'learn', 'ai'] as const
type SideTab = (typeof SIDE_TABS)[number]

export default function App() {
  const [doc, setDoc] = useState<DocState | null>(null)
  const [backendMissing, setBackendMissing] = useState(false)
  const [sheetId, setSheetId] = useState<string | null>(null)
  const [viewport, setViewport] = useState<Viewport>({ cx: 0, cy: 0, zoom: 1, width: 800, height: 600 })
  /** Zoom and position each sheet was left with. */
  const sheetViews = useRef(new Map<string, { cx: number; cy: number; zoom: number }>())
  /** Set when one goes to a sheet that exists: its remembered view is shown instead of fitting it. */
  const restoreView = useRef(false)
  const [rawSelection, setSelection] = useState<Selection>(EMPTY_SELECTION)
  // Key handlers read `editingStore.get()`: it changes immediately, React state only after a render.
  const [editingStore] = useState(() => createStore<Editing | null>(null))
  const editing = useStore(editingStore)
  const setEditing = editingStore.set
  const [panMode, setPanMode] = useState(false)
  /** The board tool in hand, the shape it draws and the colour of new sticky notes. */
  const [boardTool, setBoardTool] = useState<BoardTool>('select')
  const [boardShape, setBoardShape] = useState<ShapeKind>('rounded_rectangle')
  const [stickyColor, setStickyColor] = useState(STICKY_COLORS[0])
  const [toasts, setToasts] = useState<Toast[]>([])
  /** Open export dialog; a format opens it with that format chosen. */
  const [exportOpen, setExportOpen] = useState<boolean | ExportFormat>(false)
  // Learning: cards of the chosen scope, the running session, mastery colours.
  const [learnScope, setLearnScope] = useState<LearnScope>('all')
  const [learnMixed, setLearnMixed] = useState(false)
  const [showMastery, setShowMasteryState] = useState(() => localStorage.getItem('mastery') === 'on')
  const [study, setStudy] = useState<Study | null>(null)
  const [learnSession, setLearnSession] = useState<StudyCard[] | null>(null)
  const [learnHide, setLearnHide] = useState<string | null>(null)
  // The note folder: Markdown files next to the maps.
  const [vault, setVault] = useState<VaultListing>({ path: null, notes: [] })
  const [notesOpen, setNotesOpen] = useState(false)
  const [currentNote, setCurrentNote] = useState<string | null>(null)
  /** Section of the current note a link asked for. */
  const [noteAnchor, setNoteAnchor] = useState<string | null>(null)
  /** Notes open as tabs, for the document in hand (remembered per file). */
  const [noteTabs, setNoteTabs] = useState<string[]>([])
  const [welcome, setWelcome] = useState(() => localStorage.getItem('welcome') !== 'done')
  const closeWelcome = () => {
    localStorage.setItem('welcome', 'done')
    setWelcome(false)
  }
  // The card is in the way once the map grows; its tips stay available under Help (?).
  const firstSteps = doc?.revision ?? 0
  useEffect(() => {
    // Reacts to the user's first changes; there is no event to hang this on.
    // oxlint-disable-next-line react/set-state-in-effect
    if (welcome && firstSteps >= 3) closeWelcome()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstSteps])
  const [animations, setAnimationsState] = useState(() => localStorage.getItem('animations') !== 'off')
  const [settledRevision, setSettledRevision] = useState<string | null>(null)
  const [recovery, setRecovery] = useState<RecoveryEntry[]>([])
  const [autosaveFile, setAutosaveFileState] = useState(() => localStorage.getItem('autosave') !== 'off')
  const setAutosaveFile = (v: boolean) => {
    localStorage.setItem('autosave', v ? 'on' : 'off')
    setAutosaveFileState(v)
  }
  const [mcpOpen, setMcpOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  /** A table cell being edited on the sheet, with its place on screen. */
  const [cellEdit, setCellEdit] = useState<{ node: string; r: number; c: number; box: { x: number; y: number; w: number; h: number }; value: string } | null>(null)
  const [project, setProject] = useState<ProjectInfo | null>(null)
  const [projectOpen, setProjectOpen] = useState(false)
  const [quickOpen, setQuickOpen] = useState(false)
  const [appearance, setAppearanceState] = useState<Appearance>(storedAppearance)
  const [language, setLanguageState] = useState(storedLanguage)
  const [minimap, setMinimapState] = useState(() => localStorage.getItem('minimap') !== 'off')
  const setMinimap = (v: boolean) => {
    localStorage.setItem('minimap', v ? 'on' : 'off')
    setMinimapState(v)
  }
  /** Presentation: the step shown, or null when not presenting. */
  const [present, setPresent] = useState<number | null>(null)
  const [mcp, setMcp] = useState<McpStatus | null>(null)
  const [recording, setRecording] = useState<{ recorder: Recorder; sheet: string; node: string } | null>(null)
  const [fontsReady, setFontsReady] = useState(0)
  const stageRef = useRef<HTMLDivElement>(null)
  const [fitPending, setFitPending] = useState(true)
  const [catalog, setCatalog] = useState<AppCatalog | null>(null)
  // The sidebar remembers whether it was open.
  const [panelOpen, setPanelOpenState] = useState(() => (localStorage.getItem('sidebar') ?? (window.innerWidth < 1000 ? 'closed' : 'open')) !== 'closed')
  const setPanelOpen = (next: boolean | ((o: boolean) => boolean)) =>
    setPanelOpenState((o) => {
      const v = typeof next === 'function' ? next(o) : next
      localStorage.setItem('sidebar', v ? 'open' : 'closed')
      return v
    })
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null)
  const [detailsFocus, setDetailsFocus] = useState<DetailsFocus | null>(null)
  const [copied, setCopied] = useState<CopiedFormat | null>(null)
  const [clip, setClip] = useState<Clip | null>(null)
  const [newMenu, setNewMenu] = useState(false)
  const [openMenu, setOpenMenu] = useState(false)
  const [recent, setRecent] = useState(recentFiles)
  const remember = (path: string | null | undefined) => {
    if (!path || !/\.mindmap$/i.test(path)) return
    setRecent((list) => {
      const next = withRecent(list, path)
      storeRecent(next)
      return next
    })
  }
  const [routes, setRoutes] = useState<Record<string, Point[]>>({})
  const [view, setView] = useState<'map' | 'outline' | 'calendar'>('map')
  const [sideTab, setSideTab] = useState<SideTab>('format')
  // The AI chat: what the notes view shows, and a question handed over from a menu.
  const [notesShown, setNotesShown] = useState<NotesShown | null>(null)
  const notesHandle = useRef<NotesHandle | null>(null)
  const [aiRequest, setAiRequest] = useState<AiRequest | null>(null)
  const [query, setQuery] = useState('')
  const [filterMode, setFilterMode] = useState<FilterMode>('dim')
  /** Filter bar shown: null leaves it to the sheet (task boards show it). */
  const [filterBar, setFilterBar] = useState<boolean | null>(null)
  const [taskQuery, setTaskQuery] = useState('')
  const [taskScope, setTaskScope] = useState<TaskScope>('document')
  const [editingFrame, setEditingFrame] = useState<string | null>(null)
  const [centerOn, setCenterOn] = useState<{ sheet: string; node: string } | null>(null)
  const [sheetMenu, setSheetMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const [renamingSheet, setRenamingSheet] = useState<string | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  // Time machine: an earlier state is shown instead of the document, read only.
  const [time, setTime] = useState<{ points: TimePoint[]; index: number; view: Pick<DocState, 'document' | 'resolved'> | null; compare: boolean; playing: boolean } | null>(null)
  const frozen = useRef(false)
  frozen.current = !!time
  /** What the canvas shows: the earlier state, unless it is compared with now. */
  const shown = time?.view && !time.compare ? time.view : doc
  const sheet: Sheet | null = shown?.document.sheets.find((s) => s.id === sheetId) ?? shown?.document.sheets[0] ?? null

  // Build the scene with the editing draft so the node grows while typing.
  const scene = useMemo(() => {
    if (!sheet) return null
    const resolved = shown?.resolved[sheet.id]
    if (editing?.kind !== 'node' || !sheet.nodes[editing.id]) return buildScene(sheet, resolved, measureWithCanvas)
    const node: Node = { ...sheet.nodes[editing.id], text: editing.draft }
    return buildScene({ ...sheet, nodes: { ...sheet.nodes, [editing.id]: node } }, resolved, measureWithCanvas)
    // fontsReady forces re-measuring once the web font is available.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet, shown, editing, fontsReady])

  // Ignore selected ids that no longer exist (after undo, delete, sheet switch).
  const selection = useMemo<Selection>(() => {
    if (!sheet) return EMPTY_SELECTION
    const nodes = rawSelection.nodes.filter((id) => sheet.nodes[id])
    const edges = rawSelection.edges.filter((id) => sheet.edges[id])
    const frames = rawSelection.frames.filter((id) => sheet.frames[id])
    return nodes.length === rawSelection.nodes.length && edges.length === rawSelection.edges.length && frames.length === rawSelection.frames.length
      ? rawSelection
      : { nodes, edges, frames }
  }, [sheet, rawSelection])

  const notify = useCallback((kind: Toast['kind'], message: string, detail?: string, info?: Toast['info']) => {
    const id = Date.now() + Math.random()
    // The same message again replaces the earlier one; at most three are shown.
    setToasts((ts) => [...ts.filter((x) => x.message !== message), { id, kind, message, detail, info }].slice(-3))
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), kind === 'error' ? 9000 : 6000)
  }, [])
  /** A neutral hint (done, copied, exported). */
  const toast = useCallback((message: string, detail?: string, info?: Toast['info']) => notify('info', message, detail, info), [notify])
  /** Something did not work. */
  const warn = useCallback((message: string, detail?: string) => notify('error', message, detail), [notify])

  const report = useCallback(
    (error: unknown) => {
      if (error instanceof RpcError) {
        const key = `error.${error.code}` as MessageKey
        const known = translate('en', key) !== undefined
        // A refused change is explained in the user's language where the reason is known.
        const reason = error.code === 'command_rejected' ? REJECTIONS.find(([pattern]) => pattern.test(error.detail))?.[1] : undefined
        if (reason) warn(t(reason))
        else warn(known ? t(key) : t('error.generic'), error.detail)
      } else {
        warn(t('error.generic'), String(error))
      }
    },
    [warn],
  )

  // Topics shown before the core confirmed them. Answers to earlier commands
  // do not contain them yet, so they are laid over every answer until confirmed.
  const [pendingAdds] = useState(() => new Map<string, AddNodeCommand>())

  /** The newest state the core has sent, for changes that are worked out one after the other. */
  const latestDoc = useRef<DocState | null>(null)
  const apply = useCallback(
    async (call: () => Promise<DocState>, whileFrozen = false): Promise<DocState | null> => {
      // While the time machine is open the document is only looked at.
      if (frozen.current && !whileFrozen) {
        notify('info', t('time.frozen'))
        return null
      }
      try {
        const next = await call()
        latestDoc.current = next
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
   * On mind maps no topic may then lie on another: `last` names the topics
   * the change created or moved, which give way first (on a sheet without
   * automatic layout only they move). The moves join the change's undo step.
   * Sizes are measured from the new state exactly as it will be drawn.
   */
  const relayout = useCallback(
    async (state: DocState | null, sheetToArrange: string | null, last: string[] = []): Promise<DocState | null> => {
      const target = state?.document.sheets.find((x) => x.id === sheetToArrange) ?? state?.document.sheets[0]
      if (!state || !target) return state
      const known = last.filter((id) => id in target.nodes)
      if (target.layout === 'free' && (target.kind !== 'mindmap' || !known.length)) return state
      const arranged = buildScene(withPreviews(state, pendingAdds.values()).document.sheets.find((x) => x.id === target.id) ?? target, state.resolved[target.id], measureWithCanvas)
      return (await apply(() => api.layout(target.id, nodeSizes(arranged), { amend: true, last: known }))) ?? state
    },
    [apply, pendingAdds],
  )

  /** The command plus what keeps the cards and columns of a task board in step. */
  const ruled = useCallback((command: Command): Command => (latestDoc.current ? withBoardRule(latestDoc.current.document, command, today()) : command), [])

  const exec = useCallback(
    async (asked: Command, mergeKey?: string) => {
      const command = ruled(asked)
      return relayout(await apply(() => api.execute(command, mergeKey)), sheetId, touchedNodes(command))
    },
    [apply, relayout, sheetId, ruled],
  )

  // Changes by assistants (MCP): reload, then re-arrange every automatic sheet
  // (the moves join the assistant's undo step).
  const revisionRef = useRef<number | null>(null)
  useEffect(() => {
    revisionRef.current = doc?.revision ?? null
  }, [doc?.revision])
  useEffect(
    () =>
      watchExternalChanges(
        () => revisionRef.current,
        async () => {
          const next = await apply(() => api.state())
          let state = next
          for (const s of next?.document.sheets ?? []) {
            if (s.layout !== 'free') state = await relayout(state, s.id)
          }
        },
      ),
    [apply, relayout],
  )

  // Assistants can ask what is selected.
  const selectedKey = `${sheet?.id ?? ''}|${selection.nodes.join(',')}`
  useEffect(() => {
    const [sid, nodes] = selectedKey.split('|')
    const timer = setTimeout(() => api.setUiContext(sid || null, nodes ? nodes.split(',') : []).catch(() => {}), 250)
    return () => clearTimeout(timer)
  }, [selectedKey])

  // Connection indicator in the sheet bar.
  useEffect(() => {
    if (!isTauri) return
    const poll = () => mcpStatus().then(setMcp).catch(() => {})
    poll()
    const timer = setInterval(poll, 5000)
    return () => clearInterval(timer)
  }, [mcpOpen])

  /** Like `exec`, but the command is built from the newest document when it runs. */
  const update = useCallback(
    async (build: (document: DocState['document']) => Command | null, mergeKey?: string) => {
      let built: Command | null = null
      const next = await apply(() =>
        api.update((state) => {
          const asked = build(state.document)
          built = asked && withBoardRule(state.document, asked, today())
          return built
        }, mergeKey),
      )
      return relayout(next, sheetId, touchedNodes(built))
    },
    [apply, relayout, sheetId],
  )

  // Startup: a fresh document with localized names.
  useEffect(() => {
    api.catalog().then(setCatalog).catch(() => setBackendMissing(true))
    // After switching the language the interface reloads and keeps the open document.
    const resume = sessionStorage.getItem(RESUME_KEY) === '1'
    sessionStorage.removeItem(RESUME_KEY)
    const fresh = () => api.newDocument('', `${t('sheet.default')} 1`, t('node.centralTopic'), 'blank', locale)
    // In the desktop app the core outlives a reload of the interface. A document that
    // was worked on (or has a file) is picked up again instead of being replaced.
    const first = resume ? api.state() : isTauri ? api.state().then((d) => (d.dirty || d.path || d.can_undo ? d : fresh())) : fresh()
    first
      .then((d) => {
        setDoc(d)
        setSheetId(d.document.sheets[0].id)
        api.recoveryList().then(setRecovery).catch(() => {})
        // The note folder of the last session, if it still exists.
        const lastVault = localStorage.getItem(VAULT_KEY)
        const lastProject = localStorage.getItem(PROJECT_KEY)
        // The project of the last session brings its notes along; otherwise the note folder alone.
        if (lastProject) {
          projects
            .open(lastProject)
            .then((st) => {
              setProject(st.project)
              // A note folder chosen after the project was opened stays the note folder.
              const own = lastVault && lastVault !== st.project?.path ? vaultApi.open(lastVault).catch(() => (localStorage.removeItem(VAULT_KEY), vaultApi.list())) : vaultApi.list()
              return own.then(setVault)
            })
            .catch(() => localStorage.removeItem(PROJECT_KEY))
        } else if (lastVault) vaultApi.open(lastVault).then(setVault).catch(() => localStorage.removeItem(VAULT_KEY))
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

  // The element palette covers the left edge of diagram sheets; fit beside it.
  // On a mind map the palette is closed until asked for.
  const [elementsOpenOn, setElementsOpenOn] = useState<string | null>(null)
  /** Opens (or closes) the palette of BPMN and ArchiMate elements on a mind map. */
  const toggleElements = () => {
    if (!sheet || sheet.kind !== 'mindmap') return
    const open = elementsOpenOn !== sheet.id
    setElementsOpenOn(open ? sheet.id : null)
    if (open) setFitPending(true)
  }
  const elementsOpen = !!sheet && elementsOpenOn === sheet.id

  // ----- time machine -----

  const pointParams = (p: TimePoint) => (p.kind === 'version' ? { version: p.version } : p.kind === 'step' ? { back: p.back } : {})
  const openTime = async () => {
    if (!doc) return
    try {
      const timeline = await api.call<{ versions: { index: number; saved_at: string }[]; steps: { back: number; at_ms: number }[] }>('timeline')
      const points = timePoints(timeline)
      setDrawing(false)
      setNotesOpen(false)
      setView('map')
      setSelection(EMPTY_SELECTION)
      setEditing(null)
      setTime({ points, index: points.length - 1, view: null, compare: false, playing: false })
    } catch (error) {
      report(error)
    }
  }
  const closeTime = () => setTime(null)
  const timeRequest = useRef(0)
  const moveTime = (index: number) => {
    setTime((x) => {
      if (!x) return x
      const i = Math.max(0, Math.min(x.points.length - 1, index))
      const point = x.points[i]
      const ask = ++timeRequest.current
      if (point.kind === 'now') return { ...x, index: i, view: null, compare: false }
      api
        .call<Pick<DocState, 'document' | 'resolved'>>('timeline_view', pointParams(point))
        .then((view) => ask === timeRequest.current && setTime((y) => y && { ...y, view }))
        .catch(report)
      return { ...x, index: i }
    })
  }
  // Playing walks through the points, one every 0.7 s, and stops at now.
  useEffect(() => {
    if (!time?.playing) return
    if (time.index >= time.points.length - 1) return setTime((x) => x && { ...x, playing: false })
    const timer = setTimeout(() => moveTime(time.index + 1), 700)
    return () => clearTimeout(timer)
  }, [time?.playing, time?.index]) // eslint-disable-line react-hooks/exhaustive-deps
  const restoreTime = async () => {
    if (!time) return
    const point = time.points[time.index]
    if (point.kind === 'now') return
    const next = await apply(() => api.call<DocState>('timeline_restore', pointParams(point)), true)
    if (next) {
      setTime(null)
      toast(t('time.restored'))
    }
  }
  // Comparing: the current sheet with what changed since the chosen point.
  const timeDiff = useMemo(() => {
    if (!time?.compare || !time.view || !doc || !sheet) return null
    const before = time.view.document.sheets.find((s) => s.id === sheet.id)
    return compareSheets(before, sheet)
  }, [time, doc, sheet])
  const timeGhosts = useMemo(() => {
    if (!timeDiff?.removed.length || !time?.view || !sheet) return undefined
    const before = time.view.document.sheets.find((s) => s.id === sheet.id)
    if (!before) return undefined
    const old = buildScene(before, time.view.resolved[before.id], measureWithCanvas)
    return timeDiff.removed.flatMap((id) => {
      const n = old.nodes.get(id)
      return n ? [{ id, rect: nodeRect(n), text: n.node.text.split('\n')[0] }] : []
    })
  }, [timeDiff, time, sheet])

  // Drawing: while it is on, the pointer draws on the canvas instead of selecting.
  const [drawing, setDrawing] = useState(false)
  /** Zoom writing window: the page written on and the part of it shown. */
  const [zoomWrite, setZoomWrite] = useState<{ node: string; box: ZoomBox } | null>(null)
  const [drawState, setDrawState] = useState<DrawState>(loadDraw)
  const changeDraw = (next: DrawState) => {
    setDrawState(next)
    storeDraw(next)
  }
  /** Strokes on their way to the core, shown meanwhile. */
  const [pendingStrokes, setPendingStrokes] = useState<Stroke[]>([])
  const [pendingInk, setPendingInk] = useState<{ node: string; stroke: Stroke }[]>([])
  /** Strokes are sent one after the other, each behind the ones before it. */
  const strokeQueue = useRef<Promise<unknown>>(Promise.resolve())
  const strokeCounts = useRef(new Map<string, number>())
  useEffect(() => {
    strokeCounts.current = new Map(doc?.document.sheets.map((s) => [s.id, s.strokes.length]))
    latestDoc.current = doc
  }, [doc])
  const startDrawing = (tool?: DrawTool) => {
    if (tool) changeDraw({ ...drawState, tool })
    setView('map')
    setSelection(EMPTY_SELECTION)
    setDrawing(true)
  }

  // Layers: the content and any number of drawing layers. New strokes go to the active one.
  const [layersOpen, setLayersOpen] = useState(false)
  const [wantedLayer, setWantedLayer] = useState<string | null>(null)
  const [selectedStrokeIds, setSelectedStrokes] = useState<string[]>([])
  const layerNames = { content: t('layers.content'), drawing: `${t('layers.drawing')} 1` }
  const sheetLayers = sheet ? layersOf(sheet, layerNames) : []
  const drawLayer = activeLayer(sheetLayers, wantedLayer)
  const selectedStrokes = sheet && selectedStrokeIds.length ? sheet.strokes.filter((s) => selectedStrokeIds.includes(s.id)) : []
  useEffect(() => setSelectedStrokes([]), [sheetId])
  useEffect(() => {
    if (!drawing || drawState.tool !== 'select') setSelectedStrokes([])
  }, [drawing, drawState.tool])
  /** Why drawing is not possible right now, or null. */
  const drawRefusal = !drawLayer ? t('draw.refused.none') : !drawLayer.visible ? t('draw.refused.hidden') : drawLayer.locked ? t('draw.refused.locked') : null
  /**
   * Changes the layers as one undo step. The first change of a sheet stores
   * its two starting layers; `make` gets the stored list and a function
   * that turns the id of a starting layer into its stored one.
   */
  const changeLayers = (make: (layers: Layer[], real: (id: string) => string) => { layers: Layer[]; moves?: { stroke: string; layer: string }[]; more?: Command[]; active?: string } | null, step?: string) => {
    if (!sheet) return
    const sheetId = sheet.id
    const wanted = drawLayer?.id ?? null
    // One change after the other, each worked out from the result of the one
    // before: quick steps of a slider must not overtake each other.
    strokeQueue.current = strokeQueue.current.then(async () => {
      const current = latestDoc.current?.document.sheets.find((s) => s.id === sheetId) ?? sheet
      const base = stored(current, layerNames, newId)
      // Ids of the two starting layers as the panel still shows them.
      const real = (id: string) => base.ids.get(id) ?? (id === CONTENT ? (base.layers.find((l) => l.content)?.id ?? id) : id === DRAWING ? (base.layers.find((l) => !l.content)?.id ?? id) : id)
      const result = make(base.layers, real)
      if (!result) return
      const moves = new Map(base.moves.map((m) => [m.stroke, m.layer]))
      for (const m of result.moves ?? []) moves.set(m.stroke, m.layer)
      const kept = new Set(result.layers.map((l) => l.id))
      const list = [...moves].filter(([, layer]) => kept.has(layer)).map(([stroke, layer]) => ({ stroke, layer }))
      setWantedLayer(result.active ?? (wanted ? real(wanted) : null))
      // Hidden or locked topics cannot stay selected.
      const content = result.layers.find((l) => l.content)
      if (content && (!content.visible || content.locked)) setSelection(EMPTY_SELECTION)
      await apply(() => api.execute(layerCommands(current, result.layers, list, result.more), step))
    })
  }
  /** Strokes of a layer, given by the id it has in `sheetLayers`. */
  const strokesOn = (id: string) => (sheet ? sheet.strokes.filter((s) => layerOfStroke(s, sheetLayers) === id) : [])
  const layerActions = {
    onPatch: (id: string, change: Partial<Pick<Layer, 'name' | 'visible' | 'locked' | 'opacity'>>, step?: string) => changeLayers((layers, real) => ({ layers: patched(layers, real(id), change) }), step),
    onShift: (id: string, by: 1 | -1) => changeLayers((layers, real) => ({ layers: shifted(layers, real(id), by) })),
    onAdd: () =>
      changeLayers((layers, real) => {
        const layer: Layer = { id: newId(), name: freeName(layers, t('layers.drawing')), visible: true, locked: false, opacity: 1, content: false }
        return { layers: added(layers, layer, drawLayer ? real(drawLayer.id) : null), active: layer.id }
      }),
    onRemove: (id: string) => {
      const gone = strokesOn(id)
      changeLayers((layers, real) => {
        const target = layers.find((l) => l.id === real(id))
        if (!target || target.content || !sheet) return null
        return { layers: layers.filter((l) => l !== target), more: gone.map((s) => ({ type: 'remove_stroke', sheet: sheet.id, stroke: s.id })) }
      })
      toast(t('layers.removed'))
    },
    onDuplicate: (id: string) => {
      const source = strokesOn(id)
      changeLayers((layers, real) => {
        const from = layers.find((l) => l.id === real(id))
        if (!from || from.content || !sheet) return null
        const layer: Layer = { ...from, id: newId(), name: `${from.name} ${t('layers.copy')}`.slice(0, 80) }
        const more: Command[] = source.map((s, i) => ({ type: 'add_stroke', sheet: sheet.id, stroke: { ...s, id: newId(), layer: layer.id }, index: sheet.strokes.length + i }))
        return { layers: added(layers, layer, from.id), more, active: layer.id }
      })
    },
    onMergeDown: (id: string) => {
      const source = strokesOn(id)
      changeLayers((layers, real) => {
        const from = layers.find((l) => l.id === real(id))
        const into = from && drawingBelow(layers, from.id)
        if (!from || from.content || !into) return null
        return { layers: layers.filter((l) => l !== from), moves: source.map((s) => ({ stroke: s.id, layer: into.id })), active: into.id }
      })
    },
    onMoveSelection: (id: string) => changeLayers((layers, real) => ({ layers, moves: selectedStrokeIds.map((stroke) => ({ stroke, layer: real(id) })) })),
  }
  const styleSelection = (change: { color?: string; width?: number; opacity?: number }, step?: string) => {
    if (!sheet || !selectedStrokes.length) return
    const commands: Command[] = selectedStrokes.map((s) => ({ type: 'set_stroke_style', sheet: sheet.id, stroke: s.id, tool: s.tool, color: change.color ?? s.color, width: change.width ?? s.width, opacity: change.opacity ?? s.opacity, nib: s.nib }))
    strokeQueue.current = strokeQueue.current.then(() => apply(() => api.execute({ type: 'batch', commands }, step)))
  }
  const addStroke = (path: { origin: { x: number; y: number }; points: number[]; nib?: NibShape | null }) => {
    const pen = currentPen(drawState)
    if (!sheet || !pen) return
    const sheetId = sheet.id
    const stroke: Stroke = { id: newId(), tool: pen.tool, color: pen.color, width: pen.width, opacity: pen.opacity, layer: sheet.layers.length ? (drawLayer?.id ?? null) : null, origin: path.origin, points: path.points, cut_ends: [false, false], nib: path.nib !== undefined ? path.nib : pen.nib }
    setPendingStrokes((list) => [...list, stroke])
    strokeQueue.current = strokeQueue.current.then(async () => {
      const index = strokeCounts.current.get(sheetId) ?? 0
      const next = await apply(() => api.execute({ type: 'add_stroke', sheet: sheetId, stroke, index }))
      if (next) strokeCounts.current.set(sheetId, index + 1)
      setPendingStrokes((list) => list.filter((s) => s.id !== stroke.id))
    })
  }
  /**
   * A stroke written on a topic becomes part of its handwriting, relative to
   * its centre, so it moves with the topic. One undo step per stroke.
   */
  const addInk = (node: string, path: { origin: { x: number; y: number }; points: number[]; nib?: NibShape | null }) => {
    const pen = currentPen(drawState)
    const n = sheet?.nodes[node]
    if (!sheet || !pen || !n) return
    const sheetId = sheet.id
    const r2 = (v: number) => Math.round(v * 100) / 100
    const stroke: Stroke = { id: newId(), tool: pen.tool, color: pen.color, width: pen.width, opacity: pen.opacity, layer: null, origin: { x: r2(path.origin.x - n.position.x), y: r2(path.origin.y - n.position.y) }, points: path.points, cut_ends: [false, false], nib: path.nib !== undefined ? path.nib : pen.nib }
    setPendingInk((list) => [...list, { node, stroke }])
    strokeQueue.current = strokeQueue.current.then(async () => {
      // The topic as it is now: an earlier stroke may just have been added.
      const current = latestDoc.current?.document.sheets.find((s) => s.id === sheetId)?.nodes[node]
      if (current) await apply(() => api.execute({ type: 'set_node_ink', sheet: sheetId, node, ink: [...current.ink, stroke] }))
      setPendingInk((list) => list.filter((p) => p.stroke.id !== stroke.id))
    })
  }
  /** The straight line or clean shape for a held stroke, from the core; null when it is neither. */
  const straighten = async (world: number[]): Promise<number[] | null> => {
    try {
      return (await api.call<{ points: number[] | null }>('straighten', { points: world })).points
    } catch {
      return null
    }
  }
  /**
   * Replaces strokes by what the eraser left of them (nothing removes them),
   * as one undo step. Each part takes the place of its stroke in the drawing
   * order and keeps its tool, colour and layer.
   */
  const cutStrokes = (changes: { id: string; pieces: Piece[] }[]) => {
    if (!sheet || !changes.length) return
    const sheetId = sheet.id
    strokeQueue.current = strokeQueue.current.then(() => {
      const current = latestDoc.current?.document.sheets.find((s) => s.id === sheetId)
      if (!current) return null
      const at = new Map(current.strokes.map((s, i) => [s.id, i]))
      const commands: Command[] = []
      // From the back, so that the places of the strokes before stay valid.
      for (const c of changes.filter((c) => at.has(c.id)).sort((a, b) => at.get(b.id)! - at.get(a.id)!)) {
        const index = at.get(c.id)!
        const old = current.strokes[index]
        commands.push({ type: 'remove_stroke', sheet: sheetId, stroke: c.id })
        c.pieces.forEach((p, k) => commands.push({ type: 'add_stroke', sheet: sheetId, index: index + k, stroke: { ...old, id: newId(), points: p.points, cut_ends: p.cut } }))
      }
      // Handwriting on topics (ids `ink:<topic>:<stroke>`): each topic gets its new handwriting in one command.
      const byTopic = new Map<string, Map<string, Piece[]>>()
      for (const c of changes) {
        const m = /^ink:([^:]+):(.+)$/.exec(c.id)
        if (!m) continue
        if (!byTopic.has(m[1])) byTopic.set(m[1], new Map())
        byTopic.get(m[1])!.set(m[2], c.pieces)
      }
      for (const [node, cut] of byTopic) {
        const n = current.nodes[node]
        if (!n) continue
        const ink = n.ink.flatMap((s) => (cut.has(s.id) ? cut.get(s.id)!.map((p) => ({ ...s, id: newId(), points: p.points, cut_ends: p.cut })) : [s]))
        commands.push({ type: 'set_node_ink', sheet: sheetId, node, ink })
      }
      setSelectedStrokes([])
      return commands.length ? apply(() => api.execute({ type: 'batch', commands })) : null
    })
  }
  const eraseStrokes = (ids: string[]) => cutStrokes(ids.map((id) => ({ id, pieces: [] })))
  const paletteWidth = sheet && (sheet.kind !== 'mindmap' || elementsOpen) ? 250 : 0

  // Fit content when a document or sheet is first shown.
  useEffect(() => {
    if (!scene || !fitPending || viewport.width < 50) return
    const b = contentBounds(scene)
    // Fitting needs the measured stage size, so it cannot be derived during render.
    // oxlint-disable-next-line react/set-state-in-effect
    // Coming back to a sheet shows it as it was left; only a sheet not seen yet is fitted.
    const seen = restoreView.current ? sheetViews.current.get(sheet?.id ?? '') : undefined
    restoreView.current = false
    setViewport((vp) => (seen ? { ...vp, ...seen } : b ? fitClear(vp, b, paletteWidth, minimap && scene.order.length > 1) : { ...vp, cx: 0, cy: 0, zoom: 1 }))
    setFitPending(false)
  }, [scene, sheet?.id, viewport.width, fitPending, paletteWidth, minimap])

  // Each sheet remembers where one was on it: zoom and position, for this session.
  useEffect(() => {
    if (sheet && !fitPending && viewport.width >= 50) sheetViews.current.set(sheet.id, { cx: viewport.cx, cy: viewport.cy, zoom: viewport.zoom })
  }, [sheet, fitPending, viewport])


  // Centre a topic once its sheet is shown (after goTo).
  useEffect(() => {
    if (!centerOn || !scene || sheet?.id !== centerOn.sheet) return
    const n = scene.nodes.get(centerOn.node)
    if (n && !n.hidden) {
      const p = n.node.position
      // Centring is a reaction to the measured scene, not derivable during render.
      // oxlint-disable-next-line react/set-state-in-effect
      setViewport((vp) => ({ ...vp, cx: p.x, cy: p.y, zoom: Math.max(vp.zoom, 0.6) }))
      setFitPending(false)
      setCenterOn(null)
    }
  }, [centerOn, scene, sheet?.id])

  // Routes for orthogonal cross-links, recomputed after every change.
  // After a change that moves topics, they glide to their new places for a
  // moment. Other changes (a stroke, a format, a note) do not glide: the lines
  // would fade out and back for nothing. The flag is derived, so it is already
  // set in the render that brings the new positions.
  const glideRevision = useMemo(() => {
    if (!sheet) return null
    let h = 0
    for (const n of Object.values(sheet.nodes)) h = (Math.imul(h, 31) + Math.round(n.position.x * 4) * 7 + Math.round(n.position.y * 4) * 13) | 0
    return `${sheet.id}:${Object.keys(sheet.nodes).length}:${h}`
  }, [sheet])
  useEffect(() => {
    const timer = setTimeout(() => setSettledRevision(glideRevision), 280)
    return () => clearTimeout(timer)
  }, [glideRevision])
  const gliding = animations && settledRevision !== null && glideRevision !== settledRevision

  // Rule hints on diagram sheets.
  const [problems, setProblems] = useState<Problem[]>([])
  // Also on mind maps that hold SIPOC-R / ETVX steps (their interface check).
  const hasEtvx = !!sheet && Object.values(sheet.nodes).some((n) => n.kind?.startsWith('etvx.'))
  const diagramSheet = sheet && (sheet.kind !== 'mindmap' || hasEtvx) ? sheet.id : null
  useEffect(() => {
    let cancelled = false
    const load = diagramSheet && scene ? api.problems(diagramSheet, nodeSizes(scene)) : Promise.resolve([])
    load.then((p) => !cancelled && setProblems(p)).catch(() => {})
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.revision, diagramSheet])
  const problemTexts = useMemo(() => {
    const texts = new Map<string, string>()
    for (const p of problems) for (const id of p.nodes) texts.set(id, [texts.get(id), locale === 'de' ? p.message_de : p.message_en].filter(Boolean).join('\n'))
    return texts
  }, [problems])

  const needsRoutes = !!sheet && !!doc && Object.values(doc.resolved[sheet.id]?.edges ?? {}).some((e) => e.line_shape === 'orthogonal')
  useEffect(() => {
    if (!needsRoutes || !sheet || !scene || editing) return
    let cancelled = false
    api
      .routes(
        sheet.id,
        // Lines end at the shape itself on every kind of sheet. A name drawn outside its
        // element (events, gateways) is no part of the shape; it is passed below as an obstacle.
        shapeSizes(scene),
        // Names drawn outside their element are in the way of lines, too.
        Object.fromEntries(
          scene.order
            .filter((n) => n.label && !n.hidden)
            .map((n) => {
              const r = nodeRect(n)
              return [n.id, [r.x + n.label!.x, r.y + n.label!.y, n.label!.w, n.label!.h] as [number, number, number, number]]
            }),
        ),
      )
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

  // Learning cards follow every change of the document.
  const learnActive = sideTab === 'learn' || showMastery || !!learnSession
  const learnNode = learnScope === 'branch' ? focused : null
  useEffect(() => {
    if (!learnActive || !sheet) return
    let cancelled = false
    learn
      .cards(learnScope === 'all' ? {} : learnScope === 'sheet' ? { sheet: sheet.id } : { sheet: sheet.id, node: learnNode ?? undefined })
      .then((st) => !cancelled && setStudy(st))
      .catch(() => {})
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.revision, learnActive, learnScope, learnNode, sheet?.id])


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
      setSelection({ nodes: [id], edges: [], frames: [] })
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

  /** Makes topics tasks together with every topic below them, in one undo step. */
  const markTasks = (ids: string[]) => {
    if (!sheet) return
    const commands = makeTasks(sheet, ids)
    if (commands.length) void exec(commands.length === 1 ? commands[0] : { type: 'batch', commands })
  }

  const addTopic = useCallback(
    async (parent: string | null, index: number, position: Vec, text: string) => {
      if (!sheet) return
      const id = newId()
      const mergeKey = `new:${id}`
      const command = { type: 'add_node' as const, sheet: sheet.id, node: id, parent, index, text, position }
      // Show the topic and its editor at once; the core's answer replaces the preview.
      pendingAdds.set(id, command)
      setDoc((d) => d && previewAddNode(d, command))
      setSelection({ nodes: [id], edges: [], frames: [] })
      setEditing({ kind: 'node', id, draft: text, original: text, selectAll: true, mergeKey })
      const confirmed = api.execute(ruled(command), mergeKey).finally(() => pendingAdds.delete(id))
      let next = await apply(() => confirmed)
      // Under a task a new topic is a subtask, in the same undo step as adding it.
      const task = subtaskFor(sheet, parent)
      if (next && task) next = (await apply(() => api.execute({ type: 'set_task', sheet: sheet.id, node: id, task }, mergeKey))) ?? next
      if (next) await relayout(next, sheet.id)
      if (!next) {
        setEditing(null)
        apply(api.state)
      }
    },
    [sheet, apply, relayout, setEditing, pendingAdds, ruled],
  )

  /** Places a notation element; with `from`, right of that element and connected to it. */
  const placeElement = useCallback(
    async (info: ElementInfo, at?: Vec, from?: string) => {
      if (!sheet || !catalog) return
      const id = newId()
      const origin = from ? sheet.nodes[from] : undefined
      const fromW = origin?.size?.x ?? 100
      // From the palette: the first free place in view, right of the palette. Dropped or double-clicked: exactly there.
      const view = visibleWorld(viewport)
      const drawn = (id: string) => {
        const n = scene?.nodes.get(id)
        return n && { x: n.w, y: n.h }
      }
      const beside = origin ? origin.position.x + fromW / 2 + GAP + info.width / 2 : 0
      const spot =
        at ??
        freeSpot(
          sheet,
          origin ? { x: beside, y: origin.position.y } : { x: Math.max(viewport.cx, view.x + (paletteWidth + 40) / viewport.zoom + info.width / 2), y: viewport.cy },
          info.width,
          info.height,
          // The next element after Tab stays near its origin; from the palette the visible area is the limit.
          origin ? beside + info.width / 2 + 200 : view.x + view.w - 24 / viewport.zoom,
          drawn,
        )
      const commands = addElement(sheet, info, id, spot)
      if (from) {
        const kind = defaultRelation({ ...sheet, nodes: { ...sheet.nodes, [id]: { ...sheet.nodes[from], id, kind: info.kind, position: spot, size: { x: info.width, y: info.height } } } }, from, id, catalog.notation)
        commands.push({ type: 'add_edge', sheet: sheet.id, edge: { id: newId(), source: from, target: id, label: '', source_anchor: null, target_anchor: null, kind, template: null, style: {} } })
      }
      if (await exec({ type: 'batch', commands })) {
        setSelection({ nodes: [id], edges: [], frames: [] })
        startEdit(id, { selectAll: true })
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sheet, catalog, viewport, exec],
  )

  /** On a mind map: the element becomes a subtopic of the selected topic and is arranged with the map. */
  const addElementTopic = useCallback(
    async (info: ElementInfo, parentId: string) => {
      if (!sheet || !scene || !sheet.nodes[parentId]) return
      const id = newId()
      const text = locale === 'de' ? info.label_de : info.label_en
      const commands: Command[] = [
        ...(sheet.nodes[parentId].collapsed ? [{ type: 'set_collapsed', sheet: sheet.id, node: parentId, collapsed: false } as Command] : []),
        { type: 'add_node', sheet: sheet.id, node: id, parent: parentId, index: sheet.nodes[parentId].children.length, text, position: placeChild(scene, sheet, parentId, { w: info.width, h: info.height }) },
        { type: 'set_node_kind', sheet: sheet.id, node: id, kind: info.kind },
        { type: 'set_node_size', sheet: sheet.id, node: id, size: { x: info.width, y: info.height } },
      ]
      if (await exec({ type: 'batch', commands })) {
        setSelection({ nodes: [id], edges: [], frames: [] })
        startEdit(id, { selectAll: true })
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sheet, scene, exec],
  )

  /** The element Tab adds next on a diagram sheet. */
  const nextElement = useCallback(
    (from: string | null) => {
      if (!sheet || !catalog) return
      const kind = sheet.kind === 'bpmn' ? 'bpmn.task' : (from && sheet.nodes[from]?.kind) || 'archimate.ApplicationComponent'
      const info = catalog.notation.elements.find((e) => e.kind === kind && !e.container) ?? catalog.notation.elements.find((e) => e.notation === sheet.kind && !e.container)
      if (info) placeElement(info, undefined, from ?? undefined)
    },
    [sheet, catalog, placeElement],
  )

  const addChild = useCallback(
    (parentId: string | null = focused) => {
      if (sheet && sheet.kind !== 'mindmap') return nextElement(parentId)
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
      if (sheet && sheet.kind !== 'mindmap') return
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

  /** The next sticky note right of `id`, in the same colour and size, opened for typing (Tab while writing). */
  const nextSticky = useCallback(
    (from: string) => {
    const n = latestDoc.current?.document.sheets.find((s) => s.id === sheet?.id)?.nodes[from]
    if (!sheet || !n) return
    const id = newId()
    const w = n.size?.x ?? 180
    void exec({
      type: 'batch',
      commands: [
        { type: 'add_node', sheet: sheet.id, node: id, parent: null, index: sheet.roots.length, text: '', position: { x: n.position.x + w + 24, y: n.position.y } },
        { type: 'set_node_size', sheet: sheet.id, node: id, size: n.size ?? { x: 180, y: 180 } },
        { type: 'set_node_kind', sheet: sheet.id, node: id, kind: STICKY },
        { type: 'set_style', target: { type: 'node', sheet: sheet.id, node: id }, style: n.style },
      ],
    }).then((next) => {
      if (!next) return
      setSelection({ nodes: [id], edges: [], frames: [] })
      setEditing({ kind: 'node', id, draft: '', original: '', selectAll: true, mergeKey: null })
    })
  },
    [sheet, exec, setEditing],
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
        if (then === 'child' && sheet.nodes[current.id]?.kind === STICKY) nextSticky(current.id)
        else if (then === 'child') addChild(current.id)
        if (then === 'sibling') addSibling(current.id)
      } else if (sheet.edges[current.id] && sheet.edges[current.id].label !== current.draft) {
        await exec({ type: 'set_edge_label', sheet: sheet.id, edge: current.id, label: current.draft })
      }
    },
    [sheet, setEditing, editingStore, exec, addChild, addSibling, nextSticky],
  )

  // ----- other actions -----

  const removeSelected = useCallback(async () => {
    if (!sheet) return
    const nodeEdge = deleteSelection(sheet, selection.nodes, selection.edges)
    // A frame all of whose topics are deleted goes with them: an empty frame would stay behind unseen.
    const gone = new Set(withDescendants(sheet, selection.nodes))
    const emptied = Object.values(sheet.frames).filter((f) => !selection.frames.includes(f.id) && f.members.some((id) => sheet.nodes[id]) && f.members.every((id) => !sheet.nodes[id] || gone.has(id))).map((f) => f.id)
    const frames: Command[] = [...selection.frames, ...emptied].map((frame) => ({ type: 'remove_frame', sheet: sheet.id, frame }))
    const commands = [...frames, ...(nodeEdge?.type === 'batch' ? nodeEdge.commands : [])]
    if (!commands.length) return
    const next = selectionAfterDelete(sheet, selection.nodes)
    if (await exec({ type: 'batch', commands })) {
      setSelection({ nodes: next ? [next] : [], edges: [], frames: [] })
      const count = topmost(sheet, selection.nodes).length + selection.edges.length + selection.frames.length
      toast(`${count} ${count === 1 ? t('toast.deletedOne') : t('toast.deletedMany')}`, undefined, { action: t('toast.undo'), run: () => apply(api.undo) })
    }
  }, [sheet, selection, exec, toast, apply])

  const connect = useCallback(() => {
    if (!sheet || selection.nodes.length !== 2) return
    const [source, target] = selection.nodes
    const id = newId()
    // The same relationship a line drawn from an anchor gets (sequence flow in BPMN, …).
    const kind = catalog ? defaultRelation(sheet, source, target, catalog.notation) : null
    exec({ type: 'add_edge', sheet: sheet.id, edge: { id, source, target, label: '', source_anchor: null, target_anchor: null, kind, template: null, style: {} } }).then((d) => {
      if (d) setSelection({ nodes: [], edges: [id], frames: [] })
    })
  }, [sheet, selection, exec, catalog])

  const toggleCollapse = useCallback(
    (id: string) => {
      if (!sheet?.nodes[id] || sheet.nodes[id].children.length === 0) return
      exec({ type: 'set_collapsed', sheet: sheet.id, node: id, collapsed: !sheet.nodes[id].collapsed })
    },
    [sheet, exec],
  )

  const fit = useCallback(() => {
    const b = scene && contentBounds(scene)
    if (b) setViewport((vp) => fitClear(vp, b, paletteWidth, minimap && scene.order.length > 1))
  }, [scene, paletteWidth, minimap])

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
    // Another document: nothing of its sheets was seen yet.
    sheetViews.current.clear()
    setFitPending(true)
    setSheetId(d.document.sheets[0].id)
    setSelection(EMPTY_SELECTION)
  }

  const newDocument = async (template = 'blank') => {
    setNewMenu(false)
    if (!(await confirmDiscard())) return
    const made = await apply(() => api.newDocument('', `${t('sheet.default')} 1`, t('node.centralTopic'), template, locale))
    // A board is arranged with the measured card sizes right away, so the
    // first edit does not shift it.
    const first = made?.document.sheets[0]
    showDocument(first && isBoard(first) ? await relayout(made, first.id) : made)
  }

  // ----- clipboard: copy, cut, paste and duplicate topics -----

  const copyTopics = (cut = false) => {
    if (!sheet || !selection.nodes.length) return
    const taken = copyBranches(sheet, selection.nodes)
    if (!taken) return
    setClip(taken)
    // Other programs get the branch as an indented list.
    navigator.clipboard?.writeText(taken.text).catch(() => {})
    const count = taken.branches.flat().length
    if (cut) removeSelected()
    else toast(`${count} ${count === 1 ? t('clip.copiedOne') : t('clip.copiedMany')}`, undefined, { action: t('clip.paste'), run: () => pasteTopics(taken) })
  }

  /** Inserts branches below the selected topic; `beside` puts them next to their originals. */
  const pasteTopics = async (content: Clip | null = clip, beside = false, under?: string | null) => {
    if (!sheet || !scene || !content) return
    const diagram = sheet.kind !== 'mindmap'
    const first = content.branches[0][0]
    // Diagram elements keep their container; topics go below the selected topic (or `under`).
    const parent = under !== undefined ? under : diagram || beside ? (first.parent && sheet.nodes[first.parent] ? first.parent : null) : focused
    const siblings = parent ? sheet.nodes[parent].children : sheet.roots
    const index = beside && siblings.includes(first.id) ? siblings.indexOf(content.branches[content.branches.length - 1][0].id) + 1 : siblings.length
    const original = (n: Node) => sheet.nodes[n.id]?.position ?? n.position
    const place = (root: Node, nth: number): Vec => {
      if (diagram || (beside && sheet.layout === 'free')) return { x: original(root).x + 24, y: original(root).y + 24 }
      const size = scene.nodes.get(root.id) ?? sizeOf(root.text, parent)
      const at = parent ? placeChild(scene, sheet, parent, size) : { x: viewport.cx, y: viewport.cy }
      return { x: at.x, y: at.y + nth * (size.h + SIBLING_GAP_Y) }
    }
    if (parent && sheet.nodes[parent].collapsed) await exec({ type: 'set_collapsed', sheet: sheet.id, node: parent, collapsed: false })
    const { command, roots } = pasteBranches(sheet, content, parent, index, place, newId)
    if (await exec(command)) {
      setSelection({ nodes: roots, edges: [], frames: [] })
      return roots.length
    }
  }

  const duplicateTopics = () => {
    if (!sheet || !selection.nodes.length) return
    const taken = copyBranches(sheet, selection.nodes.filter((id) => sheet.kind !== 'mindmap' || sheet.nodes[id]?.parent))
    if (taken) pasteTopics(taken, true)
  }

  /** Text from the clipboard becomes topics: one per line, nested by indentation. */
  const pasteText = async (text: string, under?: string | null, captured = false) => {
    const content = outlineToClip(parseOutline(text), newId)
    if (!content) return
    const count = content.branches.flat().length
    const done = captured ? (count === 1 ? t('quick.addedOne') : t('quick.addedMany')) : count === 1 ? t('clip.pastedOne') : t('clip.pastedMany')
    if (await pasteTopics(content, false, under)) toast(`${count} ${done}`, undefined, { action: t('toast.undo'), run: () => apply(api.undo) })
  }

  /** Paste from a menu: the clipboard is read on request there. */
  const pasteFromMenu = async () => {
    // A picture in the clipboard comes first; reading it may be refused.
    try {
      for (const item of (await navigator.clipboard?.read?.()) ?? []) {
        const type = item.types.find((ty) => ty.startsWith('image/'))
        if (type) return void placeFiles([new File([await item.getType(type)], 'image.png', { type })])
      }
    } catch {
      // No access to pictures in the clipboard: try text.
    }
    const text = await navigator.clipboard?.readText().catch(() => '')
    if (clip && (!text || text === clip.text)) return void pasteTopics()
    if (text) return void pasteText(text)
    toast(t('clip.empty'))
  }

  // ----- formatting -----

  const formatTargets = () => (sheet ? targetsFor(sheet, selection.nodes, selection.edges, selection.frames) : [])

  const copyFormatNow = () => {
    const [first] = formatTargets()
    if (!sheet || !first || first.type === 'sheet') return
    setCopied(copyFormat(sheet, first))
    toast(t('format.copied'))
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
      const picked = await open({
        multiple: false,
        filters: [
          { name: t('file.filterAll'), extensions: ['mindmap', PACKED_EXT, 'md', 'markdown', 'opml', 'mm', 'xmind', 'mmap', 'xmmap', 'smmx', 'itmz', 'txt', 'bpmn', 'archimate', 'xml'] },
          { name: t('file.filterOtherApps'), extensions: ['xmind', 'mmap', 'xmmap', 'smmx', 'itmz', 'mm', 'opml'] },
          { name: t('file.filterName'), extensions: ['mindmap'] },
        ],
      })
      path = typeof picked === 'string' ? picked : null
    } else {
      path = window.prompt(t('file.pathPrompt'))
    }
    if (!path) return
    await openPath(path)
  }

  /** Opens a map, unpacks a project file or imports any other format; the caller has asked about unsaved changes. */
  const openPath = async (path: string) => {
    if (new RegExp(`\\.${PACKED_EXT}$`, 'i').test(path)) return void unpackProject(path)
    if (/\.mindmap$/i.test(path)) {
      const opened = await apply(() => api.open(path))
      if (opened) remember(path)
      return showDocument(opened)
    }
    // Other formats are imported into a new, unsaved document and arranged.
    const imported = await apply(() => api.importFile(path, `${t('sheet.default')} 1`))
    showDocument(imported)
    // A file of another application can hold several sheets.
    let state = imported
    for (const s of imported?.document.sheets ?? []) state = await relayout(state, s.id)
  }

  // Files handed over by the system (Finder double-click, "Open With", command line).
  const openHandedOver = useRef<() => Promise<void>>(async () => {})
  openHandedOver.current = async () => {
    const { invoke } = await import('@tauri-apps/api/core')
    const paths = await invoke<string[]>('take_opened_files')
    // One document at a time: the last file wins, as with a second Open.
    const path = paths[paths.length - 1]
    if (path && (await confirmDiscard())) await openPath(path)
  }
  useEffect(() => {
    if (!isTauri || !loaded) return
    let unlisten: (() => void) | null = null
    let stopped = false
    openHandedOver.current().catch(() => {})
    import('@tauri-apps/api/event')
      .then(({ listen }) => listen('open-files', () => void openHandedOver.current().catch(() => {})))
      .then((u) => (stopped ? u() : (unlisten = u)))
      .catch(() => {})
    return () => {
      stopped = true
      unlisten?.()
    }
  }, [loaded])

  /** Opens a file from the list of recent ones; a file that is gone leaves the list. */
  const openRecent = async (path: string) => {
    setOpenMenu(false)
    if (!(await confirmDiscard())) return
    const opened = await apply(() => api.open(path))
    if (opened) {
      remember(path)
      showDocument(opened)
    } else {
      setRecent((list) => {
        const next = list.filter((p) => p !== path)
        storeRecent(next)
        return next
      })
    }
  }

  const saveDocument = async (saveAs = false) => {
    if (!doc) return
    let path: string | undefined
    if (saveAs || !doc.path) {
      // With a project open, new maps go into its folder unless another place is chosen.
      const fileName = `${(doc.document.title || t('app.untitled')).replace(/[\\/:*?"<>|]/g, '-')}.mindmap`
      const suggested = project ? inFolder(project.path, fileName) : fileName
      if (isTauri) {
        const { save } = await import('@tauri-apps/plugin-dialog')
        path = (await save({ defaultPath: suggested, filters: [{ name: t('file.filterName'), extensions: ['mindmap'] }] })) ?? undefined
      } else {
        path = window.prompt(t('file.pathPrompt'), suggested) ?? undefined
      }
      if (!path) return
    }
    const saved = await apply(() => api.save(path))
    remember(saved?.path)
    if (project) projects.state().then((st) => setProject(st.project)).catch(() => {})
  }

  // Autosave: into the file when it has one (unless switched off), otherwise
  // a crash-recovery snapshot. Runs a few seconds after the last change.
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const autosaveRevision = doc?.dirty ? doc.revision : null
  const hasPath = !!doc?.path
  useEffect(() => {
    if (autosaveRevision == null || editing) return
    const timer = setTimeout(async () => {
      try {
        if (hasPath && autosaveFile) {
          const next = await api.save()
          setDoc((d) => (d && next.revision === d.revision ? { ...d, dirty: next.dirty, path: next.path } : d))
          setSavedAt(new Date())
        } else {
          await api.autosave()
        }
      } catch {
        // Saving into the file failed (moved, read-only): keep a snapshot instead.
        api.autosave().catch(() => {})
      }
    }, hasPath && autosaveFile ? 2500 : 8000)
    return () => clearTimeout(timer)
  }, [autosaveRevision, hasPath, autosaveFile, editing])

  /** Aligns or evenly spaces the selected topics (whole branches move along). */
  const canArrange = !!sheet && sheet.layout === 'free' && selection.nodes.length >= 2
  const arrangeSelection = (mode: AlignMode) => {
    if (!sheet || !scene || !canArrange) return
    const tops = topmost(sheet, selection.nodes)
    const moves = arrangeBoxes(
      tops.flatMap((id) => {
        const n = scene.nodes.get(id)
        return n ? [{ id, rect: nodeRect(n) }] : []
      }),
      mode,
    )
    // Subtrees and the content of containers follow their top element.
    const all = moves.flatMap((m) => {
      const from = sheet.nodes[m.node].position
      const d = { x: m.position.x - from.x, y: m.position.y - from.y }
      return [...withContained(scene, withDescendants(sheet, [m.node]))].map((id) => ({ node: id, position: { x: sheet.nodes[id].position.x + d.x, y: sheet.nodes[id].position.y + d.y } }))
    })
    if (all.length) exec({ type: 'move_nodes', sheet: sheet.id, moves: all })
  }

  const setShowMastery = (v: boolean) => {
    localStorage.setItem('mastery', v ? 'on' : 'off')
    setShowMasteryState(v)
  }

  const startLearning = () => {
    const cards = sessionCards(study?.cards ?? [], learnMixed)
    if (cards.length) setLearnSession(cards)
  }

  /** Asks where to write a file (save dialog, or a path prompt in the browser). */
  const askPath = async (suggested: string, name: string, ext: string): Promise<string | null> => {
    if (isTauri) {
      const { save } = await import('@tauri-apps/plugin-dialog')
      return save({ defaultPath: suggested, filters: [{ name, extensions: [ext] }] })
    }
    return window.prompt(t('file.pathPrompt'), `/tmp/${suggested}`)
  }

  const exportCards = async (format: 'anki' | 'pdf') => {
    if (!doc || !sheet || !study?.cards.length) return
    const base = (doc.document.title || sheet.name).replace(/[\\/:*?"<>|]/g, '-')
    const path = await askPath(`${base} ${t('learn.cards')}.${format === 'anki' ? 'txt' : 'pdf'}`, format === 'anki' ? 'Anki' : 'PDF', format === 'anki' ? 'txt' : 'pdf')
    if (!path) return
    try {
      if (format === 'anki') {
        await learn.exportAnki(path, learnScope === 'all' ? {} : learnScope === 'sheet' ? { sheet: sheet.id } : { sheet: sheet.id, node: focused ?? undefined })
      } else {
        const setup = { paper: 'a4' as const, orientation: 'portrait' as const, marginMm: 10, mapMode: 'fit' as const, header: false }
        await api.exportFile({ format: 'pdf', path, pages: finishPages(cardPages(study.cards, measureWithCanvas), setup, '') })
      }
      toast(t('export.done'), path)
    } catch (error) {
      report(error)
    }
  }

  const exportTo = async (settings: ExportSettings) => {
    if (!doc || !sheet) return
    setExportOpen(false)
    const ext = EXTENSIONS[settings.format]
    const base = (settings.scope === 'branch' && focused ? sheet.nodes[focused]?.text.split('\n')[0] : '') || doc.document.title || sheet.name || t('app.untitled')
    const suggested = `${base.replace(/[\\/:*?"<>|]/g, '-')}.${ext}`
    let path: string | null
    if (isTauri) {
      const { save } = await import('@tauri-apps/plugin-dialog')
      path = await save({ defaultPath: suggested, filters: [{ name: t(`export.fmt.${settings.format}`), extensions: [ext] }] })
    } else {
      path = window.prompt(t('file.pathPrompt'), `/tmp/${suggested}`)
    }
    if (!path) return
    try {
      const files = await runExport(settings, { doc, sheet, routes, focused, selected: selection.nodes }, path)
      toast(t('export.done'), files.join('\n'))
    } catch (error) {
      report(error)
    }
  }

  const addSheet = async (kind: Sheet['kind'] = 'mindmap') => {
    if (!doc) return
    const id = newId()
    const base = kind === 'bpmn' ? 'BPMN' : kind === 'archimate' ? 'ArchiMate' : t('sheet.default')
    const name = `${base} ${doc.document.sheets.length + 1}`
    // Diagrams are placed by hand, on a plain white sheet with a line grid to align to.
    const diagram = kind !== 'mindmap'
    const sheetData: Sheet = {
      id,
      name,
      kind,
      roots: [],
      nodes: {},
      edges: {},
      style: diagram ? { fill: { type: 'solid', color: '#ffffffff' }, grid: 'dots', snap_to_grid: true, grid_spacing: 10 } : {},
      layout: diagram ? 'free' : 'mindmap',
      frames: {}, strokes: [], layers: [],
    }
    if (await exec({ type: 'add_sheet', sheet: sheetData, index: doc.document.sheets.length })) {
      setFitPending(true)
      setSheetId(id)
      setSelection(EMPTY_SELECTION)
    }
  }

  /** A sheet made from a template (SIPOC-R / ETVX, Kanban board), right after the current one. */
  const addTemplateSheet = async (kind: 'sipoc_etvx' | 'kanban') => {
    if (!doc || !sheet) return
    const before = doc.document.sheets.length
    const next = await apply(() => api.call<DocState>('add_template_sheet', { sheet: sheet.id, kind, locale: language ?? (navigator.language || 'de') }))
    if (!next || next.document.sheets.length !== before + 1) return
    const made = next.document.sheets[next.document.sheets.findIndex((s) => s.id === sheet.id) + 1]
    if (!made) return
    if (isBoard(made)) await relayout(next, made.id)
    setFitPending(true)
    setSheetId(made.id)
    setSelection(EMPTY_SELECTION)
  }
  /**
   * A SIPOC-R / ETVX process step (five tables in a frame). With `after` (a
   * topic of a step) it goes right of that step and is joined exit → entry.
   */
  const insertEtvxStep = async (at?: Vec, after?: string) => {
    if (!sheet || !scene) return
    let position = at
    if (!position && after) {
      // Right of the predecessor's frame, at the same height.
      const frame = Object.values(sheet.frames).find((f) => f.members.includes(after))
      const rects = (frame?.members ?? [after]).map((id) => scene.nodes.get(id)).filter((n) => !!n).map((n) => nodeRect(n!))
      if (rects.length) position = { x: Math.max(...rects.map((r) => r.x + r.w)) + 260, y: Math.min(...rects.map((r) => r.y)) }
    }
    if (!position) {
      const view = visibleWorld(viewport)
      position = { x: Math.round(view.x + 80), y: Math.round(view.y + 80) }
    }
    const next = await apply(() => api.call<DocState>('insert_etvx_step', { sheet: sheet.id, position, after: after ?? null, locale: language ?? (navigator.language || 'de') }))
    if (next && after) setViewport((vp) => ({ ...vp, cx: position!.x + vp.width / 2 / vp.zoom - 60 / vp.zoom, cy: position!.y + vp.height / 2 / vp.zoom - 60 / vp.zoom }))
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

  // ----- knowledge: search, navigation, frames, sheets -----

  const parsedQuery = useMemo(() => parseQuery(query), [query])
  // The filter bar: on task boards by itself, elsewhere when switched on.
  const chips = useMemo(() => (doc && sheet ? boardChips(doc.document, sheet) : { tags: [], people: [], projects: [], subjects: [] }), [doc, sheet])
  const chosenChips = useMemo(() => activeChips(query), [query])
  const filterBarShown = !!sheet && sheet.kind === 'mindmap' && (filterBar ?? isBoard(sheet))
  const hits: Hit[] = useMemo(() => (doc && !isEmpty(parsedQuery) ? search(doc.document, parsedQuery) : []), [doc, parsedQuery])
  // Presentation: first the central topic, then one main branch after the other,
  // each first by itself and then with what lies below it.
  const presentSteps = useMemo(() => {
    if (!sheet || sheet.kind !== 'mindmap' || !sheet.roots.length) return []
    const shown = new Set<string>(sheet.roots)
    const steps = [new Set(shown)]
    for (const root of sheet.roots) {
      for (const main of sheet.nodes[root]?.children ?? []) {
        shown.add(main)
        steps.push(new Set(shown))
        const below = withDescendants(sheet, [main])
        if (below.size > 1) {
          below.forEach((id) => shown.add(id))
          steps.push(new Set(shown))
        }
      }
    }
    return steps
  }, [sheet])
  const presentKeep = present !== null ? presentSteps[Math.min(present, presentSteps.length - 1)] : undefined
  const canvasFilter = useMemo(() => {
    if (presentKeep) return { mode: 'hide' as const, matches: new Set<string>(), keep: presentKeep }
    // Asking for subtopics: they stay hidden until the answer is revealed.
    if (sheet && learnHide && sheet.nodes[learnHide]) {
      const below = withDescendants(sheet, [learnHide])
      below.delete(learnHide)
      return { mode: 'hide' as const, matches: new Set<string>(), keep: new Set(Object.keys(sheet.nodes).filter((id) => !below.has(id))) }
    }
    if (!sheet || filterMode === 'off' || isEmpty(parsedQuery)) return null
    const matches = new Set(hits.filter((h) => h.sheet === sheet.id).map((h) => h.node))
    return { mode: filterMode, matches, keep: withAncestors(sheet, matches) }
  }, [sheet, filterMode, parsedQuery, hits, learnHide, presentKeep])

  // While presenting, the view follows what is shown.
  useEffect(() => {
    if (present === null || !scene || viewport.width < 200 || viewport.height < 200) return
    const shown = scene.order.filter((n) => !n.hidden && (!presentKeep || presentKeep.has(n.id))).map(nodeRect)
    const bounds = unionRects(shown)
    // Follows the measured stage, so it cannot be derived during render.
    // oxlint-disable-next-line react/set-state-in-effect
    if (bounds) setViewport((vp) => {
      const f = fitTo(vp, bounds, 96)
      return { ...f, zoom: Math.min(f.zoom, 1.6) }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [present, presentKeep, viewport.width, viewport.height])

  const startPresenting = () => {
    setSelection(EMPTY_SELECTION)
    setEditing(null)
    setView('map')
    setNotesOpen(false)
    setPresent(0)
  }
  const stopPresenting = () => {
    setPresent(null)
    setFitPending(true)
  }
  const presentStep = (step: number) => setPresent((p) => (p === null ? p : Math.max(0, Math.min(Math.max(presentSteps.length - 1, 0), p + step))))

  /** Shows a topic: switches sheet, expands collapsed ancestors, selects and centres it. */
  const goTo = useCallback(
    (sheetToShow: string, node: string) => {
      const target = doc?.document.sheets.find((x) => x.id === sheetToShow)
      if (!target?.nodes[node]) return
      const collapsed: Command[] = []
      for (let p = target.nodes[node].parent; p; p = target.nodes[p].parent) {
        if (target.nodes[p].collapsed) collapsed.push({ type: 'set_collapsed', sheet: target.id, node: p, collapsed: false })
      }
      if (collapsed.length) exec({ type: 'batch', commands: collapsed })
      setSheetId(target.id)
      setSelection({ nodes: [node], edges: [], frames: [] })
      setCenterOn({ sheet: target.id, node })
    },
    [doc, exec],
  )

  const refreshVault = () => vaultApi.list().then(setVault).catch(() => {})

  // ----- tasks written in notes: read when a view that shows them comes up, written back line by line -----
  const [noteTasks, setNoteTasks] = useState<NoteTask[]>([])
  const loadNoteTasks = useCallback(() => {
    const read: Promise<NoteTask[]> = vault.path ? vaultApi.tasks() : Promise.resolve([])
    return read.then(setNoteTasks, () => setNoteTasks([]))
  }, [vault.path])
  const tasksShown = !notesOpen && (view === 'calendar' || (panelOpen && sideTab === 'tasks'))
  useEffect(() => {
    if (tasksShown) void loadNoteTasks()
  }, [tasksShown, loadNoteTasks])
  const setNoteTask = async (task: NoteTask, fields: NoteTaskFields) => {
    try {
      await vaultApi.setTask(task, fields)
    } catch (e) {
      const code = (e as { code?: string } | null)?.code
      warn(t('noteTask.changed'), code === 'vault' || !code ? undefined : String((e as { message?: string }).message ?? ''))
    }
    await loadNoteTasks()
  }
  /** A new task in a note: at its end, or below a task there. Null when it could not be written. */
  const newNoteTask = async (where: { note: string } | { under: NoteTask }, fields: NoteTaskFields): Promise<NoteTask | null> => {
    try {
      const made = 'note' in where ? await vaultApi.newTask(where.note, fields) : await vaultApi.setTask(await vaultApi.addSubtask(where.under, fields.text), fields)
      return made
    } catch (e) {
      warn(t('noteTask.changed'), String((e as { message?: string } | null)?.message ?? ''))
      return null
    } finally {
      await loadNoteTasks()
    }
  }
  const removeNoteTask = async (task: NoteTask) => {
    try {
      await vaultApi.removeTask(task)
    } catch {
      warn(t('noteTask.changed'))
    }
    await loadNoteTasks()
  }
  /** What dropping topics on a topic of the shown sheet does, in words. */
  const dropWords = (target: string, ids: string[]): string | null => {
    const on = sheet?.nodes[target]
    if (!sheet || !on) return null
    const name = on.text.split('\n')[0]
    const isTask = !!sheet.nodes[ids[0]]?.task
    if (on.column_status) return isTask ? t('drop.status').replace('{status}', t(`status.${on.column_status}`)) : t('drop.column').replace('{topic}', name)
    if (on.task && isTask) return `${t('places.subtaskOf')} ${name}`
    return t('drop.under').replace('{topic}', name)
  }
  const addNoteSubtask = async (task: NoteTask, text: string) => {
    try {
      await vaultApi.addSubtask(task, text)
    } catch {
      warn(t('noteTask.changed'))
    }
    await loadNoteTasks()
  }

  // ----- projects: a folder with maps and notes, and its packed form -----

  /** Asks for a folder (folder dialog, or a path prompt in the browser). */
  const askFolder = async (title: string, preset = ''): Promise<string | null> => {
    if (isTauri) {
      const { open } = await import('@tauri-apps/plugin-dialog')
      const picked = await open({ directory: true, multiple: false, title })
      return typeof picked === 'string' ? picked : null
    }
    return window.prompt(title, preset)
  }

  const enterProject = async (load: () => Promise<{ project: ProjectInfo | null }>) => {
    try {
      const st = await load()
      setProject(st.project)
      if (st.project) {
        localStorage.setItem(PROJECT_KEY, st.project.path)
        localStorage.setItem(VAULT_KEY, st.project.path)
      }
      await refreshVault()
      return st.project
    } catch (error) {
      report(error)
      return null
    }
  }

  const openProjectFolder = async () => {
    const path = await askFolder(t('project.chooseFolder'), localStorage.getItem(PROJECT_KEY) ?? '')
    if (path) await enterProject(() => projects.open(path))
  }

  /** A project file is unpacked into a folder of the user's choice, which then is the project. */
  const unpackProject = async (file?: string) => {
    let packed = file ?? null
    if (!packed) {
      if (isTauri) {
        const { open } = await import('@tauri-apps/plugin-dialog')
        const picked = await open({ multiple: false, filters: [{ name: t('project.fileKind'), extensions: [PACKED_EXT] }] })
        packed = typeof picked === 'string' ? picked : null
      } else {
        packed = window.prompt(t('project.choosePacked'))
      }
    }
    if (!packed) return
    const target = await askFolder(t('project.chooseTarget'), packed.replace(new RegExp(`\\.${PACKED_EXT}$`, 'i'), ''))
    if (!target) return
    const opened = await enterProject(() => projects.unpack(packed, target))
    if (opened) {
      toast(t('project.unpacked'), opened.path)
      setProjectOpen(true)
    }
  }

  const packProject = async () => {
    if (!project) return
    const path = await askPath(`${(project.name || t('project.title')).replace(/[\\/:*?"<>|]/g, '-')}.${PACKED_EXT}`, t('project.fileKind'), PACKED_EXT)
    if (!path) return
    try {
      // Unsaved changes of the open map belong into the packed project.
      if (doc?.dirty && doc.path) await apply(() => api.save())
      const done = await projects.pack(path)
      toast(`${t('project.packed')} (${done.files} ${t('project.files')})`, done.path)
    } catch (error) {
      report(error)
    }
  }

  const openProjectMap = async (relative: string) => {
    if (!project || !(await confirmDiscard())) return
    setProjectOpen(false)
    setNotesOpen(false)
    const opened = await apply(() => api.open(inFolder(project.path, relative)))
    if (opened) remember(opened.path)
    showDocument(opened)
  }

  /** Opens the project dialog with the folder as it is now (files may have changed outside the app). */
  const showProject = () => {
    setProjectOpen(true)
    if (project) projects.state().then((st) => setProject(st.project)).catch(() => {})
  }

  // Files may have been added or removed outside the app: look again when the window comes back.
  const projectPath = project?.path ?? null
  const vaultPath = vault.path
  useEffect(() => {
    if (!projectPath && !vaultPath) return
    const onFocus = () => {
      if (projectPath) projects.state().then((st) => setProject(st.project)).catch(() => {})
      vaultApi.list().then(setVault).catch(() => {})
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [projectPath, vaultPath])

  const leaveProject = async () => {
    await projects.close().catch(() => {})
    localStorage.removeItem(PROJECT_KEY)
    setProject(null)
  }

  /** Lets the user pick the note folder; returns whether one is open afterwards. */
  const chooseVault = async (): Promise<boolean> => {
    let path: string | null
    if (isTauri) {
      const { open } = await import('@tauri-apps/plugin-dialog')
      const picked = await open({ directory: true, multiple: false, title: t('notes.chooseFolder') })
      path = typeof picked === 'string' ? picked : null
    } else {
      path = window.prompt(t('notes.chooseFolder'), localStorage.getItem(VAULT_KEY) ?? '')
    }
    if (!path) return false
    try {
      const opened = await vaultApi.open(path)
      // Another folder: the note shown belonged to the old one.
      if (opened.path !== vault.path) {
        setCurrentNote(null)
        setNoteAnchor(null)
      }
      setVault(opened)
      localStorage.setItem(VAULT_KEY, path)
      return true
    } catch (error) {
      report(error)
      return false
    }
  }

  // ----- tabs: every sheet and the notes opened -----

  /** Where the note tabs of the document in hand are remembered. */
  const tabsStore = `tabs.notes:${doc?.path ?? 'untitled'}`
  useEffect(() => {
    try {
      setNoteTabs(parseNoteTabs(localStorage.getItem(tabsStore)))
    } catch {
      setNoteTabs([])
    }
  }, [tabsStore])
  useEffect(() => {
    try {
      localStorage.setItem(tabsStore, JSON.stringify(noteTabs))
    } catch {
      // Without storage the tabs last for this session.
    }
  }, [tabsStore, noteTabs])
  // A note that is shown gets a tab.
  useEffect(() => {
    if (notesOpen && currentNote) setNoteTabs((list) => withNote(list, currentNote))
  }, [notesOpen, currentNote])
  // Tabs of notes that were deleted go too. Without a folder (not yet
  // reopened at start, or closed) the tabs are only hidden, not forgotten.
  useEffect(() => {
    if (!vault.path) return
    const names = new Set(vault.notes.map((n) => n.name))
    setNoteTabs((list) => (list.every((n) => names.has(n)) ? list : list.filter((n) => names.has(n))))
  }, [vault])
  const tabs: Tab[] = doc ? tabsFor(doc.document.sheets, vault.path ? noteTabs : []) : []
  const activeTab = notesOpen && currentNote ? tabKey({ kind: 'note', id: currentNote }) : sheet ? tabKey({ kind: 'sheet', id: sheet.id }) : null
  const pickTab = (tab: Tab) => {
    if (tab.kind === 'note') return void openNotes(tab.id)
    setNotesOpen(false)
    setView('map')
    if (tab.id !== sheet?.id) {
      restoreView.current = true
      setFitPending(true)
      setSheetId(tab.id)
      setSelection(EMPTY_SELECTION)
    }
  }
  const closeTab = (tab: Tab) => {
    if (tab.kind !== 'note') return
    const key = tabKey(tab)
    const next = key === activeTab ? afterClosing(tabs, key) : null
    setNoteTabs((list) => list.filter((n) => n !== tab.id))
    if (next) pickTab(next)
    else if (key === activeTab) setNotesOpen(false)
  }
  const stepTabs = (step: number) => {
    const next = stepTab(tabs, activeTab, step)
    if (next) pickTab(next)
  }
  /** Puts a Markdown link on the clipboard, to paste into a note. */
  const copyLink = (link: string) => {
    navigator.clipboard?.writeText(link).then(
      () => toast(t('link.copied')),
      () => warn(t('error.generic'), link),
    )
  }

  /** Shows the notes, on one note if given (and one of its sections); asks for the folder the first time. */
  const openNotes = async (name?: string, heading: string | null = null) => {
    if (name !== undefined) setCurrentNote(name)
    setNoteAnchor(heading)
    // Without a folder the notes view explains what it is and offers to choose one.
    if (vault.path) await refreshVault()
    setNotesOpen(true)
  }

  /**
   * A new Markdown note for a topic or branch, linked to it at once: in the
   * open project or notes folder; else in a folder next to the saved map;
   * else in a folder the user picks. The topic's own note moves into the new
   * file when the topic has no note file yet; otherwise the topic links to it.
   */
  const addMarkdownNote = async (node: string, handwriting = false) => {
    if (!sheet || !doc) return
    const n = sheet.nodes[node]
    if (!n) return
    try {
      if (!vault.path) {
        if (doc.path) {
          const folder = folderNextTo(doc.path, t('notes.folderSuffix'))
          setVault(await vaultApi.open(folder))
          localStorage.setItem(VAULT_KEY, folder)
          toast(t('notes.folderCreated'), folder)
        } else if (!(await chooseVault())) return
      }
      const name = await freeNoteName(noteNameFor(n.text.split('\n')[0]), async (x) => (await vaultApi.read(x)).exists)
      const own = !n.note_ref
      if (handwriting) {
        // A note that is a handwriting picture: the Markdown shows it (also in Obsidian), the picture keeps the strokes.
        await vaultApi.writeInk(name, inkSvg([]))
        await vaultApi.create(name, `# ${n.text.split('\n')[0].trim() || leafName(name)}\n\n${inkEmbed(leafName(name))}\n`)
      } else {
        await vaultApi.create(name, noteSkeleton(sheet, node, { includeNote: own }))
      }
      const commands: Command[] = own
        ? [{ type: 'set_note_ref', sheet: sheet.id, node, note_ref: name }, ...(n.note ? [{ type: 'set_note', sheet: sheet.id, node, note: '' } as Command] : [])]
        : [{ type: 'add_link', sheet: sheet.id, node, index: n.links.length, link: { id: newId(), target: { type: 'url', url: noteUrl(name) }, title: name } }]
      await exec(commands.length === 1 ? commands[0] : { type: 'batch', commands })
      await refreshVault()
      openNotes(name)
    } catch (error) {
      report(error)
    }
  }

  /**
   * A page to write on (A4 upright in sheet units), as one undo step; returns its id.
   * Without a place: below the lowest page of the sheet, like turning over a
   * page, or in the middle of the view when there is none.
   */
  const insertPage = async (lines: PageLines = 'ruled', at?: Vec): Promise<string | null> => {
    if (!sheet) return null
    const id = newId()
    const view = visibleWorld(viewport)
    const pages = Object.values(sheet.nodes).filter((n) => n.page && n.size)
    const last = pages.sort((a, b) => b.position.y + b.size!.y / 2 - (a.position.y + a.size!.y / 2))[0]
    const position = at ?? (last ? { x: last.position.x, y: Math.round(last.position.y + last.size!.y + 40) } : { x: Math.round(view.x + view.w / 2), y: Math.round(view.y + view.h / 2) })
    const next = await apply(() => api.call<DocState>('add_page', { sheet: sheet.id, node: id, position, lines }))
    if (!next) return null
    if (last && !at && !intersects({ x: position.x - 300, y: position.y - 421, w: 600, h: 842 }, view)) setViewport((vp) => ({ ...vp, cx: position.x, cy: position.y - 421 + vp.height / 2 / vp.zoom - 60 / vp.zoom }))
    return id
  }
  /** A handwritten note for a topic on a sheet of its own (pages, zoom window, export), linked from the topic. */
  const addHandNoteSheet = async (node: string) => {
    if (!sheet || !doc) return
    const before = doc.document.sheets.length
    const next = await apply(() => api.call<DocState>('handwritten_note', { sheet: sheet.id, node, locale: language ?? (navigator.language || 'en') }))
    if (!next || next.document.sheets.length !== before + 1) return
    const made = next.document.sheets[next.document.sheets.findIndex((s) => s.id === sheet.id) + 1]
    if (!made) return
    setNotesOpen(false)
    setView('map')
    setFitPending(true)
    setSheetId(made.id)
    setSelection(EMPTY_SELECTION)
    setDrawing(true)
    if (!currentPen(drawState)) changeDraw({ ...drawState, tool: 'pen' })
    toast(t('handnote.sheetMade'))
  }
  const setPageLines = (node: string, lines: PageLines) => {
    const n = sheet?.nodes[node]
    if (!sheet || !n?.page) return
    void exec({ type: 'set_page', sheet: sheet.id, node, page: { lines, spacing: n.page.spacing } })
  }
  // The view follows the zoom window's box: between the drawing bar on top and the strip below.
  const zoomBoxKey = zoomWrite ? `${zoomWrite.node}|${Math.round(zoomWrite.box.x)}|${Math.round(zoomWrite.box.y)}` : ''
  useEffect(() => {
    if (!zoomWrite) return
    const b = zoomWrite.box
    const h = (STRIP_HEIGHT * b.w) / Math.min(900, viewport.width - 32)
    // Following the box is a reaction to the box moving, which happens outside render.
    // oxlint-disable-next-line react/set-state-in-effect
    setViewport((vp) => {
      const top = toScreen(vp, { x: b.x, y: b.y })
      const free = { top: 230, bottom: vp.height - STRIP_HEIGHT - 70 }
      const inside = top.x >= 16 && top.x + b.w * vp.zoom <= vp.width - 16 && top.y >= free.top && top.y + h * vp.zoom <= free.bottom
      if (inside) return vp
      const wantY = (free.top + free.bottom) / 2
      return { ...vp, cx: b.x + b.w / 2, cy: b.y + h / 2 + (vp.height / 2 - wantY) / vp.zoom }
    })
    // Only when the box moves, not on every viewport change (the user may pan away on purpose).
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [zoomBoxKey])
  /** Opens the zoom window on the selected page, a page in view, or a new one. */
  const toggleZoomWriter = async () => {
    if (zoomWrite) return setZoomWrite(null)
    if (!sheet || !scene) return
    const view = visibleWorld(viewport)
    const chosen = selection.nodes.find((id) => sheet.nodes[id]?.page)
    let node = chosen ?? scene.order.find((n) => n.node.page && !n.hidden && intersects(nodeRect(n), view))?.id ?? null
    if (!node) {
      node = await insertPage()
      if (!node) return
      toast(t('page.none'))
    }
    const n = latestDoc.current?.document.sheets.find((s) => s.id === sheet.id)?.nodes[node]
    if (!n) return
    setDrawing(true)
    setZoomWrite({ node, box: firstBox(n, Math.min(900, viewport.width - 32)) })
  }
  /**
   * Places a board object: a sticky note or text where clicked, a shape
   * clicked or drawn out, a frame drawn around objects. The new object is
   * opened for typing; the selection tool is back afterwards.
   */
  const placeOnBoard = async (kind: 'sticky' | 'text' | 'shape' | 'frame', r: Rect, click: boolean) => {
    if (!sheet || !scene) return
    setBoardTool('select')
    if (kind === 'frame') {
      const members = click ? [] : scene.order.filter((n) => {
        const b = nodeRect(n)
        return !n.hidden && b.x >= r.x && b.y >= r.y && b.x + b.w <= r.x + r.w && b.y + b.h <= r.y + r.h
      }).map((n) => n.id)
      if (!members.length) return toast(t('board.frameEmpty'))
      const id = newId()
      const next = await exec({ type: 'add_frame', sheet: sheet.id, frame: { id, title: t('board.frameTitle'), members, style: {} } })
      if (next) setSelection({ nodes: [], edges: [], frames: [id] })
      return
    }
    const id = newId()
    const sticky: Style = { shape: 'note', fill: { type: 'solid', color: stickyColor }, fill_opacity: 1, border_width: 0, shadow: true, font_size: 22, font_weight: 400, text_color: '#202124ff', padding_x: 16, padding_y: 16 }
    const text: Style = { shape: 'plain', fill: { type: 'none' }, border_width: 0, font_size: 18, font_weight: 400 }
    const defaultSize = boardShape === 'ellipse' || boardShape === 'star' ? { x: 120, y: 120 } : { x: 160, y: 100 }
    const size = kind === 'sticky' ? { x: 180, y: 180 } : kind === 'shape' ? (click ? defaultSize : { x: Math.max(24, Math.round(r.w)), y: Math.max(24, Math.round(r.h)) }) : null
    const position = click ? { x: Math.round(r.x), y: Math.round(r.y) } : { x: Math.round(r.x + r.w / 2), y: Math.round(r.y + r.h / 2) }
    const commands: Command[] = [{ type: 'add_node', sheet: sheet.id, node: id, parent: null, index: sheet.roots.length, text: '', position }]
    if (size) commands.push({ type: 'set_node_size', sheet: sheet.id, node: id, size })
    if (kind === 'sticky') commands.push({ type: 'set_node_kind', sheet: sheet.id, node: id, kind: STICKY })
    commands.push({ type: 'set_style', target: { type: 'node', sheet: sheet.id, node: id }, style: kind === 'sticky' ? sticky : kind === 'text' ? text : { shape: boardShape } })
    const next = await exec({ type: 'batch', commands })
    if (!next) return
    setSelection({ nodes: [id], edges: [], frames: [] })
    setEditing({ kind: 'node', id, draft: '', original: '', selectAll: true, mergeKey: null })
  }
  /**
   * Turns drawn boxes into topics and lines between them into connections:
   * the selected strokes, or all strokes on shown, unlocked layers. One undo step.
   */
  const sketchToStructure = async () => {
    if (!sheet || !doc) return
    const strokes = selectedStrokeIds.length ? selectedStrokeIds : editableStrokes(sheet).map((s) => s.id)
    if (!strokes.length) {
      toast(t('sketch.noStrokes'))
      return
    }
    const before = sheet
    const next = await apply(() => api.call<DocState>('sketch_to_structure', { sheet: sheet.id, strokes, locale: language ?? (navigator.language || 'en') }))
    const after = next?.document.sheets.find((s) => s.id === before.id)
    if (!after) return
    const topics = Object.keys(after.nodes).length - Object.keys(before.nodes).length
    const lines = Object.keys(after.edges).length - Object.keys(before.edges).length
    setSelectedStrokes([])
    toast(t('sketch.done').replace('{topics}', String(topics)).replace('{lines}', String(lines)))
  }

  /**
   * Turns a branch of a mind map into a BPMN process or an ArchiMate view on
   * a new sheet right after the map; the branch links to it. One undo step.
   */
  const convertBranch = async (node: string, to: 'bpmn' | 'archimate') => {
    if (!sheet || !doc) return
    const before = doc.document.sheets.length
    const next = await apply(() => api.call<DocState>('convert_branch', { sheet: sheet.id, node, to, locale: language ?? (navigator.language || 'en') }))
    if (!next || next.document.sheets.length !== before + 1) return
    const index = next.document.sheets.findIndex((s) => s.id === sheet.id) + 1
    const made = next.document.sheets[index]
    if (!made) return
    setNotesOpen(false)
    setView('map')
    setFitPending(true)
    setSheetId(made.id)
    setSelection(EMPTY_SELECTION)
    toast(t(to === 'bpmn' ? 'convert.doneBpmn' : 'convert.doneArchimate'))
  }

  /** Makes the topic's note a file in the note folder (its text moves there). */
  const linkTopicToNote = async (node: string) => {
    if (!sheet) return
    if (!vault.path && !(await chooseVault())) return
    const n = sheet.nodes[node]
    if (!n || n.note_ref) return
    try {
      const found = await vaultApi.read(noteNameFor(n.text))
      // An existing note of that name is used as it is; the topic keeps its own text then.
      if (!found.exists) await vaultApi.create(found.name, n.note)
      await exec({
        type: 'batch',
        commands: [{ type: 'set_note_ref', sheet: sheet.id, node, note_ref: found.name }, ...(!found.exists && n.note ? [{ type: 'set_note', sheet: sheet.id, node, note: '' } as Command] : [])],
      })
      refreshVault()
    } catch (error) {
      report(error)
    }
  }

  const exportBundled = async () => {
    if (!doc) return
    const suggested = `${doc.document.title || t('app.untitled')}.mindmap`
    let path: string | null
    if (isTauri) {
      const { save } = await import('@tauri-apps/plugin-dialog')
      path = await save({ defaultPath: suggested, filters: [{ name: t('file.filterName'), extensions: ['mindmap'] }] })
    } else {
      path = window.prompt(t('file.pathPrompt'), `/tmp/${suggested}`)
    }
    if (!path) return
    try {
      await api.saveBundled(path)
      toast(t('notes.bundled'), path)
    } catch (error) {
      report(error)
    }
  }

  const openUrl = (url: string) => {
    // Places inside the app: topics, sheets, notes and their sections.
    const place = parsePlace(url)
    if (place?.kind === 'note') return void openNotes(place.name, place.heading)
    if (place?.kind === 'topic' || place?.kind === 'sheet') {
      const target = doc?.document.sheets.find((s) => s.id === place.sheet)
      if (!target || (place.kind === 'topic' && !target.nodes[place.node])) return warn(t('link.missing'))
      setNotesOpen(false)
      setView('map')
      if (place.kind === 'topic') return goTo(place.sheet, place.node)
      restoreView.current = true
      setFitPending(true)
      setSheetId(place.sheet)
      setSelection(EMPTY_SELECTION)
      return
    }
    if (url.startsWith('map:')) return void (project ? openProjectMap(url.slice(4)) : warn(t('project.linkNeedsProject')))
    if (isTauri) import('@tauri-apps/plugin-opener').then(({ openUrl: open }) => open(url)).catch((e) => report(e))
    else window.open(url, '_blank', 'noopener')
  }

  const addFrame = () => {
    if (!sheet || !selection.nodes.length) return
    const id = newId()
    const members = topmost(sheet, selection.nodes)
    exec({ type: 'add_frame', sheet: sheet.id, frame: { id, title: t('frame.default'), members, style: {} } }).then((d) => {
      if (d) {
        setSelection({ nodes: [], edges: [], frames: [id] })
        setEditingFrame(id)
      }
    })
  }

  const renameSheet = (id: string, name: string) => {
    setRenamingSheet(null)
    const sh = doc?.document.sheets.find((x) => x.id === id)
    if (sh && name.trim() && name.trim() !== sh.name) exec({ type: 'rename_sheet', sheet: id, name: name.trim() })
  }

  const moveSheet = (id: string, delta: number) => {
    if (!doc) return
    const index = doc.document.sheets.findIndex((x) => x.id === id) + delta
    if (index >= 0 && index < doc.document.sheets.length) exec({ type: 'move_sheet', sheet: id, index })
  }

  const removeSheet = async (id: string) => {
    if (!doc || doc.document.sheets.length < 2) return
    const sh = doc.document.sheets.find((x) => x.id === id)
    const question = `${t('sheet.confirmDelete')} „${sh?.name}“`
    const ok = isTauri ? await import('@tauri-apps/plugin-dialog').then(({ ask }) => ask(question, { kind: 'warning' })) : window.confirm(question)
    if (!ok) return
    if (id === sheet?.id) setSheetId(doc.document.sheets.find((x) => x.id !== id)!.id)
    exec({ type: 'remove_sheet', sheet: id })
  }

  // ----- notes, attachments, menus -----

  /** Opens the sidebar on the topic tab at one section (note, attachments, …). */
  const openDetails = (node: string, section: string) => {
    setSelection({ nodes: [node], edges: [], frames: [] })
    setPanelOpen(true)
    setSideTab('details')
    // A new number each time, so asking for the same section again scrolls to it again.
    setDetailsFocus((f) => ({ section, nonce: (f?.nonce ?? 0) + 1 }))
  }

  /**
   * A new table: on a mind map below the selected topic (or free without a
   * selection), on a diagram at the next free place. Its cells open in the sidebar.
   */
  const insertTable = async (at?: Vec) => {
    if (!sheet || !scene) return
    const id = newId()
    const table = newTable()
    const text = t('table.title')
    const parent = !at && sheet.kind === 'mindmap' && focused && sheet.nodes[focused] ? focused : null
    const size = { w: 260, h: 110 }
    const view = visibleWorld(viewport)
    const position = at ?? (parent ? placeChild(scene, sheet, parent, size) : freeSpot(sheet, { x: Math.max(viewport.cx, view.x + (paletteWidth + 40) / viewport.zoom + size.w / 2), y: viewport.cy }, size.w, size.h, view.x + view.w - 24 / viewport.zoom))
    const commands: Command[] = [
      ...(parent && sheet.nodes[parent].collapsed ? [{ type: 'set_collapsed', sheet: sheet.id, node: parent, collapsed: false } as Command] : []),
      { type: 'add_node', sheet: sheet.id, node: id, parent, index: parent ? sheet.nodes[parent].children.length : sheet.roots.length, text, position },
      { type: 'set_table', sheet: sheet.id, node: id, table },
    ]
    if (await exec({ type: 'batch', commands })) openDetails(id, 'table')
  }

  /** Starts editing a table cell where it is drawn. */
  const editCell = (node: string, r: number, c: number) => {
    const el = document.querySelector(`[data-table="${node}"] [data-cell="${r}|${c}"]`)
    const cell = sheet?.nodes[node]?.table?.rows[r]?.[c]
    if (!el || cell === undefined) return
    const b = el.getBoundingClientRect()
    setSelection({ nodes: [node], edges: [], frames: [] })
    setCellEdit({ node, r, c, box: { x: b.left, y: b.top, w: b.width, h: b.height }, value: cell })
  }

  /** Writes the edited cell; `move` continues in the next cell down or to the right. */
  const commitCell = async (move?: 'down' | 'right') => {
    const edit = cellEdit
    setCellEdit(null)
    const table = edit && sheet?.nodes[edit.node]?.table
    if (!sheet || !edit || !table) return
    if (table.rows[edit.r]?.[edit.c] !== edit.value) await exec({ type: 'set_table', sheet: sheet.id, node: edit.node, table: writeCells(table, edit.r, edit.c, edit.value) })
    if (!move) return
    const r = edit.r + (move === 'down' ? 1 : 0)
    const c = edit.c + (move === 'right' ? 1 : 0)
    // The table was drawn anew (and may have moved); find the next cell where it is now.
    if (r < table.rows.length && c < (table.rows[0]?.length ?? 0)) setTimeout(() => editCell(edit.node, r, c), 60)
  }

  const MAX_FILE = 512 * 1024 * 1024

  /** Stores files in the document and attaches them to a topic (one undo step per file). */
  const attachFiles = async (sheetId: string, node: string, files: File[]) => {
    for (const file of files) {
      if (file.size > MAX_FILE) {
        warn(t('media.tooLarge'), `${file.name}: ${Math.round(file.size / 1024 / 1024)} MB`)
        continue
      }
      try {
        const attachment = await prepareAttachment(file)
        await update((d) => {
          const n = d.sheets.find((x) => x.id === sheetId)?.nodes[node]
          return n ? { type: 'add_attachment', sheet: sheetId, node, index: n.attachments.length, attachment } : null
        })
      } catch (error) {
        report(error)
      }
    }
  }

  /** Records sound, camera or screen and attaches it to `node` when stopped. */
  const record = async (kind: RecordKind, node: string) => {
    if (!sheet || recording) return
    if (!canRecord(kind)) return warn(t('record.unavailable'))
    try {
      const recorder = await startRecording(kind)
      const entry = { recorder, sheet: sheet.id, node }
      recorder.onEnded = () => finishRecording(entry)
      setRecording(entry)
    } catch (error) {
      const name = (error as DOMException)?.name
      if (name === 'NotAllowedError' || name === 'SecurityError') warn(t('record.denied'), t(`record.deniedHint.${kind}`))
      else if (name === 'NotFoundError') warn(t('record.noDevice'))
      else if (String((error as Error)?.message) === 'unsupported') warn(t('record.unavailable'))
      else report(error)
    }
  }

  const finishRecording = async (entry: { recorder: Recorder; sheet: string; node: string }, keep = true) => {
    setRecording((r) => (r === entry ? null : r))
    try {
      if (!keep) return await entry.recorder.cancel()
      const attachment = await entry.recorder.stop()
      const done = await update((d) => {
        const n = d.sheets.find((x) => x.id === entry.sheet)?.nodes[entry.node]
        return n ? { type: 'add_attachment', sheet: entry.sheet, node: entry.node, index: n.attachments.length, attachment } : null
      })
      if (done) toast(t('record.saved'))
      else warn(t('record.topicGone'))
    } catch (error) {
      report(error)
    }
  }

  /** Files dropped or pasted without a target topic get a new floating topic. */
  const attachToNewTopic = async (files: File[], world: Vec, title?: string) => {
    if (!sheet || !files.length) return
    const id = newId()
    const text = title ?? (files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '') : `${files.length} ${t('media.files')}`)
    const command: Command = { type: 'add_node', sheet: sheet.id, node: id, parent: null, index: sheet.roots.length, text, position: world }
    if (await exec(command)) {
      setSelection({ nodes: [id], edges: [], frames: [] })
      await attachFiles(sheet.id, id, files)
    }
  }

  /** Where the pointer is over the canvas; pasted pictures go there. */
  const pointerAt = useRef<{ world: Vec; client: Vec } | null>(null)
  /**
   * Puts pasted files where the pointer is: onto the topic under it, or as a
   * new topic of their own on empty canvas. Without the pointer on the canvas
   * they go to the selected topic or the middle of the view.
   */
  const placeFiles = (files: File[]) => {
    if (!sheet || !files.length) return
    // Pictures from the clipboard have no name of their own.
    const unnamed = files.every((f) => !f.name || f.name === 'image.png' || f.name.startsWith(`${t('media.pasted')} `))
    const named = files.map((f, i) => (f.name && f.name !== 'image.png' ? f : new File([f], `${t('media.pasted')} ${new Date().toLocaleString().replace(/[/:]/g, '-')}${i ? `-${i}` : ''}.${f.type.split('/')[1] ?? 'bin'}`, { type: f.type })))
    const title = unnamed && files.every((f) => f.type.startsWith('image/')) ? t('media.picture') : undefined
    const at = pointerAt.current
    if (at && view === 'map') {
      const under = document.elementsFromPoint(at.client.x, at.client.y)
      const node = under.map((el) => el.closest('[data-node]')?.getAttribute('data-node')).find(Boolean)
      if (node) return void attachFiles(sheet.id, node, named)
      return void attachToNewTopic(named, at.world, title)
    }
    if (focused) attachFiles(sheet.id, focused, named)
    else attachToNewTopic(named, { x: viewport.cx, y: viewport.cy }, title)
  }

  const saveAsset = async (a: Attachment) => {
    if (isTauri) {
      const { save } = await import('@tauri-apps/plugin-dialog')
      const path = await save({ defaultPath: a.file_name })
      if (path) api.saveAsset(a.asset, path).catch(report)
    } else {
      const link = document.createElement('a')
      link.href = assetUrl(a.asset)
      link.download = a.file_name
      link.click()
    }
  }

  /** Opens the AI chat with a question: sent at once, or (null) left for the user to type. */
  const askAi = (question: string | null, target?: AiTarget) => {
    setPanelOpen(true)
    setSideTab('ai')
    setAiRequest({ id: Date.now(), question: question ?? '', send: question !== null, target })
  }

  /** Files to add to a question in the chat. */
  const pickAiFiles = async (): Promise<string[]> => {
    if (isTauri) {
      const { open } = await import('@tauri-apps/plugin-dialog')
      const picked = await open({ multiple: true, title: t('ai.attach') })
      return Array.isArray(picked) ? picked : picked ? [picked] : []
    }
    const path = window.prompt(t('ai.attach.prompt'))
    return path ? [path] : []
  }

  /** What the chat would send along right now, for the line above its input. */
  const aiSummary: { kind: Gathered['kind']; title: string; count: number; unreadable?: boolean } = (() => {
    if (notesOpen) return notesShown ? { kind: notesShown.kind, title: notesShown.name, count: 0, unreadable: notesShown.kind === 'file' && notesShown.fileKind !== 'text' } : { kind: 'none', title: '', count: 0 }
    if (!sheet || !doc) return { kind: 'none', title: '', count: 0 }
    if (view === 'calendar') return { kind: 'map', title: t('calendar.title'), count: collectTasks(doc.document).length + noteTasks.length }
    const c = mapContext(sheet, selection.nodes, doc.document.people)
    return { kind: 'map', title: c.title, count: c.count }
  })()

  const gatherAi = async (target?: AiTarget): Promise<Gathered> => {
    const fileText = async (name: string, kind: string | undefined) => fileContext(name, kind ?? 'file', kind === 'text' ? await (await fetch(vaultFileUrl(name))).text() : null)
    if (target) {
      if (target.kind === 'note') return noteContext(target.name, (await vaultApi.read(target.name)).content)
      return fileText(target.name, vault.files?.find((f) => f.name === target.name)?.kind)
    }
    if (notesOpen) {
      if (!notesShown) return NO_CONTEXT
      if (notesShown.kind === 'file') return fileText(notesShown.name, notesShown.fileKind)
      return noteContext(notesShown.name, notesHandle.current?.content() ?? (await vaultApi.read(notesShown.name)).content)
    }
    if (view === 'calendar' && sheet && doc) return tasksContext([...collectTasks(doc.document), ...noteItems(noteTasks, Object.values(doc.document.people))], sheet.id, t('calendar.title'))
    return sheet && doc ? mapContext(sheet, selection.nodes, doc.document.people) : NO_CONTEXT
  }

  /** Carries out one change an assistant proposed; resolves to what went wrong, or null. */
  const applyAi = async (action: AiAction, context: Gathered): Promise<string | null> => {
    try {
      if (action.type === 'write_note') {
        if (!vault.path) return t('ai.err.noNotes')
        const open = notesOpen && notesShown?.kind === 'note' ? notesShown.name : context.kind === 'note' ? context.title : null
        if (action.mode === 'create') {
          const name = action.name!
          if (vault.notes.some((n) => n.name.toLowerCase() === name.toLowerCase())) return t('ai.err.exists')
          await vaultApi.create(name, action.content)
          refreshVault()
          return null
        }
        const name = action.name ?? open
        if (!name) return t('ai.err.noNote')
        const editing = notesOpen && notesShown?.kind === 'note' && notesShown.name.toLowerCase() === name.toLowerCase() ? notesHandle.current : null
        const before = editing?.content() ?? (await vaultApi.read(name)).content
        const text = action.mode === 'replace' ? action.content : `${before.replace(/\s+$/, '')}${before.trim() ? '\n\n' : ''}${action.content}\n`
        if (editing) await editing.write(text)
        else await vaultApi.write(name, text)
        refreshVault()
        return null
      }
      if (!sheet) return t('ai.err.noTopic')
      const resolve = (ref: string): string | null => {
        const id = ref === 'root' ? sheet.roots[0] : ref === 'selection' ? (context.focus ?? focused ?? sheet.roots[0]) : context.refs.get(ref.replace(/^\[|\]$/g, ''))
        return id && sheet.nodes[id] ? id : null
      }
      if (action.type === 'add_topics') {
        if (sheet.kind !== 'mindmap') return t('ai.err.diagram')
        const parent = resolve(action.parent)
        if (!parent) return action.parent === 'selection' ? t('ai.err.noSelection') : t('ai.err.noTopic')
        // The selection stays what the chat is about, so a follow-up question means the same branch.
        const before = selection
        const added = await pasteTopics(topicsToClip(action.topics, newId), false, parent)
        if (added) setSelection(before)
        return added ? null : t('ai.err.noTopic')
      }
      if (action.type === 'set_task') {
        const { status, ...rest } = action.patch
        const inNote = context.noteRefs?.get(action.task)
        if (inNote) {
          const fields = { ...inNote.fields, ...rest }
          await vaultApi.setTask(inNote, status ? noteWithStatus(fields, status, today()) : fields)
          void loadNoteTasks()
          return null
        }
        const id = resolve(action.task)
        if (!id) return t('ai.err.noTopic')
        const task = { ...(sheet.nodes[id].task ?? blankTask()), ...rest }
        return (await exec({ type: 'set_task', sheet: sheet.id, node: id, task: status ? withStatus(task, status, today()) : task })) ? null : t('ai.err.noTopic')
      }
      const node = resolve(action.topic)
      if (!node) return t('ai.err.noTopic')
      if (action.type === 'set_text') return (await exec({ type: 'set_node_text', sheet: sheet.id, node, text: action.text })) ? null : t('ai.err.noTopic')
      const old = sheet.nodes[node].note
      const note = action.mode === 'replace' || !old.trim() ? action.note : `${old.replace(/\s+$/, '')}\n\n${action.note}`
      return (await exec({ type: 'set_note', sheet: sheet.id, node, note })) ? null : t('ai.err.noTopic')
    } catch (e) {
      return e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e)
    }
  }

  const nodeMenu = (node: string): MenuItem[] => {
    const n = sheet?.nodes[node]
    const diagram = !!sheet && sheet.kind !== 'mindmap'
    const record_ = (kind: RecordKind, label: MessageKey): MenuItem => ({ label: t(label), disabled: !!recording, run: () => record(kind, node) })
    const line: MenuItem = { label: '', separator: true, run: () => {} }
    // The basics first; attachments and details next; rarely used groups open in place.
    const items: MenuItem[] = [
      { label: diagram ? t('menu.nextElement') : t('toolbar.addChild').replace(/ \(.*\)$/, ''), icon: 'child', shortcut: 'Tab', run: () => addChild(node) },
      { label: t('toolbar.addSibling').replace(/ \(.*\)$/, ''), icon: 'sibling', shortcut: '↵', topicOnly: true, run: () => addSibling(node) },
      { label: t('menu.edit'), shortcut: 'F2', run: () => startEdit(node) },
      askItems((question) => {
        // The question is about this branch.
        if (!selection.nodes.includes(node)) setSelection({ nodes: [node], edges: [], frames: [] })
        askAi(question)
      }, !diagram),
      line,
      { label: n?.note ? t('menu.editNote') : t('menu.addNote'), icon: 'note', run: () => openDetails(node, 'note') },
      { label: t('menu.newMarkdown'), icon: 'note', run: () => void addMarkdownNote(node) },
      {
        label: t('handnote.menu'),
        icon: 'note' as const,
        run: () => {},
        children: [
          { label: t('handnote.atTopic'), run: () => openDetails(node, 'handnote') },
          { label: t('handnote.asSheet'), run: () => void addHandNoteSheet(node) },
          { label: t('handnote.asFile'), run: () => void addMarkdownNote(node, true) },
        ],
      },
      ...(sheet?.kind === 'mindmap' && n?.children.length
        ? [
            {
              label: t('convert.menu'),
              icon: 'shapes' as const,
              run: () => {},
              children: [
                { label: t('convert.toBpmn'), run: () => void convertBranch(node, 'bpmn') },
                { label: t('convert.toArchimate'), run: () => void convertBranch(node, 'archimate') },
              ],
            },
          ]
        : []),
      ...(n?.page
        ? [
            {
              label: t('page.lines'),
              run: () => {},
              children: (['ruled', 'squared', 'dotted', 'blank'] as const).map((lines) => ({ label: `${n.page?.lines === lines ? '✓ ' : ''}${t(`page.lines.${lines}`)}`, run: () => setPageLines(node, lines) })),
            },
            { label: t('zoomWriter.long'), run: () => {
              setDrawing(true)
              setZoomWrite({ node, box: firstBox(n, Math.min(900, viewport.width - 32)) })
            } },
          ]
        : []),
      ...(n?.kind?.startsWith('etvx.') ? [{ label: t('etvx.next'), run: () => void insertEtvxStep(undefined, node) }] : []),
      { label: t('menu.attach'), icon: 'paperclip', run: () => openDetails(node, 'attach') },
      ...(n?.size && !n.kind ? [{ label: t('menu.autoSize'), run: () => void exec({ type: 'set_node_size', sheet: sheet!.id, node, size: null }) }] : []),
      { label: t('menu.addLink'), icon: 'link', run: () => openDetails(node, 'links') },
      { label: t('menu.copyLink'), run: () => sheet && n && copyLink(markdownLink(n.text.split('\n')[0], topicUrl(sheet.id, node))) },
      { label: t('menu.tags'), icon: 'tag', run: () => openDetails(node, 'tags') },
      {
        label: n?.table ? t('table.edit') : t('table.add'),
        icon: 'table',
        run: () => {
          if (sheet && n && !n.table) exec({ type: 'set_table', sheet: sheet.id, node, table: newTable() })
          openDetails(node, 'table')
        },
      },
      { label: t('menu.owners'), icon: 'owner', run: () => openDetails(node, 'owners') },
      { label: n?.task ? t('menu.editTask') : t('menu.makeTask'), icon: 'check', topicOnly: true, run: () => {
        if (sheet && n && !n.task) markTasks(selection.nodes.includes(node) ? selection.nodes : [node])
        openDetails(node, 'task')
      } },
      ...(sheet?.kind === 'mindmap' && n
        ? [
            {
              label: t('kanban.column'),
              run: () => {},
              children: [
                ...(['open', 'in_progress', 'blocked', 'done', 'cancelled'] as const).map((status) => ({
                  label: `${n.column_status === status ? '✓ ' : ''}${t(`status.${status}`)}`,
                  run: () => void exec({ type: 'set_column_status', sheet: sheet.id, node, status }),
                })),
                { label: `${n.column_status ? '' : '✓ '}${t('kanban.noColumn')}`, run: () => void exec({ type: 'set_column_status', sheet: sheet.id, node, status: null }) },
              ],
            },
          ]
        : []),
      {
        label: n?.study ? t('learn.unmark') : t('learn.mark'),
        topicOnly: true,
        run: () => sheet && (exec({ type: 'set_study', sheet: sheet.id, node, study: !n?.study }), setPanelOpen(true), setSideTab('learn')),
      },
      { label: t('menu.record'), disabled: !!recording, run: () => {}, children: [record_('audio', 'record.menuAudio'), record_('video', 'record.menuVideo'), record_('screen', 'record.menuScreen')] },
      line,
      { label: t('clip.cut'), shortcut: '⌘X', run: () => copyTopics(true) },
      { label: t('clip.copy'), shortcut: '⌘C', run: () => copyTopics() },
      { label: t('clip.paste'), shortcut: '⌘V', run: pasteFromMenu },
      { label: t('clip.duplicate'), shortcut: '⌘D', run: duplicateTopics },
      line,
      { label: t('menu.frame'), icon: 'frame', shortcut: '⌘G', run: addFrame },
      ...(sheet && sheet.layout !== 'free' && n?.pinned
        ? [{ label: t('menu.unpin'), run: () => exec({ type: 'set_pinned', sheet: sheet.id, node, pinned: false }) }]
        : []),
      ...(canArrange
        ? [{ label: t('menu.arrange'), run: () => {}, children: ALIGN_MODES.filter((m) => selection.nodes.length >= 3 || !m.startsWith('distribute')).map((m) => ({ label: t(`arrange.${m}`), run: () => arrangeSelection(m) })) }]
        : []),
      { label: t('menu.format'), icon: 'brush', run: () => (setPanelOpen(true), setSideTab('format')) },
      line,
      { label: t('menu.delete'), icon: 'trash', shortcut: '⌫', run: removeSelected },
    ]
    // Diagram elements are neither tasks to do nor learning material.
    return diagram ? items.filter((i) => !i.topicOnly) : items
  }

  /** What can be done with a frame: take it away and keep what is in it, rename it, or delete it with its content. */
  const frameMenu = (frame: string): MenuItem[] => {
    const f = sheet?.frames[frame]
    if (!sheet || !f) return []
    const members = f.members.filter((id) => sheet.nodes[id])
    return [
      { label: t('frame.removeKeep'), run: () => void exec({ type: 'remove_frame', sheet: sheet.id, frame }).then((d) => d && setSelection(EMPTY_SELECTION)) },
      { label: t('frame.rename'), run: () => setEditingFrame(frame) },
      {
        label: t('frame.removeAll').replace('{n}', String(members.length)),
        run: () => {
          const content = deleteSelection(sheet, members, [])
          const commands: Command[] = [{ type: 'remove_frame', sheet: sheet.id, frame }, ...(content?.type === 'batch' ? content.commands : [])]
          void exec({ type: 'batch', commands }).then((d) => {
            if (!d) return
            setSelection(EMPTY_SELECTION)
            toast(t('frame.removedAll'), undefined, { action: t('toast.undo'), run: () => apply(api.undo) })
          })
        },
      },
    ]
  }
  const canvasMenu = (world: Vec): MenuItem[] => [
    { label: sheet && sheet.kind !== 'mindmap' ? t('menu.newElementHere') : t('menu.newTopicHere'), run: () => createAt(world) },
    { label: t('clip.paste'), shortcut: '⌘V', run: pasteFromMenu },
    { label: t('table.insertHere'), run: () => insertTable(world) },
    { label: t('page.insertLong'), run: () => void insertPage('ruled', world) },
    { label: t('etvx.here'), run: () => void insertEtvxStep(world) },
    ...(sheet?.kind === 'mindmap' ? [{ label: t('menu.elements'), run: () => elementsOpenOn !== sheet.id && toggleElements() }] : []),
    { label: t('menu.attachHere'), run: () => {
      const input = document.createElement('input')
      input.type = 'file'
      input.multiple = true
      input.onchange = () => input.files && attachToNewTopic([...input.files], world)
      input.click()
    } },
    { label: '', separator: true, run: () => {} },
    { label: t('toolbar.fit').replace(/ \(.*\)$/, ''), shortcut: '⇧1', run: fit },
    { label: t('menu.sheetFormat'), run: () => (setSelection(EMPTY_SELECTION), setPanelOpen(true), setSideTab('format')) },
  ]

  const createAt = (world: Vec) => {
    if (!sheet) return
    if (sheet.kind !== 'mindmap') {
      const info = catalog?.notation.elements.find((e) => e.kind === (sheet.kind === 'bpmn' ? 'bpmn.task' : 'archimate.ApplicationComponent'))
      if (info) placeElement(info, world)
      return
    }
    const central = sheet.roots.length === 0
    addTopic(null, sheet.roots.length, world, central ? t('node.centralTopic') : t('node.floatingTopic'))
  }

  // Pasting files or images attaches them to the selected topic (or a new one).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement
      if (target.closest?.('input, textarea, [contenteditable]')) return
      // Some systems hand pictures over only as items, not as files.
      let files = [...(e.clipboardData?.files ?? [])]
      if (!files.length) files = [...(e.clipboardData?.items ?? [])].filter((i) => i.kind === 'file').map((i) => i.getAsFile()).filter((f): f is File => !!f)
      if (!sheet) return
      if (!files.length) {
        // Topics copied here, or text from elsewhere (one topic per line).
        if (view !== 'map' || target.closest?.('button, select, [role=dialog], [role=alertdialog], .notes')) return
        const text = e.clipboardData?.getData('text/plain') ?? ''
        if (clip && (!text || text === clip.text)) {
          e.preventDefault()
          pasteTopics()
        } else if (text.trim()) {
          e.preventDefault()
          pasteText(text)
        }
        return
      }
      e.preventDefault()
      placeFiles(files)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  })

  // ----- keyboard -----

  const focusMap = () => stageRef.current?.querySelector<HTMLElement>('.canvas, .outline textarea')?.focus()

  /** F6 moves the focus between toolbar, map, sidebar and sheet bar. */
  const cycleRegion = (step: number) => {
    const regions = ['.toolbar', '.stage', '.sidebar, .side-rail', '.sheetbar'].map((sel) => document.querySelector<HTMLElement>(sel)).filter((el): el is HTMLElement => !!el && el.offsetParent !== null)
    const active = document.activeElement as HTMLElement | null
    const at = regions.findIndex((r) => active && active !== document.body && r.contains(active))
    const current = at < 0 ? regions.findIndex((r) => r.classList.contains('stage')) : at
    const next = regions[(current + step + regions.length) % regions.length]
    if (!next) return
    if (next.classList.contains('stage')) return focusMap()
    next.querySelector<HTMLElement>('button:not([disabled]), input, select, textarea, [tabindex="0"]')?.focus()
  }

  const showSheet = (id: string) => {
    if (!sheet || id === sheet.id) return
    restoreView.current = true
    setFitPending(true)
    setSheetId(id)
    setSelection(EMPTY_SELECTION)
  }

  const stepSheet = (step: number) => {
    if (!doc || !sheet) return
    const all = doc.document.sheets
    const at = all.findIndex((x) => x.id === sheet.id)
    showSheet(all[(at + step + all.length) % all.length].id)
  }

  // The menus below "New" and "Open" close on a press anywhere else and on Escape. Not on
  // blur: in WebKit (the app's engine) a click does not focus a button, so a blur
  // handler closed the menu before the click on one of its entries arrived.
  const toolbarMenu = newMenu || openMenu
  useEffect(() => {
    if (!toolbarMenu) return
    const close = () => {
      setNewMenu(false)
      setOpenMenu(false)
    }
    const onDown = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest?.('.new-group')) close()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [toolbarMenu])

  // A click with the mouse does not leave the focus on the button (as in Safari and
  // the app's own web view), so the keys of the map keep working after a click.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const active = document.activeElement as HTMLElement | null
      if (e.detail > 0 && active?.matches('button, [role=tab]') && !active.closest('[role=dialog], [role=alertdialog], [role=menu]')) active.blur()
    }
    window.addEventListener('click', onClick)
    return () => window.removeEventListener('click', onClick)
  }, [])

  useEffect(() => {
    const onKeyDown = async (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.closest('.outline') && isMod(e) && ['z', 'y'].includes(e.key.toLowerCase())) {
        // In the outline, undo means the document, not the text field.
        e.preventDefault()
        target.blur()
        apply(e.key.toLowerCase() === 'y' || e.shiftKey ? api.redo : api.undo)
        return
      }
      if (present !== null) {
        // Presenting: only stepping and leaving.
        if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) presentStep(1)
        else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) presentStep(-1)
        else if (e.key === 'Home') setPresent(0)
        else if (e.key === 'End') setPresent(Math.max(presentSteps.length - 1, 0))
        else if (e.key === 'Escape') stopPresenting()
        else return
        e.preventDefault()
        return
      }
      if (isMod(e) && e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (sheet?.kind === 'mindmap') setQuickOpen(true)
        return
      }
      if (isMod(e) && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault()
        return startPresenting()
      }
      if (isMod(e) && e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault()
        return setMinimap(!minimap)
      }
      if (isMod(e) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((o) => !o)
        return
      }
      if (isMod(e) && e.key === '\\') {
        e.preventDefault()
        setPanelOpen((o) => !o)
        return
      }
      if (isMod(e) && e.key.toLowerCase() === 'f' && !e.shiftKey) {
        e.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
        return
      }
      if (isMod(e) && e.shiftKey && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        setView((v) => (v === 'map' ? 'outline' : 'map'))
        return
      }
      if (e.key === 'F6') {
        e.preventDefault()
        return cycleRegion(e.shiftKey ? -1 : 1)
      }
      if (isMod(e) && e.shiftKey && (e.code === 'BracketRight' || e.code === 'BracketLeft')) {
        e.preventDefault()
        return stepSheet(e.code === 'BracketRight' ? 1 : -1)
      }
      // Time machine: arrows move through time, Space plays, Escape closes; nothing else edits.
      if (time && !target.closest('input, textarea, select, [role=dialog]')) {
        if (e.key === 'Escape') return e.preventDefault(), closeTime()
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') return e.preventDefault(), moveTime(time.index + (e.key === 'ArrowRight' ? 1 : -1))
        if (e.key === ' ') return e.preventDefault(), setTime((x) => x && { ...x, playing: !x.playing })
        if (!isMod(e) || ['z', 'y', 'x', 'v', 'd', 'Backspace'].includes(e.key.toLowerCase())) return e.preventDefault()
      }
      // ⌃Tab and ⌃⇧Tab move through the tabs (sheets and open notes), as in browsers.
      if (e.ctrlKey && !e.metaKey && !e.altKey && e.key === 'Tab') {
        e.preventDefault()
        return stepTabs(e.shiftKey ? -1 : 1)
      }
      if (e.ctrlKey && (e.key === 'PageDown' || e.key === 'PageUp')) {
        e.preventDefault()
        return stepSheet(e.key === 'PageDown' ? 1 : -1)
      }
      if (drawing && e.key === 'Escape' && !target.closest('[role=dialog], [role=alertdialog], [role=menu]')) {
        e.preventDefault()
        // The first Escape drops the selection of strokes, the next ends drawing.
        if (selectedStrokeIds.length) return setSelectedStrokes([])
        return setDrawing(false)
      }
      if (drawing && selectedStrokeIds.length && (e.key === 'Delete' || e.key === 'Backspace') && !target.closest('input, textarea, select, [contenteditable], [role=dialog], [role=alertdialog]')) {
        e.preventDefault()
        return eraseStrokes(selectedStrokeIds)
      }
      // A slider has no undo of its own: ⌘Z there takes back the change in the document.
      const sliderUndo = target instanceof HTMLInputElement && target.type === 'range' && isMod(e) && ['z', 'y'].includes(e.key.toLowerCase())
      if (!sliderUndo && target.closest('input, textarea, select, [contenteditable], [role=dialog], [role=alertdialog]')) return
      if (view !== 'map') return
      // The keys of the map (Tab, Enter, typing, arrows, Delete) act only while the map
      // has the focus. On a button, Tab moves on and Enter presses it; Escape returns to the map.
      const onMap = target === document.body || !!target.closest('.canvas')
      if (!onMap && !isMod(e)) {
        if (e.key === 'Escape' && !target.closest('[role=menu]')) focusMap()
        return
      }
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
        if (!e.altKey && !e.shiftKey && (k === 'c' || k === 'x') && selection.nodes.length) return handled(), copyTopics(k === 'x')
        if (!e.altKey && !e.shiftKey && k === 'd') return handled(), duplicateTopics()
        if (e.altKey && (k === 'c' || e.code === 'KeyC')) return handled(), copyFormatNow()
        if (e.altKey && (k === 'v' || e.code === 'KeyV')) return handled(), pasteFormatNow()
        if (k === 'b') return handled(), toggleTopicStyle('bold')
        if (k === 'i') return handled(), toggleTopicStyle('italic')
        if (k === 'u') return handled(), toggleTopicStyle('underline')
        if (k === 's') return handled(), saveDocument(e.shiftKey)
        if (k === 'e') return handled(), setExportOpen(true)
        if (k === 'n' && e.shiftKey) return handled(), void openNotes()
        if (k === 'o') return handled(), openDocument()
        if (k === 'n') return handled(), setNewMenu(true)
        if (k === 'l') return handled(), connect()
        if (k === 'g') return handled(), addFrame()
        if (k === 'a') {
          handled()
          return setSelection({ nodes: scene.order.filter((n) => !n.hidden).map((n) => n.id), edges: [], frames: [] })
        }
        if (k === '=' || k === '+') return handled(), zoomBy(ZOOM_STEP)
        if (k === '-') return handled(), zoomBy(1 / ZOOM_STEP)
        if (k === '0') return handled(), setViewport((vp) => ({ ...vp, zoom: 1 }))
        return
      }

      if (e.shiftKey && (e.code === 'Digit1' || e.key === '!')) return e.preventDefault(), fit()
      // "?" opens the help, unless a topic is selected (then it is typed into it).
      if (e.key === '?' && !focused) return e.preventDefault(), setHelpOpen(true)
      // Context menu from the keyboard, at the focused topic.
      if ((e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) && focused) {
        e.preventDefault()
        const n = scene.nodes.get(focused)
        if (n) {
          const p = toScreen(viewport, { x: n.node.position.x + n.w / 2, y: n.node.position.y })
          const r = stageRef.current?.getBoundingClientRect()
          setMenu({ x: (r?.left ?? 0) + p.x, y: (r?.top ?? 0) + p.y, items: nodeMenu(focused) })
        }
        return
      }

      switch (e.key) {
        case 'Tab':
          // Without a selection Tab leaves the map like any other control.
          if (!focused || e.shiftKey) return
          e.preventDefault()
          return addChild()
        case 'Enter':
          if (!focused) return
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
            setSelection({ nodes: [next], edges: [], frames: [] })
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

  const knowledge: KnowledgeCtx = {
    doc: doc.document,
    sheet,
    exec,
    update,
    goTo,
    openUrl,
    linkNote: linkTopicToNote,
    hasVault: !!vault.path,
    notes: vault.path ? vault.notes.map((n) => n.name) : undefined,
    noteHeadings: async (name: string) => headingsOf((await vaultApi.read(name)).content).map((h) => h.text), projectMaps: project?.maps.filter((m) => !doc.path || !doc.path.replace(/\\/g, '/').endsWith(`/${m}`)), showPeople: () => (setPanelOpen(true), setSideTab('people')) }

  const plain = (key: MessageKey) => t(key).replace(/ \(.*\)$/, '').replace(/ …$/, '')
  const actions: Action[] = [
    { id: 'new', label: plain('toolbar.new'), shortcut: '⌘N', run: () => setNewMenu(true) },
    ...catalog?.document_templates.map((d) => ({ id: `new-${d.id}`, label: `${t('newDoc.title')}: ${locale === 'de' ? d.name_de : d.name_en}`, run: () => newDocument(d.id) })) ?? [],
    { id: 'open', label: plain('toolbar.open'), shortcut: '⌘O', run: openDocument },
    ...recent.map((path, i) => ({ id: `recent-${i}`, label: `${t('recent.open')}: ${fileLabel(path)}`, keywords: `zuletzt recent ${path}`, run: () => openRecent(path) })),
    { id: 'save', label: plain('toolbar.save'), shortcut: '⌘S', run: () => saveDocument() },
    { id: 'draw', label: t('menu.draw'), keywords: 'zeichnen malen stift pen draw paint sketch skizze markieren highlight freihand', run: () => (drawing ? setDrawing(false) : startDrawing()) },
    { id: 'layers', label: t('menu.layers'), keywords: 'ebenen layer ausblenden einblenden transparenz deckkraft sperren hide show opacity lock', run: () => { setView('map'); setLayersOpen((open) => !open) } },
    ...([...TOOLS, 'select', 'eraser'] as DrawTool[]).map((tool) => ({
      id: `draw-${tool}`,
      label: `${t('menu.draw')}: ${t(`draw.tool.${tool}`)}`,
      keywords: 'zeichnen malen stift draw paint bleistift buntstift füller fineliner pinsel marker copic airbrush radierer pencil crayon pen brush eraser',
      run: () => startDrawing(tool),
    })),
    { id: 'elements', label: t('menu.elements'), keywords: 'bpmn archimate element form symbol palette shapes notation einfügen', disabled: sheet.kind !== 'mindmap', run: () => elementsOpenOn !== sheet.id && toggleElements() },
    { id: 'table', label: t('table.insert'), keywords: 'tabelle table zeilen spalten raster grid', run: () => insertTable() },
    { id: 'quick', label: t('quick.title'), shortcut: '⇧⌘K', keywords: 'schnellerfassung erfassen liste einfügen brainstorming quick capture', disabled: sheet.kind !== 'mindmap', run: () => setQuickOpen(true) },
    { id: 'time', label: t('time.open'), keywords: 'zeitmaschine verlauf historie version vergleichen wiederherstellen time machine history compare restore', run: () => void openTime() },
    { id: 'present', label: t('present.start'), shortcut: '⇧⌘P', keywords: 'präsentation präsentieren vorführen zeigen presentation slideshow', run: startPresenting },
    { id: 'minimap', label: minimap ? t('minimap.hide') : t('minimap.show'), shortcut: '⇧⌘M', keywords: 'übersicht übersichtskarte minimap overview karte', run: () => setMinimap(!minimap) },
    ...(['system', 'light', 'dark'] as const).map((a) => ({
      id: `appearance-${a}`,
      label: `${t('appearance.label')}: ${t(`appearance.${a}`)}${appearance === a ? ' ✓' : ''}`,
      keywords: 'erscheinungsbild dunkel hell dark light theme modus darstellung',
      run: () => (setAppearance(a), setAppearanceState(a)),
    })),
    ...([null, 'de', 'en'] as const).map((l) => ({
      id: `language-${l ?? 'system'}`,
      label: `${t('language.label')}: ${l === null ? t('language.system') : l === 'de' ? 'Deutsch' : 'English'}${language === l ? ' ✓' : ''}`,
      keywords: 'sprache language deutsch englisch german english',
      run: () => {
        if (l) localStorage.setItem(LANGUAGE_KEY, l)
        else localStorage.removeItem(LANGUAGE_KEY)
        setLanguageState(l)
        // Texts are read once at start, so the interface is loaded again. The document
        // lives in the core and is picked up as it is (see the start-up effect).
        sessionStorage.setItem(RESUME_KEY, '1')
        window.location.reload()
      },
    })),
    { id: 'project', label: t('project.title'), keywords: 'projekt projektordner projektdatei ordner project folder workspace', run: showProject },
    { id: 'project-open', label: t('project.openFolder'), keywords: 'projekt ordner öffnen project folder', run: openProjectFolder },
    { id: 'project-unpack', label: t('project.openPacked'), keywords: 'projektdatei entpacken öffnen mindproject', run: () => unpackProject() },
    { id: 'project-pack', label: t('project.pack'), keywords: 'projektdatei packen weitergeben archiv mindproject', disabled: !project, run: packProject },
    { id: 'help', label: t('help.open'), shortcut: '?', keywords: 'hilfe tasten tastenkürzel kürzel shortcuts keyboard help erste schritte', run: () => setHelpOpen(true) },
    { id: 'mcp', label: t('mcp.title'), keywords: 'mcp ki ai assistent claude opencode verbinden connect', run: () => setMcpOpen(true) },
    {
      id: 'animations',
      label: animations ? t('animations.turnOff') : t('animations.turnOn'),
      keywords: 'animation bewegung motion',
      run: () => {
        localStorage.setItem('animations', animations ? 'off' : 'on')
        setAnimationsState(!animations)
      },
    },
    { id: 'autosave', label: autosaveFile ? t('autosave.turnOff') : t('autosave.turnOn'), keywords: 'autosave speichern automatisch', run: () => setAutosaveFile(!autosaveFile) },
    ...ALIGN_MODES.map((m) => ({ id: `arrange-${m}`, label: t(`arrange.${m}`), keywords: 'ausrichten verteilen align distribute', disabled: !canArrange || (m.startsWith('distribute') && selection.nodes.length < 3), run: () => arrangeSelection(m) })),
    { id: 'tab-next', label: t('tabs.next'), shortcut: '⌃⇥', keywords: 'reiter tab nächster blatt notiz next', run: () => stepTabs(1) },
    { id: 'tab-prev', label: t('tabs.prev'), shortcut: '⌃⇧⇥', keywords: 'reiter tab vorheriger blatt notiz previous', run: () => stepTabs(-1) },
    { id: 'tab-close', label: t('tabs.closeCurrent'), disabled: !(notesOpen && currentNote), keywords: 'reiter tab schließen notiz close', run: () => currentNote && closeTab({ kind: 'note', id: currentNote, name: currentNote }) },
    { id: 'handnote-topic', label: t('handnote.atTopicLong'), disabled: !focused, keywords: 'handschrift handwriting notiz note stift pen schreiben', run: () => focused && openDetails(focused, 'handnote') },
    { id: 'handnote-sheet', label: t('handnote.asSheetLong'), disabled: !focused, keywords: 'handschrift handwriting notiz note blatt sheet seiten pages stift pen', run: () => focused && void addHandNoteSheet(focused) },
    { id: 'handnote-file', label: t('handnote.asFileLong'), disabled: !focused, keywords: 'handschrift handwriting notiz note datei file obsidian ordner folder stift pen', run: () => focused && void addMarkdownNote(focused, true) },
    { id: 'board-sticky', label: t('board.stickyLong'), keywords: 'haftnotiz sticky zettel post-it klebezettel miro board', run: () => setBoardTool('sticky') },
    { id: 'board-text', label: t('board.textLong'), keywords: 'text textfeld textbox frei free miro board', run: () => setBoardTool('text') },
    { id: 'board-shape', label: t('board.shapeLong'), keywords: 'form shape aufziehen draw rechteck kreis raute miro board', run: () => setBoardTool('shape') },
    { id: 'board-frame', label: t('board.frameLong'), keywords: 'rahmen frame gruppe group aufziehen miro board', run: () => setBoardTool('frame') },
    { id: 'board-connect', label: t('board.connectLong'), keywords: 'verbindung connection linie line pfeil arrow miro board', run: () => setBoardTool('connect') },
    { id: 'page', label: t('page.insertLong'), keywords: 'seite page papier paper heft notebook liniert kariert schreiben write goodnotes', run: () => void insertPage() },
    { id: 'zoom-writer', label: t('zoomWriter.long'), keywords: 'zoom fenster window schreiben write handschrift handwriting stift pen', run: () => void toggleZoomWriter() },
    { id: 'sketch', label: t('sketch.long'), disabled: !sheet.strokes.length, keywords: 'skizze sketch zeichnung drawing form shape erkennen recognise struktur structure kasten box pfeil arrow', run: () => void sketchToStructure() },
    { id: 'convert-bpmn', label: t('convert.toBpmnLong'), disabled: !focused || sheet.kind !== 'mindmap' || !sheet.nodes[focused]?.children.length, keywords: 'bpmn prozess process modell model umwandeln convert ast branch', run: () => focused && void convertBranch(focused, 'bpmn') },
    { id: 'convert-archimate', label: t('convert.toArchimateLong'), disabled: !focused || sheet.kind !== 'mindmap' || !sheet.nodes[focused]?.children.length, keywords: 'archimate architektur architecture modell model umwandeln convert ast branch', run: () => focused && void convertBranch(focused, 'archimate') },
    { id: 'new-markdown', label: t('menu.newMarkdown'), disabled: !focused, keywords: 'markdown notiz note datei file neu new verknüpfen link obsidian', run: () => focused && void addMarkdownNote(focused) },
    { id: 'notes', label: t('notes.open'), shortcut: '⌘⇧N', keywords: 'notizen vault obsidian markdown ordner notes', run: () => openNotes() },
    { id: 'notes-daily', label: t('notes.daily'), keywords: 'tagesnotiz daily journal heute', run: () => openNotes(dailyName(new Date(), t('notes.dailyFolder'))) },
    { id: 'notes-folder', label: t('notes.chooseFolder'), keywords: 'notizordner vault wechseln', run: () => chooseVault() },
    { id: 'notes-link', label: t('notes.linkTopic'), keywords: 'notiz datei verknüpfen', disabled: !focused || !!sheet.nodes[focused]?.note_ref, run: () => focused && linkTopicToNote(focused) },
    {
      id: 'notes-branch',
      label: t('notes.fromBranch'),
      keywords: 'zweig notizen erzeugen',
      disabled: !focused,
      run: async () => {
        if (!focused) return
        if (!vault.path && !(await chooseVault())) return
        await apply(() => api.call<DocState>('vault_from_branch', { sheet: sheet.id, node: focused, folder: '' }))
        refreshVault()
      },
    },
    { id: 'export-bundled', label: t('notes.exportBundled'), keywords: 'eine datei weitergeben export notizen eingebettet', run: exportBundled },
    { id: 'learn', label: t('learn.open'), keywords: 'lernen karten wiederholen abfragen study flashcards', run: () => (setPanelOpen(true), setSideTab('learn')) },
    {
      id: 'learn-mark',
      label: focused && sheet.nodes[focused]?.study ? t('learn.unmark') : t('learn.mark'),
      keywords: 'lernen vormerken lernstoff',
      disabled: !focused,
      run: () => focused && (exec({ type: 'set_study', sheet: sheet.id, node: focused, study: !sheet.nodes[focused].study }), setPanelOpen(true), setSideTab('learn')),
    },
    { id: 'export', label: t('export.title'), shortcut: '⌘E', keywords: 'export pdf png jpg bild markdown drucken print svg', run: () => setExportOpen(true) },
    { id: 'export-pptx', label: t('export.asPptx'), keywords: 'powerpoint pptx präsentation presentation folien slides keynote vortrag export', run: () => setExportOpen('pptx') },
    { id: 'save-as', label: t('palette.saveAs'), shortcut: '⇧⌘S', run: () => saveDocument(true) },
    { id: 'undo', label: plain('toolbar.undo'), shortcut: '⌘Z', disabled: !doc.can_undo, run: () => apply(api.undo) },
    { id: 'redo', label: plain('toolbar.redo'), shortcut: '⇧⌘Z', disabled: !doc.can_redo, run: () => apply(api.redo) },
    { id: 'child', label: plain('toolbar.addChild'), shortcut: 'Tab', disabled: !focused, run: () => addChild() },
    { id: 'sibling', label: plain('toolbar.addSibling'), shortcut: '↵', disabled: !focused, run: () => addSibling() },
    { id: 'copy', label: t('clip.copy'), shortcut: '⌘C', keywords: 'kopieren copy zwischenablage clipboard', disabled: !selection.nodes.length, run: () => copyTopics() },
    { id: 'cut', label: t('clip.cut'), shortcut: '⌘X', keywords: 'ausschneiden cut zwischenablage clipboard', disabled: !selection.nodes.length, run: () => copyTopics(true) },
    { id: 'paste', label: t('clip.paste'), shortcut: '⌘V', keywords: 'einfügen paste zwischenablage clipboard liste text', run: pasteFromMenu },
    { id: 'duplicate', label: t('clip.duplicate'), shortcut: '⌘D', keywords: 'duplizieren verdoppeln duplicate kopie', disabled: !selection.nodes.length, run: duplicateTopics },
    { id: 'note', label: t('menu.addNote'), keywords: 'notiz note', disabled: !focused, run: () => focused && openDetails(focused, 'note') },
    { id: 'rec-audio', label: t('record.menuAudio'), keywords: 'aufnahme ton mikrofon audio record', disabled: !focused || !!recording, run: () => focused && record('audio', focused) },
    { id: 'rec-video', label: t('record.menuVideo'), keywords: 'aufnahme video kamera record camera', disabled: !focused || !!recording, run: () => focused && record('video', focused) },
    { id: 'rec-screen', label: t('record.menuScreen'), keywords: 'aufnahme bildschirm screen record', disabled: !focused || !!recording, run: () => focused && record('screen', focused) },
    ...(recording ? [{ id: 'rec-stop', label: t('record.stop'), run: () => finishRecording(recording) }] : []),
    { id: 'attach', label: t('menu.attach'), keywords: 'datei bild anhang file image', disabled: !focused, run: () => focused && openDetails(focused, 'attach') },
    { id: 'link', label: t('menu.addLink'), disabled: !focused, run: () => focused && openDetails(focused, 'links') },
    { id: 'task', label: t('menu.makeTask'), disabled: !focused, run: () => {
      if (!focused) return
      if (sheet && !sheet.nodes[focused]?.task) markTasks(selection.nodes.length ? selection.nodes : [focused])
      openDetails(focused, 'task')
    } },
    { id: 'owners', label: t('menu.owners'), keywords: 'verantwortlich verantwortung zuständig owner responsible person zweig', disabled: !focused, run: () => focused && openDetails(focused, 'owners') },
    { id: 'connect', label: plain('toolbar.connect'), shortcut: '⌘L', disabled: selection.nodes.length !== 2, run: connect },
    { id: 'frame', label: plain('toolbar.frame'), shortcut: '⌘G', disabled: !selection.nodes.length, run: addFrame },
    { id: 'delete', label: plain('toolbar.delete'), shortcut: '⌫', disabled: !selection.nodes.length && !selection.edges.length && !selection.frames.length, run: removeSelected },
    { id: 'search', label: t('search.label'), shortcut: '⌘F', run: () => searchRef.current?.focus() },
    { id: 'outline', label: plain('toolbar.outline'), shortcut: '⇧⌘O', run: () => setView((v) => (v === 'map' ? 'outline' : 'map')) },
    { id: 'calendar', label: t('toolbar.calendar'), keywords: 'kalender aufgaben fällig termin tag woche monat calendar tasks due', run: () => (notesOpen && setNotesOpen(false), setView((v) => (v === 'calendar' ? 'map' : 'calendar'))) },
    { id: 'sidebar', label: plain('toolbar.sidebar'), shortcut: '⌘\\', run: () => setPanelOpen((o) => !o) },
    ...SIDE_TABS.map((tab) => ({ id: `tab-${tab}`, label: `${t('palette.show')}: ${t(`side.${tab}`)}`, run: () => (setPanelOpen(true), setSideTab(tab)) })),
    { id: 'ai-ask', label: `${t('ai.ask')} …`, keywords: 'ki ai chat assistent claude codex ollama opencode fragen ask', run: () => askAi(null) },
    ...AI_PRESETS.map((p) => ({ id: `ai-${p}`, label: `${t('ai.ask')}: ${t(`ai.ask.${p}`)}`, keywords: 'ki ai', run: () => askAi(t(`ai.q.${p}`)) })),
    { id: 'fit', label: plain('toolbar.fit'), shortcut: '⇧1', run: fit },
    { id: 'zoom100', label: plain('toolbar.zoomReset'), shortcut: '⌘0', run: () => setViewport((vp) => ({ ...vp, zoom: 1 })) },
    { id: 'zoom-in', label: plain('toolbar.zoomIn'), shortcut: '⌘+', run: () => zoomBy(ZOOM_STEP) },
    { id: 'zoom-out', label: plain('toolbar.zoomOut'), shortcut: '⌘−', run: () => zoomBy(1 / ZOOM_STEP) },
    { id: 'palette', label: t('palette.all'), shortcut: '⌘K', run: () => setPaletteOpen(true) },
    { id: 'sheet', label: t('sheet.add'), run: () => addSheet() },
    { id: 'sheet-next', label: t('sheet.next'), shortcut: '⇧⌘]', keywords: 'blatt wechseln sheet tab', disabled: doc.document.sheets.length < 2, run: () => stepSheet(1) },
    { id: 'sheet-prev', label: t('sheet.previous'), shortcut: '⇧⌘[', keywords: 'blatt wechseln sheet tab', disabled: doc.document.sheets.length < 2, run: () => stepSheet(-1) },
    ...doc.document.sheets.filter((x) => x.id !== sheet.id).map((x) => ({ id: `sheet-go-${x.id}`, label: `${t('sheet.goTo')}: ${x.name}`, keywords: 'blatt wechseln sheet', run: () => showSheet(x.id) })),
    { id: 'sheet-bpmn', label: t('sheet.addBpmn'), keywords: 'bpmn prozess process diagramm', run: () => addSheet('bpmn') },
    { id: 'etvx-sheet', label: t('etvx.sheetLong'), keywords: 'etvx sipoc sipoc-r prozess process template vorlage schnittstelle interface entry exit gate qualität iso 9001 blatt sheet', run: () => void addTemplateSheet('sipoc_etvx') },
    { id: 'filter-bar', label: t(filterBarShown ? 'filter.hideBar' : 'filter.showBar'), keywords: 'filter filterleiste schlagwort tag person name board kanban chips', disabled: sheet.kind !== 'mindmap', run: () => setFilterBar(!filterBarShown) },
    ...(['open', 'in_progress', 'blocked', 'done', 'cancelled'] as const).map((status) => ({
      id: `kanban-column-${status}`,
      label: `${t('kanban.column')}: ${t(`status.${status}`)}`,
      keywords: 'kanban board spalte column status aufgabe task',
      disabled: sheet.kind !== 'mindmap' || !focused,
      run: () => void (focused && exec({ type: 'set_column_status', sheet: sheet.id, node: focused, status })),
    })),
    {
      id: 'kanban-column-none',
      label: `${t('kanban.column')}: ${t('kanban.noColumn')}`,
      keywords: 'kanban board spalte column status entfernen remove',
      disabled: !focused || !sheet.nodes[focused]?.column_status,
      run: () => void (focused && exec({ type: 'set_column_status', sheet: sheet.id, node: focused, status: null })),
    },
    { id: 'kanban-sheet', label: t('kanban.sheetLong'), keywords: 'kanban board tafel aufgaben tasks spalten columns backlog status template vorlage blatt sheet', run: () => void addTemplateSheet('kanban') },
    { id: 'etvx-step', label: t('etvx.stepLong'), keywords: 'etvx sipoc prozessschritt process step template form entry exit gate einfügen insert', run: () => void insertEtvxStep() },
    { id: 'sheet-archimate', label: t('sheet.addArchimate'), keywords: 'archimate architektur architecture diagramm', run: () => addSheet('archimate') },
    {
      id: 'unpin-all',
      label: t('menu.unpinAll'),
      disabled: !Object.values(sheet.nodes).some((n) => n.pinned),
      run: () =>
        exec({
          type: 'batch',
          commands: Object.values(sheet.nodes)
            .filter((n) => n.pinned)
            .map((n) => ({ type: 'set_pinned', sheet: sheet.id, node: n.id, pinned: false }) as Command),
        }),
    },
    ...(['mindmap', 'radial', 'tree_right', 'tree_down', 'org_chart', 'fishbone', 'timeline', 'free'] as const).map((k) => ({
      id: `layout-${k}`,
      label: `${t('layout.label')}: ${t(`layout.${k}`)}`,
      run: () => exec({ type: 'set_layout', sheet: sheet.id, layout: k }),
    })),
    ...(catalog?.styles.themes ?? []).map((th) => ({
      id: `theme-${th.id}`,
      label: `${t('format.theme')}: ${locale === 'de' ? th.name_de : th.name_en}`,
      run: () => exec({ type: 'set_theme', theme: th.id }),
    })),
  ]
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

  /** A tool button; with a short name below the symbol where the message catalog has one. */
  const short = (label: MessageKey) => translate(locale, `${label}.short` as MessageKey) as string | undefined
  const button = (icon: IconName, label: MessageKey, onClick: () => void, disabled = false, extra = false) => (
    <button className={extra ? 'tool extra' : 'tool'} title={t(label)} aria-label={t(label)} onClick={onClick} disabled={disabled}>
      <Icon name={icon} />
      {short(label) && <span className="tool-label">{short(label)}</span>}
    </button>
  )

  return (
    <div className={`app ${present !== null ? 'presenting' : ''}`}>
      <header className="toolbar">
        <div className="group new-group">
          {button('newDoc', 'toolbar.new', () => setNewMenu((o) => !o))}
          {newMenu && catalog && (
            <div
              className="menu"
              role="menu"
              aria-label={t('newDoc.title')}
              onPointerLeave={() => setNewMenu(false)}
              onKeyDown={(e) => {
                const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=menuitem]')]
                const at = items.indexOf(document.activeElement as HTMLElement)
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault()
                  items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
                } else if (e.key === 'Escape') {
                  e.stopPropagation()
                  setNewMenu(false)
                  focusMap()
                }
              }}
            >
              <div className="menu-title">{t('newDoc.title')}</div>
              {catalog.document_templates.map((d, i) => (
                <button key={d.id} role="menuitem" autoFocus={i === 0} onClick={() => newDocument(d.id)}>
                  {locale === 'de' ? d.name_de : d.name_en}
                </button>
              ))}
            </div>
          )}
          {button('open', 'toolbar.open', () => (recent.length ? setOpenMenu((o) => !o) : openDocument()))}
          {openMenu && (
            <div className="menu open-menu" role="menu" aria-label={t('recent.title')} onPointerLeave={() => setOpenMenu(false)}
              onKeyDown={(e) => {
                const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=menuitem]')]
                const at = items.indexOf(document.activeElement as HTMLElement)
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault()
                  items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
                } else if (e.key === 'Escape') {
                  e.stopPropagation()
                  setOpenMenu(false)
                  focusMap()
                }
              }}
            >
              <button role="menuitem" autoFocus onClick={() => (setOpenMenu(false), openDocument())}>
                {t('toolbar.open').replace(/ \(.*\)$/, '')}
              </button>
              <div className="menu-title">{t('recent.title')}</div>
              {recent.map((path) => (
                <button key={path} role="menuitem" title={path} onClick={() => openRecent(path)}>
                  {fileLabel(path)}
                </button>
              ))}
              <button
                role="menuitem"
                className="muted"
                onClick={() => {
                  setOpenMenu(false)
                  setRecent([])
                  storeRecent([])
                }}
              >
                {t('recent.clear')}
              </button>
            </div>
          )}
          {button('save', 'toolbar.save', () => saveDocument())}
          {button('export', 'toolbar.export', () => setExportOpen(true))}
          <button className={`tool ${notesOpen ? 'on' : ''}`} title={t('toolbar.notes')} aria-label={t('toolbar.notes')} aria-pressed={notesOpen} onClick={() => (notesOpen ? setNotesOpen(false) : openNotes())}>
            <Icon name="note" />
            <span className="tool-label">{short('toolbar.notes')}</span>
          </button>
        </div>
        <div className="group">
          {button('undo', 'toolbar.undo', () => apply(api.undo), !doc.can_undo)}
          {button('redo', 'toolbar.redo', () => apply(api.redo), !doc.can_redo)}
        </div>
        <div className="group">
          {button('child', sheet.kind === 'mindmap' ? 'toolbar.addChild' : 'toolbar.nextElement', () => addChild(), !focused)}
          {button('sibling', 'toolbar.addSibling', () => addSibling(), !focused || sheet.kind !== 'mindmap')}
          {button('connect', 'toolbar.connect', connect, selection.nodes.length !== 2, true)}
          {button('trash', 'toolbar.delete', removeSelected, selection.nodes.length + selection.edges.length === 0)}
        </div>
        <div className="group">
          {button('frame', 'toolbar.frame', addFrame, !selection.nodes.length, true)}
          {button('plus', 'toolbar.quick', () => setQuickOpen(true), sheet.kind !== 'mindmap', true)}
          {button('table', 'toolbar.table', () => insertTable(), false, true)}
          <button className={`tool extra ${drawing ? 'on' : ''}`} title={t('toolbar.draw')} aria-label={t('toolbar.draw')} aria-pressed={drawing} onClick={() => (drawing ? setDrawing(false) : startDrawing())}>
            <Icon name="pencil" />
            <span className="tool-label">{t('toolbar.draw.short')}</span>
          </button>
          {sheet.kind === 'mindmap' && (
            <button className={`tool extra ${elementsOpen ? 'on' : ''}`} title={t('toolbar.elements')} aria-label={t('toolbar.elements')} aria-pressed={elementsOpen} onClick={toggleElements}>
              <Icon name="shapes" />
              <span className="tool-label">{t('toolbar.elements.short')}</span>
            </button>
          )}
          <button
            className={`tool ${view === 'outline' ? 'on' : ''}`}
            title={t('toolbar.outline')}
            aria-label={t('toolbar.outline')}
            aria-pressed={view === 'outline'}
            onClick={() => setView((v) => (v === 'map' ? 'outline' : 'map'))}
          >
            <Icon name={view === 'outline' ? 'map' : 'outline'} />
            <span className="tool-label">{view === 'outline' ? t('toolbar.map.short') : short('toolbar.outline')}</span>
          </button>
          <button
            className={`tool ${view === 'calendar' ? 'on' : ''}`}
            title={t('toolbar.calendar')}
            aria-label={t('toolbar.calendar')}
            aria-pressed={view === 'calendar'}
            onClick={() => {
              if (notesOpen) setNotesOpen(false)
              setView((v) => (v === 'calendar' ? 'map' : 'calendar'))
            }}
          >
            <Icon name="calendar" />
            <span className="tool-label">{short('toolbar.calendar')}</span>
          </button>
        </div>
        {button('target', 'toolbar.present', startPresenting, false, true)}
        {button('clock', 'toolbar.time', () => (time ? closeTime() : void openTime()), false, true)}
        <select
          className="layout-select"
          aria-label={t('layout.label')}
          title={sheet.kind === 'mindmap' ? t('layout.label') : t('notation.layoutHint')}
          disabled={sheet.kind !== 'mindmap'}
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
          title={t('toolbar.sidebar')}
          aria-label={t('toolbar.sidebar')}
          aria-pressed={panelOpen}
          onClick={() => setPanelOpen((o) => !o)}
        >
          <Icon name="sidebar" />
          <span className="tool-label">{short('toolbar.sidebar')}</span>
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
        <span
          className={`save-state ${doc.dirty ? 'dirty' : ''}`}
          role="status"
          title={[doc.dirty && !(doc.path && autosaveFile) ? t('save.unsavedHint') : '', doc.path, savedAt && savedAt.toLocaleTimeString()].filter(Boolean).join(' · ')}
        >
          {!doc.dirty
            ? doc.path
              ? t('save.saved')
              : ''
            : doc.path && autosaveFile
              ? t('save.saving')
              : t('save.unsaved')}
        </span>
        <SearchBar ref={searchRef} doc={doc.document} query={query} onQuery={setQuery} mode={filterMode} onMode={setFilterMode} hits={hits} onGo={(h) => goTo(h.sheet, h.node)} />
      </header>

      {tabs.length > 1 && <TabBar tabs={tabs} active={activeTab} onPick={pickTab} onClose={closeTab} t={t} />}
      <div className="workspace">
      {notesOpen && vault.path && (
        <NotesView
          path={vault.path}
          notes={vault.notes}
          folders={vault.folders}
          files={vault.files}
          onChangeFolder={() => chooseVault()}
          onShown={setNotesShown}
          handle={notesHandle}
          onAskAi={(kind, name, question) => askAi(question, { kind, name })}
          onRenameFolder={async (name, to) => {
            const ok = !!(await apply(() => api.call<DocState>('vault_folder_rename', { name, to })))
            if (ok) {
              setNoteTabs((list) => list.map((n) => inMovedFolder(n, name, to) ?? n))
              setCurrentNote((n) => (n ? (inMovedFolder(n, name, to) ?? n) : n))
            }
            return ok
          }}
          current={currentNote}
          onOpen={(name) => {
            setCurrentNote(name)
            setNoteAnchor(null)
          }}
          anchor={noteAnchor}
          onOpenSection={(name, heading) => {
            setCurrentNote(name)
            setNoteAnchor(heading)
          }}
          onChanged={refreshVault}
          document={doc.document}
          onGoToTopic={(s, n) => (setNotesOpen(false), goTo(s, n))}
          onRename={async (name, to) => {
            const ok = !!(await apply(() => api.call<DocState>('vault_rename', { name, to })))
            if (ok) setNoteTabs((list) => list.map((n) => (n === name ? to : n)))
            return ok
          }}
          onMap={async (name) => {
            const next = await apply(() => api.call<DocState>('vault_map', { name }))
            const made = next?.document.sheets[next.document.sheets.length - 1]
            if (!next || !made) return
            setNotesOpen(false)
            setFitPending(true)
            setSheetId(made.id)
            setSelection(EMPTY_SELECTION)
            await relayout(next, made.id)
          }}
          onOpenUrl={openUrl}
          onError={report}
          onClose={() => setNotesOpen(false)}
        />
      )}
      {notesOpen && !vault.path && (
        <section className="notes-empty" aria-label={t('notes.open')}>
          <h2>{t('notes.emptyTitle')}</h2>
          <p>{t('notes.emptyText')}</p>
          <div className="row">
            <button className="mini primary" autoFocus onClick={() => chooseVault()}>
              {t('notes.chooseFolder')}
            </button>
            <button className="mini" onClick={() => setNotesOpen(false)}>
              {t('notes.backToMap')}
            </button>
          </div>
        </section>
      )}
      <main className="stage" ref={stageRef} style={notesOpen ? { display: 'none' } : undefined}>
        {view === 'outline' ? (
          <Outline ctx={knowledge} selected={focused} onSelect={(id) => setSelection({ nodes: [id], edges: [], frames: [] })} filter={canvasFilter} />
        ) : view === 'calendar' ? (
          <CalendarView
            doc={doc.document}
            exec={exec}
            today={queryToday()}
            selected={focused ? { sheet: sheet.id, node: focused } : null}
            onSelect={(sheetOf, node) => {
              // The details of the task open beside the calendar, which stays.
              if (sheetOf !== sheet.id) setSheetId(sheetOf)
              setSelection({ nodes: [node], edges: [], frames: [] })
              setPanelOpen(true)
              setSideTab('details')
            }}
            onOpen={(sheetOf, node) => {
              setView('map')
              goTo(sheetOf, node)
            }}
            sheet={sheet.id}
            onRefused={warn}
            noteTasks={noteTasks}
            onNoteTask={setNoteTask}
            onNoteSubtask={addNoteSubtask}
            notes={vault.path ? vault.notes.map((n) => n.name) : null}
            onNoteNew={newNoteTask}
            onNoteRemove={removeNoteTask}
            parseTask={vaultApi.parseTask}
            onUndo={() => void apply(api.undo)}
            say={(message, detail, action) => toast(message, detail, action && { action: action.label, run: action.run })}
            onOpenNote={(name) => {
              setView('map')
              void openNotes(name)
            }}
          />
        ) : (
        <>
        <Canvas
          sheet={sheet}
          scene={scene}
          edgeStyles={shown?.resolved[sheet.id]?.edges ?? {}}
          layout={sheet.layout}
          routes={time ? {} : routes}
          viewport={viewport}
          onViewport={setViewport}
          draw={drawing ? (currentPen(drawState) ?? (drawState.tool === 'select' ? 'select' : 'eraser')) : null}
          onDrawRefused={drawRefusal ? () => warn(drawRefusal) : null}
          selectedStrokes={selectedStrokeIds}
          onSelectStrokes={setSelectedStrokes}
          onMoveStrokes={(moves) => void apply(() => api.execute({ type: 'move_strokes', sheet: sheet.id, moves }))}
          onStroke={addStroke}
          onErase={cutStrokes}
          eraser={drawState.eraser}
          pendingStrokes={pendingStrokes}
          pendingInk={pendingInk}
          onInk={addInk}
          onReshapeStrokes={(shapes) => void exec({ type: 'reshape_strokes', sheet: sheet.id, shapes })}
          onStraighten={straighten}
          stabilizer={drawState.stabilizer}
          intoTopics={drawState.intoTopics}
          holdShapes={drawState.holdShapes}
          zoomBox={zoomWrite ? { ...zoomWrite.box, h: (STRIP_HEIGHT * zoomWrite.box.w) / Math.min(900, viewport.width - 32) } : null}
          selection={selection}
          onSelection={setSelection}
          panMode={panMode || boardTool === 'hand'}
          place={!drawing && !time && boardTool !== 'select' && boardTool !== 'hand' ? boardTool : null}
          onPlace={(kind, rect, click) => void placeOnBoard(kind, rect, click)}
          editingId={editingNode?.id ?? null}
          onEditNode={(id) => startEdit(id)}
          onEditEdge={(id) => setEditing({ kind: 'edge', id, draft: sheet.edges[id].label })}
          dropHint={dropWords}
          onMove={(moves, ids, parent) => {
            const reparent = parent ? { ids, parent } : null
            // A task that changes its column or its task says so, with a way back.
            const told = parent && sheet.nodes[ids[0]]?.task && sheet.nodes[ids[0]]?.parent !== parent ? dropWords(parent, ids) : null
            if (told) toast(t('drop.done').replace('{task}', sheet.nodes[ids[0]].text.split('\n')[0]).replace('{what}', told), undefined, { action: t('places.undo'), run: () => void apply(api.undo) })
            if (sheet.layout === 'free') return exec(moveNodes(sheet, reparent ? placeReparented(reparent) : moves, reparent))
            // Automatic arrangements: dropping on a topic re-parents (and hands it back
            // to the layout); dropping anywhere else pins it exactly where it was put.
            if (parent) {
              const unpin: Command[] = ids.filter((id) => sheet.nodes[id]?.pinned).map((node) => ({ type: 'set_pinned', sheet: sheet.id, node, pinned: false }))
              const re = reparentOnly(sheet, ids, parent)
              const commands = [...unpin, ...(re?.type === 'batch' ? re.commands : [])]
              if (commands.length) exec({ type: 'batch', commands })
              return
            }
            const pin: Command[] = ids.filter((id) => sheet.nodes[id]?.parent).map((node) => ({ type: 'set_pinned', sheet: sheet.id, node, pinned: true }))
            exec({ type: 'batch', commands: [...pin, { type: 'move_nodes', sheet: sheet.id, moves }] })
          }}
          onConnect={(source, sourceAnchor, target, targetAnchor, world) => {
            const id = newId()
            const kindFor = (to: string | null) => (catalog ? defaultRelation(sheet, source, to, catalog.notation) : null)
            const edge = (to: string, known = true) => ({ id, source, target: to, label: '', source_anchor: sourceAnchor, target_anchor: targetAnchor, kind: kindFor(known ? to : null), template: null, style: {} })
            if (target) {
              exec({ type: 'add_edge', sheet: sheet.id, edge: edge(target) }).then((d) => d && setSelection({ nodes: [], edges: [id], frames: [] }))
              return
            }
            // Released on empty canvas: a new topic (or the next diagram element) there, connected.
            const node = newId()
            if (sheet.kind !== 'mindmap') {
              const src = sheet.nodes[source]
              const info = catalog?.notation.elements.find((e) => e.kind === (sheet.kind === 'bpmn' ? 'bpmn.task' : src?.kind)) ?? catalog?.notation.elements.find((e) => e.notation === sheet.kind && !e.container)
              if (!info) return
              exec({ type: 'batch', commands: [...addElement(sheet, info, node, world), { type: 'add_edge', sheet: sheet.id, edge: edge(node, false) }] }).then((d) => d && startEdit(node, { selectAll: true }))
              return
            }
            exec({
              type: 'batch',
              commands: [
                { type: 'add_node', sheet: sheet.id, node, parent: null, index: sheet.roots.length, text: t('node.floatingTopic'), position: world },
                { type: 'add_edge', sheet: sheet.id, edge: edge(node) },
              ],
            }).then((d) => d && startEdit(node, { selectAll: true }))
          }}
          onReconnect={(edgeId, end, node, anchor) => {
            const e = sheet.edges[edgeId]
            if (!e) return
            const source = end === 'source' ? node : e.source
            const target = end === 'target' ? node : e.target
            if (source === target) return
            exec({
              type: 'set_edge_ends',
              sheet: sheet.id,
              edge: edgeId,
              source,
              target,
              source_anchor: end === 'source' ? anchor : e.source_anchor,
              target_anchor: end === 'target' ? anchor : e.target_anchor,
            })
          }}
          onToggleCollapse={toggleCollapse}
          onCreateAt={createAt}
          onResize={(node, size, position) => {
            // Handwriting is kept where it is on the sheet although the centre moves.
            const n = sheet.nodes[node]
            const dx = n ? n.position.x - position.x : 0
            const dy = n ? n.position.y - position.y : 0
            const ink: Command[] = n?.ink.length ? [{ type: 'set_node_ink', sheet: sheet.id, node, ink: n.ink.map((s) => ({ ...s, origin: { x: s.origin.x + dx, y: s.origin.y + dy } })) }] : []
            exec({ type: 'batch', commands: [{ type: 'set_node_size', sheet: sheet.id, node, size }, { type: 'move_nodes', sheet: sheet.id, moves: [{ node, position }] }, ...ink] })
          }}
          problems={problemTexts}
          mastery={showMastery || learnSession ? study?.mastery : undefined}
          animate={gliding && Object.keys(sheet.nodes).length <= 1500}
          frameStyles={shown?.resolved[sheet.id]?.frames ?? {}}
          readOnly={!!time}
          marks={timeDiff?.marks}
          ghosts={timeGhosts}
          onOpenDetails={openDetails}
          onEditCell={editCell}
          onStretch={(edgeId, end, world) => {
            const e = sheet.edges[edgeId]
            const id = e && (end === 'source' ? e.source : e.target)
            const node = id ? sheet.nodes[id] : undefined
            if (!node) return
            // Topics the layout arranges cannot be put anywhere; free ones follow the end of the line.
            if (sheet.layout !== 'free' && node.parent) return toast(t('edge.stretchHint'))
            const d = { x: world.x - node.position.x, y: world.y - node.position.y }
            const moves = [...withContained(scene, withDescendants(sheet, [node.id]))].map((n) => ({ node: n, position: { x: sheet.nodes[n].position.x + d.x, y: sheet.nodes[n].position.y + d.y } }))
            exec({ type: 'move_nodes', sheet: sheet.id, moves })
          }}
          onToggleTask={(node) =>
            // A click on the task symbol ticks the task off, or opens it again.
            update((d) => {
              const sh = d.sheets.find((x) => x.id === sheet.id)
              const status = sh?.nodes[node]?.task?.status
              return sh && status ? setStatus(sh, node, status === 'done' ? 'open' : 'done', today()) : null
            })
          }
          onContextMenu={({ x, y, node, frame, world }) => {
            if (node && !selection.nodes.includes(node)) setSelection({ nodes: [node], edges: [], frames: [] })
            // On a frame: what can be done with the frame first, then the menu of the sheet.
            if (!node && frame && sheet.frames[frame]) setSelection({ nodes: [], edges: [], frames: [frame] })
            setMenu({ x, y, items: node ? nodeMenu(node) : frame && sheet.frames[frame] ? [...frameMenu(frame), { label: '', separator: true, run: () => {} }, ...canvasMenu(world)] : canvasMenu(world) })
          }}
          onDropFiles={(files, node, world) => (node ? attachFiles(sheet.id, node, files) : attachToNewTopic(files, world))}
          onPointerAt={(at) => {
            pointerAt.current = at
          }}
          filter={canvasFilter}
          editingFrame={editingFrame}
          onEditFrame={setEditingFrame}
          onFrameTitle={(id, title) => {
            const f = sheet.frames[id]
            if (f && f.title !== title) exec({ type: 'update_frame', sheet: sheet.id, frame: id, title, members: f.members })
          }}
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

        {scene.order.length === 0 && <div className="empty-hint">{sheet.kind === 'mindmap' ? t('canvas.emptySheet') : t('canvas.emptyDiagram')}</div>}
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
          <button className={`tool ${minimap ? 'on' : ''}`} title={t('toolbar.minimap')} aria-label={t('toolbar.minimap')} aria-pressed={minimap} onClick={() => setMinimap(!minimap)}>
            <Icon name="map" />
          </button>
        </div>
        {view === 'map' && present === null && !time && filterBarShown && (
          <FilterBar
            tags={chips.tags}
            people={chips.people}
            projects={chips.projects}
            subjects={chips.subjects}
            active={chosenChips}
            onToggle={(kind, value) => {
              setQuery((q) => toggleChip(q, kind, value, kind === 'project' ? t('tasks.projectWord') : kind === 'subject' ? t('tasks.subjectWord') : kind))
              // A chip is meant to be seen on the board.
              if (filterMode === 'off') setFilterMode('dim')
            }}
            hide={filterMode === 'hide'}
            onHide={(hide) => setFilterMode(hide ? 'hide' : 'dim')}
            onClear={() => setQuery((q) => clearChips(q))}
            left={paletteWidth}
            t={t}
          />
        )}
        {view === 'map' && present === null && !time && (
          <BoardBar
            tool={boardTool}
            onTool={(tool) => {
              setBoardTool(tool)
              if (drawing) setDrawing(false)
            }}
            shape={boardShape}
            onShape={setBoardShape}
            stickyColor={stickyColor}
            onStickyColor={setStickyColor}
            drawing={drawing}
            onPen={() => setDrawing((d) => !d)}
            left={paletteWidth}
            t={t}
          />
        )}
        {minimap && scene.order.length > 1 && <Minimap scene={scene} viewport={viewport} onViewport={setViewport} />}
        {zoomWrite && sheet?.nodes[zoomWrite.node] && view === 'map' && (
          <ZoomWriter
            page={sheet.nodes[zoomWrite.node]}
            box={zoomWrite.box}
            onBox={(box) => setZoomWrite((z) => z && { ...z, box })}
            pen={currentPen(drawState)}
            stabilizer={drawState.stabilizer}
            onInk={(path) => addInk(zoomWrite.node, path)}
            pending={pendingInk.filter((p) => p.node === zoomWrite.node).map((p) => p.stroke)}
            onClose={() => setZoomWrite(null)}
            t={t}
          />
        )}
        {time && (
          <TimeMachine
            points={time.points}
            index={time.index}
            onIndex={moveTime}
            playing={time.playing}
            onPlay={() => setTime((x) => x && { ...x, playing: !x.playing, index: !x.playing && x.index >= x.points.length - 1 ? 0 : x.index })}
            compare={time.compare}
            onCompare={(compare) => setTime((x) => x && { ...x, compare })}
            counts={timeDiff ? countMarks(timeDiff) : null}
            onRestore={() => void restoreTime()}
            onClose={closeTime}
            t={t}
          />
        )}
        {present !== null && (
          <div className="present-bar overlay" role="toolbar" aria-label={t('present.start')}>
            <button className="mini" aria-label={t('present.back')} title={t('present.back')} disabled={present === 0} onClick={() => presentStep(-1)}>
              ‹
            </button>
            <span role="status">
              {Math.min(present + 1, Math.max(presentSteps.length, 1))} / {Math.max(presentSteps.length, 1)}
            </span>
            <button className="mini" aria-label={t('present.next')} title={t('present.next')} disabled={present >= presentSteps.length - 1} onClick={() => presentStep(1)}>
              ›
            </button>
            <button className="mini" onClick={stopPresenting}>
              {t('present.stop')}
            </button>
          </div>
        )}
        </>
        )}

        {recovery.length > 0 && (
          <RecoveryDialog
            entries={recovery}
            onClose={() => setRecovery([])}
            onDiscard={(e) => {
              api.discardRecovery(e.file).catch(() => {})
              setRecovery((r) => r.filter((x) => x.file !== e.file))
            }}
            onRecover={async (e) => {
              setRecovery([])
              showDocument(await apply(() => api.recover(e.file)))
            }}
          />
        )}
        {drawing && sheet && view === 'map' && present === null && (
          <DrawBar
            state={drawState}
            onChange={changeDraw}
            onClose={() => setDrawing(false)}
            selection={selectedStrokes}
            onStyle={styleSelection}
            onDeleteSelection={() => eraseStrokes(selectedStrokeIds)}
            onStructure={() => void sketchToStructure()}
            onPage={() => void insertPage()}
            zoomOpen={!!zoomWrite}
            onToggleZoom={() => void toggleZoomWriter()}
            layersOpen={layersOpen}
            onToggleLayers={() => setLayersOpen((open) => !open)}
            layerName={drawLayer?.name ?? '–'}
            t={t}
          />
        )}
        {layersOpen && sheet && view === 'map' && present === null && (
          <LayerPanel
            layers={sheetLayers}
            counts={new Map([...strokesByLayer(sheet)].map(([id, list]) => [id, list.length]))}
            active={drawLayer?.id ?? null}
            selected={selectedStrokes.length}
            onActive={setWantedLayer}
            belowBar={drawing}
            onClose={() => setLayersOpen(false)}
            t={t}
            {...layerActions}
          />
        )}
        {sheet && catalog && present === null && view !== 'calendar' && (
          <NotationPanel
            // Re-created when opened from the toolbar, so it starts open.
            key={`${sheet.id}-${elementsOpen}`}
            initialOpen={elementsOpen}
            sheet={sheet}
            catalog={catalog.notation}
            selectedNode={selection.nodes.length === 1 ? selection.nodes[0] : null}
            selectedEdge={selection.edges.length === 1 && !selection.nodes.length ? selection.edges[0] : null}
            problems={problems}
            onOpenChange={(open) => {
              if (sheet.kind !== 'mindmap') return
              setElementsOpenOn(open ? sheet.id : null)
              // Make room: the map moves beside the palette.
              if (open) setFitPending(true)
            }}
            onAdd={(info) => (sheet.kind === 'mindmap' && focused && !info.container ? addElementTopic(info, focused) : placeElement(info))}
            onDrop={(info, x, y) => {
              const r = stageRef.current?.getBoundingClientRect()
              if (!r || x < r.left || x > r.right || y < r.top || y > r.bottom) return
              placeElement(info, toWorld(viewport, { x: x - r.left, y: y - r.top }))
            }}
            onNodeKind={(node, info) =>
              // Back to a plain topic: the type and the fixed size go.
              !info
                ? exec({ type: 'batch', commands: [{ type: 'set_node_kind', sheet: sheet.id, node, kind: null }, { type: 'set_node_size', sheet: sheet.id, node, size: null }] })
                : exec({
                type: 'batch',
                commands: [
                  { type: 'set_node_kind', sheet: sheet.id, node, kind: info.kind },
                  // Another family of shapes (task → gateway) takes its standard size.
                  ...(catalog.notation.elements.find((e) => e.kind === sheet.nodes[node]?.kind)?.width === info.width ? [] : [{ type: 'set_node_size', sheet: sheet.id, node, size: { x: info.width, y: info.height } } as Command]),
                ],
              })
            }
            onEdgeKind={(edge, kind) => exec({ type: 'set_edge_kind', sheet: sheet.id, edge, kind })}
            onShowProblem={(p) => setSelection({ nodes: p.nodes, edges: p.edges, frames: [] })}
          />
        )}
        {welcome && recovery.length === 0 && (
          <aside className="welcome overlay" aria-label={t('welcome.title')} onPointerDown={(e) => e.stopPropagation()}>
            <strong>{t('welcome.title')}</strong>
            <ul>
              <li>{t('welcome.tip1')}</li>
              <li>{t('welcome.tip2')}</li>
              <li>{t('welcome.tip3')}</li>
            </ul>
            <button className="mini primary" onClick={closeWelcome}>
              {t('welcome.ok')}
            </button>
          </aside>
        )}
        {learnSession && (
          <LearnSession
            cards={learnSession}
            recording={!!recording}
            onShow={(card, revealed) => {
              setLearnHide(card && card.kind === 'children' && !revealed ? card.node : null)
              if (card && !revealed) goTo(card.sheet, card.node)
            }}
            onRate={(card, grade) => apply(() => learn.rate(card, grade))}
            onRecord={(card) => record('audio', card.node)}
            onClose={() => setLearnSession(null)}
          />
        )}
        {mcpOpen && <McpDialog onClose={() => setMcpOpen(false)} />}
        {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} />}
        {cellEdit && (
          <input
            className="cell-editor"
            autoFocus
            aria-label={`${t('table.row')} ${cellEdit.r + 1}, ${t('table.column')} ${cellEdit.c + 1}`}
            style={{ left: cellEdit.box.x, top: cellEdit.box.y, minWidth: Math.max(cellEdit.box.w, 90), height: cellEdit.box.h }}
            value={cellEdit.value}
            onChange={(e) => setCellEdit({ ...cellEdit, value: e.target.value })}
            onFocus={(e) => e.target.select()}
            onBlur={() => commitCell()}
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Escape') setCellEdit(null)
              else if (e.key === 'Enter') commitCell('down')
              else if (e.key === 'Tab') {
                e.preventDefault()
                commitCell('right')
              }
            }}
          />
        )}
        {projectOpen && (
          <ProjectDialog
            key={project?.path ?? 'none'}
            project={project}
            currentPath={doc.path}
            unsaved={doc.dirty || !doc.path}
            noteFolder={vault.path}
            onOpenFolder={openProjectFolder}
            onOpenPacked={() => unpackProject()}
            onPack={packProject}
            onOpenMap={openProjectMap}
            onSaveHere={() => saveDocument(true)}
            onNotes={() => (setProjectOpen(false), void openNotes())}
            onRename={(name) => projects.rename(name).then((st) => setProject(st.project)).catch(report)}
            onLeave={leaveProject}
            onClose={() => setProjectOpen(false)}
          />
        )}
        {quickOpen && (
          <QuickCapture
            target={(focused ?? sheet.roots[0]) ? (sheet.nodes[focused ?? sheet.roots[0]]?.text.split('\n')[0] ?? null) : null}
            onAdd={(text) => pasteText(text, focused ?? sheet.roots[0] ?? null, true)}
            onClose={() => setQuickOpen(false)}
          />
        )}
        {exportOpen && sheet && doc && (
          <ExportDialog ctx={{ doc, sheet, routes, focused, selected: selection.nodes }} format={typeof exportOpen === 'string' ? exportOpen : undefined} onExport={exportTo} onClose={() => setExportOpen(false)} />
        )}
        {recording && (
          <RecordingBar
            recorder={recording.recorder}
            target={doc?.document.sheets.find((x) => x.id === recording.sheet)?.nodes[recording.node]?.text.split('\n')[0] ?? ''}
            onStop={() => finishRecording(recording)}
            onCancel={() => finishRecording(recording, false)}
          />
        )}
      </main>
      {/* The sidebar is about the map; beside the notes only the AI chat is of use. */}
      {panelOpen && catalog && (!notesOpen || sideTab === 'ai') && (
        <div className="sidebar">
          <div className="side-tabs" role="tablist">
            {(notesOpen ? (['ai'] as const) : SIDE_TABS).map((tab) => (
              <button key={tab} role="tab" aria-selected={sideTab === tab} className={sideTab === tab ? 'on' : ''} onClick={() => setSideTab(tab)}>
                {t(tab === 'details' && sheet.kind !== 'mindmap' ? 'side.element' : `side.${tab}`)}
              </button>
            ))}
            <button className="side-collapse" title={t('toolbar.sidebar')} aria-label={t('side.collapse')} onClick={() => setPanelOpen(false)}>
              »
            </button>
          </div>
          <div className="side-body" role="tabpanel">
            {sideTab === 'ai' && <AiPanel summary={aiSummary} gather={gatherAi} canChange={notesOpen ? !!vault.path : sheet.kind === 'mindmap' || !!vault.path} apply={applyAi} request={aiRequest} places={{ notes: vault.path || null, document: doc.path ?? null }} pickFiles={pickAiFiles} />}
            {sideTab === 'format' && (
              <FormatPanel
                doc={doc.document}
                sheet={sheet}
                resolved={doc.resolved[sheet.id]}
                catalog={catalog}
                selection={selection}
                exec={exec}
                update={update}
                seal={() => apply(api.seal)}
                onCopy={copyFormatNow}
                onPaste={pasteFormatNow}
                canPaste={!!copied && formatTargets().some((x) => x.type === copied.kind)}
              />
            )}
            {sideTab === 'details' && (
              <DetailsPanel
                ctx={knowledge}
                nodeId={focused}
                frameId={selection.frames[0] ?? null}
                focus={detailsFocus}
                onAttach={(files) => focused && attachFiles(sheet.id, focused, files)}
                onRecord={(kind) => focused && record(kind, focused)}
                recording={!!recording}
                onSaveAsset={saveAsset}
              />
            )}
            {sideTab === 'tasks' && (
              <TasksPanel ctx={knowledge} query={taskQuery} onQuery={setTaskQuery} scope={taskScope} onScope={setTaskScope} branch={focused} noteTasks={noteTasks} onNoteTask={setNoteTask} onNoteSubtask={addNoteSubtask} onOpenNote={(name) => void openNotes(name)} />
            )}
            {sideTab === 'learn' && (
              <LearnPanel
                ctx={knowledge}
                sheet={sheet}
                focused={focused ? (sheet.nodes[focused] ?? null) : null}
                study={study}
                scope={learnScope}
                onScope={setLearnScope}
                mixed={learnMixed}
                onMixed={setLearnMixed}
                showMastery={showMastery}
                onShowMastery={setShowMastery}
                onStart={startLearning}
                onExportAnki={() => exportCards('anki')}
                onExportPdf={() => exportCards('pdf')}
              />
            )}
            {sideTab === 'people' && (
              <PeoplePanel
                ctx={knowledge}
                projectPeople={project?.people}
                onSaveToProject={(people) => projects.people(people).then((st) => (setProject(st.project), toast(t('people.savedToProject')))).catch(report)}
                onShowTopics={(name) => {
                  // Everything this person is responsible for, own topics and whole branches.
                  setQuery(`${t('search.ownerWord')}:${name.split(/\s+/)[0].toLowerCase()}`)
                  setFilterMode('dim')
                }}
                onShowTasks={(name) => {
                  setTaskQuery(`@${name.split(/\s+/)[0]}`)
                  setTaskScope('document')
                  setSideTab('tasks')
                }}
              />
            )}
          </div>
        </div>
      )}
      {(notesOpen ? !(panelOpen && sideTab === 'ai') : !panelOpen || !catalog) && (
        <nav className="side-rail" aria-label={t('toolbar.sidebar')}>
          {!notesOpen && (
            <button title={t('side.expand')} aria-label={t('side.expand')} onClick={() => setPanelOpen(true)}>
              «
            </button>
          )}
          {(notesOpen ? (['ai'] as const) : SIDE_TABS).map((tab) => (
            <button
              key={tab}
              title={t(`side.${tab}`)}
              aria-label={t(`side.${tab}`)}
              onClick={() => {
                setSideTab(tab)
                setPanelOpen(true)
              }}
            >
              <Icon name={({ format: 'brush', details: 'note', tasks: 'check', people: 'person', learn: 'target', ai: 'chat' } as const)[tab]} size={17} />
            </button>
          ))}
        </nav>
      )}
      </div>

      <footer className="sheetbar">
        <button className={`project-chip ${project ? 'on' : ''}`} title={project ? `${t('project.title')}: ${project.path}` : t('project.chipHint')} onClick={showProject}>
          <Icon name="frame" size={14} /> {project ? project.name || t('project.title') : t('project.title')}
        </button>
        {doc.document.sheets.map((s) =>
          renamingSheet === s.id ? (
            <input
              key={s.id}
              className="sheet-rename"
              autoFocus
              aria-label={t('sheet.rename')}
              defaultValue={s.name}
              onBlur={(e) => renameSheet(s.id, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                if (e.key === 'Escape') setRenamingSheet(null)
              }}
            />
          ) : (
            <Fragment key={s.id}>
            <button
              className={`sheet-tab ${s.id === sheet.id ? 'active' : ''}`}
              aria-current={s.id === sheet.id ? 'page' : undefined}
              onClick={() => showSheet(s.id)}
              onDoubleClick={() => setRenamingSheet(s.id)}
              onContextMenu={(e) => {
                e.preventDefault()
                setSheetMenu({ id: s.id, x: e.clientX, y: e.clientY })
              }}
            >
              {s.name}
            </button>
              {s.id === sheet.id && (
                <button
                  key={`${s.id}-more`}
                  className="sheet-more"
                  aria-label={t('sheet.more')}
                  title={t('sheet.more')}
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect()
                    setSheetMenu({ id: s.id, x: r.left, y: r.top })
                  }}
                >
                  ⋯
                </button>
              )}
            </Fragment>
          ),
        )}
        {sheetMenu && (
          <div className="menu sheet-menu" role="menu" style={{ left: sheetMenu.x, bottom: window.innerHeight - sheetMenu.y + 4 }} onPointerLeave={() => setSheetMenu(null)}>
            <button role="menuitem" onClick={() => (setRenamingSheet(sheetMenu.id), setSheetMenu(null))}>
              {t('sheet.rename')}
            </button>
            <button role="menuitem" onClick={() => (moveSheet(sheetMenu.id, -1), setSheetMenu(null))}>
              {t('sheet.moveLeft')}
            </button>
            <button role="menuitem" onClick={() => (moveSheet(sheetMenu.id, 1), setSheetMenu(null))}>
              {t('sheet.moveRight')}
            </button>
            <button
              role="menuitem"
              onClick={() => {
                const s = doc.document.sheets.find((x) => x.id === sheetMenu.id)
                if (s) copyLink(markdownLink(s.name, sheetUrl(s.id)))
                setSheetMenu(null)
              }}
            >
              {t('sheet.copyLink')}
            </button>
            <button role="menuitem" disabled={doc.document.sheets.length < 2} onClick={() => (removeSheet(sheetMenu.id), setSheetMenu(null))}>
              {t('sheet.delete')}
            </button>
          </div>
        )}
        <button className="sheet-tab add" title={t('sheet.add')} aria-label={t('sheet.add')} onClick={() => addSheet()}>
          <Icon name="plus" size={14} />
        </button>
        <button className="sheet-tab add" title={t('sheet.addBpmn')} onClick={() => addSheet('bpmn')}>
          + BPMN
        </button>
        <button className="sheet-tab add" title={t('sheet.addArchimate')} onClick={() => addSheet('archimate')}>
          + ArchiMate
        </button>
        <button className="sheet-tab add" title={t('etvx.sheetLong')} onClick={() => void addTemplateSheet('sipoc_etvx')}>
          + ETVX
        </button>
        <button className="sheet-tab add" title={t('kanban.sheetLong')} onClick={() => void addTemplateSheet('kanban')}>
          + Kanban
        </button>
        {mcp?.enabled && (
          <button
            className={`mcp-indicator ${mcp.client && mcp.idle_seconds != null && mcp.idle_seconds < 120 ? 'active' : ''} ${mcp.error ? 'error' : ''}`}
            onClick={() => setMcpOpen(true)}
            title={mcp.error ?? (mcp.read_only ? t('mcp.indicatorReadOnly') : t('mcp.indicator'))}
          >
            <span className="dot" aria-hidden /> {mcp.client && mcp.idle_seconds != null && mcp.idle_seconds < 120 ? mcp.client : t('mcp.short')}
            {mcp.read_only ? ` · ${t('mcp.readOnlyShort')}` : ''}
          </button>
        )}
        <button className="hint" onClick={() => setPaletteOpen(true)}>
          <span className="hint-text">{sheet.kind === 'mindmap' ? t('canvas.hint') : t('canvas.hintDiagram')} · </span>
          <kbd>{shortcutLabel('⌘K')}</kbd> {t('palette.title')}
        </button>
        <button className="sheet-tab add help-button" title={t('help.open')} aria-label={t('help.open')} onClick={() => setHelpOpen(true)}>
          ?
        </button>
      </footer>
      <div className="toasts" role="status">
        {toasts.map((x) => (
          <div key={x.id} className={`toast ${x.kind}`} role={x.kind === 'error' ? 'alert' : undefined}>
            <div className="toast-row">
              <span>{x.message}</span>
              {x.info && (
                <button
                  className="mini"
                  onClick={() => {
                    setToasts((ts) => ts.filter((y) => y.id !== x.id))
                    x.info!.run()
                  }}
                >
                  {x.info.action}
                </button>
              )}
            </div>
            {x.detail && (
              <details>
                <summary>{x.kind === 'error' ? t('error.details') : t('toast.where')}</summary>
                <code>{x.detail}</code>
              </details>
            )}
          </div>
        ))}
      </div>
      <NativeMenu rebuildKey={recent.join('|')} actions={actions} onUnavailable={(label) => toast(`${t('menu.unavailable')}: ${label}`)} />
      {paletteOpen && <CommandPalette actions={actions} onClose={() => setPaletteOpen(false)} />}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </div>
  )
}
