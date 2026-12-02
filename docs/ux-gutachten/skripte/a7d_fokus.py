"""A7 part 5: verify the Tab trap on buttons, ⌘N behaviour with unsaved changes, outline view, reaching the side panel."""
from common import *
from a7_tastatur import active
with sync_playwright() as p:
    b, page = open_page(p)
    new_from_template(page)
    n = lambda: len(state()["document"]["sheets"][0]["nodes"])
    # (1) focus a toolbar button with the keyboard, then Tab
    page.keyboard.press("Meta+f"); page.keyboard.press("Shift+Tab"); page.keyboard.press("Shift+Tab"); page.wait_for_timeout(100)
    a0 = active(page)["name"]; page.keyboard.press("Tab"); page.wait_for_timeout(100); a1 = active(page)["name"]; page.keyboard.press("Shift+Tab"); page.wait_for_timeout(100); a2 = active(page)["name"]
    print("no selection: focus", a0, "→Tab→", a1, "→⇧Tab→", a2, "| nodes", n())
    shot(page, "a7-18-tab-haengt-am-knopf")
    # with a selected topic: click topic, focus toolbar button via ⌘F + Shift+Tab, press Tab
    node(page, "Team").click(); page.keyboard.press("Meta+f"); page.keyboard.press("Shift+Tab"); page.keyboard.press("Shift+Tab"); page.wait_for_timeout(100)
    a0 = active(page)["name"]; before = n(); page.keyboard.press("Tab"); page.wait_for_timeout(500); a1 = active(page)
    print("with selection: focus", a0, "→Tab→", a1["tag"], a1["cls"], "| nodes", before, "→", n())
    shot(page, "a7-19-tab-am-knopf-legt-thema-an")
    page.keyboard.press("Escape"); page.wait_for_timeout(300)
    # Space / Enter on focused toolbar button
    page.keyboard.press("Meta+f"); page.keyboard.press("Shift+Tab"); page.keyboard.press("Shift+Tab"); page.wait_for_timeout(100)
    side0 = page.locator(".sidebar").count(); page.keyboard.press("Enter"); page.wait_for_timeout(400)
    print("Enter on focused 'Seitenleiste' button: sidebar", side0, "→", page.locator(".sidebar").count(), "| nodes", n(), "| focus", active(page)["tag"], active(page)["cls"])
    page.keyboard.press("Escape")
    if page.locator(".sidebar").count() == 0: page.keyboard.press("Meta+Backslash")
    # (2) palette 'Zeigen: Format' -> is focus in the panel?
    node(page, "Team").click(); page.keyboard.press("Meta+k"); page.keyboard.type("Zeigen: Format"); page.keyboard.press("Enter"); page.wait_for_timeout(400)
    print("after palette 'Zeigen: Format': focus", active(page)["tag"], active(page)["name"][:30])
    page.keyboard.press("Meta+Shift+f"); page.wait_for_timeout(300); print("after ⇧⌘F: focus", active(page)["tag"], active(page)["name"][:30], "| sidebar", page.locator(".sidebar").count())
    if page.locator(".sidebar").count() == 0: page.keyboard.press("Meta+Shift+f"); page.wait_for_timeout(200)
    # inside the panel: does Tab move between panel controls once a control has focus?
    page.locator(".sidebar").get_by_label("Stärke", exact=True).first.focus(); seq = []
    for i in range(6):
        page.keyboard.press("Tab"); page.wait_for_timeout(40); seq.append(active(page)["tag"].lower() + ":" + active(page)["name"][:16])
    print("Tab inside format panel from 'Stärke':", seq, "| nodes", n())
    # (3) ⌘N with unsaved changes
    print("dirty:", state()["dirty"]); dl = []
    h = lambda d: (dl.append((d.type, d.message)), d.dismiss()); page.on("dialog", h)
    page.locator("body").click(position={"x": 400, "y": 720}); page.keyboard.press("Meta+n"); page.wait_for_timeout(600)
    print("⌘N on dirty doc: dialogs", dl, "| menuitems", page.get_by_role("menuitem").count(), "| nodes", n()); shot(page, "a7-20-cmd-n")
    page.keyboard.press("Escape"); page.remove_listener("dialog", h)
    # (4) outline
    page.keyboard.press("Meta+Shift+o"); page.wait_for_timeout(500); shot(page, "a7-15-gliederung")
    print("outline rows:", page.locator(".outline-row").count(), "| focus:", active(page)["tag"], active(page)["cls"], active(page)["name"][:20])
    page.keyboard.press("ArrowDown"); page.wait_for_timeout(100); print("after ↓ focus:", active(page)["tag"], active(page)["cls"], active(page)["name"][:20])
    page.locator(".outline-row").nth(2).click(); page.wait_for_timeout(200); print("after click row 3 focus:", active(page)["tag"], active(page)["cls"], active(page)["name"][:20])
    page.keyboard.press("End"); page.keyboard.press("Enter"); page.keyboard.type("Neu in Gliederung"); page.keyboard.press("Tab"); page.wait_for_timeout(500)
    shot(page, "a7-16-gliederung-bearbeitet"); print("outline rows:", page.locator(".outline-row").count(), "| nodes", n())
    page.keyboard.press("Meta+Shift+o"); page.wait_for_timeout(600); print("back on map: nodes drawn", page.locator("[data-node]").count()); shot(page, "a7-21-zurueck-auf-map")
    b.close()
