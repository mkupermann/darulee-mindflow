"""A5 part 3: arrange, connect with sequence flows by mouse, provoke rule hint."""
from common import *
from a5b_bpmn import drag, centre
def bsheet(): return [s for s in state()["document"]["sheets"] if s["kind"] == "bpmn"][0]
with sync_playwright() as p:
    b, page = open_page(p)
    page.get_by_role("button", name="+ BPMN").click(); page.wait_for_timeout(600)
    # try dragging a palette item onto the canvas first (draw.io / bpmn.io habit)
    it = page.locator(".notation-item", has_text="Startereignis").first
    drag(page, centre(it.bounding_box()), (500, 300)); page.wait_for_timeout(400)
    print("after palette drag: nodes =", len(bsheet()["nodes"]))
    names = ("Startereignis", "Aufgabe", "Exklusives Gateway", "Benutzeraufgabe", "Endereignis")
    for name in names:
        it = page.locator(".notation-item", has_text=name).first
        it.scroll_into_view_if_needed(); it.click(); page.wait_for_timeout(400)
    kinds = ["bpmn.start", "bpmn.task", "bpmn.gateway.exclusive", "bpmn.task.user", "bpmn.end"]
    ids = {n["kind"]: n["id"] for n in bsheet()["nodes"].values()}
    target_x = [340, 480, 640, 790, 960]
    for k, x in reversed(list(zip(kinds, target_x))):
        page.mouse.click(600, 700); page.wait_for_timeout(150)
        box = page.locator(f'[data-node="{ids[k]}"]').bounding_box()
        drag(page, (box["x"] + box["width"]/2, box["y"] + 12), (x, 300)); page.wait_for_timeout(350)
    page.mouse.click(600, 650); page.wait_for_timeout(300)
    shot(page, "a5-03-angeordnet")
    # connect: select first, look for anchors
    page.locator(f'[data-node="{ids[kinds[0]]}"]').click(); page.wait_for_timeout(300)
    print("anchors on selection:", page.locator("[data-anchor]").count())
    shot(page, "a5-04-start-ausgewaehlt")
    for a, c in zip(kinds, kinds[1:]):
        page.mouse.click(600, 700); bb = page.locator(f'[data-node="{ids[a]}"]').bounding_box(); page.mouse.click(bb["x"] + bb["width"]/2, bb["y"] + 12); page.wait_for_timeout(200)
        an = page.locator(f'[data-anchor="{ids[a]}|right"]')
        if not an.count(): print("no right anchor for", a); continue
        tb = page.locator(f'[data-node="{ids[c]}"]').bounding_box()
        drag(page, centre(an.bounding_box()), centre(tb), hold=(a == kinds[0]))
        if a == kinds[0]:
            shot(page, "a5-05-verbinden-ziehen"); page.mouse.up()
        page.wait_for_timeout(450)
    page.mouse.click(600, 650); page.wait_for_timeout(400)
    shot(page, "a5-06-prozess-verbunden")
    sh = bsheet(); print("edges:", [(e["kind"], sh["nodes"][e["source"]]["text"], sh["nodes"][e["target"]]["text"]) for e in sh["edges"].values()])
    print("problems:", page.locator(".notation-problem").all_inner_texts())
    print("PANEL:", page.locator(".notation-palette, .notation-panel").first.inner_text().replace("\n", " | ")[:200])
    # provoke: edge INTO the start event (end -> start)
    bb = page.locator(f'[data-node="{ids["bpmn.end"]}"]').bounding_box(); page.mouse.click(bb["x"] + bb["width"]/2, bb["y"] + 12); page.wait_for_timeout(200)
    an = page.locator(f'[data-anchor="{ids["bpmn.end"]}|bottom"]'); sb = page.locator(f'[data-node="{ids["bpmn.start"]}"]').bounding_box()
    drag(page, centre(an.bounding_box()), centre(sb)); page.wait_for_timeout(600)
    page.mouse.click(600, 650); page.wait_for_timeout(400)
    shot(page, "a5-07-regelhinweis")
    print("problems:", page.locator(".notation-problem").all_inner_texts(), "marks:", page.locator(".problem-mark").count())
    print("where is the problem list?", page.evaluate("(() => { const e = document.querySelector('.notation-problem'); if(!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), getComputedStyle(e).fontSize] })()"))
    if page.locator(".notation-problem").count():
        page.locator(".notation-problem").first.click(); page.wait_for_timeout(400); shot(page, "a5-08-hinweis-angeklickt")
        if page.locator(".problem-mark").count():
            page.locator(".problem-mark").first.hover(); page.wait_for_timeout(700); shot(page, "a5-09-markierung-hover")
            print("mark title:", page.locator(".problem-mark").first.evaluate("e => (e.querySelector('title')||{}).textContent || e.getAttribute('title')"))
    # select an edge, look at the type control
    e0 = page.locator("[data-edge]").first; e0.click(force=True); page.wait_for_timeout(300); shot(page, "a5-10-kante-ausgewaehlt")
    print("PANEL with edge:", page.locator(".notation-palette, .notation-panel").first.inner_text().replace("\n", " | ")[:300])
    b.close()
