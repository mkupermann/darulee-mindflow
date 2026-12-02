"""A5 part 4: align via context menu, edge selection and type, rename; then ArchiMate sheet."""
from common import *
from a5b_bpmn import drag, centre
def sheet(kind): return [s for s in state()["document"]["sheets"] if s["kind"] == kind][0]
with sync_playwright() as p:
    b, page = open_page(p)
    page.get_by_role("button", name="+ BPMN").click(); page.wait_for_timeout(600)
    for name in ("Startereignis", "Aufgabe", "Exklusives Gateway", "Endereignis"):
        it = page.locator(".notation-item", has_text=name).first; it.scroll_into_view_if_needed(); it.click(); page.wait_for_timeout(350)
    kinds = ["bpmn.start", "bpmn.task", "bpmn.gateway.exclusive", "bpmn.end"]
    ids = {n["kind"]: n["id"] for n in sheet("bpmn")["nodes"].values()}
    for k, x in reversed(list(zip(kinds, [340, 500, 680, 860]))):
        page.mouse.click(600, 700); page.wait_for_timeout(150)
        box = page.locator(f'[data-node="{ids[k]}"]').bounding_box()
        drag(page, (box["x"] + box["width"]/2, box["y"] + 12), (x, 300)); page.wait_for_timeout(300)
    # rubber band select all, context menu
    drag(page, (270, 220), (1000, 420)); page.wait_for_timeout(300)
    print("selected:", page.locator(".selection-ring").count())
    bb = page.locator(f'[data-node="{ids["bpmn.task"]}"]').bounding_box()
    page.mouse.click(bb["x"] + 20, bb["y"] + 20, button="right"); page.wait_for_timeout(300)
    shot(page, "a5-11-kontextmenue-mehrfach")
    items = page.get_by_role("menuitem").all_inner_texts(); print("menu:", items)
    cand = [i for i in items if i == "Vertikal zentrieren"]
    print("align candidates:", cand)
    if cand:
        page.get_by_role("menuitem", name=cand[-1]).click(); page.wait_for_timeout(500)
    else: page.keyboard.press("Escape")
    page.mouse.click(600, 700)
    for a, c in zip(kinds, kinds[1:]):
        page.mouse.click(600, 700); bb = page.locator(f'[data-node="{ids[a]}"]').bounding_box(); page.mouse.click(bb["x"] + bb["width"]/2, bb["y"] + 12); page.wait_for_timeout(200)
        an = page.locator(f'[data-anchor="{ids[a]}|right"]'); tb = page.locator(f'[data-node="{ids[c]}"]').bounding_box()
        drag(page, centre(an.bounding_box()), (tb["x"] + tb["width"]/2, tb["y"] + 14)); page.wait_for_timeout(400)
    page.mouse.click(600, 700); page.wait_for_timeout(300)
    shot(page, "a5-12-ausgerichtet-verbunden")
    print("positions:", [(n["text"], n["position"], n.get("size")) for n in sheet("bpmn")["nodes"].values()])
    # select an edge by clicking on its line
    e = page.locator("[data-edge] path").first.bounding_box(); print("edge bbox", e)
    page.mouse.click(e["x"] + e["width"]/2, e["y"] + e["height"]/2); page.wait_for_timeout(300)
    shot(page, "a5-13-kante-ausgewaehlt")
    print("PANEL top:", page.locator(".notation-palette, .notation-panel").first.inner_text().replace("\n", " | ")[:160])
    print("sidebar head:", page.locator(".side-body").inner_text().replace("\n", " | ")[:200])
    # rename by double click
    bb = page.locator(f'[data-node="{ids["bpmn.task"]}"]').bounding_box(); page.mouse.dblclick(bb["x"] + bb["width"]/2, bb["y"] + bb["height"]/2); page.wait_for_timeout(300)
    page.keyboard.press("Meta+a"); page.keyboard.type("Rechnungsprüfung durchführen"); page.keyboard.press("Enter"); page.wait_for_timeout(500)
    page.mouse.click(600, 700); shot(page, "a5-14-umbenannt")
    # ---------- ArchiMate
    page.get_by_role("button", name="+ ArchiMate").click(); page.wait_for_timeout(700)
    shot(page, "a5-20-archimate-leer")
    print("ARCHI items:", page.locator(".notation-item").count(), "| groups:", page.locator(".notation-palette, .notation-panel").first.locator("h3, h4, .group-title, .notation-group").all_inner_texts()[:12])
    print(page.locator(".notation-item").all_inner_texts())
    for name in ("Akteur", "Geschäftsprozess", "Anwendungskomponente"):
        it = page.locator(".notation-item", has_text=name).first
        print(name, it.count())
        if it.count(): it.scroll_into_view_if_needed(); it.click(); page.wait_for_timeout(350)
    shot(page, "a5-21-archimate-drei-elemente")
    ns = sheet("archimate")["nodes"]; aid = {n["text"]: n["id"] for n in ns.values()}; print(list(aid))
    b.close()
