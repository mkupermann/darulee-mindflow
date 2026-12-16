#!/usr/bin/env python3
"""Makes the pictures and clips of README.md by using the app: a headless
Chromium against the real Rust core, English interface, 1440x900. Output in
docs/readme/: PNG pictures in img/, short clips as GIF (shown inline on
GitHub) and MP4 (full quality) in video/.

Prerequisites as for scripts/tutorial_shots.py (Python 3 with Playwright and
Pillow, the dev server and a static build of the UI), plus ffmpeg with libx264.

  UI_URL=http://127.0.0.1:5203/ RPC_URL=http://127.0.0.1:5204/rpc scripts/readme_media.py [names …]

Names: hero layouts bpmn archimate drawing notes tasks calendar architecture
       capture draw diagram links layout-switch convert
       timemachine sketch writing handnote board pens etvx pptx
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import tutorial_shots as ts  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "readme"
IMG = OUT / "img"
VID = OUT / "video"
ts.OUT = IMG
RPC = ts.RPC
UI = ts.UI
WORK = Path(tempfile.mkdtemp(prefix="darulee-readme-"))

# A visible pointer and the keys pressed, for the clips: a headless browser shows neither.
OVERLAY = r"""(() => { const install = () => {
  if (document.getElementById('demo-cursor')) return
  const c = document.createElement('div'); c.id = 'demo-cursor'
  c.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24"><path d="M4 2l6.5 19 2.6-8 8.4-2.6z" fill="#111827" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>'
  Object.assign(c.style, { position: 'fixed', left: 0, top: 0, zIndex: 2147483647, pointerEvents: 'none', transform: 'translate(-100px,-100px)' })
  document.body.appendChild(c)
  const k = document.createElement('div'); k.id = 'demo-keys'
  Object.assign(k.style, { position: 'fixed', left: '50%', bottom: '70px', transform: 'translateX(-50%)', zIndex: 2147483647, pointerEvents: 'none', font: '600 20px Inter, system-ui, sans-serif', color: '#fff', background: 'rgba(17,24,39,.85)', padding: '7px 16px', borderRadius: '10px', opacity: 0, transition: 'opacity .2s' })
  document.body.appendChild(k)
  let timer
  addEventListener('pointermove', e => { c.style.transform = `translate(${e.clientX - 4}px,${e.clientY - 2}px)` }, true)
  addEventListener('pointerdown', e => {
    const r = document.createElement('div')
    Object.assign(r.style, { position: 'fixed', left: e.clientX - 15 + 'px', top: e.clientY - 15 + 'px', width: '30px', height: '30px', borderRadius: '50%', border: '2.5px solid #3b82f6', zIndex: 2147483646, pointerEvents: 'none', transition: 'transform .45s, opacity .45s' })
    document.body.appendChild(r); requestAnimationFrame(() => { r.style.transform = 'scale(1.9)'; r.style.opacity = 0 }); setTimeout(() => r.remove(), 500)
  }, true)
  const names = { Meta: '⌘', Shift: '⇧', Control: '⌃', Alt: '⌥', Enter: '↵ Enter', Tab: '⇥ Tab', Escape: 'Esc', Backspace: '⌫', Delete: '⌦', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ' ': 'Space' }
  addEventListener('keydown', e => {
    if (['Meta', 'Shift', 'Control', 'Alt'].includes(e.key)) return
    if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) return
    const p = []; if (e.metaKey) p.push('⌘'); if (e.ctrlKey) p.push('⌃'); if (e.shiftKey && e.key.length > 1) p.push('⇧')
    p.push(names[e.key] || e.key.toUpperCase()); k.textContent = p.join(' '); k.style.opacity = 1
    clearTimeout(timer); timer = setTimeout(() => { k.style.opacity = 0 }, 1000)
  }, true)
}; if (document.readyState === 'loading') addEventListener('DOMContentLoaded', install); else install() })()"""


def rpc(method, params=None):
    body = {"method": method}
    if params is not None:
        body["params"] = params
    req = urllib.request.Request(RPC, data=json.dumps(body).encode(), method="POST")
    with urllib.request.urlopen(req) as r:
        out = json.loads(r.read().decode())
    return out.get("result", out)


def execute(command):
    return rpc("execute", {"command": command})


def nid(text, sheet_index=0):
    s = ts.state()["document"]["sheets"][sheet_index]
    return [k for k, n in s["nodes"].items() if n["text"] == text][0]


# --- pictures -------------------------------------------------------------------


def notes_folder() -> Path:
    """A small notes folder in the tutorial's spirit; links to topics are added once the map exists."""
    folder = WORK / "Notes"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "Kick-off.md").write_text(
        "# Kick-off\n\nAttendees: Anna, Ben.\n\n## Decisions\n- Launch in spring, see [[Budget review#Open questions]].\n- Website first, then the shop.\n\n## Next steps\n- [ ] Brief the agency\n- [ ] Confirm the budget\n"
    )
    (folder / "Budget review.md").write_text("# Budget review\n\nPlanned: 48,000 €.\n\n## Open questions\n- Agency fee or in house?\n- Buffer for testing.\n")
    (folder / "Ideas.md").write_text("Loose ideas for the launch.\n\n- Newsletter teaser\n- Partner webinar\n")
    return folder


def shot_hero(p, dark=False):
    app = ts.App(p)
    if dark:
        app.page.evaluate("localStorage.setItem('appearance', 'dark')")
        app.page.reload()
        app.page.wait_for_selector("[data-node]", timeout=15000)
        app.wait(600)
    ts.build_plan(app)
    page = app.page
    # A second sheet, so the tabs show; then back to the plan.
    page.locator(".sheetbar").get_by_text("+ BPMN").click()
    app.wait(600)
    page.locator(".tabbar [role=tab]").first.click()
    app.wait(500)
    set_tasks()
    if dark:
        # The document's own colour scheme is separate from the window's appearance.
        execute({"type": "set_theme", "theme": "night"})
    app.wait(800)
    app.fit()
    app.node("Delivery").click()
    app.wait(300)
    app.tab("Tasks")
    app.no_toast()
    page.mouse.move(1500, 1000)
    app.shot("hero-dark" if dark else "hero")
    app.close()


def shot_layouts(p):
    from PIL import Image, ImageDraw, ImageFont

    app = ts.App(p)
    ts.build_plan(app)
    page = app.page
    tiles = []
    for kind, label in [("mindmap", "Mind map"), ("radial", "Radial"), ("org_chart", "Org chart"), ("tree_right", "Tree"), ("fishbone", "Fishbone"), ("timeline", "Timeline")]:
        page.get_by_label("Layout").select_option(kind)
        app.wait(900)
        app.fit()
        app.wait(400)
        path = WORK / f"layout-{kind}.png"
        page.screenshot(path=str(path), clip=ts.map_clip(app, pad=30))
        tiles.append((label, path))
    app.close()
    w, h, gap, head = 620, 400, 18, 40
    sheet = Image.new("RGB", (3 * w + 4 * gap, 2 * (h + head) + 3 * gap), "#f6f6f3")
    draw = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 22)
    except OSError:
        font = ImageFont.load_default()
    for i, (label, path) in enumerate(tiles):
        img = Image.open(path).convert("RGB")
        img.thumbnail((w, h))
        x = gap + (i % 3) * (w + gap)
        y = gap + (i // 3) * (h + head + gap)
        draw.rounded_rectangle([x, y, x + w, y + h + head], 12, fill="#f6f6f3", outline="#dcdcd5")
        draw.text((x + 16, y + 10), label, fill="#1d2025", font=font)
        sheet.paste(img, (x + (w - img.width) // 2, y + head + (h - img.height) // 2))
    sheet.save(IMG / "layouts.png", optimize=True)
    print("  shot layouts.png")


def shot_template(p, template, name):
    app = ts.App(p)
    app.new_from(template)
    app.fit()
    app.no_toast()
    app.page.mouse.move(1500, 1000)
    app.shot(name)
    app.close()


def shot_drawing(p):
    app = ts.App(p)
    ts.build_plan(app)
    page = app.page
    app.fit()
    page.get_by_role("button", name="Draw and highlight with pen, finger or mouse").click()
    app.wait(300)

    def tool(name):
        page.locator(".draw-tool", has_text=name).first.click()
        app.wait(150)

    def stroke(points, steps=10):
        page.mouse.move(*points[0])
        page.mouse.down()
        for a, b in zip(points, points[1:]):
            for i in range(1, steps + 1):
                page.mouse.move(a[0] + (b[0] - a[0]) * i / steps, a[1] + (b[1] - a[1]) * i / steps)
        page.mouse.up()
        app.wait(250)

    box = app.node("Budget").bounding_box()
    tool("Marker")
    stroke([(box["x"] - 10, box["y"] + box["height"] / 2), (box["x"] + box["width"] + 10, box["y"] + box["height"] / 2)])
    tool("Fountain pen")
    page.locator(".draw-swatch").nth(2).click()
    cx, cy = box["x"] + box["width"] + 30, box["y"] + box["height"] / 2
    stroke([(cx + 140, cy + 70), (cx + 70, cy + 40), (cx + 10, cy + 5)], steps=14)
    stroke([(cx + 10, cy + 5), (cx + 28, cy + 2)])
    stroke([(cx + 10, cy + 5), (cx + 22, cy + 19)])
    tool("Pencil")
    import math

    stroke([(cx + 150 + 60 * math.cos(a / 10), cy + 90 + 34 * math.sin(a / 10)) for a in range(0, 64)], steps=2)
    tool("Brush")
    page.locator(".draw-swatch").nth(5).click()
    stroke([(cx + 120, cy + 140), (cx + 260, cy + 150)], steps=16)
    tool("Layers")
    app.wait(400)
    page.mouse.move(1500, 1000)
    app.shot("drawing")
    app.close()


def shot_notes(p):
    app = ts.App(p)
    ts.build_plan(app)
    page = app.page
    folder = notes_folder()
    # Folders and files that are no notes, so the tree shows what it can hold.
    from PIL import Image

    (folder / "Agency").mkdir(exist_ok=True)
    (folder / "Agency" / "Briefing.md").write_text("# Briefing\n\nGoals for the agency, see [[Kick-off]].\n")
    Image.new("RGB", (595, 842), (255, 255, 255)).save(folder / "Agency" / "Offer.pdf")
    (folder / "Agency" / "Drafts").mkdir(exist_ok=True)
    Image.new("RGB", (320, 200), (28, 126, 214)).save(folder / "Agency" / "Drafts" / "Landing page.png")
    (folder / "Agency" / "Drafts" / "Teaser.txt").write_text("Spring launch: be the first to know.\n")
    sid = ts.state()["document"]["sheets"][0]["id"]
    budget = nid("Budget")
    text = (folder / "Kick-off.md").read_text().replace("- Website first, then the shop.", f"- Website first, then the shop. Owner of the money: [Budget](topic:{sid}/{budget}).")
    (folder / "Kick-off.md").write_text(text)
    execute({"type": "add_link", "sheet": sid, "node": budget, "index": 0, "link": {"id": "00000000-0000-4000-8000-0000000000aa", "target": {"type": "url", "url": "note:Budget review#Open questions"}, "title": "Budget review › Open questions"}})
    app.wait(600)
    page.get_by_role("button", name="Notes (").click()
    page.wait_for_selector(".notes-empty")
    app.answers.append(str(folder))
    page.get_by_role("button", name="Choose note folder …").click()
    page.wait_for_selector(".notes-view")
    for n in ["Kick-off", "Budget review"]:
        page.locator(".notes-list li button", has_text=n).click()
        app.wait(500)
    page.mouse.move(1500, 1000)
    app.shot("notes")
    app.close()


def set_tasks():
    """Tasks on the milestones of the project plan, with the two people of build_plan."""
    sid = ts.state()["document"]["sheets"][0]["id"]
    people = list(ts.state()["document"]["people"].keys())
    commands = []
    for i, (topic, status, due) in enumerate([("Concept", "done", "2026-12-01"), ("Delivery", "in_progress", "2026-12-18"), ("Acceptance", "open", "2027-01-15"), ("Budget", "blocked", "2026-12-12")]):
        try:
            node = nid(topic)
        except IndexError:
            continue
        commands.append({"type": "set_task", "sheet": sid, "node": node, "task": {"status": status, "priority": i + 1, "progress": 100 if status == "done" else 40 if status == "in_progress" else 0, "start": None, "due": due, "completed": "2026-12-01" if status == "done" else None, "assignees": people[i % len(people):i % len(people) + 1]}})
    if commands:
        execute({"type": "batch", "commands": commands})


def shot_tasks(p):
    app = ts.App(p)
    ts.build_plan(app)
    page = app.page
    set_tasks()
    app.wait(800)
    app.fit()
    app.node("Delivery").click()
    app.wait(300)
    app.tab("Topic")
    app.no_toast()
    page.mouse.move(1500, 1000)
    app.shot("tasks")
    app.close()


def shot_calendar(p):
    """The tasks of the project plan in the month view of the task calendar."""
    app = ts.App(p)
    ts.build_plan(app)
    page = app.page
    set_tasks()
    app.wait(800)
    page.get_by_role("button", name="Task calendar").first.click()
    app.wait(900)
    month = page.get_by_role("button", name="Month", exact=True)
    if month.count():
        month.first.click()
        app.wait(600)
    app.no_toast()
    page.mouse.move(1500, 1000)
    app.shot("calendar")
    app.close()


ARCH = [
    # key, kind, text, x, y, w, h
    # Groupings: x is the centre, y the top.
    ("g-biz", "archimate.Grouping", "Business", 40, -70, 1180, 160),
    ("g-app", "archimate.Grouping", "Application", 40, 110, 1180, 620),
    ("g-tech", "archimate.Grouping", "Technology", 40, 760, 1180, 150),
    ("user", "archimate.BusinessActor", "Knowledge worker", -380, -30, 180, 64),
    ("work", "archimate.BusinessProcess", "Capture, organise, model", -60, -30, 200, 64),
    ("window", "archimate.ApplicationInterface", "Desktop window", -60, 140, 190, 64),
    ("ui", "archimate.ApplicationComponent", "Interface (React, SVG canvas)", -60, 250, 230, 64),
    ("session", "archimate.ApplicationComponent", "Session & commands", -60, 370, 210, 64),
    ("core", "archimate.ApplicationComponent", "Document core: model, undo, styles", -460, 500, 230, 70),
    ("layout", "archimate.ApplicationComponent", "Layout & routing", -200, 500, 190, 64),
    ("notation", "archimate.ApplicationComponent", "BPMN & ArchiMate rules", 40, 500, 200, 64),
    ("io", "archimate.ApplicationComponent", "Import & export", 280, 500, 190, 64),
    ("mcp", "archimate.ApplicationComponent", "MCP server", 330, 370, 180, 64),
    ("ai", "archimate.ApplicationComponent", "AI assistant (MCP client)", 330, 250, 210, 64),
    ("file", "archimate.DataObject", ".mindmap file", 140, 640, 170, 60),
    ("notes", "archimate.DataObject", "Markdown notes", 380, 640, 170, 60),
    ("webview", "archimate.SystemSoftware", "Tauri 2 + system WebView", -460, 810, 230, 64),
    ("binary", "archimate.Artifact", "Rust binary", -60, 810, 170, 64),
    ("fs", "archimate.SystemSoftware", "File system", 330, 810, 170, 64),
]
ARCH_EDGES = [
    ("user", "work", "archimate.Assignment"),
    ("window", "work", "archimate.Serving"),
    ("ui", "window", "archimate.Composition"),
    ("session", "ui", "archimate.Serving"),
    ("session", "core", "archimate.Composition"),
    ("session", "layout", "archimate.Composition"),
    ("session", "notation", "archimate.Composition"),
    ("session", "io", "archimate.Composition"),
    ("session", "mcp", "archimate.Serving"),
    ("mcp", "ai", "archimate.Serving"),
    ("io", "file", "archimate.Access"),
    ("io", "notes", "archimate.Access"),
    ("webview", "ui", "archimate.Serving"),
    ("binary", "session", "archimate.Realization"),
    ("fs", "io", "archimate.Serving"),
]


def shot_architecture(p):
    app = ts.App(p)
    page = app.page
    page.locator(".sheetbar").get_by_text("+ ArchiMate").click()
    app.wait(800)
    doc = ts.state()["document"]
    sheet = doc["sheets"][-1]
    sid = sheet["id"]
    ids = {k: f"00000000-0000-4000-8000-{i + 1:012d}" for i, (k, *_rest) in enumerate(ARCH)}
    commands = []
    for i, (key, kind, text, x, y, w, h) in enumerate(ARCH):
        cx = x if kind == "archimate.Grouping" else x + w / 2
        commands += [
            {"type": "add_node", "sheet": sid, "node": ids[key], "parent": None, "index": i, "text": text, "position": {"x": cx, "y": y + h / 2}},
            {"type": "set_node_kind", "sheet": sid, "node": ids[key], "kind": kind},
            {"type": "set_node_size", "sheet": sid, "node": ids[key], "size": {"x": w, "y": h}},
        ]
    for j, (a, b, kind) in enumerate(ARCH_EDGES):
        commands.append({"type": "add_edge", "sheet": sid, "edge": {"id": f"00000000-0000-4000-8000-0000000e{j:04d}", "source": ids[a], "target": ids[b], "label": "", "source_anchor": None, "target_anchor": None, "kind": kind, "template": None, "style": {}}})
    execute({"type": "batch", "commands": commands})
    app.wait(1800)
    app.fit()
    app.wait(800)
    page.locator(".canvas").click(position={"x": 1080, "y": 60})
    app.no_toast()
    page.mouse.move(1500, 1000)
    app.shot("architecture", clip=ts.map_clip(app, pad=30))
    app.close()


# --- clips -----------------------------------------------------------------------


def fit(page):
    """Fit to window. While topics glide the button never counts as still, so no waiting for that."""
    page.get_by_role("button", name="Fit to window (⇧1)").click(force=True)


class Clip:
    """A page that records a video; `start()` marks where the clip begins."""

    def __init__(self, p, name, prepare=None):
        self.name = name
        self.dir = WORK / f"video-{name}"
        self.browser = p.chromium.launch()
        self.ctx = self.browser.new_context(viewport={"width": 1440, "height": 900}, locale="en-US", color_scheme="light", record_video_dir=str(self.dir), record_video_size={"width": 1440, "height": 900}, permissions=["clipboard-read", "clipboard-write"])
        self.page = self.ctx.new_page()
        self.created = time.time()
        self.page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        self.page.add_init_script(OVERLAY)
        self.answers = []
        self.page.on("dialog", lambda d: d.accept(self.answers.pop(0) if self.answers else d.default_value) if d.type == "prompt" else d.accept())
        self.page.goto(UI)
        self.page.wait_for_selector("[data-node]", timeout=15000)
        self.page.wait_for_timeout(600)
        self.app = ts.App.__new__(ts.App)
        self.app.page = self.page
        self.app.answers = self.answers
        self.app.errors = []
        if prepare:
            prepare(self)
        # More room for the sheet: the sidebar is not part of these clips.
        side = self.page.get_by_role("button", name="Show/hide sidebar (⌘\\)")
        if side.count() and side.get_attribute("aria-pressed") == "true":
            side.click()
            self.page.wait_for_timeout(300)
            fit(self.page)
            self.page.wait_for_timeout(500)
        self.begin = None

    def start(self):
        self.page.mouse.move(720, 480)
        self.page.wait_for_timeout(400)
        self.begin = time.time() - self.created

    def wait(self, ms):
        self.page.wait_for_timeout(ms)

    def finish(self):
        self.wait(900)
        video = self.page.video
        self.ctx.close()
        self.browser.close()
        src = Path(video.path())
        start = max(0.0, (self.begin or 0) - 0.2)
        mp4 = VID / f"{self.name}.mp4"
        gif = VID / f"{self.name}.gif"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{start:.2f}", "-i", str(src), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "24", "-preset", "slow", "-movflags", "+faststart", "-an", str(mp4)], check=True)
        palette = "fps=10,scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle"
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{start:.2f}", "-i", str(src), "-vf", palette, "-loop", "0", str(gif)], check=True)
        print(f"  clip {mp4.name} ({mp4.stat().st_size // 1024} KB), {gif.name} ({gif.stat().st_size // 1024} KB)")


def clip_capture(p):
    c = Clip(p, "capture")
    page = c.page
    c.start()
    page.keyboard.press(f"{ts.MOD}+Shift+k")
    c.wait(500)
    for line in ["Product launch", "\tWebsite", "\t\tTexts", "\t\tPictures", "\tCampaign", "\t\tNewsletter", "\t\tPartners", "\tBudget"]:
        page.keyboard.type(line.replace("\t", "  "), delay=35)
        page.keyboard.press("Enter")
    c.wait(500)
    page.keyboard.press(f"{ts.MOD}+Enter")
    c.wait(1300)
    page.locator("[data-node]", has_text="Budget").first.click()
    c.wait(300)
    for key, text in [("Tab", "Quote from agency"), ("Enter", "Internal hours")]:
        page.keyboard.press(key)
        c.wait(300)
        page.keyboard.type(text, delay=45)
        page.keyboard.press("Enter")
        c.wait(500)
    page.keyboard.press("Escape")
    c.wait(400)
    fit(page)
    c.wait(1200)
    c.finish()


def clip_draw(p):
    def prepare(c):
        ts.build_plan(c.app)
        fit(c.page)
        c.wait(600)

    c = Clip(p, "draw", prepare)
    page = c.page

    def stroke(points, steps=12, delay=8):
        page.mouse.move(*points[0])
        page.mouse.down()
        for a, b in zip(points, points[1:]):
            for i in range(1, steps + 1):
                page.mouse.move(a[0] + (b[0] - a[0]) * i / steps, a[1] + (b[1] - a[1]) * i / steps)
                page.wait_for_timeout(delay)
        page.mouse.up()
        c.wait(300)

    c.start()
    page.get_by_role("button", name="Draw and highlight with pen, finger or mouse").click()
    c.wait(500)
    box = c.app.node("Budget").bounding_box()
    page.locator(".draw-tool", has_text="Marker").first.click()
    c.wait(300)
    stroke([(box["x"] - 10, box["y"] + box["height"] / 2), (box["x"] + box["width"] + 10, box["y"] + box["height"] / 2)], steps=20)
    page.locator(".draw-tool", has_text="Fountain pen").first.click()
    page.locator(".draw-swatch").nth(2).click()
    c.wait(300)
    x0, y0 = 160, 700
    stroke([(x0, y0), (x0 + 120, y0 - 30), (x0 + 240, y0 + 10), (x0 + 360, y0 - 20)], steps=10)
    page.locator(".draw-tool", has_text="Brush").first.click()
    page.locator(".draw-swatch").nth(5).click()
    stroke([(x0, y0 + 60), (x0 + 360, y0 + 70)], steps=24)
    page.locator(".draw-tool", has_text="Eraser").first.click()
    c.wait(400)
    stroke([(x0 + 180, y0 - 60), (x0 + 180, y0 + 110)], steps=20, delay=20)
    page.locator(".draw-tool", has_text="Select").first.click()
    c.wait(300)
    stroke([(x0 - 30, y0 - 70), (x0 + 150, y0 - 70), (x0 + 150, y0 + 110), (x0 - 30, y0 + 110), (x0 - 30, y0 - 60)], steps=8, delay=15)
    c.wait(300)
    stroke([(x0 + 60, y0 + 62), (x0 + 60, y0 - 40)], steps=16, delay=15)
    c.wait(800)
    c.finish()


def clip_diagram(p):
    def prepare(c):
        c.page.locator(".sheetbar").get_by_text("+ BPMN").click()
        c.wait(800)

    c = Clip(p, "diagram", prepare)
    page = c.page
    c.start()
    for label, name, x, y in [("Start event", "Order received", 420, 420), ("Task", "Check stock", 620, 420), ("Exclusive gateway", "In stock?", 830, 420), ("Task", "Ship goods", 1030, 330), ("Task", "Order goods", 1030, 520), ("End event", "Done", 1210, 330)]:
        ts.drag_from_palette(c.app, label, x, y, name)
    def press(text, shift=False):
        # The shape itself: events and gateways carry their name below, so the
        # middle of the whole element would be empty canvas.
        box = c.app.node(text).locator("path").first.bounding_box()
        if shift:
            page.keyboard.down("Shift")
        page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        if shift:
            page.keyboard.up("Shift")
        c.wait(200)

    for a, b in [("Order received", "Check stock"), ("Check stock", "In stock?"), ("In stock?", "Ship goods"), ("In stock?", "Order goods"), ("Ship goods", "Done")]:
        press(a)
        press(b, shift=True)
        c.wait(250)
        page.keyboard.press(f"{ts.MOD}+l")
        c.wait(600)
    page.mouse.click(600, 820)
    c.wait(400)
    fit(page)
    c.wait(1400)
    c.finish()


def clip_links(p):
    folder = notes_folder()

    def prepare(c):
        ts.build_plan(c.app)
        c.page.locator(".sheetbar").get_by_text("+ BPMN").click()
        c.wait(600)
        c.page.locator(".tabbar [role=tab]").first.click()
        c.wait(400)
        c.page.get_by_role("button", name="Notes (").click()
        c.page.wait_for_selector(".notes-empty")
        c.answers.append(str(folder))
        c.page.get_by_role("button", name="Choose note folder …").click()
        c.page.wait_for_selector(".notes-view")
        c.page.locator(".notes-list li button", has_text="Kick-off").click()
        c.wait(500)
        c.page.locator(".tabbar [role=tab]").first.click()
        fit(c.page)
        c.wait(600)

    c = Clip(p, "links", prepare)
    page = c.page
    c.start()
    for name in ["BPMN 2", "Kick-off", "Sheet 1"]:
        page.locator(".tabbar [role=tab]", has_text=name).click()
        c.wait(900)
    page.mouse.click(300, 820)
    page.keyboard.press("Control+Tab")
    c.wait(700)
    page.keyboard.press("Control+Tab")
    c.wait(900)
    editor = page.get_by_label("Note text")
    editor.click()
    page.keyboard.press(f"{ts.MOD}+ArrowDown")
    page.keyboard.type("\nMoney matters: [[Budg", delay=60)
    c.wait(700)
    page.locator(".note-complete li.topic").first.click()
    c.wait(1200)
    page.locator(".note-read a.placelink").last.click()
    c.wait(1600)
    c.finish()


def clip_layout_switch(p):
    def prepare(c):
        ts.build_plan(c.app)
        fit(c.page)
        c.wait(500)

    c = Clip(p, "layout-switch", prepare)
    page = c.page
    c.start()
    for kind in ["radial", "org_chart", "fishbone", "timeline", "mindmap"]:
        page.get_by_label("Layout").select_option(kind)
        c.wait(700)
        fit(page)
        c.wait(1300)
    c.finish()


def clip_convert(p):
    def prepare(c):
        c.page.keyboard.press(f"{ts.MOD}+Shift+k")
        c.wait(400)
        c.page.keyboard.type("Order handling\n\tCheck order #user\n\tIn stock?\n\t\tyes: Ship goods\n\t\tno: Send refusal #send\n\tWrite invoice #service\n", delay=5)
        c.page.keyboard.press(f"{ts.MOD}+Enter")
        c.wait(1200)
        fit(c.page)
        c.wait(800)

    c = Clip(p, "convert", prepare)
    page = c.page
    c.start()
    box = c.app.node("Order handling").bounding_box()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2, steps=12)
    c.wait(300)
    page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2, button="right")
    c.wait(700)
    page.get_by_role("menuitem", name="As a model").hover()
    c.wait(500)
    page.get_by_role("menuitem", name="As a model").click()
    c.wait(500)
    page.get_by_role("menuitem", name="BPMN process").hover()
    c.wait(400)
    page.get_by_role("menuitem", name="BPMN process").click()
    c.wait(2600)
    c.finish()


# ---------- clips of the later features ----------

import math  # noqa: E402


def path(c, points, steps=8, delay=8):
    """A pointer drag through `points` (each a pair), with small steps so the pen sees a line."""
    page = c.page
    page.mouse.move(*points[0])
    page.mouse.down()
    for a, b in zip(points, points[1:]):
        for i in range(1, steps + 1):
            page.mouse.move(a[0] + (b[0] - a[0]) * i / steps, a[1] + (b[1] - a[1]) * i / steps)
            page.wait_for_timeout(delay)
    page.mouse.up()
    c.wait(250)


def cursive(x0, y0, width, size=14, loops=None):
    """Points that look like a word written by hand: a trochoid, loops along a line."""
    loops = loops or max(3, int(width / (size * 1.1)))
    pts = []
    n = loops * 14
    for i in range(n + 1):
        t = i / n * loops * 2 * math.pi
        x = x0 + t / (loops * 2 * math.pi) * width - size * 0.45 * math.sin(t)
        y = y0 - size * 0.55 * (1 - math.cos(t)) + size * 0.15 * math.sin(t * 0.5)
        pts.append((x, y))
    return pts


def open_drawing(c):
    c.page.get_by_role("button", name="Draw and highlight with pen, finger or mouse").click()
    c.wait(500)


def tool(c, name):
    c.page.locator(".draw-tool", has_text=name).first.click()
    c.wait(250)


def clip_timemachine(p):
    def prepare(c):
        ts.build_plan(c.app)
        fit(c.page)
        c.wait(600)

    c = Clip(p, "timemachine", prepare)
    page = c.page
    c.start()
    # A few changes, then look back.
    c.app.node("Budget").click()
    c.wait(300)
    for key, text in [("Tab", "Agency quote"), ("Enter", "Travel")]:
        page.keyboard.press(key)
        c.wait(250)
        page.keyboard.type(text, delay=40)
        page.keyboard.press("Enter")
        c.wait(450)
    page.keyboard.press("Escape")
    c.wait(400)
    page.get_by_role("button", name="Time machine: look at, compare and restore earlier states").click(force=True)
    c.wait(900)
    slider = page.locator(".time-slider")
    slider.focus()
    for _ in range(4):
        page.keyboard.press("ArrowLeft")
        c.wait(550)
    page.locator(".time-compare input").check()
    c.wait(1600)
    page.locator(".time-compare input").uncheck()
    c.wait(400)
    page.get_by_role("button", name="Play").click()
    c.wait(3600)
    page.keyboard.press("Escape")
    c.wait(600)
    c.finish()


def clip_sketch(p):
    c = Clip(p, "sketch")
    page = c.page
    root = page.locator("[data-node]").first
    c.start()
    open_drawing(c)
    tool(c, "Fineliner")
    x, y = 260, 330
    # Two boxes, a circle and arrows between them, drawn by hand.
    box = lambda x, y, w, h: [(x, y), (x + w, y + 2), (x + w - 2, y + h), (x + 2, y + h + 1), (x + 4, y + 2)]
    path(c, box(x, y, 170, 80), steps=10)
    path(c, box(x + 330, y, 170, 80), steps=10)
    circle = [(x + 765 + 70 * math.cos(a / 30 * 2 * math.pi), y + 40 + 42 * math.sin(a / 30 * 2 * math.pi)) for a in range(32)]
    path(c, circle, steps=2)
    path(c, [(x + 178, y + 40), (x + 322, y + 42), (x + 306, y + 30)], steps=10)
    path(c, [(x + 508, y + 40), (x + 690, y + 42), (x + 674, y + 30)], steps=10)
    c.wait(500)
    page.locator(".draw-structure").click()
    c.wait(1600)
    page.locator(".draw-close").first.click()
    c.wait(400)
    for i, word in enumerate(["Idea", "Plan", "Launch"]):
        nodes = page.locator("[data-node]")
        page.locator("[data-node]", has_text=f"Topic {i + 1}").first.dblclick()
        c.wait(250)
        page.keyboard.press(f"{ts.MOD}+a")
        page.keyboard.type(word, delay=50)
        page.keyboard.press("Enter")
        c.wait(400)
    del root, nodes
    c.wait(900)
    c.finish()


def clip_writing(p):
    c = Clip(p, "writing")
    page = c.page
    c.start()
    open_drawing(c)
    page.locator(".draw-writing button", has_text="Page").click()
    c.wait(1200)
    fit(page)
    c.wait(900)
    tool(c, "Fountain pen")
    pg = page.locator("[data-node] > g > path").last.bounding_box()
    # A heading and two lines of "handwriting" straight on the page.
    x0 = pg["x"] + pg["width"] * 0.18
    for k, width in enumerate([pg["width"] * 0.45, pg["width"] * 0.62, pg["width"] * 0.5]):
        path(c, cursive(x0, pg["y"] + pg["height"] * (0.16 + k * 0.06), width, size=9), steps=1, delay=6)
    c.wait(400)
    # The zoom window: large in the strip, small on the page.
    page.locator(".draw-writing button", has_text="Zoom window").click()
    c.wait(1400)
    strip = page.locator(".zoom-writer-strip").bounding_box()
    for _ in range(2):
        path(c, cursive(strip["x"] + 40, strip["y"] + strip["height"] * 0.66, strip["width"] * 0.62, size=44), steps=1, delay=7)
        c.wait(700)
    page.locator(".zoom-writer button", has_text="New line").click()
    c.wait(800)
    path(c, cursive(strip["x"] + 40, strip["y"] + strip["height"] * 0.66, strip["width"] * 0.5, size=44), steps=1, delay=7)
    c.wait(1200)
    page.locator(".zoom-writer .draw-close").click()
    c.wait(1000)
    c.finish()


def clip_handnote(p):
    def prepare(c):
        ts.build_plan(c.app)
        fit(c.page)
        c.wait(600)

    c = Clip(p, "handnote", prepare)
    page = c.page
    c.start()
    box = c.app.node("Budget").bounding_box()
    page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2, button="right")
    c.wait(600)
    page.get_by_role("menuitem", name="Handwritten note").click()
    c.wait(400)
    page.get_by_role("menuitem", name="On the topic (in the details)").click()
    c.wait(900)
    pad = page.locator("[data-section='handnote'] .hand-pad-paper")
    if not pad.count():
        page.locator("[data-section='handnote'] button").first.click()
        c.wait(400)
    pad.scroll_into_view_if_needed()
    c.wait(400)
    pb = pad.bounding_box()
    for k, width in enumerate([pb["width"] * 0.55, pb["width"] * 0.7, pb["width"] * 0.4]):
        path(c, cursive(pb["x"] + pb["width"] * 0.12, pb["y"] + 34 + k * 30, width, size=10), steps=1, delay=6)
    c.wait(500)
    page.locator("[data-section='handnote'] .hand-pad-pen").nth(2).click()
    c.wait(300)
    path(c, [(pb["x"] + pb["width"] * 0.1, pb["y"] + 130), (pb["x"] + pb["width"] * 0.7, pb["y"] + 128)], steps=20)
    c.wait(1400)
    c.finish()


def clip_board(p):
    def prepare(c):
        root = c.page.locator("[data-node]").first
        root.click()
        c.page.keyboard.press("Delete")
        c.wait(300)

    c = Clip(p, "board", prepare)
    page = c.page
    bar = lambda label: page.locator(f".board-bar button[aria-label^='{label}']").first

    c.start()
    bar("Sticky note").click()
    c.wait(400)
    page.mouse.click(330, 300)
    c.wait(700)
    page.keyboard.type("Customers ask for faster delivery", delay=35)
    page.keyboard.press("Tab")
    c.wait(700)
    page.keyboard.type("Warehouse at its limit", delay=35)
    page.keyboard.press("Tab")
    c.wait(700)
    page.keyboard.type("Second shift?", delay=40)
    page.keyboard.press("Enter")
    c.wait(500)
    bar("Shape").click()
    c.wait(400)
    page.locator(".board-flyout button[aria-label='Ellipse']").click()
    c.wait(300)
    path(c, [(420, 600), (640, 720)], steps=14)
    page.keyboard.type("Decision on Friday", delay=40)
    page.keyboard.press("Enter")
    c.wait(500)
    notes = page.locator("[data-node]")
    first = notes.nth(0).bounding_box()
    shape = notes.last.bounding_box()
    bar("Connection").click()
    c.wait(300)
    path(c, [(first["x"] + first["width"] / 2, first["y"] + first["height"] * 0.8), (shape["x"] + shape["width"] / 2, shape["y"] + shape["height"] / 2)], steps=16)
    bar("Frame").click()
    c.wait(300)
    path(c, [(first["x"] - 40, first["y"] - 50), (first["x"] + 3 * 205 + 30, shape["y"] + shape["height"] + 40)], steps=16)
    c.wait(1600)
    c.finish()


def clip_pens(p):
    def prepare(c):
        root = c.page.locator("[data-node]").first
        root.click()
        c.page.keyboard.press("Delete")
        c.wait(300)

    c = Clip(p, "pens", prepare)
    page = c.page
    c.start()
    open_drawing(c)
    page.locator(".draw-check", has_text="Hold to straighten").locator("input").uncheck()
    y = 270
    for name in ["Pencil", "Crayon", "Fountain pen", "Brush", "Marker"]:
        tool(c, name)
        wave = [(220 + i * 9, y + math.sin(i / 7) * 26) for i in range(60)]
        path(c, wave, steps=1, delay=10)
        y += 95
    # The nib turned: the same wave, broad where it was fine.
    tool(c, "Fountain pen")
    slider = page.locator(".draw-nib input[type=range]").first
    slider.focus()
    for _ in range(90):
        page.keyboard.press("ArrowRight")
    c.wait(400)
    wave = [(820 + i * 7, 460 + math.sin(i / 6) * 60) for i in range(60)]
    path(c, wave, steps=1, delay=10)
    c.wait(1400)
    c.finish()


def clip_etvx(p):
    c = Clip(p, "etvx")
    page = c.page
    c.start()
    page.locator(".sheet-tab.add", has_text="ETVX").click()
    c.wait(2200)
    # The next step after P-03, chained to its exit gate.
    sheets = ts.state()["document"]["sheets"]
    index = len(sheets) - 1
    head = page.locator(f"[data-node='{nid('P-03 · Pick and ship', index)}'] > g > path").first.bounding_box()
    page.mouse.move(head["x"] + head["width"] / 2, head["y"] + head["height"] / 2, steps=10)
    page.mouse.click(head["x"] + head["width"] / 2, head["y"] + head["height"] / 2, button="right")
    c.wait(700)
    page.get_by_role("menuitem", name="Next process step (chained, exit → entry)").hover()
    c.wait(400)
    page.get_by_role("menuitem", name="Next process step (chained, exit → entry)").click()
    c.wait(1500)
    fit(page)
    c.wait(1200)
    # Close up on the example: the exit gate of P-02 hands over to P-03.
    sheet = ts.state()["document"]["sheets"][index]
    p2 = nid("P-02 · Check and enter the order", index)
    frame = next(f for f in sheet["frames"].values() if p2 in f["members"])
    exit_id = next(m for m in frame["members"] if sheet["nodes"][m]["kind"] == "etvx.exit")
    exit_gate = page.locator(f"[data-node='{exit_id}'] > g > path").first
    eb = exit_gate.bounding_box()
    page.mouse.click(eb["x"] + eb["width"] / 2, eb["y"] + eb["height"] / 2)
    c.wait(300)
    for _ in range(6):
        page.keyboard.press(f"{ts.MOD}+Equal")
        c.wait(300)
    box = exit_gate.bounding_box()
    page.mouse.move(720, 480)
    # The right part of the exit gate ("covers entry") and the handover line beside it.
    page.mouse.wheel(box["x"] + box["width"] - 900, box["y"] - 250)
    c.wait(2600)
    c.finish()


def shot_pptx(p):
    """A presentation made by the app, as macOS Quick Look shows it (title slide and two branch slides)."""
    out = WORK / "Plan.pptx"
    c = Clip(p, "pptx-shot", lambda c: (ts.build_plan(c.app), fit(c.page)))
    c.answers.append(str(out))
    page = c.page
    page.keyboard.press(f"{ts.MOD}+k")
    page.keyboard.type("PowerPoint")
    c.wait(300)
    page.keyboard.press("Enter")
    c.wait(700)
    page.locator(".export-dialog footer button.primary").click()
    c.wait(2500)
    c.ctx.close()
    c.browser.close()
    preview = WORK / "ql"
    preview.mkdir(exist_ok=True)
    subprocess.run(["qlmanage", "-p", "-o", str(preview), str(out)], check=False, capture_output=True)
    html = next(preview.glob("*.qlpreview/Preview.html"), None)
    if not html:
        raise RuntimeError("Quick Look gave no preview")
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 900, "height": 1500}, device_scale_factor=1)
    pg.goto(html.as_uri())
    pg.wait_for_timeout(800)
    pg.screenshot(path=str(IMG / "pptx.png"), full_page=True)
    b.close()
    print("  pptx.png")


JOBS = {
    "hero": lambda p: (shot_hero(p), shot_hero(p, dark=True)),
    "layouts": shot_layouts,
    "bpmn": lambda p: shot_template(p, "BPMN process", "bpmn"),
    "archimate": lambda p: shot_template(p, "ArchiMate layered view", "archimate"),
    "drawing": shot_drawing,
    "notes": shot_notes,
    "tasks": shot_tasks,
    "calendar": shot_calendar,
    "architecture": shot_architecture,
    "capture": clip_capture,
    "draw": clip_draw,
    "diagram": clip_diagram,
    "links": clip_links,
    "layout-switch": clip_layout_switch,
    "convert": clip_convert,
    "timemachine": clip_timemachine,
    "sketch": clip_sketch,
    "writing": clip_writing,
    "handnote": clip_handnote,
    "board": clip_board,
    "pens": clip_pens,
    "etvx": clip_etvx,
    "pptx": shot_pptx,
}


def main() -> int:
    if not shutil.which("ffmpeg"):
        print("ffmpeg is needed for the clips")
    IMG.mkdir(parents=True, exist_ok=True)
    VID.mkdir(parents=True, exist_ok=True)
    names = sys.argv[1:] or list(JOBS)
    failed = []
    with sync_playwright() as p:
        for name in names:
            print(name)
            try:
                JOBS[name](p)
            except Exception as e:  # keep going: one broken scene must not stop the others
                print(f"  FAILED {name}: " + " | ".join(l.strip() for l in str(e).splitlines() if "waiting for" in l or "Timeout" in l)[:300])
                failed.append(name)
    shutil.rmtree(WORK, ignore_errors=True)
    print("failed:", failed or "none")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
