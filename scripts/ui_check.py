#!/usr/bin/env python3
"""Drives the UI in a headless browser against the real Rust core via the dev
server, takes screenshots and reports console errors.

ENGINE=webkit is closest to Tauri on macOS, but needs the WebKit build that
matches the installed Python Playwright; the default is chromium.

Prerequisites (two terminals):
  cargo run -p mindmap-mcp --features devserver --bin devserver
  npm --prefix ui run dev

Usage: scripts/ui_check.py [output-dir]
"""

import json
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

# Where the UI and the core run; the defaults are those of `tauri dev`.
URL = os.environ.get("UI_URL", "http://localhost:5173/")
RPC_PORT = os.environ.get("RPC_PORT", "5174")

if RPC_PORT != "5174":
    # The scenarios call the core at the port of `tauri dev`; send those calls to the one in use.
    from playwright.sync_api import Page

    def _to_port(original):
        def call(self, expression, *args, **kwargs):
            return original(self, expression.replace("127.0.0.1:5174", f"127.0.0.1:{RPC_PORT}"), *args, **kwargs)
        return call

    for _name in ("evaluate", "wait_for_function"):
        setattr(Page, _name, _to_port(getattr(Page, _name)))
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/mindmap-ui-check")
OUT.mkdir(parents=True, exist_ok=True)
ENGINE = os.environ.get("ENGINE", "chromium")
MOD = "Meta" if sys.platform == "darwin" else "Control"


def main() -> int:
    # Snapshots left by earlier runs would open the recovery dialog over every scenario.
    import shutil, tempfile
    shutil.rmtree(Path(tempfile.gettempdir()) / f"mindmap-recovery-{RPC_PORT}", ignore_errors=True)
    (Path(tempfile.gettempdir()) / f"mindmap-recovery-{RPC_PORT}").mkdir(exist_ok=True)
    errors: list[str] = []
    with sync_playwright() as p:
        for scheme in ("light", "dark"):
            browser = getattr(p, ENGINE).launch()
            page = browser.new_page(viewport={"width": 1280, "height": 800}, color_scheme=scheme, locale="de-DE")
            page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
            page.on("console", lambda m: m.type == "error" and errors.append(f"[{scheme}] {m.text}"))
            page.on("pageerror", lambda e: errors.append(f"[{scheme}] {e}"))
            page.goto(URL)
            page.wait_for_selector("[data-node]")
            page.wait_for_timeout(300)
            shot = lambda name: page.screenshot(path=str(OUT / f"{scheme}-{name}.png"))
            shot("01-start")

            # Build a small map with the keyboard only.
            page.locator("[data-node]").first.click()
            for key, text in [
                ("Tab", "Ziele 2027"),
                ("Tab", "Umsatz +10 %"),
                ("Enter", "Neue Märkte in Europa und Asien erschließen, mit Partnern vor Ort"),
            ]:
                page.keyboard.press(key)
                page.keyboard.type(text)
                page.keyboard.press("Enter")
            page.keyboard.press("ArrowLeft")
            page.keyboard.press("ArrowLeft")
            for text in ["Risiken", "Team"]:
                page.keyboard.press("Tab")
                page.keyboard.type(text)
                page.keyboard.press("Enter")
                page.keyboard.press("ArrowLeft") if text == "Risiken" else None
            page.wait_for_timeout(300)
            count = page.locator("[data-node]").count()
            texts = sorted(page.evaluate(
                """() => Array.from(document.querySelectorAll('[data-node]')).map(n =>
                    Array.from(n.querySelectorAll('text')).map(t => t.textContent.trim()).filter(Boolean).join(' '))"""
            ))
            expected = sorted(["Zentrales Thema", "Ziele 2027", "Umsatz +10 %",
                               "Neue Märkte in Europa und Asien erschließen, mit Partnern vor Ort", "Risiken", "Team"])
            joined = [t for t in texts]
            for want in expected:
                if not any(want.replace(" ", "") == t.replace(" ", "") for t in joined):
                    errors.append(f"[{scheme}] missing topic text: {want!r}; found {joined!r}")
            shot("02-built")

            page.keyboard.press(f"{MOD}+z")
            page.wait_for_timeout(200)
            after_undo = page.locator("[data-node]").count()
            page.keyboard.press(f"{MOD}+Shift+z")
            page.wait_for_timeout(200)
            after_redo = page.locator("[data-node]").count()

            # Zoom out with Ctrl+wheel (pinch) around the centre.
            page.mouse.move(640, 400)
            page.keyboard.down("Control")
            for _ in range(6):
                page.mouse.wheel(0, 40)
            page.keyboard.up("Control")
            page.wait_for_timeout(200)
            shot("03-zoomed-out")

            # Pan far away: the content disappears and "back to content" appears.
            for _ in range(30):
                page.mouse.wheel(4000, 4000)
            page.wait_for_timeout(200)
            back = page.get_by_text("Zurück zum Inhalt").count()
            shot("04-far-away")
            if back:
                page.get_by_text("Zurück zum Inhalt").click()
                page.wait_for_timeout(200)
            shot("05-back")

            print(f"{scheme}: nodes after build={count}, undo={after_undo}, redo={after_redo}, back-button={back}")
            if not (count == 6 and after_undo == 5 and after_redo == 6 and back == 1):
                errors.append(f"[{scheme}] unexpected counts")
            browser.close()

        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1280, "height": 800}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[mouse] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[mouse] {e}"))
        mouse_scenario(page, errors)
        browser.close()

        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1280, "height": 800}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[board] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[board] {e}"))
        board_scenario(page, errors)
        browser.close()

        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1400, "height": 860}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[format] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[format] {e}"))
        format_scenario(page, errors)
        browser.close()

        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1400, "height": 860}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[layout] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[layout] {e}"))
        layout_scenario(page, errors)
        browser.close()

        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1440, "height": 880}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[knowledge] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[knowledge] {e}"))
        knowledge_scenario(page, errors)
        browser.close()

        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1440, "height": 880}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[media] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[media] {e}"))
        media_scenario(page, errors)
        browser.close()

        # Fake camera/microphone, permission prompts accepted automatically.
        browser = getattr(p, ENGINE).launch(args=["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"])
        page = browser.new_page(viewport={"width": 1440, "height": 880}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[record] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[record] {e}"))
        record_scenario(page, errors)
        browser.close()

        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[export] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[export] {e}"))
        export_scenario(page, errors)
        browser.close()

        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[mcp] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[mcp] {e}"))
        mcp_scenario(page, errors)
        browser.close()

        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[notation] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[notation] {e}"))
        notation_scenario(page, errors)
        browser.close()

        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[kanban] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[kanban] {e}"))
        kanban_scenario(page, errors)
        browser.close()

        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[notes] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[notes] {e}"))
        notes_scenario(page, errors)
        browser.close()

        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[files] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[files] {e}"))
        files_scenario(page, errors)
        browser.close()

        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[learn] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[learn] {e}"))
        learn_scenario(page, errors)
        browser.close()

        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[ai] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[ai] {e}"))
        ai_scenario(page, errors)
        browser.close()

        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[calendar] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[calendar] {e}"))
        calendar_scenario(page, errors)
        browser.close()

        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[properties] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[properties] {e}"))
        properties_scenario(page, errors)
        browser.close()

        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[note tasks] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[note tasks] {e}"))
        note_tasks_scenario(page, errors)
        browser.close()

        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[note format] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[note format] {e}"))
        note_format_scenario(page, errors)
        browser.close()

        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[subtasks] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[subtasks] {e}"))
        subtasks_scenario(page, errors)
        browser.close()

        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[places] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[places] {e}"))
        places_scenario(page, errors)
        browser.close()

        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[sheet view] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[sheet view] {e}"))
        sheet_view_scenario(page, errors)
        browser.close()


        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[right drag] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[right drag] {e}"))
        right_drag_scenario(page, errors)
        browser.close()


        browser = getattr(p, ENGINE).launch()
        page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="de-DE")
        page.add_init_script("localStorage.getItem('welcome') || localStorage.setItem('welcome', 'done')")
        page.on("console", lambda m: m.type == "error" and errors.append(f"[outline wrap] {m.text}"))
        page.on("pageerror", lambda e: errors.append(f"[outline wrap] {e}"))
        outline_wrap_scenario(page, errors)
        browser.close()

    for e in errors:
        print("CONSOLE ERROR:", e)
    print("screenshots in", OUT)
    return 1 if errors else 0


def core_state(page):
    """Reads the document straight from the Rust core via the dev server."""
    return page.evaluate(
        """() => fetch('http://127.0.0.1:5174/rpc', {method: 'POST', body: JSON.stringify({method: 'state'})}).then(r => r.json())"""
    )


def node_by_text(page, text):
    return page.locator("[data-node]", has=page.locator(f"text={text}")).first


def drag(page, src, dst):
    a, b = src.bounding_box(), dst.bounding_box()
    page.mouse.move(a["x"] + a["width"] / 2, a["y"] + a["height"] / 2)
    page.mouse.down()
    steps = [(a["x"] + (b["x"] - a["x"]) * t / 10 + a["width"] / 2, a["y"] + (b["y"] - a["y"]) * t / 10 + a["height"] / 2) for t in range(1, 11)]
    for x, y in steps:
        page.mouse.move(x, y)
    page.mouse.move(b["x"] + b["width"] / 2, b["y"] + b["height"] / 2)
    page.mouse.up()


def board_scenario(page, errors):
    """Presenting with tabs shown, the frame menu, the search results inside the window."""
    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[board] {what}")

    page.goto(URL)
    page.wait_for_selector("[data-node]")
    page.wait_for_timeout(400)
    root = page.locator("[data-node]").first
    root.click()
    for text in ["Eins", "Zwei"]:
        page.keyboard.press("Tab"); page.keyboard.type(text); page.keyboard.press("Enter"); page.keyboard.press("Escape"); root.click()
    # A second sheet: the tabs appear, which once squeezed the presentation to nothing.
    page.locator(".sheet-tab.add", has_text="BPMN").first.click()
    page.wait_for_timeout(600)
    page.locator(".sheet-tab").first.click()
    page.wait_for_timeout(600)
    check(page.locator(".tabbar").count() == 1, "tabs shown with two sheets")
    page.keyboard.press("Meta+Shift+p" if sys.platform == "darwin" else "Control+Shift+p")
    page.wait_for_timeout(900)
    canvas = page.evaluate("() => document.querySelector('.canvas').getBoundingClientRect().height")
    bar = page.evaluate("() => { const r = document.querySelector('.present-bar').getBoundingClientRect(); return [r.top, r.bottom] }")
    check(canvas > 700, f"presenting with tabs: the map has the window's height ({canvas:.0f})")
    check(bar[0] >= 0 and bar[1] <= 800, "presenting with tabs: the control bar is inside the window")
    page.keyboard.press("Escape")
    page.wait_for_timeout(400)
    # A frame around the two subtopics, removed from its menu: the topics stay.
    a = page.locator("[data-node]", has_text="Eins").first
    b = page.locator("[data-node]", has_text="Zwei").first
    a.click(); b.click(modifiers=["Shift"])
    page.keyboard.press("Meta+g" if sys.platform == "darwin" else "Control+g")
    page.wait_for_timeout(500)
    page.keyboard.press("Escape")
    title = page.locator("[data-frame]").first.bounding_box()
    page.mouse.click(title["x"] + title["width"] - 12, title["y"] + title["height"] / 2, button="right")
    page.wait_for_timeout(300)
    page.get_by_role("menuitem", name="Rahmen entfernen (Inhalt bleibt)").click()
    page.wait_for_timeout(500)
    check(page.locator("[data-frame]").count() == 0 and page.locator("[data-node]", has_text="Eins").count() == 1, "removing a frame from its menu keeps its topics")
    # The search results hang from the search field and stay inside the window.
    page.keyboard.press("Meta+f" if sys.platform == "darwin" else "Control+f")
    page.keyboard.type("Ein")
    page.wait_for_timeout(500)
    right = page.evaluate("() => { const e = document.querySelector('.search-results'); return e ? e.getBoundingClientRect().right : null }")
    check(right is not None and right <= page.viewport_size["width"], f"search results inside the window ({right})")
    page.keyboard.press("Escape")

    # Marking a branch as a task makes every topic below it a subtask; one undo takes it back.
    def tasks():
        sheet = core_state(page)["document"]["sheets"][0]
        return {n["text"] for n in sheet["nodes"].values() if n["task"]}
    eins = page.locator("[data-node]", has_text="Eins").first
    eins.click()
    page.keyboard.press("Tab"); page.keyboard.type("Unter"); page.keyboard.press("Enter"); page.keyboard.press("Escape")
    page.locator("[data-node]", has_text="Unter").first.click()
    page.keyboard.press("Tab"); page.keyboard.type("Tief"); page.keyboard.press("Enter"); page.keyboard.press("Escape")
    page.wait_for_timeout(300)
    page.locator("[data-node]", has_text="Eins").first.click(button="right")
    page.get_by_role("menuitem", name="Als Aufgabe").click()
    page.wait_for_timeout(500)
    check({"Eins", "Unter", "Tief"} <= tasks() and "Zwei" not in tasks(), f"marking a branch as a task brings its subtasks ({sorted(tasks())})")
    page.keyboard.press("Escape")
    page.locator("[data-node]", has_text="Unter").first.click()
    page.keyboard.press("Tab"); page.keyboard.type("Neu"); page.keyboard.press("Enter"); page.keyboard.press("Escape")
    page.wait_for_timeout(500)
    check("Neu" in tasks(), "a new topic under a task is a subtask")
    page.locator("[data-node]", has_text="Zwei").first.click()
    page.keyboard.press("Tab"); page.keyboard.type("Frei"); page.keyboard.press("Enter"); page.keyboard.press("Escape")
    page.wait_for_timeout(500)
    check("Frei" not in tasks(), "a new topic under a plain topic stays a topic")
    undo = "Meta+z" if sys.platform == "darwin" else "Control+z"
    for _ in range(2):  # "Frei", then "Neu" with its task
        page.keyboard.press(undo)
        page.wait_for_timeout(300)
    before = tasks()
    page.keyboard.press(undo)
    page.wait_for_timeout(300)
    check(before == {"Eins", "Unter", "Tief"} and not tasks(), f"one undo takes the whole marked branch back ({sorted(before)} → {sorted(tasks())})")


def mouse_scenario(page, errors):
    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[mouse] {what}")

    page.goto(URL)
    page.wait_for_selector("[data-node]")
    # This scenario checks free positioning; automatic layouts have their own.
    page.get_by_label("Anordnung").select_option("free")
    page.locator("[data-node]").first.click()
    for key, text in [("Tab", "Alpha"), ("ArrowLeft", None), ("Tab", "Beta"), ("ArrowRight", None), ("ArrowRight", None), ("Tab", "Alpha eins")]:
        page.keyboard.press(key)
        if text:
            page.keyboard.type(text)
            page.keyboard.press("Enter")
    page.wait_for_timeout(300)
    names = lambda: {n["text"]: n for n in core_state(page)["document"]["sheets"][0]["nodes"].values()}
    nodes = names()
    check(set(nodes) == {"Zentrales Thema", "Alpha", "Beta", "Alpha eins"}, f"keyboard built tree {sorted(nodes)}")
    check(nodes["Alpha eins"]["parent"] == nodes["Alpha"]["id"], "Alpha eins is child of Alpha")

    # Connect two topics with shift-click + Cmd+L.
    node_by_text(page, "Alpha eins").click()
    node_by_text(page, "Beta").click(modifiers=["Shift"])
    page.keyboard.press(f"{MOD}+l")
    page.wait_for_timeout(200)
    check(page.locator("[data-edge]").count() == 1, "cross-link created")

    # Collapse Alpha: its child and the cross-link disappear.
    node_by_text(page, "Alpha").click()
    page.keyboard.press("/")
    page.wait_for_timeout(200)
    check(page.locator("[data-node]").count() == 3 and page.locator("[data-edge]").count() == 0, "collapse hides subtree and its links")
    page.screenshot(path=str(OUT / "mouse-01-collapsed.png"))
    page.keyboard.press("/")
    page.wait_for_timeout(200)
    check(page.locator("[data-node]").count() == 4, "expand shows subtree again")

    # Drag Beta onto Alpha: becomes its child.
    page.mouse.click(5, 300)
    drag(page, node_by_text(page, "Beta"), node_by_text(page, "Alpha"))
    page.wait_for_timeout(300)
    nodes = names()
    check(nodes["Beta"]["parent"] == nodes["Alpha"]["id"], "drag onto topic reparents")
    page.screenshot(path=str(OUT / "mouse-02-reparented.png"))
    page.keyboard.press(f"{MOD}+z")
    page.wait_for_timeout(200)
    nodes = names()
    check(nodes["Beta"]["parent"] == nodes["Zentrales Thema"]["id"], "undo restores parent and position in one step")

    # Plain drag moves a topic with its subtree.
    before = names()
    alpha = node_by_text(page, "Alpha").bounding_box()
    page.mouse.move(alpha["x"] + 10, alpha["y"] + 10)
    page.mouse.down()
    page.mouse.move(alpha["x"] + 60, alpha["y"] + 130, steps=8)
    page.mouse.up()
    page.wait_for_timeout(200)
    after = names()
    da = after["Alpha"]["position"]["y"] - before["Alpha"]["position"]["y"]
    db = after["Alpha eins"]["position"]["y"] - before["Alpha eins"]["position"]["y"]
    check(abs(da - 120) < 1 and abs(db - 120) < 1, f"drag moves subtree (dy={da:.1f}, child dy={db:.1f})")

    # Snapping: dropped almost level with another topic, it aligns exactly.
    beta = node_by_text(page, "Beta").bounding_box()
    alpha = node_by_text(page, "Alpha").bounding_box()
    page.mouse.move(beta["x"] + 10, beta["y"] + 10)
    page.mouse.down()
    page.mouse.move(beta["x"] + 10 + 30, alpha["y"] + 10 + 4, steps=10)
    guides = page.locator(".guide").count()
    page.mouse.up()
    page.wait_for_timeout(300)
    nodes = names()
    check(guides >= 1 and abs(nodes["Beta"]["position"]["y"] - nodes["Alpha"]["position"]["y"]) < 1e-6, f"drag snaps to the other topic with a guide ({guides} guides)")
    page.keyboard.press(f"{MOD}+z")
    page.wait_for_timeout(200)

    # Rubber-band select everything, delete, undo.
    page.mouse.move(20, 60)
    page.mouse.down()
    page.mouse.move(1260, 740, steps=6)
    page.mouse.up()
    check(page.locator(".selection-ring").count() == 4, "rubber band selects all topics")
    page.keyboard.press("Backspace")
    page.wait_for_timeout(200)
    check(page.locator("[data-node]").count() == 0, "delete removes selection")
    page.keyboard.press(f"{MOD}+z")
    page.wait_for_timeout(200)
    check(page.locator("[data-node]").count() == 4 and page.locator("[data-edge]").count() == 1, "undo restores topics and link")

    # Double-click empty canvas creates a floating topic.
    page.mouse.dblclick(200, 650)
    page.keyboard.type("Frei")
    page.keyboard.press("Enter")
    page.wait_for_timeout(200)
    nodes = names()
    check("Frei" in nodes and nodes["Frei"]["parent"] is None, "double-click creates floating topic")

    # New sheet.
    page.get_by_role("button", name="Blatt hinzufügen").click()
    page.wait_for_timeout(200)
    check(page.locator(".sheet-tab:not(.add)").count() == 2 and page.get_by_text("Doppelklick irgendwo").count() == 1, "new empty sheet")
    page.screenshot(path=str(OUT / "mouse-03-new-sheet.png"))


def format_scenario(page, errors):
    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[format] {what}")

    def state():
        return core_state(page)

    def by_text():
        return {n["text"]: n for n in state()["document"]["sheets"][0]["nodes"].values()}

    page.goto(URL)
    page.wait_for_selector("[data-node]")
    page.get_by_role("button", name="Neu (⌘N)").click()
    page.get_by_role("menuitem", name="Projektplan").click()
    page.wait_for_timeout(400)
    nodes = by_text()
    check({"Ziele", "Meilensteine", "Team", "Risiken", "Budget"} <= set(nodes), "project plan template")
    page.screenshot(path=str(OUT / "format-01-project-plan.png"))

    node_by_text(page, "Ziele").click()
    page.get_by_role("radio", name="Ellipse").click()
    page.wait_for_timeout(200)
    check(by_text()["Ziele"]["style"].get("shape") == "ellipse", "shape picker sets the shape")

    node_by_text(page, "Team").click()
    page.get_by_role("radio", name="Wolke").click()
    page.get_by_role("button", name="Wolke – weich").click()
    page.wait_for_timeout(200)
    check(by_text()["Team"]["template"] == "builtin:cloud:soft", "built-in template applied")

    node_by_text(page, "Risiken").click()
    node_by_text(page, "Budget").click(modifiers=["Shift"])
    check(page.get_by_text("2 ausgewählt").count() == 1, "panel shows multi-selection count")
    page.get_by_role("button", name="Kursiv").click()
    page.wait_for_timeout(200)
    nodes = by_text()
    check(nodes["Risiken"]["style"].get("italic") is True and nodes["Budget"]["style"].get("italic") is True, "italic on both selected topics")

    # Format one word while editing.
    count_before = len(by_text())
    node_by_text(page, "Konzept").dblclick()
    page.keyboard.press(f"{MOD}+a")
    page.keyboard.type("Wichtiger Punkt")
    page.keyboard.press("Home" if MOD == "Control" else "Meta+ArrowLeft")
    for _ in range(9):
        page.keyboard.press("Shift+ArrowRight")
    page.keyboard.press(f"{MOD}+b")
    page.wait_for_timeout(200)
    page.keyboard.press("Enter")
    page.wait_for_timeout(300)
    nodes = by_text()
    check(len(nodes) == count_before and "Konzept" not in nodes, "double-click edits the topic instead of creating a new one")
    node = nodes.get("Wichtiger Punkt")
    spans = node and node["spans"]
    check(spans == [{"start": 0, "end": 9, "style": {"bold": True}}], f"bold word via ⌘B while editing: {spans}")

    # Cross-link with a diamond at the start.
    node_by_text(page, "Ziele").click()
    node_by_text(page, "Team").click(modifiers=["Shift"])
    page.keyboard.press(f"{MOD}+l")
    page.wait_for_timeout(200)
    page.get_by_label("Anfang").select_option("diamond")
    page.wait_for_timeout(200)
    edge = list(state()["document"]["sheets"][0]["edges"].values())[0]
    check(edge["style"].get("arrow_start") == "diamond", "edge arrow start set")
    page.mouse.click(400, 700)
    page.keyboard.press("Escape")
    page.screenshot(path=str(OUT / "format-02-formatted.png"))

    for name, file in [("Nacht", "night"), ("Druckfreundlich", "print"), ("Hoher Kontrast", "contrast")]:
        page.get_by_role("button", name=name).click()
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / f"format-03-theme-{file}.png"))
    check(state()["document"]["theme"] == "contrast", "theme switched")
    page.keyboard.press(f"{MOD}+z")
    page.wait_for_timeout(200)
    check(state()["document"]["theme"] == "print", "undo reverts the theme")
    check(by_text()["Team"]["template"] == "builtin:cloud:soft", "overrides and templates survive theme changes")


def node_boxes(page):
    return page.evaluate("""() => Array.from(document.querySelectorAll('[data-node]')).map(n => {
        const p = n.querySelector('path'); const r = p.getBoundingClientRect();
        return { id: n.getAttribute('data-node'), x: r.x, y: r.y, w: r.width, h: r.height } })""")


def overlaps(boxes):
    out = []
    for i, a in enumerate(boxes):
        for b in boxes[i + 1:]:
            if a["x"] < b["x"] + b["w"] - 1 and b["x"] < a["x"] + a["w"] - 1 and a["y"] < b["y"] + b["h"] - 1 and b["y"] < a["y"] + a["h"] - 1:
                out.append((a["id"][:6], b["id"][:6]))
    return out


def layout_scenario(page, errors):
    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[layout] {what}")

    def sheet():
        return core_state(page)["document"]["sheets"][0]

    page.goto(URL)
    page.wait_for_selector("[data-node]")
    page.get_by_role("button", name="Neu (⌘N)").click()
    page.get_by_role("menuitem", name="Projektplan").click()
    page.wait_for_timeout(400)

    positions = {}
    for kind in ["mindmap", "radial", "tree_right", "tree_down", "org_chart", "fishbone", "timeline"]:
        page.get_by_label("Anordnung").select_option(kind)
        page.wait_for_timeout(350)
        page.keyboard.press("Shift+1")
        page.wait_for_timeout(250)
        bad = overlaps(node_boxes(page))
        check(not bad, f"{kind}: no overlapping topics {bad[:3]}")
        check(sheet()["layout"] == kind, f"{kind}: stored on the sheet")
        positions[kind] = {k: v["position"] for k, v in sheet()["nodes"].items()}
        page.screenshot(path=str(OUT / f"layout-{kind}.png"))

    page.keyboard.press(f"{MOD}+z")
    page.wait_for_timeout(300)
    now = {k: v["position"] for k, v in sheet()["nodes"].items()}
    check(sheet()["layout"] == "fishbone" and now == positions["fishbone"], "undo restores the previous layout and positions in one step")

    # New topics fall into place automatically.
    page.get_by_label("Anordnung").select_option("tree_down")
    page.wait_for_timeout(300)
    node_by_text(page, "Team").click()
    page.keyboard.press("Tab")
    page.keyboard.type("Neue Rolle")
    page.keyboard.press("Enter")
    page.wait_for_timeout(500)
    nodes = {n["text"]: n for n in sheet()["nodes"].values()}
    check(nodes["Neue Rolle"]["position"]["y"] > nodes["Team"]["position"]["y"], "new topic placed below its parent in tree down")
    check(not overlaps(node_boxes(page)), "still no overlaps after adding")
    page.keyboard.press(f"{MOD}+z")
    page.wait_for_timeout(300)
    check("Neue Rolle" not in {n["text"] for n in sheet()["nodes"].values()}, "one undo removes the new topic and its re-layout")

    # Dragging in an automatic layout pins the topic where it is dropped.
    page.get_by_label("Anordnung").select_option("mindmap")
    page.wait_for_timeout(400)
    def node_named(text):
        return next(n for n in sheet()["nodes"].values() if n["text"] == text)
    before = node_named("Ziele")
    src = node_by_text(page, "Ziele").bounding_box()
    root_box = node_by_text(page, "Projekt").bounding_box()
    # From the right half to the left of the central topic.
    target_x = root_box["x"] - 260
    page.mouse.move(src["x"] + 10, src["y"] + src["height"] / 2)
    page.mouse.down()
    page.mouse.move(target_x, src["y"] - 60, steps=12)
    page.mouse.up()
    page.wait_for_timeout(500)
    after = node_named("Ziele")
    root_pos = sheet()["nodes"][sheet()["roots"][0]]["position"]
    check(after["pinned"] and after["position"]["x"] < root_pos["x"] < before["position"]["x"], "topic dragged across to the left stays there (pinned)")
    kids = [n for n in sheet()["nodes"].values() if n["parent"] == after["id"]]
    check(kids and all(k["position"]["x"] < after["position"]["x"] for k in kids), "its subtree now grows to the left")
    check(not overlaps(node_boxes(page)), "no overlaps after moving a branch")
    page.screenshot(path=str(OUT / "layout-pinned.png"))
    node_by_text(page, "Ziele").click(button="right")
    page.get_by_role("menuitem", name="Automatisch anordnen").click()
    page.wait_for_timeout(400)
    check(not node_named("Ziele")["pinned"] and node_named("Ziele")["position"] == before["position"], "‘Automatisch anordnen’ puts it back")

    # Connect two topics from anchor to anchor, then re-connect one end.
    def anchor(text, side):
        node_by_text(page, text).hover()
        page.wait_for_timeout(100)
        nid = node_named(text)["id"]
        return page.locator(f'[data-anchor="{nid}|{side}"]').bounding_box()
    a = anchor("Budget", "top")
    page.mouse.move(a["x"] + a["width"] / 2, a["y"] + a["height"] / 2)
    page.mouse.down()
    b = node_by_text(page, "Risiken").bounding_box()
    page.mouse.move(b["x"] + b["width"] / 2, b["y"] + b["height"] / 2, steps=8)
    # While drawing, the target shows its anchors; aim at the bottom one.
    bottom = page.locator(f'[data-anchor="{node_named("Risiken")["id"]}|bottom"]').bounding_box()
    page.mouse.move(bottom["x"] + bottom["width"] / 2, bottom["y"] + bottom["height"] / 2, steps=4)
    page.mouse.up()
    page.wait_for_timeout(300)
    edges = list(sheet()["edges"].values())
    check(len(edges) == 1 and edges[0]["source_anchor"] == "top" and edges[0]["target_anchor"] == "bottom", f"line drawn from anchor to anchor: {edges}")
    edge = edges[0]
    handle = page.locator(f'[data-edge-end="{edge["id"]}|target"]').bounding_box()
    t = node_by_text(page, "Team").bounding_box()
    page.mouse.move(handle["x"] + 6, handle["y"] + 6)
    page.mouse.down()
    page.mouse.move(t["x"] + t["width"] / 2, t["y"] + t["height"] / 2, steps=8)
    page.mouse.up()
    page.wait_for_timeout(300)
    edge = sheet()["edges"][edge["id"]]
    check(edge["target"] == node_named("Team")["id"], "dragging a line end re-connects it")
    page.screenshot(path=str(OUT / "layout-anchors.png"))
    page.keyboard.press("Escape")
    page.mouse.click(5, 300)
    page.keyboard.press(f"{MOD}+z")
    page.keyboard.press(f"{MOD}+z")
    page.wait_for_timeout(300)

    # Orthogonal cross-link routed around topics.
    node_by_text(page, "Ziele").click()
    node_by_text(page, "Meilensteine").click(modifiers=["Shift"])
    page.keyboard.press(f"{MOD}+l")
    page.wait_for_timeout(200)
    page.get_by_role("tab", name="Format").click()
    page.get_by_label("Verlauf").select_option("orthogonal")
    page.wait_for_timeout(500)
    d = page.locator("[data-edge] path").nth(1).get_attribute("d")
    check(d is not None and " Q" not in d and d.count("L") >= 2, f"orthogonal link drawn as a route: {d[:60] if d else d}")
    page.mouse.click(5, 300)
    page.screenshot(path=str(OUT / "layout-route.png"))


def kanban_scenario(page, errors):
    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[kanban] {what}")

    def doc():
        return core_state(page)["document"]

    def nodes(sheet=0):
        return {n["text"]: n for n in doc()["sheets"][sheet]["nodes"].values()}

    def column_of(text):
        ns = nodes()
        return next(n["text"] for n in ns.values() if n["id"] == ns[text]["parent"])

    def at(text):
        # By id: a card's status mark carries the status name as well.
        return page.locator(f'[data-node="{nodes()[text]["id"]}"]')

    def faded():
        return page.locator("[data-node][opacity]").count()

    shot = lambda name: page.screenshot(path=str(OUT / f"kanban-{name}.png"))
    search = page.get_by_label("Suchen", exact=True)

    page.on("dialog", lambda d: d.accept())
    page.goto(URL)
    page.wait_for_selector("[data-node]")
    page.get_by_role("button", name="Neu (⌘N)").click()
    page.get_by_role("menuitem", name="Kanban-Board").click()
    page.wait_for_timeout(500)
    ns = nodes()
    columns = [n["text"] for n in sorted((n for n in ns.values() if n["column_status"]), key=lambda n: n["position"]["x"])]
    check(columns == ["Backlog", "In Arbeit", "Blockiert", "Erledigt"], f"template has the four columns left to right ({columns})")
    check(not overlaps(node_boxes(page)), "no card lies on another")
    shot("01-template")

    def count_on(text):
        # The ring on a column head; its tooltip says how many cards there are.
        return at(text).locator("title").all_text_contents()

    check(count_on("Backlog") == ["2 Karten"] and count_on("In Arbeit") == ["1 Karte"], f"every column shows how many cards it holds ({count_on('Backlog')}, {count_on('In Arbeit')})")

    # Dragging a card into a column sets its status; one undo takes both back.
    drag(page, at("Angebote einholen"), at("In Arbeit"))
    page.wait_for_timeout(500)
    card = nodes()["Angebote einholen"]
    check(column_of("Angebote einholen") == "In Arbeit" and card["task"]["status"] == "in_progress", "a card dropped on a column takes its status")
    check(count_on("Backlog") == ["1 Karte"] and count_on("In Arbeit") == ["2 Karten"], "the counts follow the card")
    check(not overlaps(node_boxes(page)), "the board is tidy after the drop")
    page.locator(".canvas").click(position={"x": 900, "y": 600})
    page.keyboard.press(f"{MOD}+z")
    page.wait_for_timeout(400)
    card = nodes()["Angebote einholen"]
    check(column_of("Angebote einholen") == "Backlog" and card["task"]["status"] == "open", "one undo puts the card and its status back")

    drag(page, at("Angebote einholen"), at("Erledigt"))
    page.wait_for_timeout(500)
    task = nodes()["Angebote einholen"]["task"]
    check(task["status"] == "done" and task["progress"] == 100 and bool(task["completed"]), f"dropping on the done column completes the task ({column_of('Angebote einholen')}, {task})")

    # A new status moves the card to its column.
    at("Entwurf schreiben").click()
    page.get_by_role("tab", name="Thema").click()
    page.get_by_label("Status", exact=True).select_option("blocked")
    page.wait_for_timeout(500)
    check(column_of("Entwurf schreiben") == "Blockiert", "a card whose status changes moves to the column for it")
    page.get_by_label("Status", exact=True).select_option("cancelled")
    page.wait_for_timeout(400)
    check(column_of("Entwurf schreiben") == "Blockiert", "without a column for the status the card stays")

    # A card added in a column starts with the column's status.
    at("In Arbeit").click()
    page.keyboard.press("Tab")
    page.keyboard.type("Neue Karte")
    page.keyboard.press("Enter")
    page.wait_for_timeout(500)
    new = nodes()["Neue Karte"]
    check(column_of("Neue Karte") == "In Arbeit" and new["task"] and new["task"]["status"] == "in_progress", "a new card gets the status of its column")

    # Any topic can become a column.
    page.keyboard.press("ArrowUp")
    at("Kanban-Board").click()
    page.keyboard.press("Tab")
    page.keyboard.type("Verworfen")
    page.keyboard.press("Enter")
    page.wait_for_timeout(400)
    page.get_by_label("Board-Spalte für Status").select_option("cancelled")
    page.wait_for_timeout(400)
    check(nodes()["Verworfen"]["column_status"] == "cancelled", "a topic is marked as a column in the details")
    check(count_on("Verworfen") == ["0 Karten"], "an empty column shows a zero")
    # The same from the context menu: off and on again.
    at("Verworfen").click(button="right")
    page.get_by_role("menuitem", name="Board-Spalte für Status").click()
    check(page.get_by_role("menuitem", name="✓ Abgebrochen").count() == 1, "the context menu ticks the column's status")
    page.get_by_role("menuitem", name="keine Spalte").click()
    page.wait_for_timeout(400)
    check(nodes()["Verworfen"]["column_status"] is None and count_on("Verworfen") == [], "the context menu takes the column mark away")
    at("Verworfen").click(button="right")
    page.get_by_role("menuitem", name="Board-Spalte für Status").click()
    page.get_by_role("menuitem", name="Abgebrochen", exact=True).click()
    page.wait_for_timeout(400)
    check(nodes()["Verworfen"]["column_status"] == "cancelled", "the context menu makes a topic a column")
    at("Entwurf schreiben").click()
    page.get_by_label("Status", exact=True).select_option("open")
    page.wait_for_timeout(300)
    page.get_by_label("Status", exact=True).select_option("cancelled")
    page.wait_for_timeout(500)
    check(column_of("Entwurf schreiben") == "Verworfen", "the new column takes the cards with its status")
    page.keyboard.press("Shift+1")
    page.wait_for_timeout(300)
    shot("02-moved")

    # The filter bar: people and tags of the board as chips.
    bar = page.get_by_role("toolbar", name="Board filtern")

    def offered(title):
        """Opens the pick list with this title (if it is closed) and returns its values."""
        if bar.get_by_role("listbox", name=title).count() == 0:
            bar.locator(f'.filter-pick[data-list="{title}"]').click()
        return [x.strip() for x in bar.get_by_role("listbox", name=title).get_by_role("option").all_inner_texts()]

    def pick(title, value):
        offered(title)
        bar.get_by_role("listbox", name=title).get_by_role("option", name=value, exact=True).click()

    lists = bar.locator(".filter-pick").evaluate_all("els => els.map(e => e.dataset.list)")
    check(lists == ["Personen", "Schlagworte"], f"the filter bar has one pick list per kind of filter ({lists})")
    check(bar.get_by_role("option").count() == 0, "no values are spread out in the bar")
    check(offered("Personen") == ["Anna", "Ben"] and offered("Schlagworte") == ["#einkauf", "#konzept", "#termin"], "the lists offer the people and tags of the board")
    check(bar.get_by_role("listbox").count() == 1, "one list is open at a time")
    check(faded() == 0, "nothing is faded without a filter")
    pick("Personen", "Anna")
    page.wait_for_timeout(300)
    check(search.input_value() == "@anna", "a chip writes its term into the search")
    ns = nodes()
    people = {p["id"]: p["name"] for p in doc()["people"].values()}
    annas = {t for t, n in ns.items() if n["task"] and any(people[a] == "Anna" for a in n["task"]["assignees"])}
    check(annas == {"Anforderungen sammeln", "Budget freigeben"}, f"Anna has two cards ({annas})")
    check(faded() == len(ns) - len(annas), f"everything but Anna's cards is faded ({faded()} of {len(ns)})")
    shot("03-filter-person")
    check(bar.get_by_role("listbox", name="Personen").count() == 1, "the list stays open for a second pick")
    pick("Personen", "Ben")
    page.wait_for_timeout(300)
    check(bar.locator('.filter-pick[data-list="Personen"]').inner_text().split() == ["Personen", "Anna", "+1", "▾"], f"the closed list names what is picked ({bar.locator('.filter-pick[data-list=Personen]').inner_text().split()})")
    check(search.input_value() == "@anna,ben", "a second person is an alternative")
    check(faded() == len(ns) - 4, f"cards of Anna or Ben stay ({faded()} faded)")
    pick("Schlagworte", "#einkauf")
    page.wait_for_timeout(300)
    check(search.input_value() == "@anna,ben #einkauf", "a tag narrows the people's cards down")
    check(faded() == len(ns) - 1, f"only the purchasing card with a person stays ({faded()} faded)")
    page.mouse.click(700, 700)
    page.wait_for_timeout(200)
    check(bar.get_by_role("listbox").count() == 0, "a click beside the bar closes the list")
    bar.get_by_label("Rest ausblenden").check()
    page.wait_for_timeout(300)
    shown = set(page.locator("[data-node]").evaluate_all("els => els.map(e => e.getAttribute('data-node'))"))
    check(ns["Budget freigeben"]["id"] in shown and ns["Blockiert"]["id"] in shown and ns["Entwurf schreiben"]["id"] not in shown, "hiding leaves the matching card and its column")
    shot("04-filter-hide")
    check(core_state(page)["document"] == doc() and nodes().keys() == ns.keys(), "filtering changes nothing in the document")
    bar.get_by_role("button", name="Filter aufheben").click()
    page.wait_for_timeout(300)
    check(search.input_value() == "" and page.locator("[data-node]").count() == len(ns), "clearing the filter shows the whole board again")
    bar.get_by_label("Rest ausblenden").uncheck()

    # Tags combine: a second tag narrows the cards down instead of adding more.
    names = offered("Schlagworte")
    pick("Schlagworte", names[0])
    page.wait_for_timeout(200)
    one = faded()
    pick("Schlagworte", names[1])
    page.wait_for_timeout(300)
    check(search.input_value() == f"{names[0]} {names[1]}", f"two tags are two terms that both have to fit ({search.input_value()})")
    check(faded() >= one, f"a second tag never shows more cards ({one} then {faded()} faded)")
    bar.get_by_role("button", name="Filter aufheben").click()
    page.wait_for_timeout(300)

    # The board also comes as a sheet of an existing document, and other sheets have no bar unless asked for.
    page.get_by_role("button", name="+ Kanban").click()
    page.wait_for_timeout(500)
    d = doc()
    check(len(d["sheets"]) == 2 and sum(1 for n in d["sheets"][1]["nodes"].values() if n["column_status"]) == 4, "a board is added as a sheet")
    check(len(d["people"]) == 2, "the sheet brings no people along")
    page.get_by_role("button", name="Neu (⌘N)").click()
    page.get_by_role("menuitem", name="Projektplan").click()
    page.wait_for_timeout(400)
    check(page.get_by_role("toolbar", name="Board filtern").count() == 0, "an ordinary mind map shows no filter bar")


def knowledge_scenario(page, errors):
    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[knowledge] {what}")

    def doc():
        return core_state(page)["document"]

    def nodes():
        return {n["text"]: n for n in doc()["sheets"][0]["nodes"].values()}

    page.on("dialog", lambda d: d.accept())
    page.goto(URL)
    page.wait_for_selector("[data-node]")
    page.get_by_role("button", name="Neu (⌘N)").click()
    page.get_by_role("menuitem", name="Projektplan").click()
    page.wait_for_timeout(400)

    # Note and tags.
    node_by_text(page, "Ziele").click()
    page.get_by_role("tab", name="Thema").click()
    page.get_by_role("button", name="Notiz hinzufügen").click()
    page.get_by_label("Notiz", exact=True).fill("# Hintergrund\n**Wichtig** für Q1\n- [ ] prüfen")
    page.get_by_label("Schlagwort + Enter").click()
    page.wait_for_timeout(200)
    check(nodes()["Ziele"]["note"].startswith("# Hintergrund"), "note saved on blur")
    check(page.locator(".markdown h3").count() == 1 and page.locator(".markdown strong").count() == 1, "note rendered as Markdown")
    page.get_by_label("Schlagwort + Enter").fill("q1")
    page.keyboard.press("Enter")
    page.get_by_label("Schlagwort + Enter").fill("wichtig")
    page.keyboard.press("Enter")
    page.wait_for_timeout(200)
    check(nodes()["Ziele"]["tags"] == ["q1", "wichtig"], "tags added")
    page.screenshot(path=str(OUT / "knowledge-01-details.png"))

    # People directory.
    page.get_by_role("tab", name="Personen").click()
    for name in ["Anna Schmidt", "Ben Ott"]:
        page.get_by_label("Neue Person: Name + Enter").fill(name)
        page.keyboard.press("Enter")
    page.wait_for_timeout(200)
    check(sorted(p["name"] for p in doc()["people"].values()) == ["Anna Schmidt", "Ben Ott"], "people added")

    # Task details.
    node_by_text(page, "Konzept").click()
    page.get_by_role("tab", name="Thema").click()
    page.get_by_label("Status", exact=True).select_option("in_progress")
    page.get_by_label("Fällig").fill("2020-01-15")
    page.get_by_label("Zuweisen").select_option(label="Anna Schmidt")
    page.wait_for_timeout(300)
    task = nodes()["Konzept"]["task"]
    anna = next(p["id"] for p in doc()["people"].values() if p["name"] == "Anna Schmidt")
    check(task["status"] == "in_progress" and task["due"] == "2020-01-15" and task["assignees"] == [anna], f"task edited: {task}")

    # Links: web address and topic.
    page.get_by_label("Webadresse oder E-Mail").fill("example.com")
    page.keyboard.press("Enter")
    page.get_by_label("Mit Thema, Blatt oder Notiz verknüpfen: suchen …").fill("budg")
    page.locator(".candidates button").first.click()
    page.wait_for_timeout(300)
    links = nodes()["Konzept"]["links"]
    check(links[0]["target"] == {"type": "url", "url": "https://example.com"} and links[1]["target"]["type"] == "node", f"links added: {links}")
    page.locator(".link-list .link").nth(1).click()
    page.wait_for_timeout(300)
    check(page.locator(".selection-ring").count() == 1 and page.locator(".details h2").inner_text() == "Budget", "topic link jumps to its target")
    # A web address with an @ in its path (a Teams message link) stays a web address.
    teams = "https://teams.example.com/l/message/19:abc123@thread.v2/1700000000000?context=%7B%22contextType%22%3A%22chat%22%7D"
    page.get_by_label("Webadresse oder E-Mail").fill(teams)
    page.keyboard.press("Enter")
    page.wait_for_timeout(300)
    check(any(l["target"] == {"type": "url", "url": teams} for l in nodes()["Budget"]["links"]), f"a link with an @ in its path is kept as typed: {nodes()['Budget']['links']}")
    page.keyboard.press("ControlOrMeta+z")
    page.wait_for_timeout(300)

    # Task list with the query language.
    page.get_by_role("tab", name="Aufgaben").click()
    page.get_by_label("Aufgaben filtern").fill("@anna")
    page.wait_for_timeout(200)
    rows = page.locator(".task-row")
    check(rows.count() == 1 and "Konzept" in rows.first.inner_text(), "task list filtered by person")
    check(page.locator(".task-row time.overdue").count() == 1, "overdue date highlighted")
    page.screenshot(path=str(OUT / "knowledge-02-tasks.png"))
    rows.first.locator("input[type=checkbox]").click()
    page.wait_for_timeout(300)
    check(nodes()["Konzept"]["task"]["status"] == "done", "ticking a task in the list completes it")

    # Search and filter.
    page.keyboard.press(f"{MOD}+f")
    page.keyboard.type("#q1")
    page.wait_for_timeout(300)
    dimmed = page.evaluate("() => Array.from(document.querySelectorAll('[data-node]')).filter(n => n.getAttribute('opacity')).length")
    total = page.locator("[data-node]").count()
    check(dimmed == total - 1, f"dim filter fades all but the match ({dimmed}/{total})")
    page.get_by_label("Darstellung der Treffer").select_option("hide")
    page.wait_for_timeout(300)
    check(page.locator("[data-node]").count() == 2, "hide filter keeps match and its ancestors")
    page.screenshot(path=str(OUT / "knowledge-03-filter.png"))
    page.get_by_label("Suchen", exact=True).fill("")
    page.wait_for_timeout(200)

    # Frame around two topics.
    node_by_text(page, "Team").click()
    node_by_text(page, "Budget").click(modifiers=["Shift"])
    page.keyboard.press(f"{MOD}+g")
    page.wait_for_timeout(300)
    page.locator(".frame-editor").fill("Ressourcen")
    page.keyboard.press("Enter")
    page.wait_for_timeout(300)
    frames = list(doc()["sheets"][0]["frames"].values())
    check(len(frames) == 1 and frames[0]["title"] == "Ressourcen" and len(frames[0]["members"]) == 2, f"frame created and titled: {frames}")
    page.mouse.click(5, 300)
    page.screenshot(path=str(OUT / "knowledge-04-frame.png"))

    # Outline view edits the same document.
    page.keyboard.press(f"{MOD}+Shift+o")
    page.wait_for_timeout(300)
    check(page.locator(".outline-row").count() == len(nodes()), "outline lists every topic")
    row = page.get_by_label("Ziel 2", exact=True)
    row.click()
    page.keyboard.press("End")
    page.keyboard.press("Enter")
    page.wait_for_timeout(300)
    page.keyboard.type("Ziel 3")
    page.keyboard.press("Tab")
    page.wait_for_timeout(400)
    n = nodes()
    check("Ziel 3" in n and n["Ziel 3"]["parent"] == n["Ziel 2"]["id"], "outline: Enter adds a topic, Tab indents it")
    page.keyboard.press("Shift+Tab")
    page.wait_for_timeout(400)
    n = nodes()
    check(n["Ziel 3"]["parent"] == n["Ziele"]["id"], "outline: Shift+Tab outdents")
    page.screenshot(path=str(OUT / "knowledge-05-outline.png"))
    page.keyboard.press(f"{MOD}+Shift+o")
    page.wait_for_timeout(300)
    check(node_by_text(page, "Ziel 3").count() == 1, "topic from the outline appears on the map")

    # Sheet tab menu.
    page.locator(".sheet-tab.active").click(button="right")
    page.get_by_role("menuitem", name="Umbenennen").click()
    page.get_by_label("Umbenennen").fill("Plan")
    page.keyboard.press("Enter")
    page.wait_for_timeout(200)
    check(doc()["sheets"][0]["name"] == "Plan", "sheet renamed")
    page.get_by_role("button", name="Blatt hinzufügen").click()
    page.wait_for_timeout(200)
    page.locator(".sheet-tab.active").click(button="right")
    page.get_by_role("menuitem", name="Löschen").click()
    page.wait_for_timeout(300)
    check(len(doc()["sheets"]) == 1, "sheet deleted after confirmation")

    # Removing a person removes their assignments in one step.
    page.get_by_role("tab", name="Personen").click()
    page.get_by_role("button", name="Anna Schmidt").click()
    page.get_by_role("button", name="Person entfernen").click()
    page.wait_for_timeout(300)
    check(nodes()["Konzept"]["task"]["assignees"] == [] and len(doc()["people"]) == 1, "person and assignments removed")
    page.keyboard.press(f"{MOD}+z")
    page.wait_for_timeout(300)
    check(nodes()["Konzept"]["task"]["assignees"] == [anna], "undo restores person and assignments")


FIXTURES = Path(__file__).parent / "fixtures"


def media_scenario(page, errors):
    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[media] {what}")

    def doc():
        return core_state(page)["document"]

    def root():
        sh = doc()["sheets"][0]
        return sh["nodes"][sh["roots"][0]]

    page.goto(URL)
    page.evaluate("localStorage.clear(); localStorage.setItem('welcome', 'show')")
    page.goto(URL)
    page.wait_for_selector("[data-node]")
    check(page.locator(".welcome").count() == 1, "first start shows three tips")
    page.get_by_role("button", name="Verstanden").click()
    page.reload()
    page.wait_for_selector("[data-node]")
    check(page.locator(".welcome").count() == 0, "tips stay away once dismissed")

    # Sidebar collapses, remembers it, and expands again.
    page.get_by_role("button", name="Seitenleiste einklappen").click()
    check(page.locator(".sidebar").count() == 0 and page.locator(".side-rail").count() == 1, "sidebar collapses to a rail")
    page.screenshot(path=str(OUT / "media-01-collapsed.png"))
    page.reload()
    page.wait_for_selector("[data-node]")
    check(page.locator(".sidebar").count() == 0, "collapsed state is remembered")
    page.get_by_role("button", name="Seitenleiste ausklappen").click()
    check(page.locator(".sidebar").count() == 1, "rail expands the sidebar")
    page.keyboard.press(f"{MOD}+Backslash")
    check(page.locator(".sidebar").count() == 0, "⌘\\ toggles the sidebar")
    page.keyboard.press(f"{MOD}+Backslash")

    # Note from the topic's context menu.
    node_by_text(page, "Zentrales Thema").click(button="right")
    page.screenshot(path=str(OUT / "media-02-context-menu.png"))
    page.get_by_role("menuitem", name="Notiz hinzufügen", exact=True).click()
    page.wait_for_timeout(200)
    check(page.get_by_role("tab", name="Thema").get_attribute("aria-selected") == "true", "context menu opens the topic tab")
    check(page.evaluate("document.activeElement.classList.contains('note-editor')"), "note editor has focus right away")
    page.keyboard.type("Ziel: **Usability** prüfen")
    page.locator(".details h2").click()
    page.wait_for_timeout(200)
    check(root()["note"] == "Ziel: **Usability** prüfen", "note saved")
    check(page.locator("[data-node] [data-badge=note] title").count() == 1, "note badge with preview on the topic")

    # Attach image, sound and text through the context menu.
    node_by_text(page, "Zentrales Thema").click(button="right")
    with page.expect_file_chooser() as fc:
        page.get_by_role("menuitem", name="Datei oder Bild anhängen …").click()
    fc.value.set_files([str(FIXTURES / "skizze.png"), str(FIXTURES / "memo.wav"), str(FIXTURES / "protokoll.txt")])
    page.wait_for_function("document.querySelectorAll('.attachment').length === 3", timeout=10000)
    atts = root()["attachments"]
    kinds = [(a["kind"], a.get("width"), a.get("height")) for a in atts]
    check([k[0] for k in kinds] == ["image", "audio", "file"] and kinds[0][1:] == (320, 200), f"three attachments with kinds and image size: {kinds}")
    check(atts[1]["duration_ms"] and abs(atts[1]["duration_ms"] - 2000) < 100, f"audio duration read: {atts[1]['duration_ms']}")
    page.wait_for_timeout(400)
    loaded = page.evaluate("""() => fetch(document.querySelector('[data-node] image').getAttribute('href')).then(r => [r.status, r.headers.get('content-type')])""")
    check(loaded == [200, "image/png"], f"image on the topic is served: {loaded}")
    ranged = page.evaluate("""(u) => fetch(u, {headers: {Range: 'bytes=0-99'}}).then(r => [r.status, r.headers.get('content-range')])""", page.locator(".attachment audio").get_attribute("src"))
    check(ranged[0] == 206 and ranged[1].startswith("bytes 0-99/"), f"media supports range requests: {ranged}")
    page.screenshot(path=str(OUT / "media-03-attachments.png"))

    # Clicking a badge on the map opens the matching section.
    page.get_by_role("tab", name="Format").click()
    page.locator("[data-node] [data-badge=attachments]").first.click()
    page.wait_for_timeout(200)
    check(page.get_by_role("tab", name="Thema").get_attribute("aria-selected") == "true", "badge click opens topic details")

    # Drag a file from outside onto a topic.
    page.keyboard.press("Tab")
    page.keyboard.type("Zweig")
    page.keyboard.press("Enter")
    page.wait_for_timeout(400)
    box = node_by_text(page, "Zweig").bounding_box()
    page.evaluate("""([x, y]) => {
        const dt = new DataTransfer();
        dt.items.add(new File(['hallo'], 'notiz.txt', { type: 'text/plain' }));
        const target = document.elementFromPoint(x, y);
        for (const type of ['dragover', 'drop']) target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
    }""", [box["x"] + box["width"] / 2, box["y"] + box["height"] / 2])
    page.wait_for_timeout(800)
    zweig = next(n for n in doc()["sheets"][0]["nodes"].values() if n["text"] == "Zweig")
    check([a["file_name"] for a in zweig["attachments"]] == ["notiz.txt"], "file dropped on a topic is attached to it")

    # Command palette.
    page.keyboard.press("Escape")
    page.keyboard.press(f"{MOD}+k")
    page.keyboard.type("nacht")
    page.screenshot(path=str(OUT / "media-04-palette.png"))
    page.keyboard.press("Enter")
    page.wait_for_timeout(300)
    check(doc()["theme"] == "night", "palette runs the chosen action")

    # Deleting shows an undo hint; the context menu works from the keyboard; search explains itself.
    node_by_text(page, "Zweig").click()
    page.keyboard.press("Backspace")
    page.wait_for_timeout(300)
    check(page.locator(".toast.info").count() == 1, "delete shows a toast with undo")
    page.locator(".toast.info button").click()
    page.wait_for_timeout(300)
    check(any(n["text"] == "Zweig" for n in doc()["sheets"][0]["nodes"].values()), "undo from the toast restores the topic")
    node_by_text(page, "Zweig").click()
    page.keyboard.press("Shift+F10")
    check(page.get_by_role("menuitem", name="Notiz hinzufügen", exact=True).count() == 1, "Shift+F10 opens the topic menu")
    page.keyboard.press("Escape")
    page.get_by_label("Suchen", exact=True).click()
    check(page.locator(".search-help").count() == 1, "empty search field explains the query language")
    page.screenshot(path=str(OUT / "media-05-search-help.png"))
    page.keyboard.press("Escape")

    # Saved files keep their media.
    path = "/tmp/mindmap-media-check.mindmap"
    page.evaluate("p => fetch('http://127.0.0.1:5174/rpc', {method:'POST', body: JSON.stringify({method:'save', params:{path:p}})})", path)
    page.evaluate("p => fetch('http://127.0.0.1:5174/rpc', {method:'POST', body: JSON.stringify({method:'open', params:{path:p}})})", path)
    asset = root()["attachments"][0]["asset"]
    status = page.evaluate("a => fetch('http://127.0.0.1:5174/asset/' + a).then(r => r.status)", asset)
    check(status == 200, "media survive save and reopen")


def record_scenario(page, errors):
    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[record] {what}")

    def root():
        sh = core_state(page)["document"]["sheets"][0]
        return sh["nodes"][sh["roots"][0]]

    page.goto(URL)
    page.wait_for_selector("[data-node]")
    node_by_text(page, "Zentrales Thema").click()

    # Sound from the context menu: bar with timer, stop attaches it.
    node_by_text(page, "Zentrales Thema").click(button="right")
    # Recordings sit in a group of the context menu that opens in place.
    page.get_by_role("menuitem", name="Aufnehmen", exact=True).click()
    page.get_by_role("menuitem", name="Ton aufnehmen").click()
    page.wait_for_selector(".recording-bar", timeout=15000)
    page.wait_for_timeout(2300)
    check("00:02" in page.locator(".rec-clock").inner_text(), "recording bar counts the time")
    page.screenshot(path=str(OUT / "record-01-bar.png"))
    page.get_by_role("button", name="Aufnahme beenden").click()
    page.wait_for_function("document.querySelector('.recording-bar') === null", timeout=10000)
    page.wait_for_timeout(500)
    atts = root()["attachments"]
    check(len(atts) == 1 and atts[0]["kind"] == "audio" and atts[0]["size"] > 1000 and atts[0]["duration_ms"] >= 2000, f"sound recording attached: {atts}")
    status = page.evaluate("a => fetch('http://127.0.0.1:5174/asset/' + a).then(r => r.status)", atts[0]["asset"])
    check(status == 200, "recording is served for playback")

    # Video from the topic tab, with live preview; discarding attaches nothing.
    page.get_by_role("tab", name="Thema").click()
    page.locator(".record-buttons").get_by_role("button", name="Video").click()
    page.wait_for_selector(".recording-preview", timeout=15000)
    page.wait_for_timeout(1500)
    page.screenshot(path=str(OUT / "record-02-video.png"))
    page.get_by_role("button", name="Verwerfen").click()
    page.wait_for_timeout(500)
    check(len(root()["attachments"]) == 1, "discarded recording is not attached")
    page.locator(".record-buttons").get_by_role("button", name="Video").click()
    page.wait_for_selector(".recording-preview", timeout=15000)
    page.wait_for_timeout(1500)
    page.get_by_role("button", name="Aufnahme beenden").click()
    page.wait_for_function("document.querySelectorAll('.attachment video').length === 1", timeout=10000)
    atts = root()["attachments"]
    check(atts[-1]["kind"] == "video" and atts[-1]["width"], f"video recording attached with size: {atts[-1]}")
    page.screenshot(path=str(OUT / "record-03-attached.png"))
    page.keyboard.press(f"{MOD}+z")
    page.wait_for_timeout(300)
    check(len(root()["attachments"]) == 1, "undo removes the recording")

    # Image as fill of a topic.
    page.get_by_role("tab", name="Format").click()
    with page.expect_file_chooser() as fc:
        page.get_by_label("Füllung", exact=True).first.select_option("image")
    fc.value.set_files(str(FIXTURES / "skizze.png"))
    page.wait_for_timeout(600)
    fill = root()["style"].get("fill", {})
    check(fill.get("type") == "image" and fill.get("fit") == "cover", f"image fill set: {fill}")
    check(page.locator("[data-node] pattern image").count() >= 1, "image fill is drawn")
    page.screenshot(path=str(OUT / "record-04-image-fill.png"))


def export_scenario(page, errors):
    import tempfile
    import zlib

    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[export] {what}")

    out = Path(tempfile.mkdtemp(prefix="mindmap-export-"))
    page.goto(URL)
    page.wait_for_selector("[data-node]")
    sh = core_state(page)["document"]["sheets"][0]
    root = sh["roots"][0]
    page.evaluate(
        """([s, r]) => fetch('http://127.0.0.1:5174/rpc', {method:'POST', body: JSON.stringify({method:'execute', params:{command:{type:'batch', commands:[
          {type:'add_node', sheet:s, node:'00000000-0000-4000-8000-000000000001', parent:r, index:0, text:'Ziele', position:{x:0,y:0}},
          {type:'set_note', sheet:s, node:'00000000-0000-4000-8000-000000000001', note:'Mehr **Umsatz**'},
          {type:'set_tags', sheet:s, node:'00000000-0000-4000-8000-000000000001', tags:['wichtig']},
        ]}}})})""",
        [sh["id"], root],
    )
    page.get_by_label("Anordnung").select_option("free")
    page.get_by_label("Anordnung").select_option("mindmap")
    page.wait_for_timeout(400)

    page.keyboard.press(f"{MOD}+e")
    page.wait_for_selector(".export-dialog img", timeout=10000)
    check("2 Seiten" in page.locator(".export-summary").inner_text(), "PDF preview with map and detail page")
    page.screenshot(path=str(OUT / "export-01-dialog.png"))
    page.get_by_label("Seitenformat").select_option("a3")
    page.get_by_label("Ausrichtung").select_option("portrait")
    page.wait_for_timeout(400)

    def run(fmt_label, name):
        if not page.locator(".export-dialog").count():
            page.keyboard.press(f"{MOD}+e")
            page.wait_for_selector(".export-dialog")
        page.locator(".export-dialog").get_by_role("radio", name=fmt_label, exact=True).click()
        page.wait_for_timeout(500)
        page.once("dialog", lambda d: d.accept(str(out / name)))
        page.get_by_role("button", name="Exportieren …", exact=True).click()
        page.wait_for_function("document.querySelector('.export-dialog') === null")
        for _ in range(50):
            if (out / name).exists():
                break
            page.wait_for_timeout(100)
        page.wait_for_timeout(200)
        return out / name

    pdf = run("PDF", "karte.pdf").read_bytes()
    check(pdf.startswith(b"%PDF"), "PDF written")
    png = run("PNG", "karte.png").read_bytes()
    check(png.startswith(b"\x89PNG"), "PNG written")
    import struct
    w, h = struct.unpack(">II", png[16:24])
    check((w, h) == (3508, 4961), f"PNG on A3 portrait at 300 dpi: {w}×{h}")
    check(run("JPG", "karte.jpg").read_bytes()[:2] == b"\xff\xd8", "JPG written")
    svg = run("SVG", "karte.svg").read_text()
    check(svg.startswith("<svg") and "Ziele" in svg and "data-node" not in svg, "SVG is clean and standalone")
    page.keyboard.press(f"{MOD}+e")
    page.wait_for_selector(".export-dialog")
    page.locator(".export-dialog").get_by_role("radio", name="Markdown", exact=True).click()
    page.get_by_label("Schlagworte").uncheck()
    md = run("Markdown", "karte.md").read_text()
    check(md.startswith("# Zentrales Thema") and "## Ziele" in md and "Mehr **Umsatz**" in md and "#wichtig" not in md, f"Markdown with chosen contents: {md!r}")
    page.keyboard.press(f"{MOD}+e")
    page.wait_for_selector(".export-dialog")
    check(page.locator(".export-dialog").get_by_role("radio", name="Markdown", exact=True).get_attribute("aria-checked") == "true" and not page.get_by_label("Schlagworte").is_checked(), "export settings are remembered")
    page.keyboard.press("Escape")

    html = run("HTML", "karte.html").read_text()
    check("<svg" in html and "<summary" in html and "Mehr <strong>Umsatz</strong>" in html, "HTML page with map and outline")
    opml = run("OPML", "karte.opml").read_text()
    check('<outline text="Ziele" _note="Mehr **Umsatz**"' in opml, "OPML written")
    mm = run("FreeMind", "karte.mm").read_text()
    check(mm.startswith('<map version="1.0.1">') and 'TEXT="Ziele"' in mm, "FreeMind written")
    check(run("Text", "karte.txt").read_text().startswith("Zentrales Thema\n\tZiele\n"), "text outline written")

    # Import: a Markdown file becomes a new, arranged map.
    src = out / "import.md"
    src.write_text("# Reise\n\n## Anreise\n- Bahn\n- Auto\n\n## Unterkunft\nHotel am See\n")
    # First "discard changes?", then the path prompt of the browser mode.
    answer = lambda d: d.accept(str(src)) if d.type == "prompt" else d.accept()
    page.on("dialog", answer)
    page.locator("body").click(position={"x": 700, "y": 500})
    page.keyboard.press(f"{MOD}+o")
    page.wait_for_function("[...document.querySelectorAll('[data-node]')].some(n => n.textContent.includes('Unterkunft'))", timeout=8000)
    page.wait_for_timeout(600)
    nodes = core_state(page)["document"]["sheets"][0]["nodes"].values()
    by = {n["text"]: n for n in nodes}
    check(len(by) == 5 and by["Unterkunft"]["note"] == "Hotel am See", f"Markdown imported: {sorted(by)}")
    check(not overlaps(node_boxes(page)), "imported map is arranged")
    page.remove_listener("dialog", answer)
    page.screenshot(path=str(OUT / "export-02-imported.png"))


def mcp_scenario(page, errors):
    import json as _json
    import urllib.request

    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[mcp] {what}")

    def mcp(method, params=None, id=1):
        msg = {"jsonrpc": "2.0", "method": method, "params": params or {}}
        if id is not None:
            msg["id"] = id
        req = urllib.request.Request(f"http://127.0.0.1:{RPC_PORT}/mcp", data=_json.dumps(msg).encode(), headers={"content-type": "application/json"})
        with urllib.request.urlopen(req) as r:
            body = r.read().decode()
            return _json.loads(body) if body else None

    def tool(name, args):
        r = mcp("tools/call", {"name": name, "arguments": args})["result"]
        return r["isError"], r["content"][0]["text"]

    page.goto(URL)
    page.wait_for_selector("[data-node]")
    init = mcp("initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "ui-check", "version": "1"}})
    check(init["result"]["serverInfo"]["name"] == "darulee-mindmap", "MCP handshake")
    mcp("notifications/initialized", id=None)

    # The assistant sees what the user selected.
    node_by_text(page, "Zentrales Thema").click()
    page.wait_for_timeout(500)
    _, sel = tool("get_selection", {})
    check("Zentrales Thema" in sel, f"assistant sees the selection: {sel!r}")
    root = sel.split("[id: ")[2][:36]

    err, text = tool("add_topics", {"parent": root, "topics": [
        {"text": "Ziele", "children": [{"text": "Umsatz"}, {"text": "Marge"}]},
        {"text": "Risiken", "note": "Vom Assistenten"},
    ]})
    check(not err, f"assistant adds topics: {text[:60]!r}")
    page.wait_for_function("[...document.querySelectorAll('[data-node]')].some(n => n.textContent.includes('Marge'))", timeout=5000)
    check(True, "new topics appear in the app without reload")
    page.wait_for_timeout(600)
    check(not overlaps(node_boxes(page)), "and are arranged by the layout")
    page.screenshot(path=str(OUT / "mcp-01-added.png"))
    page.keyboard.press(f"{MOD}+z")
    page.wait_for_timeout(500)
    check(node_by_text(page, "Marge").count() == 0, "⌘Z takes the assistant's change back")

    page.keyboard.press(f"{MOD}+k")
    page.keyboard.type("Assistenten")
    page.keyboard.press("Enter")
    page.wait_for_selector(".mcp-dialog")
    check(f"http://127.0.0.1:{RPC_PORT}/mcp" in page.locator(".mcp-dialog").inner_text(), "dialog shows how to connect")
    page.screenshot(path=str(OUT / "mcp-02-dialog.png"))
    page.keyboard.press("Escape")


def notation_scenario(page, errors):
    import tempfile

    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[notation] {what}")

    def sheet_of(kind):
        return next(s for s in core_state(page)["document"]["sheets"] if s["kind"] == kind)

    out = Path(tempfile.mkdtemp(prefix="mindmap-notation-"))
    page.goto(URL)
    page.wait_for_selector("[data-node]")

    # BPMN: palette, then Tab chains tasks with sequence flows.
    page.get_by_title("Neues BPMN-Blatt").click()
    page.wait_for_selector(".notation-panel")
    page.locator(".notation-item", has_text="Pool").first.click()
    page.wait_for_timeout(250)
    page.keyboard.type("Vertrieb")
    page.keyboard.press("Enter")
    page.wait_for_timeout(250)
    page.locator(".notation-item", has_text="Startereignis").first.click()
    page.wait_for_timeout(250)
    page.keyboard.type("Anfrage")
    page.keyboard.press("Enter")
    page.wait_for_timeout(250)
    for text in ["Angebot schreiben", "Fertig"]:
        page.keyboard.press("Tab")
        page.wait_for_timeout(300)
        page.keyboard.type(text)
        page.keyboard.press("Enter")
        page.wait_for_timeout(300)
    page.get_by_label("Typ", exact=True).select_option("bpmn.end")
    page.wait_for_timeout(400)
    sh = sheet_of("bpmn")
    kinds = sorted(n["kind"] for n in sh["nodes"].values())
    check(kinds == ["bpmn.end", "bpmn.pool", "bpmn.start", "bpmn.task"], f"BPMN elements from palette and Tab: {kinds}")
    check([e["kind"] for e in sh["edges"].values()] == ["bpmn.sequence_flow"] * 2, "Tab connects with sequence flows")
    check(sh["nodes"][sh["roots"][0]]["kind"] == "bpmn.pool", "the pool lies behind the other elements")
    check(page.locator(".notation-problem").count() == 0, "no hints for a clean process")
    page.screenshot(path=str(OUT / "notation-01-bpmn.png"))

    # Moving the pool takes its content along.
    by = {n["kind"]: n for n in sh["nodes"].values()}
    pool_box = page.locator(f'[data-node="{by["bpmn.pool"]["id"]}"]').bounding_box()
    page.mouse.move(pool_box["x"] + 60, pool_box["y"] + 12)
    page.mouse.down()
    page.mouse.move(pool_box["x"] + 60, pool_box["y"] + 92, steps=8)
    page.mouse.up()
    page.wait_for_timeout(400)
    after = {n["kind"]: n for n in sheet_of("bpmn")["nodes"].values()}
    dy = after["bpmn.pool"]["position"]["y"] - by["bpmn.pool"]["position"]["y"]
    check(dy > 50 and abs((after["bpmn.task"]["position"]["y"] - by["bpmn.task"]["position"]["y"]) - dy) < 1e-6, f"moving a pool moves its elements ({dy})")

    # A rule hint appears and explains itself: a flow into the start event.
    sid = sheet_of("bpmn")["id"]
    page.evaluate(
        """([s, a, b]) => fetch('http://127.0.0.1:5174/rpc', {method:'POST', body: JSON.stringify({method:'execute', params:{command:{type:'add_edge', sheet:s, edge:{id:'00000000-0000-4000-8000-0000000000e1', source:a, target:b, label:'', source_anchor:null, target_anchor:null, kind:'bpmn.sequence_flow', template:null, style:{}}}}})})""",
        [sid, after["bpmn.task"]["id"], after["bpmn.start"]["id"]],
    )
    page.wait_for_selector(".notation-problem", timeout=5000)
    check("Startereignis" in page.locator(".notation-problem").first.inner_text() and page.locator(".problem-mark").count() >= 1, "rule hint listed and marked on the element")
    page.screenshot(path=str(OUT / "notation-02-hint.png"))
    page.keyboard.press(f"{MOD}+z")

    # Export as BPMN 2.0 and read it back.
    def export(label, name):
        page.keyboard.press(f"{MOD}+e")
        page.wait_for_selector(".export-dialog")
        page.locator(".export-dialog").get_by_role("radio", name=label, exact=True).click()
        page.once("dialog", lambda d: d.accept(str(out / name)))
        page.get_by_role("button", name="Exportieren …", exact=True).click()
        for _ in range(50):
            if (out / name).exists():
                break
            page.wait_for_timeout(100)
        page.wait_for_timeout(200)
        return (out / name).read_text()

    xml = export("BPMN 2.0", "prozess.bpmn")
    check("<participant" in xml and "<startEvent" in xml and xml.count("<bpmndi:BPMNShape") == 4 and xml.count("<bpmndi:BPMNEdge") == 2, "BPMN 2.0 XML with diagram written")

    # ArchiMate sheet, connect two elements, change the relationship.
    page.get_by_title("Neues ArchiMate-Blatt").click()
    page.wait_for_timeout(300)
    # The German interface shows German element names (the script runs with locale de-DE).
    page.locator(".notation-item", has_text="Anwendungskomponente").first.click()
    page.wait_for_timeout(250)
    page.keyboard.type("Shop")
    page.keyboard.press("Enter")
    page.wait_for_timeout(250)
    page.keyboard.press("Tab")
    page.wait_for_timeout(300)
    page.keyboard.type("CRM")
    page.keyboard.press("Enter")
    page.wait_for_timeout(300)
    edge = next(iter(sheet_of("archimate")["edges"].values()))
    check(edge["kind"] == "archimate.Association", "new ArchiMate line is an association")
    page.locator(f'[data-edge="{edge["id"]}"]').first.click(force=True)
    page.wait_for_timeout(200)
    page.get_by_label("Beziehung", exact=True).select_option("archimate.Serving")
    page.wait_for_timeout(300)
    check(next(iter(sheet_of("archimate")["edges"].values()))["kind"] == "archimate.Serving", "relationship type changed in the palette")
    page.screenshot(path=str(OUT / "notation-03-archimate.png"))
    xml = export("ArchiMate", "modell.xml")
    check('xsi:type="ApplicationComponent"' in xml and 'xsi:type="Serving"' in xml and "<view " in xml, "ArchiMate exchange file written")

    # Import the BPMN file again as a new document.
    answer = lambda d: d.accept(str(out / "prozess.bpmn")) if d.type == "prompt" else d.accept()
    page.on("dialog", answer)
    page.keyboard.press("Escape")
    page.locator("body").click(position={"x": 700, "y": 500})
    page.keyboard.press(f"{MOD}+o")
    page.wait_for_function("[...document.querySelectorAll('[data-node]')].some(n => n.textContent.includes('Angebot'))", timeout=8000)
    page.remove_listener("dialog", answer)
    sh = core_state(page)["document"]["sheets"][0]
    check(sh["kind"] == "bpmn" and len(sh["nodes"]) == 4 and len(sh["edges"]) == 2, "BPMN file imported")
    page.screenshot(path=str(OUT / "notation-04-imported.png"))


def notes_scenario(page, errors):
    import tempfile

    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[notes] {what}")

    folder = Path(tempfile.mkdtemp(prefix="mindmap-vault-"))
    (folder / "Ziele.md").write_text("Mehr Umsatz, siehe [[Strategie]].")
    (folder / "Kunden").mkdir()
    (folder / "Kunden" / "Mittelstand.md").write_text("Fertigung und Handel")
    (folder / "Kunden" / "Alt").mkdir()
    (folder / "Archiv").mkdir()
    (folder / ".obsidian").mkdir()
    out = Path(tempfile.mkdtemp(prefix="mindmap-vault-out-"))

    page.goto(URL)
    page.wait_for_selector("[data-node]")
    # Without a folder the notes first explain themselves; the folder is asked for on request.
    page.get_by_role("button", name="Notizen (").click()
    page.wait_for_selector(".notes-empty")
    page.once("dialog", lambda d: d.accept(str(folder)))
    page.get_by_role("button", name="Notizordner wählen").click()
    page.wait_for_selector(".notes-view")
    check(page.locator(".notes-list li button.tree-row:not(.folder)").count() == 2, "note folder lists its Markdown files, also in subfolders")

    # The list is a tree: folders with their subfolders and notes, empty ones too.
    def tree_rows():
        return page.locator(".notes-tree [role=treeitem]").evaluate_all(
            "els => els.map(e => '  '.repeat(Number(e.getAttribute('aria-level')) - 1) + e.querySelector('.tree-name').textContent + (e.classList.contains('folder') ? ' (' + e.querySelector('.tree-count').textContent + ')' : ''))"
        )

    check(tree_rows() == ["Archiv (0)", "Kunden (1)", "  Alt (0)", "  Mittelstand", "Ziele"], f"folders, subfolders and their notes as a tree: {tree_rows()}")
    kunden = page.get_by_role("treeitem", name="Kunden")
    kunden.click()
    check(tree_rows() == ["Archiv (0)", "Kunden (1)", "Ziele"] and kunden.get_attribute("aria-expanded") == "false", "a folder closes with what is in it")
    page.get_by_role("button", name="Alle aufklappen").click()
    check(len(tree_rows()) == 5, "‘expand all’ opens every folder")
    page.get_by_role("button", name="Alle zuklappen").click()
    check(tree_rows() == ["Archiv (0)", "Kunden (1)", "Ziele"], "‘collapse all’ closes every folder")
    page.get_by_role("group", name="Darstellung der Notizliste").get_by_role("button", name="Liste").click()
    flat = page.locator(".notes-list li button").all_inner_texts()
    check(len(flat) == 2 and page.locator(".notes-tree").count() == 0 and any("Kunden" in x for x in flat), f"the flat list is still there: {flat}")
    page.get_by_role("group", name="Darstellung der Notizliste").get_by_role("button", name="Ordner").click()
    # Searching shows matches as a flat list; clearing brings the tree back with its closed folders.
    page.get_by_label("Notizen durchsuchen …").fill("Fertigung")
    page.wait_for_function("document.querySelectorAll('.notes-list li button').length === 1 && !document.querySelector('.notes-tree')")
    check("Mittelstand" in page.locator(".notes-list li button").first.inner_text(), "searching lists the matches, also from a closed folder")
    page.locator(".notes-list li button").first.click()
    page.get_by_label("Notizen durchsuchen …").fill("")
    page.wait_for_selector(".notes-tree")
    check("  Mittelstand" in tree_rows() and page.locator(".notes-tree .tree-row.active .tree-name").inner_text() == "Mittelstand", f"the folder of the note shown opens: {tree_rows()}")
    page.screenshot(path=str(OUT / "notes-00-tree.png"))
    page.get_by_role("button", name="Alle aufklappen").click()

    # New note, renamed; typing [[ suggests notes.
    # "+" offers what a new note can start from; the blank one is as before.
    page.get_by_role("button", name="Neue Notiz", exact=True).click()
    offered = [x.strip() for x in page.locator(".context-menu [role=menuitem]").all_inner_texts()]
    check(offered == ["Leer", "Besprechungsnotiz", "Planungsnotiz", "Prompt-Notiz", "Skill-Notiz", "Risiko-Notiz", "Ideen-Notiz", "Aufgaben-Notiz"], f"‘+’ offers the templates for a new note: {offered}")
    page.get_by_role("menuitem", name="Leer").click()
    page.wait_for_selector(".note-title")
    page.keyboard.type("Strategie")
    page.keyboard.press("Enter")
    page.wait_for_function("document.querySelector('.note-pane h2')?.textContent === 'Strategie'")
    page.get_by_label("Notiztext").click()
    page.keyboard.type("Unsere [[Zie")
    page.wait_for_selector(".note-complete")
    check(page.locator(".note-complete li").first.inner_text().strip() == "Ziele", "[[ suggests matching notes")
    page.keyboard.press("Enter")
    page.keyboard.type(" und [[Mitt")
    page.wait_for_selector(".note-complete")
    page.keyboard.press("Enter")
    page.keyboard.type(" sowie [[Offene Punkte]].")
    page.wait_for_timeout(1300)
    text = (folder / "Strategie.md").read_text()
    check(text == "Unsere [[Ziele]] und [[Mittelstand]] sowie [[Offene Punkte]].", f"note saved as a Markdown file: {text!r}")
    check(page.locator(".note-read .wikilink").count() == 3 and "Ziele" in page.locator(".note-backlinks").inner_text(), "preview shows links, and what links here")
    page.screenshot(path=str(OUT / "notes-01-editor.png"))

    # Following a link; renaming updates the links elsewhere.
    page.locator(".note-read .wikilink", has_text="Ziele").click()
    page.wait_for_function("document.querySelector('.note-pane h2')?.textContent === 'Ziele'")
    check("Strategie" in page.locator(".note-backlinks").inner_text(), "backlink from the linking note")
    page.get_by_role("button", name="Umbenennen", exact=True).click()
    page.keyboard.type("Ziele 2027")
    page.keyboard.press("Enter")
    page.wait_for_function("document.querySelector('.note-pane h2')?.textContent === 'Ziele 2027'")
    page.wait_for_timeout(300)
    check((folder / "Ziele 2027.md").exists() and "[[Ziele 2027]]" in (folder / "Strategie.md").read_text(), "renaming a note updates links to it")

    # A note as a map; the topics are the notes.
    page.locator(".notes-list li button", has_text="Strategie").click()
    page.wait_for_function("document.querySelector('.note-pane h2')?.textContent === 'Strategie'")
    page.get_by_role("button", name="Als Map zeigen").click()
    page.wait_for_function("document.querySelector('.notes-view') === null")
    page.wait_for_timeout(800)
    sh = core_state(page)["document"]["sheets"][-1]
    refs = sorted(n["note_ref"] for n in sh["nodes"].values())
    check(sh["name"] == "Strategie" and refs == ["Kunden/Mittelstand", "Strategie", "Ziele 2027"], f"map from a note and its links: {refs}")
    check(not overlaps(node_boxes(page)), "and it is arranged")
    node_by_text(page, "Mittelstand").click()
    page.get_by_role("tab", name="Thema").click()
    page.wait_for_selector(".note-file-link")
    # The file is read after the panel appears; give it a moment instead of racing it.
    try:
        page.wait_for_function("document.querySelector('[data-section=note-file]')?.innerText.includes('Fertigung und Handel')", timeout=5000)
    except Exception:
        pass
    check("Fertigung und Handel" in page.locator("[data-section=note-file]").inner_text(), "topic shows the text of its note file")
    page.screenshot(path=str(OUT / "notes-02-map.png"))

    # A topic's own note becomes a file.
    page.locator(".sheet-tab:not(.add)").first.click()
    page.wait_for_timeout(300)
    node_by_text(page, "Zentrales Thema").click()
    root = core_state(page)["document"]["sheets"][0]
    page.evaluate(
        """([s, r]) => fetch('http://127.0.0.1:5174/rpc', {method:'POST', body: JSON.stringify({method:'execute', params:{command:{type:'batch', commands:[
          {type:'set_node_text', sheet:s, node:r, text:'Projekt Alpha'}, {type:'set_note', sheet:s, node:r, note:'Start im Januar'}]}}})})""",
        [root["id"], root["roots"][0]],
    )
    page.wait_for_function("[...document.querySelectorAll('[data-node]')].some(n => n.textContent.includes('Projekt Alpha'))", timeout=6000)
    node_by_text(page, "Projekt Alpha").click()
    page.get_by_role("button", name="Als Datei").click()
    page.wait_for_selector(".note-file-link")
    n = core_state(page)["document"]["sheets"][0]["nodes"][root["roots"][0]]
    check(n["note_ref"] == "Projekt Alpha" and n["note"] == "" and (folder / "Projekt Alpha.md").read_text() == "Start im Januar", "topic note moved into a note file")

    # One file to pass on carries the note texts.
    page.keyboard.press(f"{MOD}+k")
    page.keyboard.type("eine Datei")
    page.once("dialog", lambda d: d.accept(str(out / "weitergeben.mindmap")))
    page.keyboard.press("Enter")
    for _ in range(50):
        if (out / "weitergeben.mindmap").exists():
            break
        page.wait_for_timeout(100)
    import zipfile, json as _json
    doc = _json.loads(zipfile.ZipFile(out / "weitergeben.mindmap").read("document.json"))
    doc = doc.get("document", doc)
    notes = {n["text"]: (n.get("note"), n.get("note_ref")) for s in doc["sheets"] for n in s["nodes"].values()}
    check(notes["Projekt Alpha"] == ("Start im Januar", None) and notes["Mittelstand"] == ("Fertigung und Handel", None), "export as one file embeds the notes")


def files_scenario(page, errors):
    """Folders are made, renamed, moved and deleted; files that are no notes are shown."""
    import subprocess, tempfile, wave
    from PIL import Image

    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[files] {what}")

    folder = Path(tempfile.mkdtemp(prefix="mindmap-files-"))
    (folder / "Ablage").mkdir()
    (folder / "Ablage" / "Brief.md").write_text("Siehe [[Ablage/Anhang]].")
    (folder / "Ablage" / "Anhang.md").write_text("Anhang")
    media = folder / "Medien"
    media.mkdir()
    (media / "Text.txt").write_text("Hallo Welt\nZweite Zeile mit Ümlaut", encoding="utf-8")
    Image.new("RGB", (40, 30), (200, 30, 30)).save(media / "Bild.png")
    Image.new("RGB", (200, 280), (255, 255, 255)).save(media / "Doku.pdf")
    with wave.open(str(media / "Ton.wav"), "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(8000)
        w.writeframes(b"\x00\x10" * 8000)
    subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=duration=2:size=160x120:rate=10", "-c:v", "libvpx", "-y", str(media / "Film.webm")],
        check=True,
    )
    (media / "Programm.exe").write_bytes(b"MZ")
    (media / ".versteckt.txt").write_text("nein")

    # The folder is the one used last time.
    page.add_init_script(f"localStorage.getItem('vault.path') || localStorage.setItem('vault.path', {json.dumps(str(folder))})")
    page.goto(URL)
    page.wait_for_selector("[data-node]")
    page.get_by_role("button", name="Notizen (").click()
    page.wait_for_selector(".notes-tree")

    def tree_rows():
        return page.locator(".notes-tree [role=treeitem]").evaluate_all(
            "els => els.map(e => '  '.repeat(Number(e.getAttribute('aria-level')) - 1) + e.querySelector('.tree-name').textContent + (e.classList.contains('folder') ? ' (' + e.querySelector('.tree-count').textContent + ')' : e.classList.contains('file') ? ' [' + e.querySelector('.tree-kind').textContent + ']' : ''))"
        )

    def row(name):
        return page.locator(".notes-tree [role=treeitem]").filter(has=page.locator(".tree-name", has_text=re.compile(f"^{re.escape(name)}$")))

    want = ["Ablage (2)", "  Anhang", "  Brief", "Medien (5)", "  Bild.png [Bild]", "  Doku.pdf [PDF]", "  Film.webm [Video]", "  Text.txt [Text]", "  Ton.wav [Ton]"]
    check(tree_rows() == want, f"files that can be shown are in the tree, others and hidden ones are not: {tree_rows()}")

    # Each kind of file gets its preview.
    row("Text.txt").click()
    page.wait_for_selector(".file-text pre")
    check(page.locator(".file-text pre").inner_text() == "Hallo Welt\nZweite Zeile mit Ümlaut", "a text file is shown as text")
    check("Medien/Text.txt" in page.locator(".file-pane h2").inner_text() and "Text · " in page.locator(".file-pane header").inner_text(), "the preview names the file, its kind and size")
    row("Bild.png").click()
    page.wait_for_function("document.querySelector('.file-body img')?.naturalWidth === 40")
    check(True, "a picture is shown")
    row("Ton.wav").click()
    page.wait_for_function("(() => { const a = document.querySelector('.file-body audio'); return a && a.readyState >= 1 && Math.abs(a.duration - 1) < 0.1 })()")
    check(True, "a sound file is loaded into a player")
    row("Film.webm").click()
    page.wait_for_function("document.querySelector('.file-body video')?.videoWidth === 160")
    page.evaluate("document.querySelector('.file-body video').currentTime = 1.5")
    page.wait_for_function("(() => { const v = document.querySelector('.file-body video'); return !v.seeking && v.currentTime > 1.4 && v.readyState >= 2 })()")
    check(True, "a video is loaded into a player and can be sought")
    page.screenshot(path=str(OUT / "files-01-video.png"))
    row("Doku.pdf").click()
    page.wait_for_selector(".file-body iframe")
    src = page.locator(".file-body iframe").get_attribute("src")
    got = page.evaluate("async (u) => { const r = await fetch(u); const b = new Uint8Array(await r.arrayBuffer()); return [r.status, r.headers.get('content-type'), String.fromCharCode(...b.slice(0, 5))] }", src)
    check("/vault/Medien/Doku.pdf" in src and got == [200, "application/pdf", "%PDF-"], f"a PDF is handed to the viewer of the web view: {got}")
    base = src.split("/vault/")[0]
    part = page.evaluate("async (u) => { const r = await fetch(u, { headers: { Range: 'bytes=0-3' } }); return [r.status, (await r.arrayBuffer()).byteLength] }", f"{base}/vault/Medien/Film.webm")
    check(part == [206, 4], f"files are served in parts: {part}")
    import urllib.error, urllib.request

    def status(name):
        try:
            return urllib.request.urlopen(f"{base}/vault/{name}").status
        except urllib.error.HTTPError as e:
            return e.code

    # Asked from here, not from the page: a refused file is no error of the app.
    denied = [status(f) for f in ["Medien/Programm.exe", "Medien/.versteckt.txt", "Ablage/Brief.md", "..%2F..%2Fetc%2Fhosts", "Medien/Fehlt.txt"]]
    check(status("Medien/Text.txt") == 200, "a listed file is served")
    check(denied == [404] * 5, f"other files, hidden ones, notes and paths outside are not served: {denied}")
    page.get_by_role("button", name="Vorschau schließen").click()
    check(page.locator(".file-pane").count() == 0, "the preview closes")

    # A new folder, a folder in it, renamed.
    page.get_by_role("button", name="Neuer Ordner").click()
    page.get_by_label("Name des neuen Ordners").fill("Kunden")
    page.keyboard.press("Enter")
    page.wait_for_function("[...document.querySelectorAll('.notes-tree .tree-name')].some(e => e.textContent === 'Kunden')")
    check((folder / "Kunden").is_dir(), "a new folder is made on disk")
    row("Kunden").click(button="right")
    page.get_by_role("menuitem", name="Neuer Unterordner").click()
    page.get_by_label("Name des neuen Ordners").fill("Nord")
    page.keyboard.press("Enter")
    page.wait_for_function("[...document.querySelectorAll('.notes-tree .tree-name')].some(e => e.textContent === 'Nord')")
    check((folder / "Kunden" / "Nord").is_dir(), "a folder is made inside a folder")
    row("Nord").focus()
    page.keyboard.press("F2")
    page.get_by_label("Neuer Name des Ordners").fill("Süd")
    page.keyboard.press("Enter")
    page.wait_for_function("[...document.querySelectorAll('.notes-tree .tree-name')].some(e => e.textContent === 'Süd')")
    check((folder / "Kunden" / "Süd").is_dir() and not (folder / "Kunden" / "Nord").exists(), "F2 renames a folder")
    page.get_by_role("button", name="Neuer Ordner").click()
    page.get_by_label("Name des neuen Ordners").fill("Verworfen")
    page.keyboard.press("Escape")
    check(not (folder / "Verworfen").exists() and page.get_by_label("Name des neuen Ordners").count() == 0, "Escape makes no folder")

    # A note is dragged into a folder; a folder moves through the menu, and links follow.
    row("Brief").drag_to(row("Kunden"))
    page.wait_for_function("document.querySelector('.notes-tree .tree-row[title=\"Kunden/Brief\"]')")
    check((folder / "Kunden" / "Brief.md").exists() and not (folder / "Ablage" / "Brief.md").exists(), "dragging a note onto a folder moves its file")
    row("Ablage").click(button="right")
    page.get_by_role("menuitem", name="Verschieben nach").click()
    targets = page.locator(".context-menu button.nested").all_inner_texts()
    check([x.strip() for x in targets] == ["Kunden", "Kunden/Süd", "Medien"], f"the menu offers the folders a folder can move to: {targets}")
    page.locator(".context-menu button.nested", has_text=re.compile("^\\s*Kunden\\s*$")).click()
    page.wait_for_function("document.querySelector('.notes-tree .tree-row[title=\"Kunden/Ablage/Anhang\"]')")
    brief = (folder / "Kunden" / "Brief.md").read_text()
    check((folder / "Kunden" / "Ablage" / "Anhang.md").exists() and not (folder / "Ablage").exists() and brief == "Siehe [[Kunden/Ablage/Anhang]].", f"a moved folder takes its notes along and links follow: {brief!r}")
    row("Ablage").drag_to(page.locator(".notes-tree .tree-row[title='Medien/Bild.png']"))
    page.wait_for_function("document.querySelector('.notes-tree .tree-row[title=\"Medien/Ablage/Anhang\"]')")
    check((folder / "Medien" / "Ablage" / "Anhang.md").exists(), "dropping on something in a folder moves into that folder")

    # A new note in a folder.
    row("Süd").click(button="right")
    page.get_by_role("menuitem", name="Neue Notiz hier").click()
    page.get_by_role("menuitem", name="Risiko-Notiz").click()
    page.wait_for_selector(".note-title")
    made = folder / "Kunden" / "Süd" / "Risiko-Notiz.md"
    check(page.locator(".note-title").input_value() == "Kunden/Süd/Risiko-Notiz" and made.exists() and "## Frühwarnzeichen" in made.read_text(), "‘new note here’ makes a note from a template in the folder")
    page.keyboard.type("Kunden/Süd/Meier")
    page.keyboard.press("Enter")
    page.wait_for_function("document.querySelector('.note-pane h2')?.textContent === 'Kunden/Süd/Meier'")
    check((folder / "Kunden" / "Süd" / "Meier.md").exists() and not made.exists(), "and the note is named right away")

    # Deleting asks first and says what goes; the open note of the folder is not written back.
    asked = []
    page.once("dialog", lambda d: (asked.append(d.message), d.dismiss()))
    row("Kunden").click(button="right")
    page.get_by_role("menuitem", name="Löschen").click()
    page.wait_for_timeout(300)
    check(len(asked) == 1 and "2 Notizen" in asked[0] and "0 weitere Dateien" in asked[0] and (folder / "Kunden").is_dir(), f"deleting a folder asks first and says what it holds: {asked}")
    page.once("dialog", lambda d: d.accept())
    row("Kunden").click(button="right")
    page.get_by_role("menuitem", name="Löschen").click()
    page.wait_for_function("![...document.querySelectorAll('.notes-tree .tree-name')].some(e => e.textContent === 'Kunden')")
    page.wait_for_timeout(1500)
    check(not (folder / "Kunden").exists() and (media / "Text.txt").exists() and page.locator(".note-pane.note-none").count() == 1, "the folder is gone with all in it, the rest is untouched, and its open note is closed")
    page.screenshot(path=str(OUT / "files-02-tree.png"))

    # A note from a template: its skeleton with the date of the day, shown in editor and preview.
    import datetime

    page.get_by_role("button", name="Neue Notiz", exact=True).click()
    page.get_by_role("menuitem", name="Besprechungsnotiz").click()
    page.wait_for_selector(".note-title")
    page.keyboard.press("Enter")
    page.wait_for_function("document.querySelector('.note-pane h2')?.textContent === 'Besprechungsnotiz'")
    text = (folder / "Besprechungsnotiz.md").read_text()
    today = datetime.date.today().strftime("%d.%m.%Y")
    check(f"**Datum:** {today}" in text and "## Tagesordnung" in text and "## Entscheidungen" in text and "{date}" not in text, "a meeting note starts with its sections and the date of the day")
    page.wait_for_function("[...document.querySelectorAll('.markdown .md-block')].some(b => b.textContent.trim() === 'Entscheidungen')")
    check(page.get_by_label("Notiztext").input_value() == text, "and it is in the editor, ready to be filled in")
    page.get_by_role("button", name="Neue Notiz", exact=True).click()
    page.get_by_role("menuitem", name="Besprechungsnotiz").click()
    page.wait_for_selector(".note-title")
    check(page.locator(".note-title").input_value() == "Besprechungsnotiz 2", "a second one gets a name of its own")
    # Named at once, while the note before it is still the one loaded: the new note gets the name.
    page.keyboard.type("Jour fixe")
    page.keyboard.press("Enter")
    page.wait_for_function("document.querySelector('.note-pane h2')?.textContent === 'Jour fixe'")
    check((folder / "Jour fixe.md").exists() and (folder / "Besprechungsnotiz.md").exists() and not (folder / "Besprechungsnotiz 2.md").exists(), "naming a new note at once names that note, not the one shown before")
    page.screenshot(path=str(OUT / "files-03-template.png"))

    # The note folder itself can be changed from the list, and the choice lasts.
    other = Path(tempfile.mkdtemp(prefix="mindmap-other-"))
    (other / "Woanders.md").write_text("x")
    page.once("dialog", lambda d: d.accept(str(other)))
    page.get_by_role("button", name="Ordner wechseln").click()
    page.wait_for_function("document.querySelector('.notes-tree .tree-row[title=\"Woanders\"]')")
    check(tree_rows() == ["Woanders"] and str(other) in page.locator(".notes-list footer").get_attribute("title"), f"the note folder is changed from the list: {tree_rows()}")
    page.reload()
    page.wait_for_selector("[data-node]")
    page.get_by_role("button", name="Notizen (").click()
    page.wait_for_selector(".notes-tree .tree-row")
    check(tree_rows() == ["Woanders"], f"the chosen folder is still the note folder after a restart: {tree_rows()}")
    # Also beside an open project: its folder is the note folder only until another one is chosen.
    project = Path(tempfile.mkdtemp(prefix="mindmap-project-"))
    (project / "Im Projekt.md").write_text("x")
    page.evaluate("p => fetch('http://127.0.0.1:5174/rpc', { method: 'POST', body: JSON.stringify({ method: 'project_open', params: { path: p } }) }).then(r => r.json())", str(project))
    page.evaluate("p => localStorage.setItem('project.path', p)", str(project))
    page.reload()
    page.wait_for_selector("[data-node]")
    page.get_by_role("button", name="Notizen (").click()
    page.wait_for_selector(".notes-tree .tree-row")
    check(tree_rows() == ["Woanders"], f"with a project open the chosen note folder is kept at the next start: {tree_rows()}")
    page.evaluate("fetch('http://127.0.0.1:5174/rpc', { method: 'POST', body: JSON.stringify({ method: 'project_close', params: null }) }).then(r => r.json())")
    page.evaluate("localStorage.removeItem('project.path')")


def outline_wrap_scenario(page, errors):
    """A long topic text is shown in full in the outline: the row grows with its lines."""

    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[outline wrap] {what}")

    long = "Drei Lieferanten prüfen, welche wirklich keine Verbindung zu den Bestellungen haben. Dafür eine Liste der Nummern erstellen und mit dem Einkauf abstimmen, bevor etwas gelöscht wird."
    outline_wrap_walk(page, check, long, "")
    # An engine that does not size a text field to its lines: the app does it itself.
    page.add_init_script("""
      const supports = CSS.supports.bind(CSS)
      CSS.supports = (...a) => (String(a[0]).includes('field-sizing') ? false : supports(...a))
      addEventListener('DOMContentLoaded', () => {
        const s = document.createElement('style')
        s.textContent = 'textarea { field-sizing: fixed !important }'
        document.head.append(s)
      })
    """)
    outline_wrap_walk(page, check, long, " (engine without field sizing)")


def outline_wrap_walk(page, check_, long, mode):
    check = lambda cond, what: check_(cond, what + mode)
    page.goto(URL)
    page.wait_for_selector("[data-node]")
    page.get_by_role("button", name="Neu (⌘N)").click()
    page.get_by_role("menuitem", name="Kanban-Board").click()
    page.wait_for_timeout(500)
    page.get_by_role("button", name="Gliederung / Map umschalten (⇧⌘O)").click()
    page.wait_for_selector(".outline-row textarea")
    rows = page.locator(".outline-row textarea")
    # Scroll height against the height shown: a cut-off field has more text than room.
    cut = lambda: rows.evaluate_all("els => els.filter(e => e.scrollHeight > e.clientHeight + 1).map(e => e.value.slice(0, 30))")
    # A card deep in the tree with a tag, a person and a date beside its text: little room for the text.
    at = rows.evaluate_all("els => els.findIndex(e => e.value === 'Budget freigeben')")
    beside = page.locator(".outline-row").nth(at).locator(".outline-tags, time, .avatars").count()
    check(at > 0 and beside >= 2, f"the row has a tag and more beside its text ({beside})")
    one_line = rows.nth(at).bounding_box()["height"]
    check(cut() == [], f"short texts are shown in full ({cut()})")

    # Typed: the field grows while typing.
    rows.nth(at).click()
    rows.nth(at).fill(long)
    page.wait_for_timeout(200)
    typed = rows.nth(at).bounding_box()["height"]
    check(typed >= one_line + 16 and cut() == [], f"the field grows with the text being typed ({one_line} to {typed}, cut: {cut()})")
    rows.nth(at + 1).click()
    page.wait_for_timeout(400)
    field = page.locator(".outline-row textarea", has_text="Drei Lieferanten")
    check(field.count() == 1 and field.bounding_box()["height"] >= one_line + 16 and cut() == [], f"the stored text is shown in full ({field.bounding_box()['height'] if field.count() else None}, cut: {cut()})")
    below = rows.nth(at + 1).bounding_box()
    box = field.bounding_box()
    check(below["y"] >= box["y"] + box["height"] - 1, "the next row starts below the long text")

    # Narrow window: more lines, still in full. Wide again: fewer lines.
    page.set_viewport_size({"width": 700, "height": 900})
    page.wait_for_timeout(400)
    narrow = field.bounding_box()["height"]
    check(narrow > box["height"] and cut() == [], f"a narrower window gives the text more lines ({box['height']} to {narrow}, cut: {cut()})")
    page.set_viewport_size({"width": 1440, "height": 900})
    page.wait_for_timeout(400)
    check(abs(field.bounding_box()["height"] - box["height"]) <= 1, "a wide window takes the lines back")

    # Leaving and coming back to the outline.
    page.get_by_role("button", name="Gliederung / Map umschalten (⇧⌘O)").click()
    page.wait_for_timeout(300)
    page.get_by_role("button", name="Gliederung / Map umschalten (⇧⌘O)").click()
    page.wait_for_selector(".outline-row textarea")
    page.wait_for_timeout(300)
    check(cut() == [] and field.bounding_box()["height"] >= one_line + 16, f"the text is in full after opening the outline again (cut: {cut()})")


def right_drag_scenario(page, errors):
    """Dragging with the right mouse button moves the view; a right click without moving opens the menu."""

    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[right drag] {what}")

    page.goto(URL)
    page.wait_for_selector("[data-node]")
    page.get_by_role("button", name="Neu (⌘N)").click()
    page.get_by_role("menuitem", name="Projektplan").click()
    page.wait_for_timeout(500)
    node = page.locator("[data-node]").first
    at = lambda: (round(node.bounding_box()["x"]), round(node.bounding_box()["y"]))
    menu = page.locator(".context-menu")
    doc = lambda: core_state(page)["document"]
    before, start, d0 = at(), node.bounding_box(), doc()
    cx, cy = start["x"] + start["width"] / 2, start["y"] + start["height"] / 2

    # On empty canvas.
    page.mouse.move(cx, cy + 220)
    page.mouse.down(button="right")
    page.mouse.move(cx + 60, cy + 250, steps=30)
    page.mouse.move(cx + 120, cy + 280, steps=30)
    page.mouse.up(button="right")
    page.wait_for_timeout(300)
    moved = at()
    check(abs(moved[0] - before[0] - 120) <= 2 and abs(moved[1] - before[1] - 60) <= 2, f"dragging with the right button moves the view ({before} to {moved})")
    check(menu.count() == 0, "no menu opens after a right drag")

    # Starting on a topic: the view moves, the topic stays where it is on the sheet.
    box = node.bounding_box()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.mouse.down(button="right")
    page.mouse.move(box["x"] + box["width"] / 2 - 80, box["y"] + box["height"] / 2 - 40, steps=40)
    page.mouse.up(button="right")
    page.wait_for_timeout(300)
    check(abs(at()[0] - moved[0] + 80) <= 2 and abs(at()[1] - moved[1] + 40) <= 2 and menu.count() == 0, f"a right drag that starts on a topic moves the view too ({moved} to {at()})")
    check(doc() == d0, "a right drag changes nothing in the document")

    # A right click without moving still opens the menu, for the topic under it.
    # Measured at another topic: the clicked one is selected and gets a ring.
    other = page.locator("[data-node]").nth(1)
    at = lambda: (round(other.bounding_box()["x"]), round(other.bounding_box()["y"]))
    here = at()
    node.click(button="right")
    page.wait_for_timeout(300)
    check(menu.count() == 1 and at() == here, f"a right click without moving opens the menu and leaves the view (menus {menu.count()}, {here} to {at()})")
    page.keyboard.press("Escape")
    page.wait_for_timeout(200)
    check(menu.count() == 0, "Escape closes the menu")


def sheet_view_scenario(page, errors):
    """A sheet keeps its zoom and position while another sheet, the calendar or a note is shown."""

    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[sheet view] {what}")

    page.goto(URL)
    page.wait_for_selector("[data-node]")
    page.get_by_role("button", name="Neu (⌘N)").click()
    page.get_by_role("menuitem", name="Kanban-Board").click()
    page.wait_for_timeout(500)
    page.locator(".sheet-tab.add").first.click()
    page.wait_for_function("document.querySelectorAll('.sheet-tab:not(.add)').length === 2")
    tabs = page.locator(".sheet-tab:not(.add)")
    tabs.first.click()
    page.wait_for_function("document.querySelectorAll('[data-node]').length > 5")
    page.wait_for_timeout(400)

    def view():
        box = page.locator("[data-node]").first.bounding_box()
        return page.locator(".zoom-value").inner_text().strip(), round(box["x"]), round(box["y"])

    same = lambda a, b: a[0] == b[0] and abs(a[1] - b[1]) <= 1 and abs(a[2] - b[2]) <= 1
    fitted = view()
    stage = page.locator(".canvas").bounding_box()
    page.mouse.move(stage["x"] + stage["width"] / 2, stage["y"] + stage["height"] / 2)
    page.keyboard.down("Meta")
    page.mouse.wheel(0, -40)
    page.keyboard.up("Meta")
    page.mouse.wheel(180, 140)
    page.wait_for_timeout(300)
    mine = view()
    check(not same(mine, fitted), f"zooming and moving changes the view: {fitted} -> {mine}")

    tabs.nth(1).click()
    page.wait_for_timeout(500)
    tabs.first.click()
    page.wait_for_function("document.querySelectorAll('[data-node]').length > 5")
    page.wait_for_timeout(500)
    check(same(view(), mine), f"back from another sheet, zoom and position are as they were left: {view()} (left {mine})")

    page.get_by_role("button", name="Aufgaben-Kalender", exact=True).click()
    page.wait_for_selector(".calendar")
    page.get_by_role("button", name="Aufgaben-Kalender", exact=True).click()
    page.wait_for_function("document.querySelectorAll('[data-node]').length > 5")
    page.wait_for_timeout(400)
    check(same(view(), mine), f"and back from the calendar: {view()}")

    # The other sheet, an empty one, keeps a view of its own.
    zoom = lambda: page.locator(".zoom-value").inner_text().strip()
    tabs.nth(1).click()
    page.wait_for_timeout(500)
    other = zoom()
    page.mouse.move(stage["x"] + stage["width"] / 2, stage["y"] + stage["height"] / 2)
    page.keyboard.down("Meta")
    page.mouse.wheel(0, 60)
    page.keyboard.up("Meta")
    page.wait_for_timeout(300)
    left = zoom()
    tabs.first.click()
    page.wait_for_timeout(500)
    check(same(view(), mine), f"the first sheet is still as it was left: {view()}")
    tabs.nth(1).click()
    page.wait_for_timeout(500)
    check(left != other and zoom() == left, f"each sheet keeps its own view: {zoom()} (left {left}, at first {other})")

    # Asking for it still fits the sheet into the window.
    tabs.first.click()
    page.wait_for_timeout(400)
    page.keyboard.press("Meta+k")
    page.keyboard.type("An Fenster anpassen")
    page.keyboard.press("Enter")
    page.wait_for_timeout(500)
    check(same(view(), fitted), f"“An Fenster anpassen” shows the whole sheet again: {view()} (fitted {fitted})")


def places_scenario(page, errors):
    """Where a task lies and where it goes: the inbox, the place at the field, path lines, groups, and what a drop will do."""
    import tempfile

    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[places] {what}")

    folder = Path(tempfile.mkdtemp(prefix="mindmap-places-"))
    plan = folder / "Plan.md"
    plan.write_text("# Plan\n\n- [ ] Umzug\n", encoding="utf-8")
    nodes = lambda: core_state(page)["document"]["sheets"][0]["nodes"]
    node = lambda text: next((n for n in nodes().values() if n["text"] == text), None)
    toast = lambda text: page.locator(".toast", has_text=text)

    page.add_init_script(f"localStorage.getItem('vault.path') || localStorage.setItem('vault.path', {json.dumps(str(folder))})")
    page.goto(URL)
    page.wait_for_selector("[data-node]")
    page.get_by_role("button", name="Neu (⌘N)").click()
    page.get_by_role("menuitem", name="Kanban-Board").click()
    page.wait_for_timeout(500)
    page.get_by_role("button", name="Aufgaben-Kalender", exact=True).click()
    page.wait_for_selector(".cal-unscheduled .cal-task")
    side = page.locator(".cal-unscheduled")
    path_of = lambda title: side.locator(".cal-task", has=page.locator(".cal-text", has_text=title)).first.locator(".cal-path").inner_text()

    # Every task says where it lies.
    check(path_of("Angebote einholen") == "Kanban-Board › Backlog" and path_of("Entwurf schreiben") == "Kanban-Board › In Arbeit", f"a task of the map names its sheet and column: {path_of('Angebote einholen')}")
    check(path_of("Umzug") == "Notiz Plan", f"a task of a note names its note: {path_of('Umzug')}")

    # A new task goes to the inbox, and the field says so before anything is typed.
    days = page.locator(".cal-day").evaluate_all("els => els.map(e => e.dataset.day)")
    cell = lambda d: page.locator(f'.cal-day[data-day="{d}"]')
    cell(days[1]).locator(".cal-add").click()
    where = page.locator(".cal-place")
    check(where.inner_text().replace("\n", " ").strip() == "in: Kanban-Board › Backlog ▾", f"the field names the inbox as the place: {where.inner_text()!r}")
    page.locator(".cal-new").fill("Angebot prüfen +Haus !2 @anna")
    page.locator(".cal-new").press("Enter")
    toast("Angelegt in: Kanban-Board › Backlog").wait_for()
    made = node("Angebot prüfen")
    backlog = node("Backlog")
    anna = next(p["id"] for p in core_state(page)["document"]["people"].values() if p["name"].startswith("Anna"))
    check(made and made["parent"] == backlog["id"] and made["task"]["due"] == days[1] and made["task"]["project"] == "Haus" and made["task"]["priority"] == 2 and made["task"]["assignees"] == [anna], "the task lies in the backlog with the day, and with project, priority and person as typed")
    toast("Angelegt in").get_by_role("button", name="Rückgängig").click()
    page.wait_for_timeout(400)
    check(node("Angebot prüfen") is None, "“Rückgängig” in the message takes it back")

    # Another place is chosen at the field: a note.
    cell(days[2]).locator(".cal-add").click()
    page.locator(".cal-place").click()
    picker = page.get_by_role("dialog", name="Ort der Aufgabe wählen")
    groups = picker.locator("h4").all_inner_texts()
    check([g.upper() for g in groups] == ["EINGANG", "BLÄTTER UND SPALTEN", "NOTIZEN"], f"the list offers the inbox, the columns and the notes: {groups}")
    picker.get_by_role("button", name="Notiz Plan").click()
    check("Notiz Plan" in page.locator(".cal-place").inner_text() and page.evaluate("document.activeElement.classList.contains('cal-new')"), "the chosen place stands at the field, and typing goes on")
    page.locator(".cal-new").fill("Kartons kaufen")
    page.locator(".cal-new").press("Enter")
    toast("Angelegt in: Notiz Plan").wait_for()
    check(plan.read_text(encoding="utf-8") == f"# Plan\n\n- [ ] Umzug\n- [ ] Kartons kaufen 📅 {days[2]}\n", "the task is a new line at the end of the note")
    toast("Angelegt in: Notiz Plan").get_by_role("button", name="Rückgängig").click()
    page.wait_for_function("!document.querySelector('.toast')", timeout=8000) if False else page.wait_for_timeout(500)
    check(plan.read_text(encoding="utf-8") == "# Plan\n\n- [ ] Umzug\n", "“Rückgängig” removes the line again")

    # Below a task: looked for by name; the place used last is offered again.
    cell(days[2]).locator(".cal-add").click()
    page.locator(".cal-place").click()
    check("ZULETZT BENUTZT" in [g.upper() for g in picker.locator("h4").all_inner_texts()], "the place used last is offered again")
    picker.get_by_label("Ort oder Aufgabe suchen").fill("umz")
    picker.get_by_role("button", name="Unteraufgabe von Umzug").click()
    page.locator(".cal-new").fill("Wagen mieten")
    page.locator(".cal-new").press("Enter")
    toast("Angelegt in: Unteraufgabe von Umzug").wait_for()
    check(plan.read_text(encoding="utf-8") == f"# Plan\n\n- [ ] Umzug\n  - [ ] Wagen mieten 📅 {days[2]}\n", "a task chosen as place gets the new one as its subtask")
    page.screenshot(path=str(OUT / "places-01-calendar.png"))

    # Groups in the list of tasks without a day.
    side.get_by_label("Gruppieren nach").select_option("place")
    heads = [" ".join(h.split()) for h in side.locator(".cal-group h4").all_inner_texts()]
    check([h.upper() for h in heads] == ["KANBAN-BOARD 5", "NOTIZ PLAN 1"], f"tasks without a day stand in groups by where they lie: {heads}")
    side.get_by_label("Gruppieren nach").select_option("none")

    # Dragging: every day shows it takes a task, and a sign says what the drop will do.
    chip = side.locator(".cal-task", has=page.locator(".cal-text", has_text="Angebote einholen")).first
    data = page.evaluate_handle("new DataTransfer()")
    chip.dispatch_event("dragstart", {"dataTransfer": data})
    box = cell(days[3]).bounding_box()
    cell(days[3]).dispatch_event("dragover", {"dataTransfer": data, "clientX": box["x"] + 30, "clientY": box["y"] + 80})
    sign = page.locator(".cal-drag-hint")
    check(page.locator(".calendar.dragging-on").count() == 1 and sign.is_visible() and sign.inner_text().startswith("Fällig am "), f"while dragging, a sign at the pointer says what the drop does: {sign.inner_text()!r}")
    side.dispatch_event("dragover", {"dataTransfer": data, "clientX": 900, "clientY": 300})
    check(sign.inner_text() == "Bleibt ohne Termin", f"and says when nothing would change: {sign.inner_text()!r}")
    cell(days[3]).dispatch_event("dragover", {"dataTransfer": data, "clientX": box["x"] + 30, "clientY": box["y"] + 80})
    cell(days[3]).dispatch_event("drop", {"dataTransfer": data})
    chip.dispatch_event("dragend", {"dataTransfer": data})
    toast("„Angebote einholen“ ist jetzt fällig am").wait_for()
    check(node("Angebote einholen")["task"]["due"] == days[3] and not sign.is_visible(), "after the drop a message says what happened")
    toast("ist jetzt fällig am").get_by_role("button", name="Rückgängig").click()
    page.wait_for_timeout(400)
    check(node("Angebote einholen")["task"]["due"] is None, "and takes it back")
    page.screenshot(path=str(OUT / "places-02-calendar.png"))

    # The task list: the same line, and the same groups.
    page.get_by_role("tab", name="Aufgaben", exact=True).click()
    page.wait_for_selector(".task-list.from-notes")
    tasks = page.locator(".tasks")
    line = lambda title: tasks.locator(".task-row", has_text=title).first.locator(".task-path").inner_text()
    check(line("Angebote einholen") == "Kanban-Board › Backlog" and line("Umzug") == "Notiz Plan", f"the task list shows the same line: {line('Angebote einholen')} / {line('Umzug')}")
    check(tasks.locator(".task-row.sub .task-path").count() == 0, "a subtask stands below its task and needs no line")
    tasks.get_by_label("Gruppieren nach").select_option("status")
    heads = [h.split("\n")[0].strip() for h in tasks.locator(".task-group h3").all_inner_texts()]
    check(len(heads) >= 3 and heads[0].upper().startswith("OFFEN") and tasks.locator(".task-group").first.locator(".task-row", has_text="Wagen mieten").count() == 1 and tasks.locator(".task-group").first.locator(".task-row", has_text="Angebote einholen").count() == 1, f"grouped by status, tasks of map and notes stand together: {heads}")
    tasks.get_by_label("Gruppieren nach").select_option("none")
    page.screenshot(path=str(OUT / "places-03-list.png"))

    # The board: before a card is dropped, a sign says what the drop does.
    page.get_by_role("button", name="Aufgaben-Kalender", exact=True).click()
    page.wait_for_selector("[data-node]")
    card = page.locator(f'[data-node="{node("Angebote einholen")["id"]}"]')
    column = page.locator(f'[data-node="{node("In Arbeit")["id"]}"]')
    a, b = card.bounding_box(), column.bounding_box()
    page.mouse.move(a["x"] + a["width"] / 2, a["y"] + a["height"] / 2)
    page.mouse.down()
    for i in range(1, 11):
        page.mouse.move(a["x"] + a["width"] / 2 + (b["x"] + b["width"] / 2 - a["x"] - a["width"] / 2) * i / 10, a["y"] + a["height"] / 2 + (b["y"] + b["height"] / 2 - a["y"] - a["height"] / 2) * i / 10)
    board_sign = page.locator(".drop-sign")
    check(board_sign.is_visible() and board_sign.inner_text() == "Status: In Arbeit", f"on the board the sign names the status the column sets: {board_sign.inner_text()!r}")
    page.mouse.up()
    toast("„Angebote einholen“: Status: In Arbeit").wait_for()
    page.wait_for_timeout(400)
    check(node("Angebote einholen")["task"]["status"] == "in_progress" and not board_sign.is_visible(), "the drop sets it, and a message says so")
    toast("Status: In Arbeit").get_by_role("button", name="Rückgängig").click()
    page.wait_for_timeout(500)
    check(node("Angebote einholen")["task"]["status"] == "open", "and takes it back")


def subtasks_scenario(page, errors):
    """Tasks have subtasks, on the map and in notes; task list, calendar and note preview fold them."""
    import tempfile

    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[subtasks] {what}")

    folder = Path(tempfile.mkdtemp(prefix="mindmap-subtasks-"))
    plan = folder / "Plan.md"
    plan.write_text("# Plan\n\n- [ ] Umzug\n  - [x] Kartons\n    - [ ] Etiketten\n  - [ ] Wagen\n- [ ] Feier\n", encoding="utf-8")
    nodes = lambda: core_state(page)["document"]["sheets"][0]["nodes"]
    node = lambda text: next(n for n in nodes().values() if n["text"] == text)

    page.add_init_script(f"localStorage.getItem('vault.path') || localStorage.setItem('vault.path', {json.dumps(str(folder))})")
    page.on("dialog", lambda d: d.accept())
    page.goto(URL)
    page.wait_for_selector("[data-node]")
    page.get_by_role("button", name="Neu (⌘N)").click()
    page.get_by_role("menuitem", name="Kanban-Board").click()
    page.wait_for_timeout(500)

    # The task list: subtasks stand under their task and fold away.
    page.get_by_role("tab", name="Aufgaben", exact=True).click()
    page.wait_for_selector(".task-list.from-notes")
    tasks = page.locator(".tasks")
    rows = lambda sel: page.locator(f"{sel} > li.task-row:not(.task-sub-new)").evaluate_all(
        "els => els.map(e => '  '.repeat(Number(e.dataset.depth)) + [...e.querySelector('.task-text').childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim())"
    )
    check(rows(".task-list.from-notes") == ["Umzug", "  Wagen", "  Kartons", "    Etiketten", "Feier"], f"tasks from a note stand as a tree, by the indent of their lines: {rows('.task-list.from-notes')}")
    tasks.get_by_role("button", name="Unteraufgaben verbergen: Umzug").click()
    check(rows(".task-list.from-notes") == ["Umzug", "Feier"], "a task folds away everything below it")
    tasks.get_by_role("button", name="Unteraufgaben zeigen: Umzug").click()
    tasks.get_by_role("button", name="Unteraufgaben verbergen: Kartons").click()
    check(rows(".task-list.from-notes") == ["Umzug", "  Wagen", "  Kartons", "Feier"], "a subtask folds only what is below itself")
    tasks.get_by_role("button", name="Unteraufgaben zeigen: Kartons").click()

    # A subtask is added from the list: to a task of the map and to a task in a note.
    first = ".task-list:not(.from-notes)"
    tasks.get_by_role("button", name="Unteraufgabe hinzufügen: Entwurf schreiben").click()
    page.get_by_label("Neue Unteraufgabe").fill("Gliederung")
    page.get_by_label("Neue Unteraufgabe").press("Enter")
    page.wait_for_function("[...document.querySelectorAll('.task-row.sub .task-text')].some(e => e.textContent.includes('Gliederung'))")
    made = node("Gliederung")
    check(made["parent"] == node("Entwurf schreiben")["id"] and made["task"]["status"] == "open", "“+” on a task of the map adds a topic below it that is an open task")
    listed = rows(first)
    check(listed[listed.index("Entwurf schreiben") + 1] == "  Gliederung" and tasks.get_by_role("button", name="Unteraufgaben verbergen: Entwurf schreiben").count() == 1, f"it stands under its task, which now folds: {listed}")
    tasks.get_by_role("button", name="Unteraufgabe hinzufügen: Feier").click()
    page.get_by_label("Neue Unteraufgabe").fill("Gäste einladen")
    page.get_by_label("Neue Unteraufgabe").press("Enter")
    page.wait_for_function("[...document.querySelectorAll('.from-notes .task-row.sub .task-text')].some(e => e.textContent.includes('Gäste einladen'))")
    check(plan.read_text(encoding="utf-8").endswith("- [ ] Feier\n  - [ ] Gäste einladen\n"), "“+” on a task in a note writes an indented check box below it")
    page.screenshot(path=str(OUT / "subtasks-01-list.png"))

    # A filter that only a subtask passes shows it on its own.
    page.get_by_label("Aufgaben filtern").fill("etiketten")
    page.wait_for_timeout(300)
    check(rows(".task-list.from-notes") == ["Etiketten"], f"a subtask alone in the list stands at the margin: {rows('.task-list.from-notes')}")
    page.get_by_label("Aufgaben filtern").fill("")

    # The calendar: a task shows how many subtasks are done and unfolds them.
    page.get_by_role("button", name="Aufgaben-Kalender", exact=True).click()
    page.wait_for_selector(".cal-unscheduled .cal-task")
    side = page.locator(".cal-unscheduled")
    top = side.locator(".cal-group > ul > .cal-item > .cal-row .cal-text").all_inner_texts()
    check("Umzug" in top and "Feier" in top and not {"Kartons", "Wagen", "Etiketten"} & set(top), f"a subtask stands below its task, not a second time beside it: {top}")
    fold = side.get_by_role("button", name="Unteraufgaben verbergen: Umzug")
    subs = side.locator(".cal-item", has=page.get_by_role("button", name="Unteraufgaben verbergen: Umzug")).first.locator(".cal-subs").first
    check(fold.inner_text().strip() == "▾ 1/2" and subs.locator(":scope > .cal-item > .cal-row .cal-text").all_inner_texts() == ["Kartons", "Wagen"], f"a task shows its subtasks and how many are done: {fold.inner_text().strip()}")
    check(subs.locator(".cal-subs .cal-text").all_inner_texts() == ["Etiketten"], "and a subtask shows its own")
    fold.click()
    check(side.get_by_role("button", name="Unteraufgaben zeigen: Umzug").inner_text().strip() == "▸ 1/2" and side.locator('.cal-task[data-task="note:Plan#3"]').count() == 0, "the handle folds them away")
    side.locator('.cal-task[data-task="note:Plan#2"]').first.click(button="right")
    page.get_by_role("menuitem", name="Unteraufgabe hinzufügen").click()
    page.get_by_label("Neue Unteraufgabe").fill("Schlüssel abgeben")
    page.get_by_label("Neue Unteraufgabe").press("Enter")
    page.wait_for_function("[...document.querySelectorAll('.cal-subs .cal-text')].some(e => e.textContent === 'Schlüssel abgeben')")
    check("  - [ ] Wagen\n  - [ ] Schlüssel abgeben\n- [ ] Feier" in plan.read_text(encoding="utf-8"), "the menu of a task adds a subtask, which shows at once")
    page.screenshot(path=str(OUT / "subtasks-02-calendar.png"))
    page.reload()
    page.wait_for_selector("[data-node]")
    page.get_by_role("button", name="Aufgaben-Kalender", exact=True).click()
    page.wait_for_selector(".cal-unscheduled .cal-task")
    page.locator(".cal-unscheduled").get_by_role("button", name="Unteraufgaben verbergen: Kartons").click()
    page.reload()
    page.wait_for_selector("[data-node]")
    page.get_by_role("button", name="Aufgaben-Kalender", exact=True).click()
    page.wait_for_selector(".cal-unscheduled .cal-task")
    check(page.locator(".cal-unscheduled").get_by_role("button", name="Unteraufgaben zeigen: Kartons").count() == 1 and page.locator(".cal-unscheduled").get_by_role("button", name="Unteraufgaben verbergen: Umzug").count() == 1, "what was folded stays folded on the next visit")

    # The note itself: nested check boxes keep their steps and fold.
    page.get_by_role("button", name="Notizen (").click()
    page.wait_for_selector(".notes-tree")
    page.locator(".notes-tree .tree-row[title='Plan']").click()
    read = page.locator(".note-read")
    read.locator("li.check").first.wait_for()
    items = lambda: read.locator("li.check").evaluate_all("els => els.map(e => (parseInt(e.style.marginLeft) || 0) / 22 + ':' + e.textContent.replace(/[▸▾]/g, '').trim())")
    check(items()[:4] == ["0:Umzug", "1:Kartons", "2:Etiketten", "1:Wagen"], f"the preview shows subtasks stepped in: {items()}")
    read.get_by_role("button", name="Unteraufgaben verbergen: Umzug").click()
    check(items()[:2] == ["0:Umzug", "0:Feier"] and read.locator(".md-inline-edit").count() == 0, f"a click on the handle folds them and does not start editing: {items()}")
    read.get_by_role("button", name="Unteraufgaben zeigen: Umzug").click()
    check(len(items()) == 7, "and shows them again")
    page.screenshot(path=str(OUT / "subtasks-03-note.png"))

    # On a board a subtask is a card below its card.
    page.get_by_role("button", name="Zur Map").click()
    # The calendar was in front before the notes; its button leads back to the board.
    page.wait_for_selector(".cal-unscheduled")
    page.get_by_role("button", name="Aufgaben-Kalender", exact=True).click()
    page.wait_for_selector("[data-node]")
    # The reload above began a new document.
    page.get_by_role("button", name="Neu (⌘N)").click()
    page.get_by_role("menuitem", name="Kanban-Board").click()
    page.wait_for_timeout(500)
    card = node("Entwurf schreiben")
    page.get_by_role("tab", name="Aufgaben", exact=True).click()
    page.locator(".tasks").get_by_role("button", name="Unteraufgabe hinzufügen: Entwurf schreiben").click()
    page.get_by_label("Neue Unteraufgabe").fill("Quellen sammeln")
    page.get_by_label("Neue Unteraufgabe").press("Enter")
    page.wait_for_function("[...document.querySelectorAll('.task-row.sub .task-text')].some(e => e.textContent.includes('Quellen sammeln'))")
    sub = node("Quellen sammeln")
    check(sub["parent"] == card["id"] and page.locator(f'[data-node="{sub["id"]}"]').count() == 1, "on a board the subtask is a card below its card")
    page.keyboard.press("Escape")
    page.locator(f'[data-node="{card["id"]}"]').click()
    page.keyboard.press("Meta+z")
    page.wait_for_timeout(400)
    check(not any(n["text"] == "Quellen sammeln" for n in nodes().values()), "and ⌘Z takes it back")


def note_format_scenario(page, errors):
    """The format bar of a note: it formats what is marked while writing on the right, and the preview shows it."""
    import tempfile

    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[note format] {what}")

    folder = Path(tempfile.mkdtemp(prefix="mindmap-format-"))
    (folder / "Text.md").write_text("Erster Absatz mit wichtigem Wort.\n", encoding="utf-8")
    page.add_init_script(f"localStorage.getItem('vault.path') || localStorage.setItem('vault.path', {json.dumps(str(folder))})")
    page.goto(URL)
    page.wait_for_selector("[data-node]")
    page.get_by_role("button", name="Notizen (").click()
    page.wait_for_selector(".notes-tree")
    page.locator(".notes-tree .tree-row[title='Text']").click()
    left = page.locator(".note-edit textarea")
    page.wait_for_function("document.querySelector('.note-edit textarea')?.value.includes('Absatz')")
    right = page.locator(".note-read")
    bar = right.get_by_role("toolbar", name="Text formatieren")
    part = right.locator(".md-inline-edit")
    text = lambda: left.input_value()
    marked = lambda: part.evaluate("el => el.value.slice(el.selectionStart, el.selectionEnd)")
    select = lambda words: part.evaluate("(el, w) => { const i = el.value.indexOf(w); el.focus(); el.setSelectionRange(i, i + w.length) }", words)
    press = lambda name: bar.get_by_role("button", name=name, exact=True).click()

    names = bar.get_by_role("button").evaluate_all("els => els.map(e => e.getAttribute('aria-label'))")
    check(len(names) == 19 and names[:5] == ["Fett", "Kursiv", "Durchgestrichen", "Markiert", "Code im Text"] and "Tabelle" in names and "Checkbox (Aufgabe)" in names, f"the right side of a note has a format bar with every format: {len(names)}")
    check(page.locator(".note-edit").get_by_role("toolbar", name="Text formatieren").get_by_role("button").count() == 19, "the text on the left has the same bar")

    # Writing on the right: a click opens the paragraph, the bar formats what is marked.
    right.locator(".md-block", has_text="Erster Absatz").click()
    part.wait_for()
    select("wichtigem")
    press("Fett")
    check(text() == "Erster Absatz mit **wichtigem** Wort.\n" and marked() == "wichtigem" and part.evaluate("el => el === document.activeElement"), f"“Fett” makes the marked word bold and the writing goes on: {text()!r}")
    part.press("Meta+i")
    check("***wichtigem***" in text(), "⌘I adds italic")
    press("Fett")
    press("Kursiv")
    check(text() == "Erster Absatz mit wichtigem Wort.\n", f"the same buttons take the formats away again: {text()!r}")
    press("Markiert")
    select("Erster")
    press("Durchgestrichen")
    select("Absatz")
    press("Code im Text")
    select("Wort")
    press("Link")
    check(text() == "~~Erster~~ `Absatz` mit ==wichtigem== [Wort](https://).\n" and marked() == "https://", f"struck, code, marked and a link whose address waits to be typed: {text()!r}")
    page.keyboard.type("https://example.org")
    press("Überschrift 2")
    check(text().startswith("## ~~Erster~~"), "a heading takes the whole line")
    press("Normaler Text")
    part.press("Escape")
    shown = right.locator(".md-block").first.inner_html()
    check(all(x in shown for x in ("<del>Erster</del>", "<code>Absatz</code>", "<mark>wichtigem</mark>", 'href="https://example.org"')), "the preview shows all of it")

    # With nothing open, a button starts a new part at the end.
    press("Tabelle")
    part.wait_for()
    check(marked() == "Spalte 1" and "| Spalte 1 | Spalte 2 |\n| --- | --- |\n|  |  |" in text(), "“Tabelle” adds a table at the end with its first head marked")
    page.keyboard.type("Name")
    part.press("Escape")
    check(right.locator("table th").all_inner_texts() == ["Name", "Spalte 2"], "the table shows as a table")
    for name, typed in (("Checkbox (Aufgabe)", "Anrufen"), ("Zitat", "Gesagt ist gesagt"), ("Nummerierte Liste", "Erstens"), ("Überschrift 1", "Titel")):
        press(name)
        part.wait_for()
        page.keyboard.type(typed)
        part.press("Escape")
    press("Codeblock")
    part.wait_for()
    page.keyboard.type("let a = **1**")
    part.press("Escape")
    press("Trennlinie")
    part.wait_for()
    part.press("Escape")
    check(all(x in text() for x in ("- [ ] Anrufen", "> Gesagt ist gesagt", "1. Erstens", "# Titel", "```\nlet a = **1**\n```", "\n---")), "check box, quote, numbered list, heading, code block and rule are written as Markdown")
    check(
        right.locator("li.check input[type=checkbox]").count() == 1 and right.locator("blockquote").inner_text().strip() == "Gesagt ist gesagt" and right.locator("ol li").inner_text() == "Erstens"
        and right.locator("pre code").inner_text() == "let a = **1**" and right.locator("hr").count() == 1 and right.locator("h3", has_text="Titel").count() == 1,
        "and shown as what they are",
    )

    # By keyboard: the bar takes the focus without ending the writing.
    right.locator(".md-block", has_text="Gesagt ist gesagt").click()
    part.wait_for()
    bar.get_by_role("button", name="Zitat", exact=True).focus()
    check(part.count() == 1, "the part stays open while the bar has the focus")
    page.keyboard.press("Enter")
    check("> Gesagt" not in text() and part.evaluate("el => el === document.activeElement"), "a button pressed by keyboard formats the part and gives the focus back")
    part.press("Escape")

    # The same on the left.
    left.evaluate("el => { const i = el.value.indexOf('Erstens'); el.focus(); el.setSelectionRange(i, i + 7) }")
    page.locator(".note-edit").get_by_role("button", name="Fett", exact=True).click()
    check("1. **Erstens**" in text() and left.evaluate("el => el.value.slice(el.selectionStart, el.selectionEnd)") == "Erstens", "the bar on the left formats the text there")
    page.screenshot(path=str(OUT / "format-01-note.png"))
    page.get_by_role("button", name="Zur Map").click()
    page.wait_for_selector("[data-node]")
    page.wait_for_timeout(500)
    check("1. **Erstens**" in (folder / "Text.md").read_text(encoding="utf-8"), "the note is saved as Markdown")


def note_tasks_scenario(page, errors):
    """Check boxes in notes are tasks: on the calendar and in the task list, written back into the note; project and subject filter everywhere."""
    import tempfile
    from datetime import date, timedelta

    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[note tasks] {what}")

    today = date.today()
    monday = today - timedelta(days=today.weekday())
    day = lambda n: (monday + timedelta(days=n)).isoformat()
    folder = Path(tempfile.mkdtemp(prefix="mindmap-note-tasks-"))
    plan = folder / "Plan.md"
    plan.write_text(f"# Plan\n\nWir müssen das Angebot einholen und prüfen.\n- [ ] Besuch planen @Anna #vertrieb !2 +Hausbau ~Finanzen 📅 {day(2)}\n- [x] Auftakt\n- Lieferant fragen\n- [ ] Rückruf @anna\n", encoding="utf-8")
    line = lambda n: plan.read_text(encoding="utf-8").split("\n")[n]
    cell = lambda d: page.locator(f'.cal-day[data-day="{d}"]')
    chip = lambda text: page.locator(".cal-task", has=page.locator(".cal-text", has_text=re.compile(f"^{re.escape(text)}$")))
    shown = lambda: sorted(page.locator(".cal-grid .cal-text, .cal-unscheduled .cal-text").all_inner_texts())
    group = lambda label: page.get_by_role("group", name=label, exact=True)
    nodes = lambda: core_state(page)["document"]["sheets"][0]["nodes"]
    node = lambda text: next(n for n in nodes().values() if n["text"] == text)

    page.add_init_script(f"localStorage.getItem('vault.path') || localStorage.setItem('vault.path', {json.dumps(str(folder))})")
    page.on("dialog", lambda d: d.accept())
    page.goto(URL)
    page.wait_for_selector("[data-node]")
    page.get_by_role("button", name="Neu (⌘N)").click()
    page.get_by_role("menuitem", name="Kanban-Board").click()
    page.wait_for_timeout(500)

    # On the calendar the check boxes of the notes stand beside the tasks of the map.
    page.get_by_role("button", name="Aufgaben-Kalender", exact=True).click()
    page.wait_for_function(f"document.querySelector('.cal-day[data-day=\"{day(2)}\"] .cal-task')")
    check(cell(day(2)).locator(".cal-text").all_inner_texts() == ["Besuch planen"] and chip("Besuch planen").locator(".cal-src").count() == 1, "a check box in a note is a task on the day it names, marked as coming from a note")
    check("Auftakt" in page.locator(".cal-unscheduled .cal-text").all_inner_texts() and "Lieferant fragen" not in shown(), "every box is a task, a plain list item is none")
    check("P2" in chip("Besuch planen").inner_text() and chip("Besuch planen").locator(".cal-person").get_attribute("title") == "Anna", "priority and person come from the line")
    check(group("Projekt").count() == 1 and group("Thema").count() == 1, "the calendar offers filters for project and subject")
    group("Verantwortlich").get_by_role("button", name="Anna").click()
    names = group("Verantwortlich").get_by_role("button").all_inner_texts()
    check(names == ["Anna", "Ben"], f"a name in a note is the person of the directory, however it is written: {names}")
    check(shown() == ["Anforderungen sammeln", "Besuch planen", "Budget freigeben", "Rückruf"], f"a person filters tasks of the map and of notes alike: {shown()}")
    group("Verantwortlich").get_by_role("button", name="Anna").click()
    group("Projekt").get_by_role("button", name="Hausbau").click()
    check(shown() == ["Besuch planen"], f"a project shows its tasks: {shown()}")
    page.get_by_role("button", name="Filter aufheben").click()

    # Moved, edited and ticked off, the line in the note changes.
    chip("Besuch planen").drag_to(cell(day(4)))
    page.wait_for_function(f"document.querySelector('.cal-day[data-day=\"{day(4)}\"] .cal-task')")
    check(line(3) == f"- [ ] Besuch planen @Anna #vertrieb !2 +Hausbau ~Finanzen 📅 {day(4)}", f"dragging to another day rewrites the due date in the note: {line(3)}")
    chip("Besuch planen").click()
    form = page.get_by_role("dialog", name="Aufgabe in der Notiz")
    form.wait_for()
    check(form.get_by_label("Projekt").input_value() == "Hausbau" and form.get_by_label("Thema").input_value() == "Finanzen" and "Plan" in form.inner_text(), "a click opens the task with its project, subject and note")
    form.get_by_label("Projekt").fill("Haus am See")
    form.get_by_label("Status").select_option("in_progress")
    form.get_by_role("button", name="Sichern").click()
    page.wait_for_function("!document.querySelector('.note-task-dialog')")
    page.wait_for_timeout(400)
    check(line(3) == f"- [/] Besuch planen @Anna #vertrieb !2 +[Haus am See] ~Finanzen 📅 {day(4)}", f"the form writes status and project into the line: {line(3)}")
    chip("Besuch planen").click(button="right")
    page.get_by_role("menuitem", name="Als erledigt abhaken").click()
    page.wait_for_function("document.querySelector('.cal-grid .cal-task.st-done')")
    check(line(3).startswith("- [x] Besuch planen") and line(3).endswith(f"✅ {today.isoformat()}") and line(0) == "# Plan" and line(4) == "- [x] Auftakt", f"ticked off, the box is checked with today's date and the rest of the note stays: {line(3)}")

    # The task list shows them too, with pickers for project and subject.
    page.get_by_role("tab", name="Aufgaben", exact=True).click()
    page.wait_for_selector(".task-list.from-notes")
    from_notes = lambda: page.locator(".task-list.from-notes .task-text").evaluate_all("els => els.map(e => e.childNodes[e.childNodes.length - 2]?.textContent ?? e.textContent)")
    listed = page.locator(".task-list.from-notes").inner_text()
    check("Besuch planen" in listed and "Auftakt" in listed and "Plan" in listed, "the task list has a section with the tasks from notes and where they stand")
    page.locator(".tasks").get_by_label("Projekt", exact=True).select_option("Haus am See")
    page.wait_for_timeout(300)
    filter_text = page.get_by_label("Aufgaben filtern").input_value()
    listed = page.locator(".tasks").inner_text()
    check(filter_text == 'projekt:"haus am see"' and "Besuch planen" in listed and "Auftakt" not in listed and "Budget freigeben" not in listed, f"the project picker writes a term into the filter and narrows both lists: {filter_text}")
    page.locator(".task-list.from-notes input[type=checkbox]").first.click()
    page.wait_for_timeout(500)
    check(line(3).startswith("- [ ] Besuch planen") and "✅" not in line(3), f"unticking in the list opens the task in the note again: {line(3)}")
    page.get_by_label("Aufgaben filtern").fill("")

    # A task of the map gets a project; the board filters by it.
    page.get_by_role("button", name="Aufgaben-Kalender", exact=True).click()
    page.wait_for_selector("[data-node]")
    page.locator(f'[data-node="{node("Entwurf schreiben")["id"]}"]').click()
    page.get_by_role("tab", name="Thema", exact=True).click()
    project = page.locator(".sidebar label.field", has_text="Projekt").locator("input")
    project.fill("Haus am See")
    project.press("Enter")
    subject = page.locator(".sidebar label.field", has_text=re.compile("^Thema")).locator("input")
    subject.fill("Konzept")
    subject.press("Enter")
    page.wait_for_timeout(300)
    task = node("Entwurf schreiben")["task"]
    check((task["project"], task["subject"]) == ("Haus am See", "Konzept"), f"project and subject are set on a task of the map: {task['project']}, {task['subject']}")
    bar = page.locator(".filter-bar")
    bar.locator('.filter-pick[data-list="Projekt"]').click()
    projects = [x.strip() for x in bar.get_by_role("option").all_inner_texts()]
    bar.locator('.filter-pick[data-list="Thema"]').click()
    subjects = [x.strip() for x in bar.get_by_role("option").all_inner_texts()]
    check(projects == ["Haus am See"] and subjects == ["Konzept"], f"the board's filter bar offers the project and the subject ({projects}, {subjects})")
    bar.locator('.filter-pick[data-list="Projekt"]').click()
    bar.get_by_role("option", name="Haus am See").click()
    page.wait_for_timeout(300)
    faded = page.locator("[data-node][opacity]").count()
    check(page.get_by_label("Suchen", exact=True).input_value() == 'projekt:"haus am see"' and faded >= 4, f"the chip filters the board by project ({faded} cards dimmed)")
    bar.get_by_role("button", name="Filter aufheben").click()

    # In the note: marked lines become tasks, marked words a task of their own.
    page.get_by_role("button", name="Notizen (").click()
    page.wait_for_selector(".notes-tree")
    page.locator(".notes-tree .tree-row[title='Plan']").click()
    area = page.locator(".note-edit textarea")
    page.wait_for_function("document.querySelector('.note-edit textarea')?.value.includes('Lieferant')")
    select = lambda part: area.evaluate("(el, part) => { const i = el.value.indexOf(part); el.focus(); el.setSelectionRange(i, i + part.length) }", part)
    select("- Lieferant fragen")
    page.get_by_role("button", name="Aufgabe erstellen").click()
    check("- [ ] Lieferant fragen" in area.input_value(), "“Aufgabe erstellen” turns the marked line into a check box")
    select("Angebot einholen")
    page.get_by_role("button", name="Aufgabe erstellen").click()
    value = area.input_value()
    check("prüfen.\n- [ ] Angebot einholen\n" in value and "Wir müssen das Angebot einholen und prüfen." in value, "marked words become a task of their own below the sentence")
    page.screenshot(path=str(OUT / "note-tasks-01-note.png"))
    page.get_by_role("button", name="Zur Map").click()
    page.wait_for_selector("[data-node]")
    page.wait_for_timeout(500)
    check("- [ ] Lieferant fragen" in plan.read_text(encoding="utf-8"), "the note is saved with its new tasks")
    page.get_by_role("button", name="Aufgaben-Kalender", exact=True).click()
    page.wait_for_function("[...document.querySelectorAll('.cal-unscheduled .cal-text')].some(e => e.textContent === 'Lieferant fragen')")
    waiting = page.locator(".cal-unscheduled .cal-text").all_inner_texts()
    check("Lieferant fragen" in waiting and "Angebot einholen" in waiting, "the new tasks wait on the calendar without a due date")
    page.screenshot(path=str(OUT / "note-tasks-02-calendar.png"))

    # The form offers the people of the directory.
    chip("Rückruf").click()
    form.wait_for()
    form.get_by_role("group", name="Person hinzufügen").get_by_role("button", name="+ Ben").click()
    form.get_by_role("button", name="Sichern").click()
    page.wait_for_function("!document.querySelector('.note-task-dialog')")
    page.wait_for_timeout(400)
    check("- [ ] Rückruf @anna @Ben" in plan.read_text(encoding="utf-8"), "a person of the directory is added to a task in a note with one click")

    # The AI chat is given the tasks on the calendar and can change one in a note and one on the map.
    reply_file = Path(os.environ.get("MINDMAP_AI_MOCK") or Path(tempfile.gettempdir()) / "mindmap-ai-mock.txt")
    sent_file = Path(str(reply_file) + ".prompt")
    reply_file.write_text("Ich sehe die Aufgaben.", encoding="utf-8")
    sent_file.unlink(missing_ok=True)

    def ask(question):
        before = page.locator(".ai-msg.assistant").count()
        page.get_by_label("Frage an die KI").fill(question)
        page.get_by_label("Frage an die KI").press("Enter")
        page.wait_for_function(f"document.querySelectorAll('.ai-msg.assistant').length > {before} && !document.querySelector('.ai-typing')")

    page.get_by_role("tab", name="KI", exact=True).click()
    page.get_by_label("Assistent", exact=True).select_option("mock")
    page.locator(".ai-panel .segmented button", has_text="Auto").click()
    ask("Was steht an?")
    sent = sent_file.read_text(encoding="utf-8")
    in_note = re.search(r"- \[(n\d+)\] Lieferant fragen \{open; note \"Plan\"\}", sent)
    on_map = re.search(r"- \[(t\d+)\] Entwurf schreiben \{in_progress, project Haus am See, subject Konzept, by Ben", sent)
    check(bool(in_note and on_map), "the assistant is given the tasks of map and notes, with project and subject")
    if in_note and on_map:
        actions = [
            {"type": "set_task", "task": in_note.group(1), "due": day(5), "project": "Hausbau", "status": "in_progress"},
            {"type": "set_task", "task": on_map.group(1), "due": day(6), "priority": 1},
        ]
        reply_file.write_text("Ich plane beide ein.\n\n```mindflow\n" + json.dumps({"actions": actions}) + "\n```", encoding="utf-8")
        ask("Plane beide ein.")
        page.wait_for_function(f"document.querySelector('.cal-day[data-day=\"{day(6)}\"] .cal-task')")
        page.wait_for_timeout(400)
        check(f"- [/] Lieferant fragen +Hausbau 📅 {day(5)}" in plan.read_text(encoding="utf-8"), "the assistant changes a task in a note: status, project and due date are written into the line")
        task = node("Entwurf schreiben")["task"]
        check((task["due"], task["priority"], task["project"]) == (day(6), 1, "Haus am See"), "and a task of the map, leaving its project as it was")
        check(cell(day(5)).locator(".cal-text").all_inner_texts() == ["Lieferant fragen"], "the calendar shows the change at once")

    # The help names the calendar and the tasks in notes.
    page.get_by_role("button", name="Hilfe und Tastenkürzel").click()
    tips = page.locator(".help-tips").inner_text()
    check("Aufgaben-Kalender" in tips and "Aufgaben in Notizen" in tips, "the help explains the calendar and tasks in notes")


def properties_scenario(page, errors):
    """An ArchiMate exchange file with properties, a label and containers: shown, editable, written back."""
    import tempfile

    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[properties] {what}")

    rpc = lambda method, params: page.evaluate(
        "([m, p]) => fetch('http://127.0.0.1:5174/rpc', {method:'POST', body: JSON.stringify({method:m, params:p})}).then(r => r.json())", [method, params]
    )
    sheet = lambda: core_state(page)["document"]["sheets"][0]
    node = lambda text: next(n for n in sheet()["nodes"].values() if n["text"] == text)
    props = lambda text: [(p["name"], p["value"]) for p in node(text)["properties"]]

    sample = Path(__file__).resolve().parent.parent / "crates" / "notation" / "tests" / "data" / "archimate_properties.xml"
    out = Path(tempfile.mkdtemp(prefix="mindmap-properties-"))
    # In the browser the open dialog is a prompt for the path.
    page.on("dialog", lambda d: d.accept(str(sample)) if d.type == "prompt" else d.accept())
    page.goto(URL)
    page.wait_for_selector("[data-node]")
    page.get_by_role("button", name="Öffnen oder importieren … (⌘O)").click()
    page.wait_for_function("document.querySelectorAll('[data-node]').length === 4")
    check(props("Rechnung prüfen") == [("Reifegrad", "produktiv")] and props("Belegerkennung") == [("Reifegrad", "geplant")], "opening an exchange file keeps the properties of its elements")
    frames = [f["title"] for f in sheet()["frames"].values()]
    check(frames == ["Buchhaltung"] and node("Überblick Rechnungseingang")["kind"] is None and node("Legende")["kind"] is None, f"label and containers come along as text and frame: {frames}")
    drawn = page.locator(".stage").inner_text()
    check("Buchhaltung" in drawn and "Überblick" in drawn and "Legende" in drawn, "frame title, label and empty container are drawn")

    # The element shows its properties, and they can be changed.
    page.locator(f'[data-node="{node("Rechnung prüfen")["id"]}"]').click()
    page.get_by_role("tab", name="Element", exact=True).click()
    section = page.locator('section[data-section="properties"]')
    section.wait_for()
    name = section.get_by_label("Name 1", exact=True)
    value = section.get_by_label("Wert Reifegrad", exact=True)
    check(name.input_value() == "Reifegrad" and value.input_value() == "produktiv", "the selected element shows its property with name and value")
    value.fill("abgelöst")
    value.press("Enter")
    page.wait_for_timeout(300)
    check(props("Rechnung prüfen") == [("Reifegrad", "abgelöst")], "a changed value is stored")
    section.get_by_label("Name der neuen Eigenschaft").fill("Kosten")
    section.get_by_label("Wert der neuen Eigenschaft").fill("hoch")
    section.get_by_label("Wert der neuen Eigenschaft").press("Enter")
    page.wait_for_timeout(300)
    check(props("Rechnung prüfen") == [("Reifegrad", "abgelöst"), ("Kosten", "hoch")], "a new property is added")
    page.get_by_role("button", name="Rückgängig (⌘Z)").click()
    page.wait_for_timeout(300)
    check(props("Rechnung prüfen") == [("Reifegrad", "abgelöst")] and section.get_by_label("Name 2", exact=True).count() == 0, "undo takes the new property back")
    section.get_by_label("Name der neuen Eigenschaft").fill("Kosten")
    section.get_by_label("Wert der neuen Eigenschaft").fill("hoch")
    section.get_by_role("button", name="Eigenschaft hinzufügen").click()
    page.wait_for_timeout(300)
    section.get_by_role("button", name="Entfernen Reifegrad").click()
    page.wait_for_timeout(300)
    check(props("Rechnung prüfen") == [("Kosten", "hoch")], "a property can be removed")
    page.screenshot(path=str(OUT / "properties-01.png"))

    # A topic of a mind map has no such section.
    page.locator(f'[data-node="{node("Legende")["id"]}"]').click()
    page.wait_for_timeout(200)
    check(page.locator('section[data-section="properties"]').count() == 0, "a box without a notation type shows no properties")

    # Written back in the language asked for.
    target = out / "zurück.xml"
    rpc("export", {"format": "archimate", "path": str(target), "sheets": [sheet()["id"]], "sizes": {}, "routes": {}, "locale": "de"})
    xml = target.read_text(encoding="utf-8") if target.exists() else ""
    wanted = ["<propertyDefinitions>", '<name xml:lang="de">Kosten</name>', '<name xml:lang="de">Reifegrad</name>', '<value xml:lang="de">hoch</value>', '<value xml:lang="de">geplant</value>',
              'xsi:type="Container"', '<label xml:lang="de">Buchhaltung</label>', 'xsi:type="Label"', '<label xml:lang="de">Legende</label>']
    missing = [w for w in wanted if w not in xml]
    check(xml and not missing and 'xml:lang="en"' not in xml, f"the export writes definitions, properties, container and labels in German (missing: {missing})")


def calendar_scenario(page, errors):
    """The task calendar: tasks on the day they are due, as day, week and month; filters; dragging changes the due date."""
    from datetime import date, timedelta

    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[calendar] {what}")

    def task(text):
        return next(n for s in core_state(page)["document"]["sheets"] for n in s["nodes"].values() if n["text"] == text)["task"]

    today = date.today()
    monday = today - timedelta(days=today.weekday())
    day = lambda n: (monday + timedelta(days=n)).isoformat()
    cell = lambda d: page.locator(f'.cal-day[data-day="{d}"]')
    chip = lambda text: page.locator(".cal-task", has=page.locator(".cal-text", has_text=re.compile(f"^{re.escape(text)}$")))
    in_cell = lambda d: cell(d).locator(".cal-text").all_inner_texts()
    unscheduled = lambda: page.locator(".cal-unscheduled .cal-text").all_inner_texts()

    page.on("dialog", lambda d: d.accept())
    page.goto(URL)
    page.wait_for_selector("[data-node]")
    page.get_by_role("button", name="Neu (⌘N)").click()
    page.get_by_role("menuitem", name="Kanban-Board").click()
    page.wait_for_timeout(500)

    # The calendar is a view of its own, reached from the toolbar.
    page.get_by_role("button", name="Aufgaben-Kalender", exact=True).click()
    page.wait_for_selector(".calendar")
    check(page.locator(".calendar h2").inner_text() == "Aufgaben-Kalender" and page.locator(".cal-views button.on").inner_text() == "Woche", "the task calendar opens from the toolbar, on the week")
    check([c.get_attribute("data-day") for c in page.locator(".cal-day").all()] == [day(i) for i in range(7)], "the week runs from Monday to Sunday and holds today")
    check(page.locator(".cal-day.today").get_attribute("data-day") == today.isoformat(), "today is marked")
    head = page.locator(".calendar h2").bounding_box()
    covered = page.evaluate("([x, y]) => !document.elementFromPoint(x, y).closest('.calendar')", [head["x"] + 4, head["y"] + head["height"] / 2])
    check(not covered, "nothing of the map lies over the calendar's heading")
    check(sorted(unscheduled()) == ["Anforderungen sammeln", "Angebote einholen", "Auftakt abhalten", "Budget freigeben", "Entwurf schreiben"], f"tasks without a due date wait beside the calendar: {unscheduled()}")

    # Dragging a task onto a day sets its due date, onto another day changes it.
    chip("Budget freigeben").drag_to(cell(day(0)))
    page.wait_for_function(f"document.querySelector('.cal-day[data-day=\"{day(0)}\"] .cal-task')")
    check(task("Budget freigeben")["due"] == day(0) and in_cell(day(0)) == ["Budget freigeben"] and len(unscheduled()) == 4, "dropping a task on a day makes it due that day")
    chip("Entwurf schreiben").drag_to(cell(day(2)))
    chip("Anforderungen sammeln").drag_to(cell(day(2)))
    page.wait_for_function(f"document.querySelectorAll('.cal-day[data-day=\"{day(2)}\"] .cal-task').length === 2")
    chip("Budget freigeben").drag_to(cell(day(4)))
    page.wait_for_function(f"document.querySelector('.cal-day[data-day=\"{day(4)}\"] .cal-task')")
    check(task("Budget freigeben")["due"] == day(4) and in_cell(day(0)) == [], "dragging it to another day changes the due date")
    page.get_by_role("button", name="Rückgängig (⌘Z)").click()
    page.wait_for_function(f"document.querySelector('.cal-day[data-day=\"{day(0)}\"] .cal-task')")
    check(task("Budget freigeben")["due"] == day(0), "undo takes the move back")
    page.screenshot(path=str(OUT / "calendar-01-week.png"))

    # A click shows the task's details beside the calendar; priority set there shows on the task.
    chip("Entwurf schreiben").click()
    page.wait_for_selector(".sidebar select")
    check(page.locator(".calendar").count() == 1 and page.locator(".sidebar").get_by_text("Priorität").count() >= 1, "a click opens the task's details and the calendar stays")
    page.locator(".sidebar label", has_text="Priorität").locator("select").select_option("1")
    page.wait_for_function("[...document.querySelectorAll('.cal-prio')].some(e => e.textContent === 'P1')")
    check(task("Entwurf schreiben")["priority"] == 1, "a priority set in the details shows on the task")

    # Filters: by person, status, priority and tag; any of one kind, all kinds together.
    shown = lambda: sorted(page.locator(".cal-grid .cal-text, .cal-unscheduled .cal-text").all_inner_texts())
    group = lambda label: page.get_by_role("group", name=label, exact=True)
    check([g for g in ["Verantwortlich", "Status", "Priorität", "Schlagworte"] if group(g).count() != 1] == [], "there are filters for person, status, priority and tag")
    group("Verantwortlich").get_by_role("button", name="Anna").click()
    check(shown() == ["Anforderungen sammeln", "Budget freigeben"], f"a person shows the tasks they are responsible for: {shown()}")
    check("2 Aufgaben von 5" in page.locator(".cal-head").inner_text(), "the head says how many of the tasks are shown")
    group("Status").get_by_role("button", name="Blockiert").click()
    check(shown() == ["Budget freigeben"], f"person and status together narrow further: {shown()}")
    group("Verantwortlich").get_by_role("button", name="Ben").click()
    group("Status").get_by_role("button", name="In Arbeit").click()
    check(shown() == ["Budget freigeben", "Entwurf schreiben"], f"two people and two statuses: anyone of them with any of those: {shown()}")
    page.get_by_role("button", name="Filter aufheben").click()
    check(len(shown()) == 5, "clearing the filters shows all tasks again")
    group("Priorität").get_by_role("button", name="P1").click()
    check(shown() == ["Entwurf schreiben"], f"a priority shows the tasks that have it: {shown()}")
    group("Priorität").get_by_role("button", name="P1").click()
    group("Schlagworte").get_by_role("button", name="#konzept").click()
    check(shown() == ["Anforderungen sammeln", "Entwurf schreiben"], f"a tag shows the tasks that carry it: {shown()}")
    group("Schlagworte").get_by_role("button", name="#konzept").click()

    # Month and day.
    page.locator(".cal-views button", has_text="Monat").click()
    cells = page.locator(".cal-day").count()
    check(cells in (28, 35, 42) and page.locator(".cal-weekday").count() == 7 and in_cell(day(0)) == ["Budget freigeben"], f"the month shows whole weeks with the tasks on their days ({cells} days)")
    page.screenshot(path=str(OUT / "calendar-02-month.png"))
    cell(day(2)).locator(".cal-date").click()
    check(page.locator(".cal-views button.on").inner_text() == "Tag" and page.locator(".cal-day").count() == 1 and in_cell(day(2)) == ["Entwurf schreiben", "Anforderungen sammeln"], f"a click on a date shows that day, tasks by priority: {in_cell(day(2))}")
    check("In Arbeit" in cell(day(2)).inner_text() and "#konzept" in cell(day(2)).inner_text(), "the day view says status and tags of each task")
    page.screenshot(path=str(OUT / "calendar-03-day.png"))
    page.get_by_role("button", name="Weiter", exact=True).click()
    check(page.locator(".cal-day").get_attribute("data-day") == day(3), "the arrows step a day on")
    page.get_by_role("button", name="Heute", exact=True).click()
    check(page.locator(".cal-day").get_attribute("data-day") == today.isoformat(), "“Heute” comes back to today")

    # Without the mouse: the menu of a task moves it as well; dropped beside the calendar it loses its date.
    page.locator(".cal-views button", has_text="Woche").click()
    chip("Entwurf schreiben").click(button="right")
    page.get_by_role("menuitem", name="Eine Woche später").click()
    page.wait_for_function(f"document.querySelectorAll('.cal-day[data-day=\"{day(2)}\"] .cal-task').length === 1")
    check(task("Entwurf schreiben")["due"] == day(9), "“Eine Woche später” in the menu of a task moves it seven days")
    page.get_by_role("button", name="Weiter", exact=True).click()
    check(in_cell(day(9)) == ["Entwurf schreiben"], "the next week shows it")
    chip("Entwurf schreiben").focus()
    page.keyboard.press("Alt+ArrowRight")
    page.wait_for_function(f"document.querySelector('.cal-day[data-day=\"{day(10)}\"] .cal-task')")
    check(task("Entwurf schreiben")["due"] == day(10), "⌥→ on a task moves it a day on, without the mouse")
    chip("Entwurf schreiben").focus()
    page.keyboard.press("Shift+F10")
    page.get_by_role("menuitem", name="Fällig: heute").click()
    page.wait_for_timeout(300)
    check(task("Entwurf schreiben")["due"] == today.isoformat(), "⇧F10 opens the task's menu from the keyboard")
    page.get_by_role("button", name="Zurück", exact=True).click()
    chip("Budget freigeben").drag_to(page.locator(".cal-unscheduled"))
    page.wait_for_function("document.querySelectorAll('.cal-unscheduled .cal-task').length === 3")
    check(task("Budget freigeben")["due"] is None, "dropped on “Ohne Termin” a task loses its due date")

    # A double click on a day makes a new task there; on the board it lands in the column for open tasks.
    box = cell(day(5)).bounding_box()
    page.mouse.dblclick(box["x"] + box["width"] / 2, box["y"] + box["height"] * 0.6)
    field = page.get_by_label("Neue Aufgabe", exact=True)
    field.wait_for()
    field.fill("Rechnung stellen")
    field.press("Enter")
    page.wait_for_function(f"document.querySelector('.cal-day[data-day=\"{day(5)}\"] .cal-task')")
    made = next(n for n in core_state(page)["document"]["sheets"][0]["nodes"].values() if n["text"] == "Rechnung stellen")
    parent = core_state(page)["document"]["sheets"][0]["nodes"][made["parent"]]
    check(made["task"]["due"] == day(5) and made["task"]["status"] == "open" and parent["text"] == "Backlog", f"a double click on a day makes a task due that day, in the column for open tasks ({parent['text']})")
    check(in_cell(day(5)) == ["Rechnung stellen"] and page.locator(".cal-task.selected .cal-text").inner_text() == "Rechnung stellen", "the new task shows on its day and is selected")
    page.mouse.dblclick(box["x"] + box["width"] / 2, box["y"] + box["height"] * 0.6)
    field.wait_for()
    field.fill("doch nicht")
    field.press("Escape")
    page.wait_for_timeout(300)
    check(in_cell(day(5)) == ["Rechnung stellen"] and page.get_by_label("Neue Aufgabe", exact=True).count() == 0, "Escape makes no task")
    page.get_by_role("button", name="Rückgängig (⌘Z)").click()
    page.wait_for_function(f"!document.querySelector('.cal-day[data-day=\"{day(5)}\"] .cal-task')")
    check(not any(n["text"] == "Rechnung stellen" for n in core_state(page)["document"]["sheets"][0]["nodes"].values()), "one undo takes the new task away")
    cell(day(6)).hover()
    cell(day(6)).get_by_role("button", name=re.compile("^Neue Aufgabe")).click()
    field.wait_for()
    field.fill("Ablage")
    field.press("Enter")
    page.wait_for_function(f"document.querySelector('.cal-day[data-day=\"{day(6)}\"] .cal-task')")
    check(in_cell(day(6)) == ["Ablage"], "the plus on a day does the same without a double click")

    # A double click leads to the topic on its map.
    chip("Anforderungen sammeln").dblclick()
    page.wait_for_selector("[data-node]")
    check(page.locator(".calendar").count() == 0, "a double click on a task shows its topic on the map")


def ai_scenario(page, errors):
    """The AI chat: what is on screen goes along, changes wait for approval (Ask) or happen at once (Auto).

    The dev server offers an assistant named "Mock" that answers with the content of a file.
    """
    import tempfile

    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[ai] {what}")

    reply_file = Path(os.environ.get("MINDMAP_AI_MOCK") or Path(tempfile.gettempdir()) / "mindmap-ai-mock.txt")
    sent_file = Path(str(reply_file) + ".prompt")

    def answer(text, actions=None):
        block = "\n\n```mindflow\n" + json.dumps({"actions": actions}, ensure_ascii=False) + "\n```" if actions else ""
        reply_file.write_text(text + block, encoding="utf-8")
        sent_file.unlink(missing_ok=True)

    def texts():
        return sorted(n["text"] for n in core_state(page)["document"]["sheets"][0]["nodes"].values())

    def node(text):
        return next(n for n in core_state(page)["document"]["sheets"][0]["nodes"].values() if n["text"] == text)

    def ask(question):
        before = page.locator(".ai-msg.assistant").count()
        page.get_by_label("Frage an die KI").fill(question)
        page.get_by_label("Frage an die KI").press("Enter")
        page.wait_for_function(f"document.querySelectorAll('.ai-msg.assistant').length > {before} && !document.querySelector('.ai-typing')")
        return page.locator(".ai-msg.assistant").last

    # Dialogs: a path asked for gets the one set here, questions are confirmed.
    asked = {"path": ""}
    page.on("dialog", lambda d: d.accept(asked["path"]) if d.type == "prompt" else d.accept())
    # Only Chromium knows these permissions; WebKit and Firefox refuse the call.
    if ENGINE == "chromium":
        page.context.grant_permissions(["clipboard-read", "clipboard-write"])

    folder = Path(tempfile.mkdtemp(prefix="mindmap-ai-"))
    (folder / "Plan.md").write_text("# Plan\n\nErster Absatz.\n", encoding="utf-8")
    (folder / "Bild.bin").write_bytes(bytes([0x89, 0x50, 0, 1, 2, 0xFF]))
    (folder / "Brief.txt").write_text("Sehr geehrte Frau Ümit", encoding="utf-8")
    page.add_init_script(f"localStorage.getItem('vault.path') || localStorage.setItem('vault.path', {json.dumps(str(folder))})")
    page.goto(URL)
    page.wait_for_selector("[data-node]")
    page.locator("[data-node]").first.click()
    page.keyboard.press("Tab")
    page.keyboard.type("Budget")
    page.keyboard.press("Enter")
    page.wait_for_function("document.querySelectorAll('[data-node]').length === 2")

    # The chat is a tab of the sidebar; the selected branch is its context.
    page.get_by_role("tab", name="KI", exact=True).click()
    page.wait_for_selector(".ai-panel select")
    page.get_by_label("Assistent", exact=True).select_option("mock")
    names = page.get_by_label("Assistent", exact=True).locator("option").all_inner_texts()
    check(all(any(n.startswith(x) for n in names) for x in ("Claude Code", "Codex", "OpenCode", "Ollama")), f"the four assistants are offered, installed or not: {names}")
    check("Kontext: Budget · 1 Thema" in page.locator(".ai-context").inner_text(), f"the line above the input says what goes along: {page.locator('.ai-context').inner_text()!r}")
    check(page.locator(".ai-panel .segmented button.on").inner_text() == "Ask", "changes wait for approval unless the user chooses otherwise")

    # Ask: the answer is shown, the change is only proposed.
    add = [{"type": "add_topics", "parent": "t1", "topics": [{"text": "Angebot einholen", "task": True, "children": [{"text": "Drei Agenturen"}]}, {"text": "Puffer prüfen", "note": "10 %"}]}]
    answer("Ich schlage **drei** Themen vor.", add)
    last = ask("Was fehlt hier?")
    sent = sent_file.read_text(encoding="utf-8")
    check("- [t1] Budget" in sent and "User: Was fehlt hier?" in sent and "```mindflow" in sent, "the selected branch, the question and how to propose changes are sent")
    check(sent.startswith("[access=true effort=]") and "read files on this machine and fetch pages from the web" in sent and str(folder) in sent and "cannot write files or run commands" in sent, "unless switched off, the assistant may read files and the web and is told where the notes lie")
    check("Ich schlage drei Themen vor." in last.inner_text() and "mindflow" not in last.inner_text() and "add_topics" not in last.inner_text(), "the answer is shown without the block of changes")
    check(last.locator(".ai-proposal").inner_text().startswith("3 Themen unter „Budget“ anlegen"), f"the change is described in words: {last.locator('.ai-proposal').inner_text()!r}")
    check("Angebot einholen" not in texts(), "in Ask mode nothing changes before the user approves")
    page.screenshot(path=str(OUT / "ai-01-proposal.png"))
    last.get_by_role("button", name="Übernehmen").click()
    page.wait_for_function("document.querySelectorAll('[data-node]').length === 5")
    check(node("Drei Agenturen")["parent"] == node("Angebot einholen")["id"] and node("Angebot einholen")["parent"] == node("Budget")["id"], "approving adds the topics below the topic the assistant named")
    check(node("Angebot einholen")["task"]["status"] == "open" and node("Puffer prüfen")["note"] == "10 %", "proposed tasks and notes come along")
    page.wait_for_selector(".ai-msg.assistant:last-child .ai-proposal.applied")
    check("Kontext: Budget · 4 Themen" in page.locator(".ai-context").inner_text(), f"the chat stays on the branch it was asked about: {page.locator('.ai-context').inner_text()!r}")
    check("Übernommen" in last.locator(".ai-proposal").inner_text() and last.get_by_role("button", name="Übernehmen").count() == 0, "the card says the change was made")
    page.get_by_role("button", name="Rückgängig (⌘Z)").click()
    page.wait_for_function("document.querySelectorAll('[data-node]').length === 2")
    check(texts() == sorted(["Central topic", "Budget"]) or len(texts()) == 2, "one undo takes all added topics back")

    # A proposal can be turned down; without the tick only the question goes out.
    answer("Noch einmal.", add)
    last = ask("Bitte nochmal")
    check("Assistant: Ich schlage **drei** Themen vor." in sent_file.read_text(encoding="utf-8"), "the conversation so far goes along with the next question")
    last.get_by_role("button", name="Verwerfen").click()
    check("Verworfen" in last.locator(".ai-proposal").inner_text() and len(texts()) == 2, "a discarded proposal changes nothing")
    page.locator(".ai-context input").uncheck()
    answer("Ohne Kontext.")
    ask("Nur diese Frage")
    sent = sent_file.read_text(encoding="utf-8")
    check("<context>" not in sent and "[t1]" not in sent and "User: Nur diese Frage" in sent, "without the tick the map is not sent")
    page.locator(".ai-context input").check()

    # Access can be switched off; effort and attached files go along.
    page.get_by_label("Dateien und Internet lesen").uncheck()
    check("sieht nur, was mitgeschickt wird" in page.locator(".ai-accesshint").inner_text(), "the panel says what switching access off means")
    page.get_by_label("Aufwand (Effort)").select_option("high")
    asked["path"] = str(folder / "Brief.txt")
    page.get_by_role("button", name="Datei anhängen").click()
    page.wait_for_selector(".ai-files li")
    asked["path"] = str(folder / "Bild.bin")
    page.get_by_role("button", name="Datei anhängen").click()
    page.wait_for_function("document.querySelectorAll('.ai-files li').length === 2")
    check(page.locator(".ai-files li").all_inner_texts() == ["Brief.txt\n×", "Bild.bin · nur Pfad\n×"] or [t.replace("\n", "") for t in page.locator(".ai-files li").all_inner_texts()] == ["Brief.txt×", "Bild.bin · nur Pfad×"], f"attached files are listed, what is no text only by its place: {page.locator('.ai-files li').all_inner_texts()}")
    answer("Gelesen.")
    last_user = ask("Was steht im Brief?")
    sent = sent_file.read_text(encoding="utf-8")
    check(sent.startswith("[access=false effort=high]") and "You have no tools" in sent and str(folder) + "." not in sent, "without access the assistant gets no tools and is not told where things lie; the effort is passed on")
    check('File "Brief.txt" (' in sent and "Sehr geehrte Frau Ümit" in sent and 'File "Bild.bin" at ' in sent, "an attached text file goes along with its text, another one with its place")
    check(page.locator(".ai-files li").count() == 0 and "Brief.txt" in page.locator(".ai-msg.user").last.inner_text(), "the attachments are named under the question and cleared for the next one")
    page.get_by_label("Dateien und Internet lesen").check()
    page.get_by_label("Aufwand (Effort)").select_option("")

    # Auto: the change is made at once.
    page.locator(".ai-panel .segmented button", has_text="Auto").click()
    answer("Erledigt.", [{"type": "set_text", "topic": "t1", "text": "Budget 2027"}, {"type": "set_note", "topic": "t1", "note": "Stand geklärt", "mode": "append"}])
    last = ask("Benenne um")
    page.wait_for_function("document.querySelectorAll('.ai-msg.assistant:last-child .ai-proposal.applied').length === 2")
    check(node("Budget 2027")["note"] == "Stand geklärt", "in Auto mode the assistant's changes are made without asking")
    page.screenshot(path=str(OUT / "ai-02-auto.png"))

    # A change that cannot be made says why; one the app does not know is left out.
    answer("Hm.", [{"type": "set_text", "topic": "t99", "text": "x"}, {"type": "format_disk"}])
    last = ask("Ändere etwas")
    page.wait_for_selector(".ai-msg.assistant:last-child .ai-proposal.failed")
    check("Das Thema gibt es nicht mehr." in last.inner_text() and "nicht lesbar" in last.inner_text(), "a change that cannot be made or read is reported, not carried out")

    # An assistant that fails is reported, and the app stays usable.
    reply_file.unlink()
    last = ask("Geht das?")
    check(last.locator(".ai-error").count() == 1, "an assistant that fails shows its error in the chat")
    check(page.get_by_label("Frage an die KI").is_enabled(), "the chat stays usable after an error")

    # Right-click on a topic: ask about that branch.
    answer("Kurz: ein Budget.")
    before = page.locator(".ai-msg.assistant").count()
    node_by_text(page, "Budget 2027").click(button="right")
    page.get_by_role("menuitem", name="Frag die KI").click()
    page.get_by_role("menuitem", name="Zusammenfassen").click()
    page.wait_for_function(f"document.querySelectorAll('.ai-msg.assistant').length > {before} && !document.querySelector('.ai-typing')")
    sent = sent_file.read_text(encoding="utf-8")
    check("- [t1] Budget 2027" in sent and "Fasse das zusammen" in sent and "note: Stand geklärt" in sent, "“Frag die KI” on a topic sends a ready question with that branch")
    node_by_text(page, "Budget 2027").click(button="right")
    page.get_by_role("menuitem", name="Frag die KI").click()
    page.get_by_role("menuitem", name="Eigene Frage …").click()
    check(page.evaluate("document.activeElement?.getAttribute('aria-label')") == "Frage an die KI", "“Eigene Frage” puts the cursor into the chat")

    # Beside the notes the chat is about the open note or file.
    page.get_by_role("button", name="Notizen (").click()
    page.wait_for_selector(".notes-tree")
    check(page.locator(".ai-panel").count() == 1 and page.get_by_role("tab").count() == 1, "the chat stays open beside the notes, the map's tabs do not")
    page.locator(".notes-tree [role=treeitem]", has_text="Plan").click()
    page.wait_for_function("document.querySelector('.ai-context')?.textContent.includes('Kontext: Notiz Plan')")
    answer("Ich hänge einen Absatz an.", [{"type": "write_note", "content": "Zweiter Absatz von der KI.", "mode": "append"}])
    last = ask("Ergänze die Notiz")
    sent = sent_file.read_text(encoding="utf-8")
    check('Note "Plan" (Markdown):' in sent and "Erster Absatz." in sent, "the open note is sent as context")
    page.wait_for_selector(".ai-msg.assistant:last-child .ai-proposal.applied")
    page.wait_for_function("document.querySelector('.note-pane textarea')?.value.includes('Zweiter Absatz von der KI.')")
    check((folder / "Plan.md").read_text(encoding="utf-8") == "# Plan\n\nErster Absatz.\n\nZweiter Absatz von der KI.\n", f"in Auto mode text is appended to the open note and saved: {(folder / 'Plan.md').read_text(encoding='utf-8')!r}")
    answer("Ich ersetze alles.", [{"type": "write_note", "content": "Alles neu.", "mode": "replace"}, {"type": "write_note", "name": "Ideen/Neu", "content": "# Neu", "mode": "create"}])
    last = ask("Schreib neu")
    page.wait_for_selector(".ai-msg.assistant:last-child .ai-proposal.applied")
    check(last.locator(".ai-proposal.pending").count() == 1 and "Erster Absatz." in (folder / "Plan.md").read_text(encoding="utf-8"), "replacing a whole note asks even in Auto mode")
    check((folder / "Ideen" / "Neu.md").read_text(encoding="utf-8") == "# Neu", "a new note is created in its folder")
    page.wait_for_function("[...document.querySelectorAll('.notes-tree .tree-name')].some(e => e.textContent === 'Ideen')")
    check(True, "the new note's folder appears in the tree")
    page.screenshot(path=str(OUT / "ai-03-note.png"))

    # Right-click on a note: duplicate, rename, copy its link, delete.
    def note_row(name):
        return page.locator(".notes-tree [role=treeitem]").filter(has=page.locator(".tree-name", has_text=re.compile(f"^{re.escape(name)}$")))

    note_row("Neu").click(button="right")
    check([i for i in ["Öffnen", "Umbenennen", "Duplizieren", "Verschieben nach", "Verweis kopieren", "Text kopieren", "Frag die KI", "Löschen"] if page.get_by_role("menuitem", name=i).count() == 0] == [], "the menu of a note offers open, rename, duplicate, move, copy and delete")
    page.get_by_role("menuitem", name="Duplizieren").click()
    page.wait_for_function("[...document.querySelectorAll('.notes-tree .tree-name')].some(e => e.textContent === 'Neu Kopie')")
    check((folder / "Ideen" / "Neu Kopie.md").read_text(encoding="utf-8") == "# Neu", "duplicating makes a copy with the same text beside the note")
    page.keyboard.press("Escape")
    note_row("Neu Kopie").click(button="right")
    page.get_by_role("menuitem", name="Umbenennen").click()
    page.wait_for_selector(".note-pane header input")
    page.locator(".note-pane header input").fill("Ideen/Alt")
    page.locator(".note-pane header input").press("Enter")
    page.wait_for_function("[...document.querySelectorAll('.notes-tree .tree-name')].some(e => e.textContent === 'Alt')")
    check((folder / "Ideen" / "Alt.md").exists() and not (folder / "Ideen" / "Neu Kopie.md").exists(), "renaming from the menu renames the file")
    note_row("Alt").click(button="right")
    page.get_by_role("menuitem", name="Verweis kopieren").click()
    page.wait_for_timeout(150)
    check(page.evaluate("navigator.clipboard.readText()") == "[[Ideen/Alt]]", "the link of a note can be copied")
    note_row("Alt").click(button="right")
    page.get_by_role("menuitem", name="Löschen").click()
    page.wait_for_function("![...document.querySelectorAll('.notes-tree .tree-name')].some(e => e.textContent === 'Alt')")
    check(not (folder / "Ideen" / "Alt.md").exists() and (folder / "Ideen" / "Neu.md").exists(), "deleting from the menu asks and removes only that note")

    # A text file goes along with its text; from the tree the question is about the file clicked.
    answer("Ein Brief.")
    before = page.locator(".ai-msg.assistant").count()
    page.locator(".notes-tree [role=treeitem]", has_text="Brief.txt").click(button="right")
    page.get_by_role("menuitem", name="Frag die KI").click()
    page.get_by_role("menuitem", name="Zusammenfassen").click()
    page.wait_for_function(f"document.querySelectorAll('.ai-msg.assistant').length > {before} && !document.querySelector('.ai-typing')")
    sent = sent_file.read_text(encoding="utf-8")
    check('File "Brief.txt" (text):' in sent and "Sehr geehrte Frau Ümit" in sent, "“Frag die KI” on a text file sends its text")

    # Back on the map the chat and its messages are still there.
    page.get_by_role("button", name="Notizen (").click()
    page.wait_for_selector("[data-node]")
    page.get_by_role("tab", name="KI", exact=True).click()
    check(page.locator(".ai-msg.user").count() >= 8, "the chat keeps its messages when the view changes")
    page.get_by_role("button", name="Neuer Chat").click()
    check(page.locator(".ai-msg").count() == 0, "“Neuer Chat” clears it")

    # Earlier chats are kept and can be opened again or deleted.
    answer("Zweiter Chat.")
    ask("Eine andere Frage")
    page.get_by_role("button", name="Verlauf").click()
    titles = page.locator(".ai-history .ai-chat-title").all_inner_texts()
    check(titles == ["Eine andere Frage", "Was fehlt hier?"], f"the history lists the chats by their first question, newest first: {titles}")
    page.locator(".ai-history .ai-chat", has_text="Was fehlt hier?").click()
    check(page.locator(".ai-msg.user").first.inner_text().startswith("Was fehlt hier?") and page.locator(".ai-msg.user").count() >= 8, "an earlier chat opens with its messages")
    page.reload()
    page.wait_for_selector("[data-node]")
    page.get_by_role("tab", name="KI", exact=True).click()
    page.get_by_role("button", name="Verlauf").click()
    check(page.locator(".ai-history .ai-chat-title").count() == 2, "the chats are still there after a restart")
    page.screenshot(path=str(OUT / "ai-04-history.png"))
    page.get_by_label("Chat löschen: Eine andere Frage").click()
    check(page.locator(".ai-history .ai-chat-title").all_inner_texts() == ["Was fehlt hier?"], "a chat is deleted after a question")


def learn_scenario(page, errors):
    import tempfile

    def check(cond, what):
        print(("ok   " if cond else "FAIL ") + what)
        if not cond:
            errors.append(f"[learn] {what}")

    out = Path(tempfile.mkdtemp(prefix="mindmap-learn-"))
    page.goto(URL)
    page.wait_for_selector("[data-node]")
    sh = core_state(page)["document"]["sheets"][0]
    root = sh["roots"][0]
    ids = ["00000000-0000-4000-8000-00000000000%d" % i for i in (1, 2, 3)]
    page.evaluate(
        """([s, r, ids]) => fetch('http://127.0.0.1:5174/rpc', {method:'POST', body: JSON.stringify({method:'execute', params:{command:{type:'batch', commands:[
          {type:'set_node_text', sheet:s, node:r, text:'Vertrieb'},
          {type:'add_node', sheet:s, node:ids[0], parent:r, index:0, text:'Akquise', position:{x:0,y:0}},
          {type:'add_node', sheet:s, node:ids[1], parent:r, index:1, text:'Angebot', position:{x:0,y:0}},
          {type:'add_node', sheet:s, node:ids[2], parent:r, index:2, text:'Abschluss', position:{x:0,y:0}},
          {type:'set_note', sheet:s, node:ids[0], note:'Erstkontakt per ==Telefon==.'},
        ]}}})})""",
        [sh["id"], root, ids],
    )
    page.wait_for_function("[...document.querySelectorAll('[data-node]')].some(n => n.textContent.includes('Abschluss'))", timeout=6000)
    page.wait_for_timeout(500)

    # Mark for learning from the context menu; the tab shows what is new.
    node_by_text(page, "Vertrieb").click(button="right")
    page.get_by_role("menuitem", name="Zum Lernen vormerken").click()
    page.wait_for_selector(".learn-panel")
    page.wait_for_function("document.querySelector('.learn-counts')?.textContent.includes('3 neu')", timeout=5000)
    check(True, "marking a topic makes cards from subtopics, note and marked gap (3 new)")

    # An own card for the selected topic.
    node_by_text(page, "Angebot").click()
    page.get_by_label("Frage oder Lückentext").fill("Wie lange gilt ein Angebot?")
    page.get_by_label("Antwort", exact=True).fill("30 Tage")
    page.get_by_role("button", name="Karte hinzufügen").click()
    page.wait_for_function("document.querySelector('.learn-counts')?.textContent.includes('4 neu')", timeout=5000)
    check(page.locator("[data-section=topic-cards] .learn-card").count() == 1, "own question card added")
    page.screenshot(path=str(OUT / "learn-01-panel.png"))

    # Session: the subtopics are hidden on the map until revealed.
    page.get_by_role("button", name="Lernen starten").click()
    page.wait_for_selector(".learn-session")
    page.wait_for_timeout(500)
    check("Welche Unterthemen" in page.locator(".learn-front").inner_text() and node_by_text(page, "Akquise").count() == 0, "asking for subtopics hides them on the map")
    page.screenshot(path=str(OUT / "learn-02-question.png"))
    page.keyboard.press("Space")
    page.wait_for_timeout(400)
    check(page.locator(".learn-back li").count() == 3 and page.locator(".learn-back li").first.inner_text().strip() == "Akquise" and node_by_text(page, "Akquise").count() == 1, "revealing shows the numbered order and the branch again")
    page.keyboard.press("3")
    page.wait_for_function("document.querySelector('.learn-front')?.textContent.includes('Akquise')", timeout=5000)
    page.keyboard.press("Space")
    page.keyboard.press("1")
    page.wait_for_function("document.querySelector('.learn-front')?.textContent.includes('Was fehlt')", timeout=5000)
    check("[ … ]" in page.locator(".learn-front").inner_text(), "marked passage is asked as a gap")
    page.keyboard.press("Space")
    check(page.locator(".learn-back").inner_text().strip() == "Telefon", "the gap's answer")
    page.keyboard.press("4")
    page.wait_for_function("document.querySelector('.learn-front')?.textContent.includes('Wie lange')", timeout=5000)
    page.keyboard.press("Space")
    page.keyboard.press("3")
    # The forgotten card comes back before the session ends.
    page.wait_for_function("document.querySelector('.learn-front')?.textContent.includes('Was weißt du')", timeout=5000)
    check(True, "a forgotten card is asked again in the same session")
    page.keyboard.press("Space")
    page.keyboard.press("3")
    page.wait_for_selector(".learn-done")
    nodes = core_state(page)["document"]["sheets"][0]["nodes"]
    r = nodes[root]["reviews"]["children"]
    check(r["interval"] == 1 and nodes[ids[0]]["reviews"]["gap:0"]["interval"] == 4 and nodes[ids[0]]["reviews"]["topic"]["reps"] == 1, "ratings are scheduled (good 1 day, easy 4 days, forgotten then known)")
    page.get_by_role("button", name="Lernen beenden").last.click()
    page.wait_for_function("document.querySelector('.learn-counts')?.textContent.includes('0 fällig')", timeout=5000)
    check("Für heute erledigt" in page.locator(".learn-start").inner_text(), "nothing left for today")

    # Mastery on the map.
    page.get_by_label("Wissensstand auf der Map zeigen").check()
    page.wait_for_selector(".mastery-mark")
    check(page.locator(".mastery-mark.shaky").count() >= 2, "mastery dots on the topics")
    page.screenshot(path=str(OUT / "learn-03-mastery.png"))

    # A suggestion by an assistant waits for a decision.
    import json as _json, urllib.request
    def tool(name, args):
        msg = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": name, "arguments": args}}
        req = urllib.request.Request(f"http://127.0.0.1:{RPC_PORT}/mcp", data=_json.dumps(msg).encode(), headers={"content-type": "application/json"})
        return _json.loads(urllib.request.urlopen(req).read())["result"]
    tool("propose_cards", {"topic": ids[2], "cards": [{"front": "Wer unterschreibt?", "back": "Zwei Personen"}]})
    page.wait_for_selector("[data-section=proposed] .learn-card", timeout=6000)
    page.locator("[data-section=proposed]").get_by_role("button", name="Übernehmen").click()
    page.wait_for_function("document.querySelector('.learn-counts')?.textContent.includes('1 neu')", timeout=5000)
    check(page.locator("[data-section=proposed]").count() == 0, "accepted suggestion becomes a card")

    # Export: Anki text and fold cards as PDF.
    page.once("dialog", lambda d: d.accept(str(out / "karten.txt")))
    page.get_by_role("button", name="Für Anki").click()
    for _ in range(50):
        if (out / "karten.txt").exists():
            break
        page.wait_for_timeout(100)
    anki = (out / "karten.txt").read_text()
    check(anki.startswith("#separator:tab") and "Wer unterschreibt?\tZwei Personen" in anki, "Anki import file written")
    page.once("dialog", lambda d: d.accept(str(out / "karten.pdf")))
    page.get_by_role("button", name="PDF zum Falten").click()
    for _ in range(80):
        if (out / "karten.pdf").exists():
            break
        page.wait_for_timeout(100)
    check((out / "karten.pdf").read_bytes().startswith(b"%PDF"), "cards as PDF written")


if __name__ == "__main__":
    sys.exit(main())
