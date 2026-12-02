#!/usr/bin/env python3
"""Collects the evidence for the usability review (see ux/EXPERT.md):
screenshots of every area in two window sizes and measurements of things
that can be measured: text contrast, size of click targets, unnamed
controls, small or cut-off text, sideways overflow, the keyboard path and
response times.

Prerequisites: dev server and Vite running (see README).
Usage: scripts/ux_audit.py [output-dir]   (default: ux/out)
"""

import json
import sys
import tempfile
import time
import uuid
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
import layout_gallery as gallery  # noqa: E402
import ui_check as u  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "ux" / "out"
SHOTS = OUT / "shots"
SIZES = {"l": (1440, 900), "s": (1000, 700)}

# Runs in the page: measures what is on screen right now.
MEASURE = r"""
() => {
  const visible = (el) => {
    const r = el.getBoundingClientRect()
    const s = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05
      && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth
  }
  const rgb = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null; const p = m[1].split(/[ ,/]+/).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 } }
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const over = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 })
  // Effective background: blend the backgrounds of the ancestors.
  const background = (el) => {
    const layers = []
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const c = rgb(getComputedStyle(e).backgroundColor)
      if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break }
    }
    let bg = { r: 255, g: 255, b: 255, a: 1 }
    for (const c of layers.reverse()) bg = over(c, bg)
    return bg
  }
  const describe = (el) => {
    const text = (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || el.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 50)
    const cls = typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''
    return `${el.tagName.toLowerCase()}${cls}${text ? ` “${text}”` : ''}`
  }
  const area = (el) => el.closest('[role=dialog],[role=alertdialog]') ? 'dialog' : el.closest('.sidebar') ? 'sidebar' : el.closest('.toolbar') ? 'toolbar' : el.closest('.sheetbar') ? 'sheetbar' : el.closest('.notation-panel') ? 'palette' : el.closest('.notes-view') ? 'notes' : el.closest('.learn-session') ? 'learn-session' : el.closest('.menu') ? 'menu' : 'stage'

  const out = { contrast: [], smallTargets: [], unnamed: [], smallText: [], clipped: [], overflow: null, counts: {} }
  // Text contrast (HTML text only; text inside the map is the user's styling).
  const seen = new Set()
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  let textNodes = 0
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement
    if (!el || !n.nodeValue.trim() || el.closest('svg') || seen.has(el) || !visible(el)) continue
    seen.add(el)
    textNodes++
    const s = getComputedStyle(el)
    const fg0 = rgb(s.color)
    if (!fg0) continue
    const bg = background(el)
    const fg = over({ ...fg0, a: fg0.a * Number(s.opacity) }, bg)
    const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x)
    const ratio = (a + 0.05) / (b + 0.05)
    const size = parseFloat(s.fontSize)
    const large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700)
    const disabled = !!el.closest(':disabled,[aria-disabled=true]')
    if (ratio < (large ? 3 : 4.5)) out.contrast.push({ el: describe(el), area: area(el), ratio: Math.round(ratio * 100) / 100, size, disabled })
    if (size < 11) out.smallText.push({ el: describe(el), area: area(el), size })
    if (el.scrollWidth > el.clientWidth + 1 && ['hidden', 'clip'].includes(s.overflowX) && el.children.length === 0) out.clipped.push({ el: describe(el), area: area(el) })
  }
  // Controls: size and name.
  const controls = [...document.querySelectorAll('button, a[href], input, select, textarea, [role=button], [role=tab], [role=menuitem], [role=radio], summary')].filter(visible)
  for (const el of controls) {
    const r = el.getBoundingClientRect()
    if ((r.width < 24 || r.height < 24) && !['checkbox', 'radio', 'range'].includes(el.type)) out.smallTargets.push({ el: describe(el), area: area(el), w: Math.round(r.width), h: Math.round(r.height) })
    const labelled = el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent.trim() || el.getAttribute('placeholder') || (el.id && document.querySelector(`label[for="${el.id}"]`)) || el.closest('label')
    if (!labelled) out.unnamed.push({ el: describe(el), area: area(el) })
  }
  const doc = document.documentElement
  out.overflow = { page: doc.scrollWidth - doc.clientWidth, toolbar: (() => { const t = document.querySelector('.toolbar'); return t ? t.scrollWidth - t.clientWidth : 0 })() }
  out.counts = { controls: controls.length, texts: textNodes }
  return out
}
"""

# Presses Tab and records where the focus goes and whether it can be seen.
KEYBOARD = r"""
() => {
  const el = document.activeElement
  if (!el || el === document.body) return null
  const s = getComputedStyle(el)
  const ring = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none'
  const text = (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || el.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 40)
  return { el: `${el.tagName.toLowerCase()} “${text}”`, ring }
}
"""


def rpc(page, method, params=None):
    return page.evaluate(
        "([m, p]) => fetch('http://127.0.0.1:5174/rpc', {method:'POST', body: JSON.stringify({method:m, params:p})}).then(r => r.json())",
        [method, params],
    )


def enrich(page):
    """A realistic map: the gallery map plus notes, tasks, people, tags, links and learning material."""
    gallery.build(page)
    st = u.core_state(page)
    sh = st["document"]["sheets"][0]
    sid = sh["id"]
    by = {n["text"]: n["id"] for n in sh["nodes"].values()}
    person = str(uuid.uuid4())
    cmds = [
        {"type": "set_document_title", "title": "Produktstrategie"},
        {"type": "add_person", "person": {"id": person, "name": "Anna Berger", "email": "anna@example.org", "role": "Produkt", "color": ""}},
        {"type": "set_note", "sheet": sid, "node": by["Kunden"], "note": "# Zielgruppen\n\nVor allem der ==Mittelstand== in DACH.\n\n- Fertigung\n- [x] Interviews geführt\n- [ ] Umfrage auswerten"},
        {"type": "set_task", "sheet": sid, "node": by["Break-even 2028"], "task": {"status": "in_progress", "priority": 2, "progress": 40, "start": None, "due": "2028-06-30", "assignees": [person]}},
        {"type": "set_task", "sheet": sid, "node": by["Investitionen"], "task": {"status": "open", "priority": 1, "progress": None, "start": None, "due": "2027-01-15", "assignees": []}},
        {"type": "set_tags", "sheet": sid, "node": by["Risiken"], "tags": ["kritisch", "Q1"]},
        {"type": "set_node_people", "sheet": sid, "node": by["Team"], "people": [person]},
        {"type": "add_link", "sheet": sid, "node": by["Online"], "index": 0, "link": {"id": str(uuid.uuid4()), "target": {"type": "url", "url": "https://example.org/shop"}, "title": "Shop"}},
        {"type": "set_study", "sheet": sid, "node": by["Kunden"], "study": True},
    ]
    r = rpc(page, "execute", {"command": {"type": "batch", "commands": cmds}})
    if "code" in r:
        raise SystemExit(f"could not build the sample map: {r}")
    # Make the UI pick up the document and arrange it.
    page.get_by_label("Anordnung").select_option("free")
    page.wait_for_timeout(200)
    page.get_by_label("Anordnung").select_option("mindmap")
    page.wait_for_timeout(600)
    page.keyboard.press("Shift+1")
    page.wait_for_timeout(400)
    return by


def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    for old in SHOTS.glob("*.png"):
        old.unlink()
    import shutil

    shutil.rmtree(Path(tempfile.gettempdir()) / "mindmap-recovery-5174", ignore_errors=True)
    (Path(tempfile.gettempdir()) / "mindmap-recovery-5174").mkdir(exist_ok=True)
    vault = Path(tempfile.mkdtemp(prefix="ux-vault-"))
    (vault / "Strategie.md").write_text("Unsere [[Ziele]] für 2027 und der Blick auf den [[Mittelstand]].\n\n## Offene Punkte\n- Preise\n- Partner")
    (vault / "Ziele.md").write_text("Mehr ==Umsatz== im Mittelstand, siehe [[Strategie]].")
    (vault / "Mittelstand.md").write_text("Fertigung und Handel.")

    report = {"sizes": SIZES, "states": {}, "keyboard": {}, "timings_ms": {}, "errors": []}

    with sync_playwright() as p:
        browser = p.chromium.launch()
        for tag, (w, h) in SIZES.items():
            page = browser.new_page(viewport={"width": w, "height": h}, locale="de-DE")
            page.on("pageerror", lambda e: report["errors"].append(str(e)[:300]))
            page.on("console", lambda m: m.type == "error" and report["errors"].append(m.text[:300]))

            def state(name, note=""):
                page.wait_for_timeout(350)
                page.screenshot(path=str(SHOTS / f"{name}-{tag}.png"))
                m = page.evaluate(MEASURE)
                m["note"] = note
                report["states"][f"{name}-{tag}"] = m
                print("captured", f"{name}-{tag}")

            def close_overlays():
                for _ in range(3):
                    page.keyboard.press("Escape")
                page.mouse.click(w // 2 - 200, 120)
                page.wait_for_timeout(150)

            # 1 First start: what a new user sees.
            page.goto(u.URL)
            page.wait_for_selector("[data-node]")
            state("01-first-start", "erster Start mit Willkommenskarte, leere Map")
            if tag == "l":
                # Keyboard path from a fresh start.
                steps = []
                for _ in range(45):
                    page.keyboard.press("Tab")
                    steps.append(page.evaluate(KEYBOARD))
                page.keyboard.press("Escape")
                reached = [s for s in steps if s]
                report["keyboard"]["first-start"] = {
                    "tab_presses": len(steps),
                    "focus_lost": sum(1 for s in steps if s is None),
                    "without_visible_focus": [s["el"] for s in reached if not s["ring"]],
                    "order": [s["el"] for s in reached][:45],
                }
                page.goto(u.URL)
                page.wait_for_selector("[data-node]")
            page.get_by_role("button", name="Verstanden").click()

            # 2 Building a map by keyboard; response time of one edit.
            root = page.locator("[data-node]").first
            root.click()
            t0 = time.time()
            page.keyboard.press("Tab")
            page.keyboard.type("Erstes Thema")
            page.keyboard.press("Enter")
            page.wait_for_function("!document.querySelector('.inline-editor')")
            report["timings_ms"][f"add-topic-{tag}"] = round((time.time() - t0) * 1000)
            page.keyboard.press("Tab")
            page.keyboard.type("Unterthema, gerade in Bearbeitung")
            state("02-editing-topic", "Thema wird gerade getippt")
            page.keyboard.press("Enter")

            # 3 A realistic map and everything around it.
            by = enrich(page)
            state("03-map", "realistische Map, nichts ausgewählt, Seitenleiste Format (Blatt)")
            u.node_by_text(page, "Kunden").click()
            state("04-format-topic", "Thema ausgewählt, Seitenleiste Format")
            for tab, name in [("Thema", "05-details"), ("Aufgaben", "06-tasks"), ("Personen", "07-people"), ("Lernen", "08-learn")]:
                page.get_by_role("tab", name=tab).click()
                state(name, f"Seitenleiste {tab}")
            u.node_by_text(page, "Kunden").click(button="right")
            state("09-context-menu", "Kontextmenü eines Themas")
            page.keyboard.press("Escape")
            page.keyboard.press(f"{u.MOD}+k")
            page.wait_for_selector(".palette")
            state("10-command-palette", "Befehlspalette ⌘K")
            page.keyboard.type("exp")
            state("11-command-palette-filtered", "Befehlspalette mit Eingabe „exp“")
            page.keyboard.press("Escape")
            page.get_by_label("Suchen", exact=True).click()
            page.keyboard.type("mittel")
            state("12-search", "Suche mit Treffern")
            page.keyboard.press("Escape")
            page.get_by_label("Suchen", exact=True).fill("")
            close_overlays()

            for kind in ["fishbone", "tree_down", "radial"]:
                page.get_by_label("Anordnung").select_option(kind)
                page.wait_for_timeout(500)
                page.keyboard.press("Shift+1")
                state(f"13-layout-{kind}", f"Anordnung {kind}")
            page.get_by_label("Anordnung").select_option("mindmap")
            page.wait_for_timeout(400)
            page.keyboard.press("Shift+1")

            # 4 Export and assistants.
            t0 = time.time()
            page.keyboard.press(f"{u.MOD}+e")
            page.wait_for_selector(".export-dialog img", timeout=15000)
            report["timings_ms"][f"export-preview-{tag}"] = round((time.time() - t0) * 1000)
            state("14-export-pdf", "Export-Dialog, PDF")
            page.locator(".export-dialog").get_by_role("radio", name="Markdown", exact=True).click()
            state("15-export-markdown", "Export-Dialog, Markdown")
            page.locator(".export-dialog").get_by_role("radio", name="PDF", exact=True).click()
            page.keyboard.press("Escape")
            page.keyboard.press(f"{u.MOD}+k")
            page.keyboard.type("Assistenten")
            page.keyboard.press("Enter")
            page.wait_for_selector(".mcp-dialog")
            state("16-assistants", "Dialog Assistenten verbinden (MCP)")
            page.keyboard.press("Escape")

            # 5 Learning session.
            page.get_by_role("tab", name="Lernen").click()
            page.wait_for_function("document.querySelector('.learn-start') && !document.querySelector('.learn-start').disabled", timeout=8000)
            page.get_by_role("button", name="Lernen starten").click()
            page.wait_for_selector(".learn-session")
            state("17-learn-question", "Lernsitzung, Frage (Unterthemen ausgeblendet)")
            page.keyboard.press("Space")
            state("18-learn-answer", "Lernsitzung, Antwort mit Bewertung")
            page.keyboard.press("Escape")

            # 6 Notes.
            page.once("dialog", lambda d: d.accept(str(vault)))
            page.get_by_role("button", name="Notizen (").click()
            page.wait_for_selector(".notes-view")
            state("19-notes-empty", "Notizansicht, keine Notiz gewählt")
            page.locator(".notes-list li button", has_text="Strategie").click()
            page.wait_for_selector(".note-read .wikilink")
            state("20-notes-note", "Notiz mit Verweisen und Rückverweisen")
            page.get_by_role("button", name="Zur Map").click()

            # 7 BPMN and ArchiMate.
            page.get_by_title("Neues BPMN-Blatt").click()
            page.wait_for_selector(".notation-panel")
            state("21-bpmn-empty", "leeres BPMN-Blatt mit Palette")
            for label, text in [("Pool", "Vertrieb"), ("Startereignis", "Anfrage")]:
                page.locator(".notation-item", has_text=label).first.click()
                page.wait_for_timeout(250)
                page.keyboard.type(text)
                page.keyboard.press("Enter")
                page.wait_for_timeout(250)
            for text in ["Angebot schreiben", "Angebot prüfen"]:
                page.keyboard.press("Tab")
                page.wait_for_timeout(300)
                page.keyboard.type(text)
                page.keyboard.press("Enter")
                page.wait_for_timeout(300)
            bp = next(s for s in u.core_state(page)["document"]["sheets"] if s["kind"] == "bpmn")
            ids = {n["text"]: n["id"] for n in bp["nodes"].values()}
            rpc(page, "execute", {"command": {"type": "add_edge", "sheet": bp["id"], "edge": {"id": str(uuid.uuid4()), "source": ids["Angebot prüfen"], "target": ids["Anfrage"], "label": "", "source_anchor": None, "target_anchor": None, "kind": "bpmn.sequence_flow", "template": None, "style": {}}}})
            page.wait_for_selector(".notation-problem", timeout=6000)
            page.keyboard.press("Shift+1")
            state("22-bpmn-process", "BPMN-Prozess mit Regelhinweis, Element ausgewählt")
            page.get_by_title("Neues ArchiMate-Blatt").click()
            page.wait_for_timeout(300)
            for label in ["Business Actor", "Business Process", "Application Component"]:
                page.locator(".notation-item", has_text=label).first.click()
                page.wait_for_timeout(250)
                page.keyboard.press("Escape")
            page.keyboard.press("Shift+1")
            state("23-archimate", "ArchiMate-Blatt")

            # 8 Sidebar collapsed, and an error message.
            page.locator(".sheet-tab:not(.add)").first.click()
            page.wait_for_timeout(300)
            page.keyboard.press(f"{u.MOD}+Backslash")
            page.keyboard.press("Shift+1")
            state("24-sidebar-collapsed", "Seitenleiste eingeklappt")
            page.keyboard.press(f"{u.MOD}+Backslash")
            # First "discard changes?", then the path prompt of the browser mode.
            handler = lambda d: d.accept("/nicht/vorhanden.mindmap") if d.type == "prompt" else d.accept()  # noqa: E731
            page.on("dialog", handler)
            page.keyboard.press(f"{u.MOD}+o")
            page.wait_for_selector(".toast", timeout=6000)
            page.remove_listener("dialog", handler)
            state("25-error-message", "Fehlermeldung nach Öffnen einer Datei, die es nicht gibt")
            page.close()
        browser.close()

    (OUT / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1))
    (OUT / "summary.md").write_text(summary(report))
    print(f"\n{len(report['states'])} states, evidence in {OUT}")
    if report["errors"]:
        print("page errors:", *report["errors"][:5], sep="\n  ")


def summary(report):
    """The measurements as a short overview; details are in report.json."""
    lines = ["# Messwerte der Usability-Prüfung", "", "Zahlen je Bereich; Einzelheiten in `report.json`. Deaktivierte Elemente sind beim Kontrast getrennt gezählt (WCAG nimmt sie aus).", ""]
    lines += ["| Bereich | Kontrast < 4,5:1 (aktiv / deaktiviert) | Klickfläche < 24 px | ohne Namen | Schrift < 11 px | abgeschnitten | Überlauf Seite / Leiste |", "|---|---|---|---|---|---|---|"]
    for name, m in report["states"].items():
        active = [c for c in m["contrast"] if not c["disabled"]]
        lines.append(
            f"| {name} | {len(active)} / {len(m['contrast']) - len(active)} | {len(m['smallTargets'])} | {len(m['unnamed'])} | {len(m['smallText'])} | {len(m['clipped'])} | {m['overflow']['page']} / {m['overflow']['toolbar']} px |"
        )

    def worst(key, fmt, pick=lambda x: True, n=12):
        seen = {}
        for name, m in report["states"].items():
            for item in m[key]:
                if pick(item):
                    seen.setdefault((item["el"], item["area"]), (item, []))[1].append(name)
        rows = sorted(seen.values(), key=lambda v: -len(v[1]))[:n]
        return [f"- {fmt(item)} – in {len(where)} Bereichen, z. B. `{where[0]}`" for item, where in rows]

    lines += ["", "## Schwächster Kontrast bei aktiven Elementen", ""]
    weakest = {}
    for name, m in report["states"].items():
        for c in m["contrast"]:
            if not c["disabled"]:
                key = (c["el"], c["area"])
                if key not in weakest or c["ratio"] < weakest[key][0]["ratio"]:
                    weakest[key] = (c, name)
    for c, name in sorted(weakest.values(), key=lambda v: v[0]["ratio"])[:15]:
        lines.append(f"- {c['ratio']}:1 · {c['size']} px · {c['area']} · {c['el']} · `{name}`")
    lines += ["", "## Häufigste zu kleine Klickflächen", ""] + worst("smallTargets", lambda i: f"{i['w']}×{i['h']} px · {i['area']} · {i['el']}")
    lines += ["", "## Bedienelemente ohne Namen", ""] + (worst("unnamed", lambda i: f"{i['area']} · {i['el']}") or ["- keine"])
    lines += ["", "## Kleinste Schrift", ""] + (worst("smallText", lambda i: f"{i['size']} px · {i['area']} · {i['el']}") or ["- keine unter 11 px"])
    lines += ["", "## Abgeschnittener Text", ""] + (worst("clipped", lambda i: f"{i['area']} · {i['el']}") or ["- keiner"])
    kb = report["keyboard"].get("first-start")
    if kb:
        lines += ["", "## Tastaturweg ab Start (45 × Tab)", "", f"- Fokus verloren (auf der Seite selbst): {kb['focus_lost']} mal", f"- ohne sichtbaren Fokus: {len(kb['without_visible_focus'])} ({', '.join(kb['without_visible_focus'][:6]) or '–'})", f"- Reihenfolge der ersten Stationen: {' → '.join(kb['order'][:14])}"]
    lines += ["", "## Antwortzeiten (Entwicklungs-Build im Browser, nur als Größenordnung)", ""] + [f"- {k}: {v} ms" for k, v in report["timings_ms"].items()]
    if report["errors"]:
        lines += ["", "## Fehler in der Konsole", ""] + [f"- {e}" for e in report["errors"][:10]]
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    main()
