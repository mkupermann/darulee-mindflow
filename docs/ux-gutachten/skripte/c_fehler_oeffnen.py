"""Open a broken file: message text, and what happens to the map (branch lines)."""
from common import *
import pathlib
SCR = pathlib.Path("/private/tmp/claude-502/-Users-m100948-Documents-mindmap-app/c69af236-4fa0-4d94-9bcc-c38b16e3424a/scratchpad/a4")
with sync_playwright() as p:
    b, page = open_page(p)
    new_from_template(page)
    lines = lambda: page.evaluate("[document.querySelectorAll('[data-branch], .branch, path.branch').length, document.querySelectorAll('svg path').length, [...document.querySelectorAll('svg g')].filter(g => getComputedStyle(g).opacity < 1).map(g => g.getAttribute('class') + ':' + getComputedStyle(g).opacity).slice(0,5)]")
    print("before:", lines())
    node(page, "Team").click(); page.keyboard.press("Tab"); page.keyboard.type("Neu"); page.keyboard.press("Enter"); page.wait_for_timeout(1500)
    print("after edit:", lines())
    h = lambda d: d.accept(str(SCR / "kaputt.mindmap")) if d.type == "prompt" else d.accept()
    page.on("dialog", h)
    page.get_by_role("button", name="Öffnen oder importieren … (⌘O)").click()
    for i, w in enumerate((300, 1000, 3000, 6000)):
        page.wait_for_timeout(w); print("after failed open +%d:" % w, lines(), "nodes", page.locator("[data-node]").count())
        shot(page, f"c-fehler-oeffnen-{i}")
    page.remove_listener("dialog", h)
    page.locator(".toast summary").first.click(); page.wait_for_timeout(200)
    print("toast:", page.locator(".toast").all_inner_texts())
    print("toast has close button:", page.locator(".toast button").count(), page.locator(".toast").first.evaluate("e => e.className"))
    # does clicking the canvas / waiting 15 s remove the toast?
    page.wait_for_timeout(12000); print("toast after 12s more:", page.locator(".toast").count())
    page.mouse.click(300, 760); page.wait_for_timeout(300); print("toast after canvas click:", page.locator(".toast").count())
    page.keyboard.press("Escape"); page.wait_for_timeout(300); print("toast after Esc:", page.locator(".toast").count())
    if page.locator(".toast").count(): page.locator(".toast").first.click(position={"x": 5, "y": 5}); page.wait_for_timeout(300); print("toast after click on it:", page.locator(".toast").count())
    print("doc state nodes:", len(state()["document"]["sheets"][0]["nodes"]), "dirty", state()["dirty"])
    b.close()
