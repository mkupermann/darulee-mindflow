import { describe, expect, it } from 'vitest'
import type { Node } from '../generated/Node'
import type { Sheet } from '../generated/Sheet'
import { parseReply, describeAction, needsApproval, topicsToClip } from './actions'
import { mapContext, noteContext, fileContext, tasksContext } from './context'
import { collectTasks, noteItems } from '../calendar/calendar'
import type { Document } from '../generated/Document'
import { buildPrompt, systemPrompt } from './prompt'

const node = (id: string, parent: string | null, children: string[], extra: Partial<Node> = {}): Node => ({
  id, parent, children, text: id, position: { x: 0, y: 0 }, collapsed: false, pinned: false, kind: null, size: null, note_ref: null, ink: [], page: null, note_ink: [], study: false, cards: [], reviews: {}, task: null, column_status: null, people: [], owners: [],
  links: [], attachments: [], spans: [], note: '', table: null, tags: [], properties: [], template: null, style: {}, ...extra,
})

// Plan -> [Budget -> [Agentur, Puffer], Termine]; Lose is a second root
const sheet: Sheet = {
  id: 's', name: 'Projekt', kind: 'mindmap', style: {}, layout: 'tree_right', edges: {}, frames: {}, strokes: [], layers: [],
  roots: ['plan', 'lose'],
  nodes: {
    plan: node('plan', null, ['budget', 'termine'], { text: 'Plan' }),
    budget: node('budget', 'plan', ['agentur', 'puffer'], { text: 'Budget', note: 'Geplant: 48.000 €.\nNoch offen.', tags: ['geld'] }),
    agentur: node('agentur', 'budget', [], { text: 'Agentur\nzweite Zeile', task: { status: 'in_progress', priority: null, progress: null, start: null, due: '2027-01-31', completed: null, assignees: ['p1'], project: '', subject: '' } }),
    puffer: node('puffer', 'budget', [], { text: 'Puffer' }),
    termine: node('termine', 'plan', [], { text: 'Termine' }),
    lose: node('lose', null, [], { text: 'Lose' }),
  },
} as unknown as Sheet
const people = { p1: { id: 'p1', name: 'Anna' } } as never

describe('what the assistant is given', () => {
  it('is the whole sheet as an outline when nothing is selected', () => {
    const c = mapContext(sheet, [], people)
    expect(c.kind).toBe('map')
    expect(c.count).toBe(6)
    expect(c.text.split('\n')).toEqual([
      'Sheet "Projekt" (mind map), all topics:',
      '- [t1] Plan',
      '  - [t2] Budget {tags: geld}',
      '    note: Geplant: 48.000 €. Noch offen.',
      '    - [t3] Agentur / zweite Zeile {task: in_progress, due 2027-01-31, by Anna}',
      '    - [t4] Puffer',
      '  - [t5] Termine',
      '- [t6] Lose',
    ])
    expect(c.refs.get('t2')).toBe('budget')
    expect(c.focus).toBeNull()
  })

  it('is the selected branch with the way to it when a topic is selected', () => {
    const c = mapContext(sheet, ['budget', 'puffer'], people)
    // A topic selected inside a selected branch is not listed twice.
    expect(c.text.split('\n')).toEqual([
      'Sheet "Projekt" (mind map), selected branch (path: Plan):',
      '- [t1] Budget {tags: geld}',
      '  note: Geplant: 48.000 €. Noch offen.',
      '  - [t2] Agentur / zweite Zeile {task: in_progress, due 2027-01-31, by Anna}',
      '  - [t3] Puffer',
    ])
    expect(c.count).toBe(3)
    expect(c.focus).toBe('budget')
    expect(c.title).toBe('Budget')
    expect([...c.refs]).toEqual([['t1', 'budget'], ['t2', 'agentur'], ['t3', 'puffer']])
  })

  it('stops at a limit and says so', () => {
    const c = mapContext(sheet, [], people, 3)
    expect(c.count).toBe(3)
    expect(c.truncated).toBe(true)
    expect(c.text).toContain('(3 more topics left out)')
  })

  it('is the text of a note, or of a text file; other files only by name', () => {
    expect(noteContext('Ordner/Plan', '# Plan\nText')).toMatchObject({ kind: 'note', title: 'Ordner/Plan', text: 'Note "Ordner/Plan" (Markdown):\n\n# Plan\nText' })
    const long = noteContext('L', 'x'.repeat(50_000))
    expect(long.truncated).toBe(true)
    expect(long.text.length).toBeLessThan(31_000)
    expect(fileContext('a/Brief.txt', 'text', 'Hallo').text).toBe('File "a/Brief.txt" (text):\n\nHallo')
    const pdf = fileContext('a/Vertrag.pdf', 'pdf', null)
    expect(pdf.text).toBe('File "a/Vertrag.pdf" (pdf). Its content is not available to you.')
    expect(pdf.unreadable).toBe(true)
  })
})

describe('what is sent', () => {
  it('tells the assistant its role, the language and how to propose changes', () => {
    const s = systemPrompt('de', true)
    expect(s).toContain("D'arulee MindFlow")
    expect(s).toContain('German')
    expect(s).toContain('```mindflow')
    expect(s).toContain('add_topics')
    expect(systemPrompt('en', true)).toContain('English')
    // Without anything to change, the assistant is not told how to.
    expect(systemPrompt('de', false)).not.toContain('```mindflow')
  })

  it('puts the context, the conversation so far and the question together', () => {
    const p = buildPrompt({ context: 'KONTEXT', history: [{ role: 'user', text: 'Erste Frage' }, { role: 'assistant', text: 'Erste Antwort' }], question: 'Zweite Frage' })
    expect(p).toBe('<context>\nKONTEXT\n</context>\n\n<conversation>\nUser: Erste Frage\n\nAssistant: Erste Antwort\n</conversation>\n\nUser: Zweite Frage')
    expect(buildPrompt({ context: null, history: [], question: 'Nur das' })).toBe('User: Nur das')
    // Only the last turns go along.
    const many = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? ('assistant' as const) : ('user' as const), text: `m${i}` }))
    const cut = buildPrompt({ context: null, history: many, question: 'q' })
    expect(cut).not.toContain('m0\n')
    expect(cut).toContain('m29')
  })
})

describe('what the assistant wants changed', () => {
  const reply = [
    'Ich schlage drei Unterthemen vor.',
    '',
    '```mindflow',
    '{"actions":[{"type":"add_topics","parent":"t2","topics":[{"text":"Angebot einholen","task":true,"children":[{"text":"Drei Agenturen"}]},{"text":"Puffer prüfen","note":"10 %"}]},',
    '{"type":"set_note","topic":"t2","note":"Stand geklärt","mode":"append"}]}',
    '```',
    '',
    'Soll ich weitermachen?',
  ].join('\n')

  it('is read from the answer and taken out of what is shown', () => {
    const r = parseReply(reply)
    expect(r.text).toBe('Ich schlage drei Unterthemen vor.\n\nSoll ich weitermachen?')
    expect(r.actions).toHaveLength(2)
    expect(r.actions[0]).toMatchObject({ type: 'add_topics', parent: 't2' })
    expect(r.problems).toEqual([])
  })

  it('hides a block that is still being written', () => {
    const half = reply.slice(0, reply.indexOf('"children"'))
    const r = parseReply(half)
    expect(r.text).toBe('Ich schlage drei Unterthemen vor.')
    expect(r.actions).toEqual([])
    expect(r.pending).toBe(true)
    // An ordinary code block stays as it is.
    expect(parseReply('So:\n```js\nlet a = 1\n```').text).toBe('So:\n```js\nlet a = 1\n```')
  })

  it('takes several blocks, a single action without the list, and reports what it cannot read', () => {
    const r = parseReply('A\n```mindflow\n{"type":"set_text","topic":"t1","text":"Neu"}\n```\nB\n```mindflow\n{kaputt\n```\n```mindflow\n{"type":"format_disk"}\n```\n```mindflow\n{"type":"add_topics","parent":"t1","topics":[]}\n```')
    expect(r.actions).toEqual([{ type: 'set_text', topic: 't1', text: 'Neu' }])
    expect(r.problems).toHaveLength(3)
    expect(r.text).toBe('A\nB')
  })

  it('reads the note actions', () => {
    const r = parseReply('```mindflow\n{"actions":[{"type":"write_note","content":"Neu","mode":"append"},{"type":"write_note","name":"Ordner/Plan","content":"# Plan","mode":"create"},{"type":"write_note","content":"alles neu","mode":"replace"}]}\n```')
    expect(r.actions).toEqual([
      { type: 'write_note', name: null, content: 'Neu', mode: 'append' },
      { type: 'write_note', name: 'Ordner/Plan', content: '# Plan', mode: 'create' },
      { type: 'write_note', name: null, content: 'alles neu', mode: 'replace' },
    ])
    // Replacing a whole note cannot be undone, so it is always asked for; the rest follows the mode.
    expect(r.actions.map((a) => needsApproval(a, 'auto'))).toEqual([false, false, true])
    expect(r.actions.map((a) => needsApproval(a, 'ask'))).toEqual([true, true, true])
    expect(needsApproval({ type: 'set_text', topic: 't1', text: 'x' }, 'auto')).toBe(false)
  })

  it('says in words what an action would do', () => {
    const names = new Map([['t2', 'Budget']])
    const [add, note] = parseReply(reply).actions
    expect(describeAction(add, names, 'de')).toBe('3 Themen unter „Budget“ anlegen')
    expect(describeAction(note, names, 'de')).toBe('Notiz von „Budget“ ergänzen')
    expect(describeAction(add, names, 'en')).toBe('Add 3 topics under “Budget”')
    expect(describeAction({ type: 'write_note', name: null, content: 'x', mode: 'replace' }, names, 'de')).toBe('Text der offenen Notiz ersetzen')
    expect(describeAction({ type: 'write_note', name: 'A/B', content: 'x', mode: 'create' }, names, 'de')).toBe('Notiz „A/B“ anlegen')
  })

  it('turns proposed topics into branches to insert, with notes and tasks', () => {
    let n = 0
    const clip = topicsToClip([{ text: 'Angebot einholen', task: true, children: [{ text: 'Drei Agenturen' }] }, { text: 'Puffer prüfen', note: '10 %' }], () => `id${++n}`)!
    expect(clip.branches.map((b) => b.map((x) => x.text))).toEqual([['Angebot einholen', 'Drei Agenturen'], ['Puffer prüfen']])
    const [offer, three] = clip.branches[0]
    expect(offer.task).toMatchObject({ status: 'open', assignees: [] })
    expect(three.parent).toBe(offer.id)
    expect(offer.children).toEqual([three.id])
    expect(clip.branches[1][0].note).toBe('10 %')
    expect(topicsToClip([], () => 'x')).toBeNull()
  })
})

import { chatTitle, withChat, withoutChat, parseChats, type StoredChat } from './history'

describe('access, attached files and effort in what is sent', () => {
  it('tells the assistant what it may read and where things lie', () => {
    const open = systemPrompt('de', true, { access: 'full', notes: '/Users/x/Notizen', document: '/Users/x/Plan.mindmap' })
    expect(open).toContain('read files on this machine')
    expect(open).toContain('fetch pages from the web')
    expect(open).toContain('/Users/x/Notizen')
    expect(open).toContain('/Users/x/Plan.mindmap')
    expect(open).toContain('cannot write files or run commands')
    expect(open).not.toContain('You have no tools')
    const files = systemPrompt('de', true, { access: 'files' })
    expect(files).toContain('read files on this machine')
    expect(files).not.toContain('fetch pages from the web')
    const closed = systemPrompt('de', true, { access: 'none', notes: '/Users/x/Notizen' })
    expect(closed).toContain('You have no tools')
    // Without access the places are of no use and stay on the machine.
    expect(closed).not.toContain('/Users/x/Notizen')
    expect(systemPrompt('de', true)).toBe(systemPrompt('de', true, { access: 'none' }))
  })

  it('puts attached files in front of the question: text in full, others by their place', () => {
    const p = buildPrompt({
      context: null,
      history: [],
      question: 'Was steht drin?',
      files: [
        { path: '/a/Brief.txt', name: 'Brief.txt', text: 'Hallo' },
        { path: '/a/Vertrag.pdf', name: 'Vertrag.pdf', text: null },
      ],
    })
    expect(p).toBe('<attached_files>\nFile "Brief.txt" (/a/Brief.txt):\nHallo\n\nFile "Vertrag.pdf" at /a/Vertrag.pdf: content not included, read it from there if you can.\n</attached_files>\n\nUser: Was steht drin?')
  })
})

describe('past chats', () => {
  const chat = (id: string, updated: number, q = 'Frage'): StoredChat => ({ id, title: chatTitle(q), updated, messages: [{ role: 'user', raw: q }] })

  it('names a chat after its first question', () => {
    expect(chatTitle('  Was fehlt\nhier?  ')).toBe('Was fehlt hier?')
    expect(chatTitle('x'.repeat(100))).toHaveLength(61)
    expect(chatTitle('x'.repeat(100)).endsWith('…')).toBe(true)
  })

  it('keeps the newest first, replaces a chat that is saved again and drops the oldest beyond the limit', () => {
    let list = withChat([], chat('a', 1))
    list = withChat(list, chat('b', 2))
    expect(list.map((c) => c.id)).toEqual(['b', 'a'])
    list = withChat(list, { ...chat('a', 3), title: 'neu' })
    expect(list.map((c) => [c.id, c.title])).toEqual([['a', 'neu'], ['b', 'Frage']])
    for (let i = 0; i < 60; i++) list = withChat(list, chat(`n${i}`, 10 + i), 50)
    expect(list).toHaveLength(50)
    expect(list[0].id).toBe('n59')
    expect(list.some((c) => c.id === 'b')).toBe(false)
    expect(withoutChat(list, 'n59')[0].id).toBe('n58')
  })

  it('reads what was stored and survives nonsense', () => {
    const stored = JSON.stringify([chat('a', 1), { id: 5 }, null, { id: 'c', title: 't', updated: 2, messages: 'x' }])
    expect(parseChats(stored).map((c) => c.id)).toEqual(['a'])
    expect(parseChats('{kaputt')).toEqual([])
    expect(parseChats(null)).toEqual([])
  })
})

describe('tasks, their project and subject, and tasks in notes', () => {
  const planned: Sheet = structuredClone(sheet)
  planned.nodes.agentur.task = { ...planned.nodes.agentur.task!, priority: 2, project: 'Haus am See', subject: 'Finanzen' }
  const doc = { sheets: [planned, { ...structuredClone(sheet), id: 's2', name: 'Zweites' }], people } as unknown as Document
  const inNote = { note: 'Ablage/Plan', line: 3, raw: '- [ ] Besuch planen', parent: null, fields: { text: 'Besuch planen', status: 'open' as const, priority: null, start: null, due: '2027-02-01', completed: null, people: ['Ben'], tags: ['vertrieb'], project: 'Umzug', subject: '' } }

  it('the outline of the map names priority, project and subject of a task', () => {
    expect(mapContext(planned, [], people).text).toContain('[t3] Agentur / zweite Zeile {task: in_progress, due 2027-01-31, priority 2, project Haus am See, subject Finanzen, by Anna}')
  })

  it('on the calendar the assistant is given all tasks, with names for those it can change', () => {
    const c = tasksContext([...collectTasks(doc), ...noteItems([inNote])], 's', 'Aufgaben-Kalender')
    expect(c.text.split('\n')).toEqual([
      'All tasks of the open document and of the notes folder:',
      '- [t1] Agentur zweite Zeile {in_progress, due 2027-01-31, priority 2, project Haus am See, subject Finanzen, by Anna; sheet "Projekt"}',
      '- Agentur zweite Zeile {in_progress, due 2027-01-31, by Anna; sheet "Zweites"}',
      '- [n1] Besuch planen {open, due 2027-02-01, project Umzug, by Ben, tags: vertrieb; note "Ablage/Plan"}',
    ])
    expect([c.kind, c.title, c.count, c.refs.get('t1'), c.noteRefs?.get('n1')?.line]).toEqual(['map', 'Aufgaben-Kalender', 3, 'agentur', 3])
  })

  it('a task can be changed, and a new topic can be a task with a due date and a project', () => {
    const block = (json: string) => parseReply(['```mindflow', json, '```'].join('\n'))
    expect(block('{"type":"set_task","task":"[n1]","status":"done","due":"2027-03-01","priority":3,"project":" Umzug ","subject":"Planung","progress":50}').actions).toEqual([
      { type: 'set_task', task: 'n1', patch: { status: 'done', due: '2027-03-01', priority: 3, project: 'Umzug', subject: 'Planung' } },
    ])
    expect(block('{"type":"set_task","task":"t1","due":null,"priority":null}').actions).toEqual([{ type: 'set_task', task: 't1', patch: { due: null, priority: null } }])
    expect(block('{"type":"set_task","task":"t1","status":"later","due":"morgen","priority":12}').problems).toEqual(['set_task needs a task and something to set'])
    const add = block('{"type":"add_topics","parent":"root","topics":[{"text":"Angebot","task":{"due":"2027-01-10","project":"Umzug","priority":1}},{"text":"Ohne","task":true}]}').actions[0]
    const clip = topicsToClip((add as unknown as { topics: never[] }).topics, (() => { let n = 0; return () => `n${++n}` })())!
    const tasks = clip.branches.flat().map((n) => n.task)
    expect(tasks[0]).toMatchObject({ status: 'open', due: '2027-01-10', project: 'Umzug', priority: 1, subject: '' })
    expect(tasks[1]).toMatchObject({ status: 'open', due: null, project: '' })
  })

  it('is said in words, and the assistant is told how', () => {
    const names = new Map([['t1', 'Agentur'], ['n1', 'Besuch planen']])
    expect(describeAction({ type: 'set_task', task: 'n1', patch: { status: 'done', project: 'Umzug' } }, names, 'de')).toBe('Aufgabe „Besuch planen“ ändern: Status erledigt, Projekt Umzug')
    expect(describeAction({ type: 'set_task', task: 't1', patch: { due: null, priority: 2 } }, names, 'en')).toBe('Change the task “Agentur”: no due date, priority 2')
    const told = systemPrompt('de', true)
    expect(told).toContain('"type":"set_task"')
    expect(told).toContain('- [ ] Text @Person #tag !2 +Project ~Subject 📅 2026-12-18')
  })
})
