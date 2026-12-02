"""A7 part 4: Tab order through the chrome, focus visibility, dialogs and Esc, outline view, context menu by keyboard."""
from common import *
from a7_tastatur import active
with sync_playwright() as p:
    b, page = open_page(p)
    new_from_template(page)
    # Tab order starting from the document title field (keyboard users can get there via ⌘F then Shift+Tab)
    page.keyboard.press("Meta+f"); page.wait_for_timeout(200)
    order = []; invisible = []
    for i in range(70):
        page.keyboard.press("Tab"); page.wait_for_timeout(40)
        a = active(page); order.append(f"{a['tag'].lower()}:{a['name'][:18]}")
        ring = (a["outline"].startswith("none") or " 0px" in a["outline"]) and a["shadow"] == "none"
        if ring: invisible.append(order[-1])
        if a["tag"] == "BODY": break
    print("TAB ORDER (%d):" % len(order), " → ".join(order))
    print("ohne sichtbaren Fokusrahmen (outline none, kein box-shadow):", invisible)
    shot(page, "a7-10-fokus-seitenleiste")
    nodes_now = len(state()["document"]["sheets"][0]["nodes"]); print("nodes after tabbing:", nodes_now)
    # back with Shift+Tab into toolbar
    page.keyboard.press("Meta+f"); 
    for i in range(3): page.keyboard.press("Shift+Tab"); page.wait_for_timeout(40)
    a = active(page); print("Shift+Tab ×3 from search:", a); shot(page, "a7-11-fokus-werkzeugleiste")
    for i in range(12): page.keyboard.press("Shift+Tab"); page.wait_for_timeout(40)
    a = active(page); print("toolbar button focus:", a); shot(page, "a7-12-fokus-symbolknopf")
    # dialogs: export
    page.keyboard.press("Escape"); page.locator("body").click(position={"x": 400, "y": 700})
    page.keyboard.press("Meta+e"); page.wait_for_selector(".export-dialog"); page.wait_for_timeout(600)
    print("export dialog focus:", active(page))
    seen = set()
    for i in range(60):
        page.keyboard.press("Tab"); page.wait_for_timeout(25)
        inside = page.evaluate("!!document.activeElement.closest('.export-dialog')"); seen.add(inside)
    print("focus stays inside export dialog over 60 Tabs:", seen)
    page.keyboard.press("Escape"); page.wait_for_timeout(300); print("Esc closes export:", page.locator(".export-dialog").count() == 0, "| focus back:", active(page)["tag"], active(page)["name"])
    # context menu by keyboard
    node(page, "Team").click(); page.keyboard.press("Shift+F10"); page.wait_for_timeout(300)
    print("Shift+F10 menu:", page.get_by_role("menuitem").count(), "| focus:", active(page)["tag"], active(page)["name"])
    page.keyboard.press("ArrowDown"); page.keyboard.press("ArrowDown"); page.wait_for_timeout(100); print("after ↓↓:", active(page)["name"]); shot(page, "a7-13-kontextmenue-tastatur")
    page.keyboard.press("Escape"); page.wait_for_timeout(200); print("Esc closes menu:", page.get_by_role("menuitem").count() == 0)
    # new-document menu by keyboard
    page.keyboard.press("Meta+n"); page.wait_for_timeout(400); print("⌘N:", page.get_by_role("menuitem").count(), "menuitems | focus:", active(page)["tag"], active(page)["name"]); shot(page, "a7-14-neu-tastatur")
    page.keyboard.press("Escape"); page.wait_for_timeout(200); print("Esc closes Neu menu:", page.get_by_role("menuitem").count() == 0)
    # outline
    page.keyboard.press("Meta+Shift+o"); page.wait_for_timeout(500); shot(page, "a7-15-gliederung")
    print("outline rows:", page.locator(".outline-row").count(), "| focus:", active(page))
    page.keyboard.press("ArrowDown"); page.keyboard.press("ArrowDown"); page.keyboard.press("Enter"); page.keyboard.type("Neu in Gliederung"); page.keyboard.press("Enter"); page.wait_for_timeout(500)
    shot(page, "a7-16-gliederung-bearbeitet"); print("outline rows:", page.locator(".outline-row").count())
    page.keyboard.press("Escape"); page.keyboard.press("Meta+Shift+o"); page.wait_for_timeout(500); print("back on map, nodes:", page.locator("[data-node]").count())
    # sidebar toggle
    page.keyboard.press("Meta+Backslash"); page.wait_for_timeout(300); shot(page, "a7-17-seitenleiste-zu"); print("sidebar hidden:", page.locator(".sidebar").count() == 0)
    b.close()
