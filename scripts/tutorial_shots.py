#!/usr/bin/env python3
"""Takes every screenshot used in README.md and docs/tutorials/ by performing
the steps the tutorials describe, in a headless Chromium against the real Rust
core. The pictures land in docs/tutorials/img/.

The UI runs in English (browser locale en-US), light appearance, 1440x900.

Prerequisites: Python 3 with Playwright and Pillow, and two processes
(the ports are examples, any free pair works):

  cargo build -p mindmap-mcp --features devserver --bin devserver
  ./target/debug/devserver 5204

  cd ui && VITE_DEVSERVER_URL=http://127.0.0.1:5204/rpc npx vite build --outDir /tmp/mm-ui --emptyOutDir
  python3 -m http.server 5203 --bind 127.0.0.1 --directory /tmp/mm-ui

Usage:
  scripts/tutorial_shots.py                 # all pictures
  scripts/tutorial_shots.py 02 05           # only the pictures of tutorials 02 and 05
  UI_URL=http://127.0.0.1:5203/ RPC_URL=http://127.0.0.1:5204/rpc scripts/tutorial_shots.py

In the browser build, file and folder dialogs are window.prompt calls; the
script answers them with paths inside a temporary directory.
"""

import json
import os
import shutil
import sys
import tempfile
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

UI = os.environ.get("UI_URL", "http://127.0.0.1:5203/")
RPC = os.environ.get("RPC_URL", "http://127.0.0.1:5204/rpc")
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "tutorials" / "img"
MOD = "Meta" if sys.platform == "darwin" else "Control"
# Short, fixed paths keep the pictures of path fields readable and the same on every run.
WORK = (Path("/tmp") if Path("/tmp").is_dir() else Path(tempfile.gettempdir())) / "darulee-tutorial"
WRITTEN: list[str] = []


def state() -> dict:
    req = urllib.request.Request(RPC, data=json.dumps({"method": "state"}).encode(), method="POST")
    with urllib.request.urlopen(req) as r:
        body = json.loads(r.read().decode())
    return body.get("result", body)


def sheet() -> dict:
    """The first sheet of the document the core holds."""
    return state()["document"]["sheets"][0]


class App:
    """One browser page with a fresh document."""

    def __init__(self, playwright, welcome_done: bool = True):
        self.browser = playwright.chromium.launch()
        ctx = self.browser.new_context(
            viewport={"width": 1440, "height": 900},
            locale="en-US",
            color_scheme="light",
            permissions=["clipboard-read", "clipboard-write"],
        )
        self.page = ctx.new_page()
        if welcome_done:
            self.page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        self.errors: list[str] = []
        self.answers: list[str] = []
        self.page.on("console", lambda m: self.errors.append(m.text) if m.type == "error" else None)
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        self.page.on("dialog", self._dialog)
        self.page.goto(UI)
        self.page.wait_for_selector("[data-node]", timeout=15000)
        self.page.wait_for_timeout(500)
        # A project left open by an interrupted run would show up in every picture.
        chip = self.page.locator(".project-chip")
        if chip.inner_text().strip() != "Project":
            chip.click()
            self.page.get_by_role("button", name="Leave project").click()
            self.page.wait_for_timeout(400)

    def _dialog(self, dialog):
        # Prompts stand in for file dialogs: answer with the queued path, else the default.
        if dialog.type == "prompt":
            dialog.accept(self.answers.pop(0) if self.answers else dialog.default_value)
        else:
            dialog.accept()

    def close(self):
        if self.errors:
            print("  console errors:", self.errors[:5])
        self.browser.close()

    # --- helpers -----------------------------------------------------------

    def wait(self, ms: int = 400):
        self.page.wait_for_timeout(ms)

    def node(self, text: str):
        return self.page.locator("[data-node]", has=self.page.get_by_text(text, exact=True)).first

    def new_from(self, template: str):
        self.page.get_by_role("button", name="New (⌘N)").click()
        self.page.get_by_role("menuitem", name=template).click()
        self.wait(900)

    def tab(self, name: str):
        self.page.get_by_role("tab", name=name, exact=True).click()
        self.wait(300)

    def key(self, *keys: str):
        for k in keys:
            self.page.keyboard.press(k)
            self.wait(120)

    def add(self, key: str, text: str):
        """Tab or Enter, type the text, confirm."""
        self.page.keyboard.press(key)
        self.wait(250)
        self.page.keyboard.type(text)
        self.page.keyboard.press("Enter")
        self.wait(350)

    def fit(self):
        self.page.get_by_role("button", name="Fit to window (⇧1)").click()
        self.wait(500)

    def no_toast(self):
        """Waits until transient messages are gone, so they do not cover the picture."""
        try:
            self.page.wait_for_selector(".toast", state="detached", timeout=9000)
        except Exception:
            pass

    def shot(self, name: str, clip=None, locator=None, pad: int = 0):
        path = OUT / f"{name}.png"
        if locator is not None:
            box = locator.bounding_box()
            clip = {
                "x": max(0, box["x"] - pad),
                "y": max(0, box["y"] - pad),
                "width": min(1440, box["width"] + 2 * pad),
                "height": min(900, box["height"] + 2 * pad),
            }
        if clip is not None:
            if clip["x"] + clip["width"] > 1440:
                clip["width"] = 1440 - clip["x"]
            if clip["y"] + clip["height"] > 900:
                clip["height"] = 900 - clip["y"]
            self.page.screenshot(path=str(path), clip=clip)
        else:
            self.page.screenshot(path=str(path))
        WRITTEN.append(path.name)
        print("  shot", path.name)


def map_clip(app, pad: int = 50, min_width: int = 0) -> dict:
    """The part of the sheet that holds the topics, with some air around it."""
    box = app.page.evaluate(
        """() => {
            const rs = [...document.querySelectorAll('[data-node]')].map(n => n.getBoundingClientRect())
            return [Math.min(...rs.map(r => r.left)), Math.min(...rs.map(r => r.top)),
                    Math.max(...rs.map(r => r.right)), Math.max(...rs.map(r => r.bottom))]
        }"""
    )
    x0, y0 = max(0, box[0] - pad), max(57, box[1] - pad)
    x1, y1 = min(1092, box[2] + pad), min(866, box[3] + pad)
    if x1 - x0 < min_width:
        x0 = max(0, x0 - (min_width - (x1 - x0)) / 2)
        x1 = min(1092, x0 + min_width)
    return {"x": x0, "y": y0, "width": x1 - x0, "height": y1 - y0}


SIDEBAR = {"x": 1092, "y": 56, "width": 348, "height": 810}
CANVAS = {"x": 0, "y": 56, "width": 1092, "height": 810}


def sample_image(path: Path):
    """A small floor plan drawn here, so the tutorials need no foreign picture."""
    from PIL import Image, ImageDraw

    img = Image.new("RGB", (640, 400), "#f4f1ea")
    d = ImageDraw.Draw(img)
    d.rectangle([40, 40, 600, 360], outline="#2b3445", width=6)
    d.line([320, 40, 320, 220], fill="#2b3445", width=4)
    d.line([40, 220, 420, 220], fill="#2b3445", width=4)
    d.rectangle([70, 70, 290, 190], fill="#cfe3f5", outline="#4a7fb5", width=3)
    d.rectangle([350, 70, 570, 190], fill="#d9ecd0", outline="#5d9a4a", width=3)
    d.rectangle([70, 250, 390, 330], fill="#f7dcc4", outline="#c9772f", width=3)
    d.ellipse([470, 250, 550, 330], fill="#eadcf5", outline="#8a5fb5", width=3)
    img.save(path)


# --- 01 First map -------------------------------------------------------------


def t01(p):
    app = App(p, welcome_done=False)
    page = app.page
    app.shot("01-welcome")
    page.get_by_role("button", name="Got it").click()
    app.wait()

    # Typing replaces the text of the selected topic.
    page.locator("[data-node]").first.click()
    page.keyboard.type("Team offsite")
    page.keyboard.press("Enter")
    app.wait()
    app.add("Tab", "Venue")
    app.add("Enter", "Agenda")
    app.add("Enter", "Budget")
    app.node("Venue").click()
    app.add("Tab", "Shortlist")
    app.add("Enter", "Site visit")
    app.node("Agenda").click()
    app.add("Tab", "Workshop")
    app.add("Enter", "Dinner")
    app.wait(500)
    app.shot("01-topics", clip=map_clip(app))

    # Rename with F2.
    app.node("Budget").click()
    app.key("F2")
    page.keyboard.press(f"{MOD}+a")
    page.keyboard.type("Costs")
    app.wait(300)
    app.shot("01-rename", clip=map_clip(app))
    page.keyboard.press("Enter")
    app.wait()

    # Drag "Site visit" onto "Agenda".
    src = app.node("Site visit").bounding_box()
    dst = app.node("Agenda").bounding_box()
    page.mouse.move(src["x"] + src["width"] / 2, src["y"] + src["height"] / 2)
    page.mouse.down()
    page.mouse.move(dst["x"] + dst["width"] / 2 + 40, dst["y"] + dst["height"] + 14, steps=12)
    app.wait(300)
    app.shot("01-drag", clip=map_clip(app))
    page.mouse.up()
    app.wait(700)
    nodes = sheet()["nodes"]
    agenda = next(n for n in nodes.values() if n["text"] == "Agenda")
    visit = next(n for n in nodes.values() if n["text"] == "Site visit")
    assert visit["parent"] == agenda["id"], "drag did not re-parent the topic"
    app.shot("01-dragged", clip=map_clip(app))

    # Undo and redo.
    page.get_by_role("button", name="Undo (⌘Z)").click()
    app.wait(500)
    assert next(n for n in sheet()["nodes"].values() if n["text"] == "Site visit")["parent"] != agenda["id"]
    page.get_by_role("button", name="Redo (⇧⌘Z)").click()
    app.wait(500)
    app.shot("01-undo", clip={"x": 0, "y": 0, "width": 860, "height": 56})

    # Layouts.
    page.keyboard.press("Escape")
    page.get_by_label("Layout").select_option(label="Org chart")
    app.wait(900)
    app.fit()
    app.shot("01-layout-org", clip=map_clip(app))
    page.get_by_label("Layout").select_option(label="Tree to the right")
    app.wait(900)
    app.fit()
    app.shot("01-layout-tree", clip=map_clip(app))
    page.get_by_label("Layout").select_option(label="Mind map")
    app.wait(900)
    app.fit()
    app.shot("01-fit")
    app.close()


# --- 02 Notes, tasks, people ---------------------------------------------------


def build_plan(app):
    """The "Project plan" template with two people; used by tutorials 02 and 03 and the README."""
    page = app.page
    app.new_from("Project plan")
    app.tab("People")
    for name in ["Anna Keller", "Ben Okafor"]:
        page.get_by_placeholder("New person: name + Enter").fill(name)
        page.keyboard.press("Enter")
        app.wait(300)


def t02(p):
    app = App(p)
    page = app.page
    build_plan(app)

    # People directory: e-mail and role for Anna.
    page.locator(".person-row").first.click()
    app.wait(300)
    fields = page.locator(".sidebar label.field input")
    fields.nth(1).fill("anna.keller@example.org")
    fields.nth(1).press("Tab")
    fields.nth(2).fill("Project lead")
    fields.nth(2).press("Tab")
    app.wait(400)
    app.shot("02-people", clip={**SIDEBAR, "height": 500})

    # Note with the formatting buttons and the preview.
    app.node("Milestones").click()
    app.tab("Topic")
    page.get_by_role("button", name="Add note").click()
    note = page.locator("textarea.note-editor")
    note.click()
    page.keyboard.type("Dates")
    page.get_by_role("button", name="Heading").click()
    app.wait(250)
    page.keyboard.press(f"{MOD}+ArrowDown")
    page.keyboard.type("\nAgreed with the sponsor on 12 January. Delivery is fixed.")
    app.wait(150)
    # Select the last three words and make them bold.
    for _ in range(18):
        page.keyboard.press("Shift+ArrowLeft")
    page.get_by_role("button", name="Bold").click()
    app.wait(250)
    page.keyboard.press(f"{MOD}+ArrowDown")
    page.keyboard.type("\nConfirm the acceptance date")
    page.get_by_role("button", name="Checklist").click()
    app.wait(400)
    print("  note:", repr(note.input_value()))
    app.shot("02-note", clip=SIDEBAR)
    page.keyboard.press(f"{MOD}+Enter")
    app.wait(500)

    # Tag, responsible person, link, attachment.
    page.get_by_placeholder("Tag + Enter").fill("q1")
    page.keyboard.press("Enter")
    app.wait(300)
    page.get_by_label("Responsible person").select_option(label="Anna Keller")
    app.wait(400)
    page.get_by_placeholder("Web address or e-mail").fill("example.org/plan")
    page.keyboard.press("Enter")
    app.wait(400)
    picture = WORK / "floor-plan.png"
    sample_image(picture)
    app.node("Team").click()
    app.wait(300)
    page.locator(".sidebar input[type=file]").set_input_files(str(picture))
    app.wait(1200)
    app.node("Milestones").click()
    app.wait(400)
    app.shot("02-topic-details", clip=SIDEBAR)
    page.keyboard.press("Escape")
    app.wait(300)
    app.shot("02-map-badges", clip=map_clip(app))

    # Tasks: status, priority, due date, assignee.
    app.node("Concept").click()
    app.wait(300)
    page.get_by_label("Status").select_option(label="In progress")
    app.wait(300)
    page.locator(".sidebar label", has_text="Priority").locator("select").select_option("1")
    app.wait(300)
    page.locator(".sidebar label", has_text="Due").locator("input").fill("2027-01-29")
    page.keyboard.press("Tab")
    app.wait(300)
    page.get_by_label("Assign").select_option(label="Anna Keller")
    app.wait(300)
    app.node("Delivery").click()
    app.wait(300)
    page.get_by_label("Assign").select_option(label="Ben Okafor")
    app.wait(300)
    # A topic that is not a task yet.
    app.node("Risk 1").click()
    app.wait(300)
    page.locator(".sidebar label", has_text="Is a task").locator("input").click()
    app.wait(400)
    app.node("Concept").click()
    app.wait(400)
    app.shot("02-task", clip=SIDEBAR)

    # The picture at the top of the README: the whole window with a topic selected.
    app.node("Milestones").click()
    app.wait(400)
    app.shot("readme-overview")

    # Find what Anna is responsible for.
    app.tab("People")
    page.locator(".person-row").first.click()
    app.wait(300)
    page.get_by_role("button", name="Show topics they are responsible for").click()
    app.wait(800)
    print("  search:", page.get_by_label("Search").input_value())
    app.shot("02-search-owner")
    page.get_by_label("Search").fill("")
    page.keyboard.press("Escape")
    app.wait(300)

    # The task list with its filters.
    app.tab("Tasks")
    page.get_by_label("Person").select_option(label="Anna Keller")
    app.wait(500)
    app.shot("02-task-list", clip={**SIDEBAR, "height": 280})

    # A Kanban board: a card moved to another column, then filtered by person.
    app.new_from("Kanban board")
    a, b = app.node("Get quotes").bounding_box(), app.node("In progress").bounding_box()
    page.mouse.move(a["x"] + a["width"] / 2, a["y"] + a["height"] / 2)
    page.mouse.down()
    for i in range(1, 11):
        page.mouse.move(a["x"] + a["width"] / 2 + (b["x"] - a["x"]) * i / 10, a["y"] + a["height"] / 2 + (b["y"] - a["y"]) * i / 10)
    page.mouse.move(b["x"] + b["width"] / 2, b["y"] + b["height"] / 2)
    page.mouse.up()
    app.wait(700)
    app.tab("Topic")
    page.get_by_role("toolbar", name="Filter the board").get_by_role("button", name="Anna", exact=True).click()
    app.wait(500)
    app.shot("02-kanban")
    app.close()
    calendar_shots(p)


def calendar_shots(p):
    """The task calendar with tasks of the map and of a note, and the note they are written in."""
    from datetime import date, timedelta

    monday = date.today() - timedelta(days=date.today().weekday())
    day = lambda n: (monday + timedelta(days=n)).isoformat()
    folder = WORK / "Notes with tasks"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "Offsite.md").write_text(
        "# Offsite\n\nWe agreed on the venue; the caterer is still open.\n\n"
        f"- [ ] Book the venue @Anna #venue !1 +Offsite ~Logistics 📅 {day(1)}\n"
        f"- [/] Compare caterers @Ben +Offsite ~Budget 📅 {day(3)}\n"
        "- [x] Send the invitation +Offsite\n- Ask the team for topics\n",
        encoding="utf-8",
    )
    app = App(p)
    page = app.page
    page.evaluate("path => localStorage.setItem('vault.path', path)", str(folder))
    page.reload()
    page.wait_for_selector("[data-node]")
    app.new_from("Kanban board")
    page.get_by_role("button", name="Task calendar", exact=True).click()
    page.wait_for_selector(f'.cal-day[data-day="{day(1)}"] .cal-task')
    for text, n in (("Get quotes", 2), ("Write the draft", 4)):
        chip = page.locator(".cal-unscheduled .cal-task", has=page.locator(".cal-text", has_text=text)).first
        if chip.count():
            chip.drag_to(page.locator(f'.cal-day[data-day="{day(n)}"]'))
            app.wait(400)
    app.shot("02-calendar")

    # The note the tasks are written in, with a plain list item marked to become a task.
    page.get_by_role("button", name="Notes (").click()
    page.wait_for_selector(".notes-tree")
    page.locator(".notes-tree .tree-row[title='Offsite']").click()
    page.wait_for_function("document.querySelector('.note-edit textarea')?.value.includes('Ask the team')")
    page.locator(".note-edit textarea").evaluate("el => { const part = '- Ask the team for topics'; const i = el.value.indexOf(part); el.focus(); el.setSelectionRange(i, i + part.length) }")
    page.get_by_role("button", name="Make a task").click()
    app.wait(400)
    app.shot("02-note-tasks")
    app.close()


# --- 03 Format and present -----------------------------------------------------


def t03(p):
    app = App(p)
    page = app.page
    build_plan(app)
    app.tab("Format")

    # Colour scheme for the whole document.
    page.locator(".theme-card", has_text="Ocean").click()
    app.wait(700)
    app.shot("03-theme")

    # Shape, template and fill of one topic.
    app.node("Goals").click()
    app.wait(300)
    page.get_by_role("radio", name="Hexagon").click()
    app.wait(400)
    page.get_by_role("button", name="Hexagon – filled").click()
    app.wait(400)
    app.shot("03-format-panel", clip={**SIDEBAR, "height": 560})
    page.get_by_role("button", name="Colour: Scheme colours and recently used").first.click()
    app.wait(400)
    pop = page.locator(".palette-pop").bounding_box()
    app.shot("03-colours", clip={"x": 1092, "y": pop["y"] - 110, "width": 348, "height": pop["height"] + 150})
    page.locator(".palette-pop .palette-color").nth(2).click()
    app.wait(400)

    # Copy the format to another topic.
    page.get_by_role("button", name="Copy format").click()
    app.wait(300)
    app.node("Risks").click()
    page.get_by_role("button", name="Paste format").click()
    app.wait(500)
    app.no_toast()
    app.shot("03-copy-format", clip=map_clip(app))

    # Save the format as a template of your own.
    page.get_by_role("button", name="Save as template").click()
    app.wait(400)
    page.get_by_placeholder("Template name").fill("Highlight")
    page.keyboard.press("Enter")
    app.wait(500)
    app.shot("03-save-template", clip={**SIDEBAR, "height": 480})

    # Presentation: branch by branch.
    page.keyboard.press("Escape")
    page.get_by_role("button", name="Present: show branches step by step (⇧⌘P)").click()
    app.wait(900)
    app.key("ArrowRight", "ArrowRight")
    app.wait(900)
    app.shot("03-present")
    page.get_by_role("button", name="End (Esc)").click()
    app.wait(600)

    # Overview map.
    page.keyboard.press(f"{MOD}+Equal")
    page.keyboard.press(f"{MOD}+Equal")
    app.wait(600)
    app.shot("03-overview", clip={"x": 560, "y": 500, "width": 532, "height": 366})
    app.fit()

    # Export.
    page.keyboard.press(f"{MOD}+e")
    app.wait(1500)
    dialog = page.get_by_role("dialog")
    app.shot("03-export-pdf", locator=dialog, pad=12)
    for fmt, ext in [("PDF", "pdf"), ("PNG", "png"), ("Markdown", "md")]:
        dialog.get_by_role("radio", name=fmt, exact=True).click()
        app.wait(1200)
        if fmt == "PNG":
            app.shot("03-export-png", locator=dialog, pad=12)
        target = WORK / f"project-plan.{ext}"
        app.answers.append(str(target))
        dialog.get_by_role("button", name="Export …").click()
        for _ in range(40):
            app.wait(500)
            if target.exists() and target.stat().st_size > 0:
                break
        assert target.exists() and target.stat().st_size > 0, f"export to {fmt} wrote nothing"
        app.wait(500)
        print(f"  exported {target.name}: {target.stat().st_size} bytes")
        if not dialog.is_visible():
            page.keyboard.press(f"{MOD}+e")
            app.wait(1500)
    app.close()


# --- 04 BPMN and ArchiMate ------------------------------------------------------


def drag_from_palette(app, label: str, x: float, y: float, name: str):
    """Drags an element from the palette onto the sheet and names it."""
    page = app.page
    page.get_by_placeholder("Find element …").fill(label)
    app.wait(300)
    box = page.locator(".notation-item", has_text=label).first.bounding_box()
    page.mouse.move(box["x"] + 40, box["y"] + box["height"] / 2)
    page.mouse.down()
    page.mouse.move(300, y - 60, steps=5)
    page.mouse.move(x, y, steps=10)
    app.wait(200)
    page.mouse.up()
    app.wait(600)
    page.keyboard.type(name)
    page.keyboard.press("Enter")
    app.wait(400)
    page.get_by_placeholder("Find element …").fill("")
    app.wait(200)


def connect(app, a: str, b: str, relationship: str):
    page = app.page
    before = len(sheet()["edges"])
    app.node(a).click()
    app.node(b).click(modifiers=["Shift"])
    app.wait(200)
    page.get_by_role("button", name="Connect two selected topics (⌘L)").click()
    app.wait(700)
    assert len(sheet()["edges"]) == before + 1, "no connection was created"
    page.get_by_label("Relationship", exact=True).select_option(label=relationship)
    app.wait(600)


def t04(p):
    app = App(p)
    page = app.page

    # BPMN from the template.
    app.new_from("BPMN process")
    app.shot("04-bpmn-template")

    drag_from_palette(app, "Data store", 470, 532, "Stock")
    connect(app, "Pick goods", "Stock", "Data association")
    app.shot("04-bpmn-connect")
    kinds = [e["kind"] for e in sheet()["edges"].values()]
    assert "bpmn.data_association" in kinds, kinds

    # Tab adds and connects the next element; after an end event that is a rule hint.
    page.keyboard.press("Escape")
    app.node("Order refused").click()
    app.add("Tab", "Archive")
    app.wait(500)
    assert page.locator(".notation-problems").count() == 1, "expected a rule hint"
    page.locator(".notation-problem").first.click()
    app.wait(500)
    app.shot("04-bpmn-hint")
    hint = page.locator(".notation-problems").inner_text()
    print("  hint:", hint.replace("\n", " "))

    # ArchiMate from the template.
    app.new_from("ArchiMate layered view")
    app.shot("04-archimate-template")
    drag_from_palette(app, "Node", 470, 586, "Server rack")
    connect(app, "Server rack", "Database service", "Realization")
    app.shot("04-archimate-connect")

    # BPMN and ArchiMate elements inside a mind map.
    app.new_from("Blank mind map")
    page.locator("[data-node]").first.click()
    page.keyboard.type("Order handling")
    page.keyboard.press("Enter")
    app.wait()
    app.add("Tab", "Process")
    app.add("Enter", "Systems")
    page.locator("button.tool", has_text="Elements").click()
    app.wait(400)
    app.node("Process").click()
    page.locator(".notation-item", has_text="User task").first.click()
    app.wait(500)
    page.keyboard.type("Check order")
    page.keyboard.press("Enter")
    app.wait(400)
    app.node("Process").click()
    page.locator(".notation-item", has_text="Service task").first.click()
    app.wait(500)
    page.keyboard.type("Start shipping")
    page.keyboard.press("Enter")
    app.wait(400)
    page.locator(".notation-panel").get_by_text("ArchiMate", exact=True).click()
    app.wait(400)
    app.node("Systems").click()
    page.get_by_placeholder("Find element …").fill("Application Component")
    app.wait(300)
    page.locator(".notation-item", has_text="Application Component").first.click()
    app.wait(500)
    page.keyboard.type("Shop system")
    page.keyboard.press("Enter")
    app.wait(400)
    page.get_by_placeholder("Find element …").fill("")
    # Turn an ordinary topic into an element.
    app.node("Shop system").click()
    app.add("Enter", "Warehouse database")
    page.get_by_label("Type", exact=True).select_option(label="Data Object")
    app.wait(600)
    kinds = sorted(n["kind"] for n in sheet()["nodes"].values() if n.get("kind"))
    print("  element kinds on the mind map:", kinds)
    assert len(kinds) == 4, kinds
    app.fit()
    app.shot("04-mindmap-elements")
    app.close()


# --- 05 Tables -------------------------------------------------------------------


def table_of(text_in_title: str) -> list:
    node = next(n for n in sheet()["nodes"].values() if n.get("table") and n["text"] == text_in_title)
    return node["table"]["rows"]


def t05(p):
    app = App(p)
    page = app.page
    page.locator("[data-node]").first.click()
    page.keyboard.type("Team offsite")
    page.keyboard.press("Enter")
    app.wait()

    # Insert a table below the selected topic and name it.
    page.get_by_role("button", name="Insert a table").first.click()
    app.wait(700)
    app.key("F2")
    page.keyboard.press(f"{MOD}+a")
    page.keyboard.type("Venues")
    page.keyboard.press("Enter")
    app.wait(500)
    app.tab("Topic")
    app.fit()
    app.shot("05-insert")

    # Edit cells on the sheet: double-click, Enter goes down, Tab goes right.
    page.locator('[data-cell="0|0"]').dblclick()
    app.wait(300)
    page.keyboard.press(f"{MOD}+a")
    page.keyboard.type("Venue")
    page.keyboard.press("Tab")
    app.wait(200)
    page.keyboard.press(f"{MOD}+a")
    page.keyboard.type("Seats")
    page.keyboard.press("Tab")
    app.wait(200)
    page.keyboard.press(f"{MOD}+a")
    page.keyboard.type("Price per day")
    page.keyboard.press("Enter")
    app.wait(200)
    page.keyboard.press("Escape")
    app.wait(300)
    page.locator('[data-cell="1|0"]').dblclick()
    app.wait(300)
    page.keyboard.type("Lake hotel")
    page.keyboard.press("Enter")
    app.wait(200)
    page.keyboard.type("Old mill")
    app.wait(300)
    app.shot("05-edit-cell", clip=map_clip(app, pad=40))
    page.keyboard.press("Enter")
    app.wait(400)
    rows = table_of("Venues")
    print("  table after typing:", rows)
    assert rows[0] == ["Venue", "Seats", "Price per day"] and rows[2][0] == "Old mill", rows

    # Rows and columns in the Topic tab.
    app.node("Venues").click(position={"x": 30, "y": 12})
    app.wait(300)
    page.get_by_label("Row 3, Column 1").click()
    page.get_by_role("button", name="Row below").click()
    app.wait(300)
    page.get_by_label("Row 1, Column 3").click()
    page.get_by_role("button", name="Column right").click()
    app.wait(300)
    page.get_by_label("Row 1, Column 4").fill("Distance")
    page.get_by_label("Row 1, Column 4").press("Tab")
    app.wait(400)
    rows = table_of("Venues")
    assert len(rows) == 4 and len(rows[0]) == 4, rows
    section = page.locator(".sidebar section", has=page.get_by_role("button", name="Remove table"))
    section.scroll_into_view_if_needed()
    app.wait(300)
    app.shot("05-rows-columns", locator=section, pad=6)

    # Paste a range copied from a spreadsheet (tab-separated text) into a cell.
    page.evaluate(
        "navigator.clipboard.writeText('Lake hotel\\t40\\t1,200\\t12 km\\nOld mill\\t25\\t800\\t30 km\\nCity loft\\t60\\t1,900\\t2 km')"
    )
    page.get_by_label("Row 2, Column 1").click()
    page.keyboard.press(f"{MOD}+v")
    app.wait(700)
    rows = table_of("Venues")
    print("  table after pasting:", rows)
    assert rows[3][0] == "City loft" and rows[1][3] == "12 km", rows
    page.keyboard.press("Escape")
    app.fit()
    app.shot("05-pasted")

    # Delete a column again.
    page.get_by_label("Row 1, Column 4").click()
    page.get_by_role("button", name="Delete column").click()
    app.wait(400)
    assert len(table_of("Venues")[0]) == 3
    app.close()


# --- 06 Projects and the notes folder ---------------------------------------------


def project_dialog(app):
    app.page.locator(".project-chip").click()
    app.wait(500)
    return app.page.get_by_role("dialog")


def t06(p):
    app = App(p)
    page = app.page
    folder = WORK / "Offsite 2027"

    page.locator("[data-node]").first.click()
    page.keyboard.type("Team offsite")
    page.keyboard.press("Enter")
    app.wait()
    app.add("Tab", "Venue")
    app.add("Enter", "Agenda")
    app.add("Enter", "Budget")
    page.keyboard.press("Escape")

    # The three ways of storing work.
    dialog = project_dialog(app)
    app.shot("06-three-ways", locator=dialog, pad=12)

    # Open (here: create) a project folder and save the map into it.
    app.answers.append(str(folder))
    dialog.get_by_role("button", name="Open or create a project folder …").click()
    app.wait(900)
    assert (folder / ".darulee" / "project.json").exists(), "project.json was not written"
    app.answers.append(str(folder / "Offsite plan.mindmap"))
    dialog.get_by_role("button", name="Save the current map in this project …").click()
    app.wait(900)
    assert (folder / "Offsite plan.mindmap").exists()
    app.shot("06-saved-in-project", locator=dialog, pad=12)
    dialog.get_by_role("button", name="Close").click()
    app.wait(300)

    # Notes of the project: Markdown files with [[links]].
    dialog = project_dialog(app)
    dialog.get_by_role("button", name="Show the project's notes").click()
    app.wait(800)
    page.get_by_role("button", name="New note", exact=True).click()
    page.get_by_role("menuitem", name="Blank").click()
    app.wait(500)
    text = page.get_by_label("Note text")
    text.click()
    page.keyboard.type("# Venue visit\n\nSeen on 14 January. Details are in [[Lake hotel]] and [[Old mill]].\n")
    app.wait(900)
    page.get_by_role("button", name="Rename", exact=True).click()
    app.wait(300)
    page.get_by_label("Rename", exact=True).fill("Venue visit")
    page.keyboard.press("Enter")
    app.wait(700)
    assert (folder / "Venue visit.md").exists(), "the note was not renamed"
    app.shot("06-notes", clip={"x": 0, "y": 0, "width": 1440, "height": 300})
    print("  notes folder:", sorted(f.name for f in folder.glob("*.md")))
    page.get_by_role("button", name="Notes (⌘⇧N)").click()
    app.wait(500)

    # A second map. Creating a new document leaves the project (see the tutorial),
    # so the folder is opened again before the map is saved into it.
    app.new_from("Project plan")
    dialog = project_dialog(app)
    if dialog.get_by_role("button", name="Open or create a project folder …").count():
        app.answers.append(str(folder))
        dialog.get_by_role("button", name="Open or create a project folder …").click()
        app.wait(900)
    app.answers.append(str(folder / "Budget.mindmap"))
    dialog.get_by_role("button", name="Save the current map in this project …").click()
    app.wait(900)
    assert (folder / "Budget.mindmap").exists()
    app.shot("06-project-folder", locator=dialog, pad=12)
    dialog.get_by_role("button", name="Close").click()
    app.wait(300)

    # Link a topic to another map of the project.
    app.node("Budget").click()
    app.tab("Topic")
    link = page.get_by_label("Link a map of the project")
    link.scroll_into_view_if_needed()
    print("  maps offered:", link.locator("option").all_text_contents())
    link.select_option(index=1)
    app.wait(600)
    section = page.locator(".sidebar section", has=page.get_by_placeholder("Web address or e-mail"))
    section.scroll_into_view_if_needed()
    app.wait(300)
    app.shot("06-link-map", locator=section, pad=6)

    # Pack the project into one file and unpack it elsewhere.
    page.get_by_role("button", name="Save (⌘S)").click()
    app.wait(600)
    packed = WORK / "Offsite 2027.mindproject"
    dialog = project_dialog(app)
    app.answers.append(str(packed))
    dialog.get_by_role("button", name="Pack as a project file …").click()
    app.wait(1200)
    assert packed.exists() and packed.stat().st_size > 0, "project file was not written"
    app.shot("06-packed")
    app.no_toast()
    unpacked = WORK / "Offsite 2027 copy"
    app.answers += [str(packed), str(unpacked)]
    if not dialog.is_visible():
        dialog = project_dialog(app)
    dialog.get_by_role("button", name="Open a project file …").click()
    app.wait(1500)
    assert (unpacked / "Budget.mindmap").exists(), "project file was not unpacked"
    print("  unpacked:", sorted(f.name for f in unpacked.iterdir()))
    if not dialog.is_visible():
        dialog = project_dialog(app)
    app.shot("06-unpacked", locator=dialog, pad=12)

    # Leave the project, so the next run starts without one.
    dialog.get_by_role("button", name="Leave project").click()
    app.wait(500)
    app.close()


# --- 07 Quick capture and clipboard -------------------------------------------------


def texts() -> list:
    return sorted(n["text"] for n in sheet()["nodes"].values())


def t07(p):
    app = App(p)
    page = app.page
    page.locator("[data-node]").first.click()
    page.keyboard.type("Team offsite")
    page.keyboard.press("Enter")
    app.wait()

    # Quick capture: one line per thought, Tab indents.
    page.keyboard.press(f"{MOD}+Shift+k")
    app.wait(500)
    dialog = page.get_by_role("dialog")
    box = dialog.locator("textarea")
    box.fill("Venue\n\tShortlist\n\tSite visit\nAgenda\n\tWorkshop\n\tDinner\nBudget")
    app.wait(400)
    app.shot("07-quick-capture", locator=dialog, pad=12)
    dialog.get_by_role("button", name="Add", exact=False).last.click()
    app.wait(900)
    assert "Site visit" in texts(), texts()
    app.fit()
    page.keyboard.press("Escape")
    app.shot("07-captured", clip=map_clip(app))
    app.no_toast()

    # Paste an indented list from the clipboard below the selected topic.
    page.evaluate("navigator.clipboard.writeText('Travel\\n\\tTrain tickets\\n\\tShuttle bus\\nRooms')")
    app.node("Budget").click()
    page.keyboard.press(f"{MOD}+v")
    app.wait(900)
    assert "Shuttle bus" in texts(), texts()
    app.fit()
    app.shot("07-pasted-list")
    app.no_toast()

    # Copy a branch and paste it elsewhere; duplicate a topic.
    app.node("Workshop").click()
    page.keyboard.press(f"{MOD}+c")
    app.wait(400)
    app.node("Venue").click()
    page.keyboard.press(f"{MOD}+v")
    app.wait(700)
    app.node("Dinner").click()
    page.keyboard.press(f"{MOD}+d")
    app.wait(700)
    assert texts().count("Workshop") == 2 and texts().count("Dinner") == 2, texts()
    app.node("Rooms").click()
    page.keyboard.press(f"{MOD}+x")
    app.wait(500)
    app.node("Venue").click()
    page.keyboard.press(f"{MOD}+v")
    app.wait(700)
    rooms = next(n for n in sheet()["nodes"].values() if n["text"] == "Rooms")
    venue = next(n for n in sheet()["nodes"].values() if n["text"] == "Venue")
    assert rooms["parent"] == venue["id"], "cut and paste did not move the topic"
    app.no_toast()
    app.fit()
    app.node("Budget").click(button="right")
    app.wait(400)
    app.shot("07-context-menu")
    page.keyboard.press("Escape")

    # Command palette.
    page.keyboard.press(f"{MOD}+k")
    app.wait(400)
    page.keyboard.type("appear")
    app.wait(400)
    app.shot("07-palette", clip={"x": 300, "y": 66, "width": 840, "height": 300})
    page.keyboard.press(f"{MOD}+a")
    page.keyboard.type("language")
    app.wait(400)
    app.shot("07-palette-language", clip={"x": 300, "y": 66, "width": 840, "height": 300})
    page.keyboard.press("Escape")
    app.wait(300)

    # Help with all shortcuts.
    page.get_by_role("button", name="Help and shortcuts").click()
    app.wait(500)
    app.shot("07-help", locator=page.get_by_role("dialog"), pad=12)
    page.keyboard.press("Escape")
    app.close()


TUTORIALS = {"07": t07, "06": t06, "05": t05, "04": t04, "03": t03, "01": t01, "02": t02}


def main() -> int:
    wanted = sorted(a for a in sys.argv[1:] if a in TUTORIALS) or sorted(TUTORIALS)
    OUT.mkdir(parents=True, exist_ok=True)
    # Snapshots left by an earlier run would open the recovery dialog over every picture.
    port = RPC.split(":")[-1].split("/")[0]
    recovery = Path(tempfile.gettempdir()) / f"mindmap-recovery-{port}"
    shutil.rmtree(recovery, ignore_errors=True)
    recovery.mkdir(exist_ok=True)
    shutil.rmtree(WORK, ignore_errors=True)
    WORK.mkdir(parents=True)
    try:
        with sync_playwright() as p:
            for key in wanted:
                print("tutorial", key)
                TUTORIALS[key](p)
    finally:
        shutil.rmtree(WORK, ignore_errors=True)
    print(f"{len(WRITTEN)} screenshots in {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
