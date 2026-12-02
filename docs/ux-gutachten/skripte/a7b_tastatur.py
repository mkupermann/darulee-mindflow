"""A7 part 3: collapse, zoom, fit, search, sheets, clipboard, focus order, dialogs, outline."""
from common import *
from a7_tastatur import active
with sync_playwright() as p:
    b, page = open_page(p)
    new_from_template(page)
    texts = lambda: [n["text"] for n in state()["document"]["sheets"][0]["nodes"].values()]
    zoom = lambda: page.locator("button", has_text="%").first.inner_text()
    vis = lambda: page.locator("[data-node]").count()
    node(page, "Meilensteine").click(); page.wait_for_timeout(200)
    page.keyboard.press("/"); page.wait_for_timeout(500); print("collapse '/':", vis(), "visible"); shot(page, "a7-05-eingeklappt")
    page.keyboard.press("/"); page.wait_for_timeout(500); print("expand '/':", vis())
    z0 = zoom(); page.keyboard.press("Meta+="); page.wait_for_timeout(300); z1 = zoom(); page.keyboard.press("Meta+-"); page.keyboard.press("Meta+-"); page.wait_for_timeout(300); z2 = zoom()
    page.keyboard.press("Meta+0"); page.wait_for_timeout(300); z3 = zoom(); page.keyboard.press("Shift+1"); page.wait_for_timeout(400); z4 = zoom()
    print("zoom:", z0, "⌘+ →", z1, "⌘−⌘− →", z2, "⌘0 →", z3, "⇧1 →", z4)
    # clipboard
    before = len(texts())
    node(page, "Risiken").click(); page.keyboard.press("Meta+c"); node(page, "Team").click(); page.keyboard.press("Meta+v"); page.wait_for_timeout(700)
    print("⌘C/⌘V topic: nodes", before, "→", len(texts()), "| toast:", page.locator(".toast").all_inner_texts())
    page.keyboard.press("Meta+d"); page.wait_for_timeout(400); print("⌘D duplicate: →", len(texts()))
    # quick capture: paste an indented list onto a topic
    page.evaluate("navigator.clipboard.writeText('Phase A\\n  Schritt 1\\n  Schritt 2\\nPhase B')")
    node(page, "Team").click(); page.keyboard.press("Meta+v"); page.wait_for_timeout(900)
    print("paste indented list: →", len(texts()), [t for t in texts() if "Phase" in t or "Schritt" in t]); shot(page, "a7-06-liste-eingefuegt")
    # search
    page.keyboard.press("Meta+f"); page.wait_for_timeout(300); print("⌘F focus:", active(page)["name"])
    shot(page, "a7-07-suche-leer")
    page.keyboard.type("Ziel"); page.wait_for_timeout(500); shot(page, "a7-08-suche-treffer")
    print("search UI:", page.locator(".search-results, .search-hits, .search-bar").first.inner_text().replace("\n", " | ")[:300] if page.locator(".search-results, .search-hits, .search-bar").count() else "?")
    page.keyboard.press("Enter"); page.wait_for_timeout(400); page.keyboard.press("Enter"); page.wait_for_timeout(400)
    print("after 2×Enter focus:", active(page)["tag"], active(page)["name"])
    page.keyboard.press("Escape"); page.wait_for_timeout(300); print("after Esc: focus", active(page)["tag"], "| search value:", repr(page.get_by_placeholder("Suchen").input_value()), "| rings:", page.locator(".selection-ring").count())
    shot(page, "a7-09-nach-suche-esc")
    page.keyboard.press("Tab"); page.wait_for_timeout(400); print("Tab after search-Esc → nodes:", len(texts()), "focus:", active(page)["tag"], active(page)["cls"])
    page.keyboard.press("Escape")
    # sheets by keyboard
    page.get_by_role("button", name="Blatt hinzufügen").click(); page.wait_for_timeout(500)
    tabs = lambda: page.locator(".sheet-tab.active").inner_text()
    t0 = tabs(); res = {}
    for combo in ("Control+Tab", "Control+PageUp", "Meta+Alt+ArrowLeft", "Meta+Shift+BracketLeft", "Control+PageDown", "Alt+ArrowLeft"):
        page.keyboard.press(combo); page.wait_for_timeout(250); res[combo] = tabs()
    print("sheet switching:", t0, res)
    b.close()
