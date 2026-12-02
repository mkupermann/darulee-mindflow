"""A5 part 5: ArchiMate sheet with three elements from two layers and a relation."""
from common import *
from a5b_bpmn import drag, centre
def sheet(kind): return [s for s in state()["document"]["sheets"] if s["kind"] == kind][0]
with sync_playwright() as p:
    b, page = open_page(p)
    page.get_by_role("button", name="+ ArchiMate").click(); page.wait_for_timeout(700)
    page.get_by_placeholder("Element suchen").fill("Akteur"); page.wait_for_timeout(300)
    shot(page, "a5-22-archimate-suche-deutsch"); print("Suche 'Akteur':", page.locator(".notation-item").count(), page.locator(".notation-palette, .notation-panel").first.inner_text().replace("\n", " | ")[:200])
    page.get_by_placeholder("Element suchen").fill("")
    for name in ("Business Actor", "Business Process", "Application Component"):
        it = page.locator(".notation-item", has_text=name).first; it.scroll_into_view_if_needed(); it.click(); page.wait_for_timeout(350)
    ns = sheet("archimate")["nodes"]; aid = {n["text"]: n["id"] for n in ns.values()}; print(list(aid))
    for nm, (x, y) in reversed(list(zip(("Business Actor", "Business Process", "Application Component"), ((400, 250), (700, 250), (700, 480))))):
        page.mouse.click(950, 700); page.wait_for_timeout(150)
        box = page.locator(f'[data-node="{aid[nm]}"]').bounding_box(); drag(page, (box["x"] + box["width"]/2, box["y"] + 12), (x, y)); page.wait_for_timeout(300)
    def connect(a, side, c):
        page.mouse.click(950, 700); bb = page.locator(f'[data-node="{aid[a]}"]').bounding_box(); page.mouse.click(bb["x"] + bb["width"]/2, bb["y"] + 12); page.wait_for_timeout(200)
        an = page.locator(f'[data-anchor="{aid[a]}|{side}"]'); tb = page.locator(f'[data-node="{aid[c]}"]').bounding_box()
        drag(page, centre(an.bounding_box()), centre(tb)); page.wait_for_timeout(500)
    connect("Business Actor", "right", "Business Process")
    shot(page, "a5-23-archimate-erste-beziehung")
    sh = sheet("archimate"); print("edges:", [(e["kind"], sh["nodes"][e["source"]]["text"], sh["nodes"][e["target"]]["text"]) for e in sh["edges"].values()])
    print("PANEL top:", page.locator(".notation-palette, .notation-panel").first.inner_text().replace("\n", " | ")[:260])
    rel = page.locator(".notation-palette select, .notation-panel select").first
    print("relation options:", rel.locator("option").all_inner_texts())
    rel.select_option(index=1); page.wait_for_timeout(400)
    connect("Application Component", "top", "Business Process")
    # provoke: pick relation types until a hint appears
    hits = []
    rel = page.locator(".notation-palette select, .notation-panel select").first
    for i, opt in enumerate(rel.locator("option").all_inner_texts()):
        rel.select_option(index=i); page.wait_for_timeout(350)
        n = page.locator(".notation-problem").count()
        if n: hits.append((opt, page.locator(".notation-problem").all_inner_texts()))
    print("relation types with hints:", hits[:4], "count:", len(hits))
    if hits:
        rel.select_option(label=hits[0][0]); page.wait_for_timeout(400)
    page.mouse.click(950, 700); page.wait_for_timeout(300)
    shot(page, "a5-24-archimate-fertig")
    sh = sheet("archimate"); print("edges:", [(e["kind"], sh["nodes"][e["source"]]["text"], sh["nodes"][e["target"]]["text"]) for e in sh["edges"].values()])
    b.close()
