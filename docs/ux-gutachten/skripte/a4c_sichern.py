"""Save status: what does the toolbar say before and after saving?"""
from common import *
import pathlib
SCR = pathlib.Path("/private/tmp/claude-502/-Users-m100948-Documents-mindmap-app/c69af236-4fa0-4d94-9bcc-c38b16e3424a/scratchpad/a4")
with sync_playwright() as p:
    b, page = open_page(p)
    new_from_template(page)
    st = lambda: page.evaluate("[...document.querySelectorAll('header *, .toolbar *')].filter(e => e.children.length===0 && /gespeichert|Gesichert|Sicher|saved/i.test(e.textContent)).map(e => e.className + ': ' + e.textContent + ' [title=' + (e.title||e.parentElement.title||'') + '] w=' + Math.round(e.getBoundingClientRect().width) + ' sw=' + e.scrollWidth)")
    print("fresh template:", st(), state()["dirty"])
    node(page, "Team").click(); page.keyboard.press("Tab"); page.keyboard.type("Neu"); page.keyboard.press("Enter"); page.wait_for_timeout(600)
    print("after edit:", st(), state()["dirty"])
    page.wait_for_timeout(8000); print("8s later:", st())
    page.once("dialog", lambda d: d.accept(str(SCR / "plan2.mindmap")))
    page.get_by_role("button", name="Sichern (⌘S)").click()
    for w in (300, 1500, 4000):
        page.wait_for_timeout(w); print("after save +%d:" % w, st(), state()["dirty"], state().get("path"), page.title())
    shot(page, "a4-13-status-nach-sichern")
    page.keyboard.press("Tab"); page.keyboard.type("Neu2"); page.keyboard.press("Enter"); page.wait_for_timeout(1500)
    print("edit after save:", st(), page.title()); shot(page, "a4-14-status-nach-aenderung")
    page.wait_for_timeout(8000); print("8s later:", st(), state()["dirty"], page.title())
    shot(page, "a4-15-status-autosave")
    b.close()
